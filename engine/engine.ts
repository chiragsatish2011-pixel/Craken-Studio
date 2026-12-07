import { spawn } from 'node:child_process'
import { existsSync, promises as fs, watch, type FSWatcher } from 'node:fs'
import type { Server } from 'node:http'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { EditRequest, EditResult, ElementInfo, EngineEvent, EngineInfo, HistoryEntry } from '../src/source/protocol.ts'
import { parseLoc } from '../src/source/protocol.ts'
import { atomicWrite, hashText, IGNORED_DIRS, lineDiff, safeResolve, toPosix } from './fsutil.ts'
import { describeHtml, patchHtml } from './html.ts'
import { describeJsx, NotEditable, patchJsx, type JsxContext } from './jsx/patch.ts'
import { scanProject, type ScanIndex } from './scan.ts'
import { startStaticPreview } from './static.ts'

export const ENGINE_VERSION = '0.1.0'

/** A refusal the UI can explain; anything else is a bug and reported as such. */
export type FailureCode = 'conflict' | 'not-editable' | 'not-found' | 'bad-request' | 'forbidden'
export class EngineFailure extends Error {
  readonly code: FailureCode
  readonly hash?: string
  constructor(message: string, code: FailureCode, hash?: string) {
    super(message)
    this.code = code
    this.hash = hash
  }
}

interface Revision {
  revision: number
  file: string
  before: string
  after: string
  summary: string
  time: number
  undone: boolean
}

/**
 * One connected project. Owns the source of truth rules:
 *  - every write is checked against the hash the editor last saw (no silent overwrite),
 *  - every write is re-parsed before it lands, then written atomically,
 *  - every write is recorded with its "before" text, so it can be undone,
 *  - edits made outside Craken are detected and announced.
 */
/** What the engine needs from a started preview runner: Node's ChildProcess and Electron's UtilityProcess both fit. */
export interface RunnerProcess {
  stdout: NodeJS.ReadableStream | null
  stderr: NodeJS.ReadableStream | null
  on(event: 'exit', fn: (code: number | null) => void): unknown
  kill(): unknown
}

/** Starts engine/runner.ts as a separate Node process. A desktop shell can inject its own (e.g. Electron's utilityProcess.fork). */
export type RunnerLauncher = (runner: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv }) => RunnerProcess

/**
 * Default launcher: the running Node binary. Inside Electron, process.execPath is the app itself, which ignores
 * the script and starts the app again; ELECTRON_RUN_AS_NODE makes it behave as Node (measured in poc/desktop).
 */
export const nodeLauncher: RunnerLauncher = (runner, args, { cwd, env }) =>
  spawn(process.execPath, [runner, ...args], { cwd, env: process.versions.electron ? { ...env, ELECTRON_RUN_AS_NODE: '1' } : env, stdio: ['ignore', 'pipe', 'pipe'] })

/** A preview that has not reported ready by then is reported as failed instead of "starting" forever. */
export const PREVIEW_START_TIMEOUT_MS = 90_000

export interface EngineOptions {
  launchRunner?: RunnerLauncher
  previewTimeoutMs?: number
}

export class Engine {
  private index: ScanIndex | null = null
  private revisions: Revision[] = []
  private nextRevision = 1
  /** Hashes Craken itself wrote, so the watcher can tell our writes from VS Code's. */
  private ourWrites = new Map<string, string>()
  private listeners = new Set<(e: EngineEvent) => void>()
  private watcher: FSWatcher | null = null
  private debounce = new Map<string, NodeJS.Timeout>()
  private child: RunnerProcess | null = null
  private startTimer: NodeJS.Timeout | null = null
  private staticServer: Server | null = null
  private preview: EngineInfo['preview'] = { url: null, status: 'stopped', error: null }
  private queue: Promise<unknown> = Promise.resolve()

  readonly root: string
  readonly editorOrigins: string[]
  private readonly launchRunner: RunnerLauncher
  private readonly previewTimeoutMs: number
  constructor(root: string, editorOrigins: string[], opts: EngineOptions = {}) {
    this.root = root
    this.editorOrigins = editorOrigins
    this.launchRunner = opts.launchRunner ?? nodeLauncher
    this.previewTimeoutMs = opts.previewTimeoutMs ?? PREVIEW_START_TIMEOUT_MS
  }

  info(): EngineInfo {
    return { version: ENGINE_VERSION, root: this.root, name: this.index?.report.name ?? this.root, preview: this.preview }
  }

  on(fn: (e: EngineEvent) => void) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  private emit(e: EngineEvent) {
    for (const fn of this.listeners) fn(e)
  }

  async scan() {
    this.index = await scanProject(this.root)
    return this.index.report
  }

  private async ensureIndex() {
    return this.index ?? (await this.scan(), this.index!)
  }

  /** Serialise writes: two quick edits to one file must apply in order, never interleave. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => {})
    return run
  }

  private async read(file: string) {
    const abs = safeResolve(this.root, file)
    try {
      return { abs, code: await fs.readFile(abs, 'utf8') }
    } catch {
      throw new EngineFailure(`${file} no longer exists.`, 'not-found')
    }
  }

  private kind(file: string): 'jsx' | 'html' {
    if (/\.html?$/.test(file)) return 'html'
    if (/\.(jsx|tsx|js|mjs)$/.test(file)) return 'jsx'
    throw new EngineFailure(`Craken can't edit ${file} yet.`, 'not-editable')
  }

  private ctx(file: string, line: number, column: number, index: ScanIndex): JsxContext {
    return { file, line, column, tailwind: index.tailwind, componentUses: (n) => index.uses.get(n) ?? 0 }
  }

  async element(loc: string): Promise<ElementInfo> {
    const at = parseLoc(loc)
    if (!at) throw new EngineFailure('That is not a source location.', 'bad-request')
    const index = await this.ensureIndex()
    const { code } = await this.read(at.file)
    const hash = hashText(code)
    try {
      return this.kind(at.file) === 'html' ? describeHtml(code, at.file, at.line, at.column, hash) : describeJsx(code, this.ctx(at.file, at.line, at.column, index), hash)
    } catch (e) {
      if (e instanceof NotEditable) throw new EngineFailure(e.message, 'not-found', hash)
      throw e
    }
  }

  edit(req: EditRequest): Promise<EditResult> {
    return this.exclusive(async () => {
      const at = parseLoc(req.loc)
      if (!at) throw new EngineFailure('That is not a source location.', 'bad-request')
      const index = await this.ensureIndex()
      const { abs, code } = await this.read(at.file)
      const current = hashText(code)
      if (req.hash !== current) {
        throw new EngineFailure(`${at.file} changed outside Craken since you selected this element. Nothing was overwritten.`, 'conflict', current)
      }
      let out
      try {
        out =
          this.kind(at.file) === 'html'
            ? patchHtml(code, at.line, at.column, req.op)
            : patchJsx(code, this.ctx(at.file, at.line, at.column, index), req.op)
      } catch (e) {
        if (e instanceof NotEditable) throw new EngineFailure(e.message, 'not-editable', current)
        throw e
      }
      const diff = lineDiff(code, out.code, at.file)
      const hash = hashText(out.code)
      if (req.dryRun || out.code === code) return { file: at.file, hash: req.dryRun ? current : hash, diff, summary: out.summary, revision: null }
      const revision = await this.record(at.file, code, out.code, out.summary)
      this.ourWrites.set(at.file, hash)
      await atomicWrite(abs, out.code)
      return { file: at.file, hash, diff, summary: out.summary, revision }
    })
  }

  /** Keep the "before" text in memory and on disk under .craken/, so a crash never loses the way back. */
  private async record(file: string, before: string, after: string, summary: string) {
    const revision = this.nextRevision++
    this.revisions.push({ revision, file, before, after, summary, time: Date.now(), undone: false })
    if (this.revisions.length > 200) this.revisions.shift()
    const dir = join(this.root, '.craken', 'history')
    await fs.mkdir(dir, { recursive: true })
    const ignore = join(this.root, '.craken', '.gitignore')
    if (!existsSync(ignore)) await fs.writeFile(ignore, '# Craken editor metadata: local only\n*\n')
    await fs.writeFile(join(dir, `${Date.now()}-${revision}.json`), JSON.stringify({ revision, file, summary, before }))
    return revision
  }

  history(): HistoryEntry[] {
    return this.revisions.map(({ revision, file, summary, time, undone }) => ({ revision, file, summary, time, undone })).reverse()
  }

  /** Undo one Craken edit, but only if nobody changed the file since: never clobber someone else's work. */
  undo(revision?: number): Promise<HistoryEntry> {
    return this.exclusive(async () => {
      const r = revision ? this.revisions.find((x) => x.revision === revision) : [...this.revisions].reverse().find((x) => !x.undone)
      if (!r || r.undone) throw new EngineFailure('Nothing to undo.', 'not-found')
      const { abs, code } = await this.read(r.file)
      if (hashText(code) !== hashText(r.after)) {
        throw new EngineFailure(`${r.file} has changed since this edit, so undoing it could remove someone else's work. Undo the later changes first.`, 'conflict', hashText(code))
      }
      this.ourWrites.set(r.file, hashText(r.before))
      await atomicWrite(abs, r.before)
      r.undone = true
      return { revision: r.revision, file: r.file, summary: r.summary, time: r.time, undone: true }
    })
  }

  async fileText(file: string) {
    const { code } = await this.read(file)
    return { file, code, hash: hashText(code) }
  }

  /** Watch the project so edits from VS Code, git checkouts, etc. show up in Craken. */
  startWatching() {
    if (this.watcher) return
    try {
      this.watcher = watch(this.root, { recursive: true }, (_event, name) => {
        if (!name) return
        const rel = toPosix(String(name))
        if (rel.split('/').some((p) => IGNORED_DIRS.has(p)) || rel.endsWith('.tmp')) return
        clearTimeout(this.debounce.get(rel))
        this.debounce.set(
          rel,
          setTimeout(async () => {
            this.debounce.delete(rel)
            let hash: string | null = null
            try {
              hash = hashText(await fs.readFile(safeResolve(this.root, rel), 'utf8'))
            } catch {
              /* deleted or unreadable */
            }
            const byCraken = hash !== null && this.ourWrites.get(rel) === hash
            if (!byCraken) this.ourWrites.delete(rel)
            if (/\.(jsx|tsx|js|mjs|ts)$/.test(rel) && !byCraken) this.index = null // component usage may have changed
            this.emit({ type: 'file-changed', file: rel, hash, byCraken })
          }, 90),
        )
      })
    } catch (e) {
      this.emit({ type: 'log', line: `File watching is unavailable here (${(e as Error).message}); reconnect to see outside changes.` })
    }
  }

  private setPreview(p: Partial<EngineInfo['preview']>) {
    this.preview = { ...this.preview, ...p }
    this.emit({ type: 'preview', ...this.preview })
  }

  /** Start the live preview. The caller must have the user's explicit consent to run project code. */
  async startPreview(): Promise<EngineInfo['preview']> {
    if (this.preview.status === 'running' || this.preview.status === 'starting') return this.preview
    const { report } = await this.ensureIndex()
    if (!report.preview.mode) throw new EngineFailure(report.preview.blocker ?? 'This project has no preview adapter yet.', 'not-editable')
    this.setPreview({ status: 'starting', error: null, url: null })
    if (report.preview.mode === 'static') {
      const { server, url } = await startStaticPreview(this.root, this.editorOrigins)
      this.staticServer = server
      this.setPreview({ status: 'running', url })
      return this.preview
    }
    const runner = fileURLToPath(new URL('./runner.ts', import.meta.url))
    // The child gets a minimal environment: never the engine's session token.
    const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, NODE_ENV: 'development', TEMP: process.env.TEMP, TMP: process.env.TMP }
    const child = this.launchRunner(runner, [this.root, JSON.stringify(this.editorOrigins)], { cwd: this.root, env })
    this.child = child
    this.startTimer = setTimeout(() => {
      if (this.child !== child || this.preview.status !== 'starting') return
      this.setPreview({ status: 'failed', url: null, error: `The preview did not start within ${Math.round(this.previewTimeoutMs / 1000)} seconds.` })
      child.kill()
    }, this.previewTimeoutMs)
    this.startTimer.unref?.()
    const onLine = (line: string) => {
      const ready = line.match(/CRAKEN_READY (\S+)/)
      const failed = line.match(/CRAKEN_FAILED (.*)/)
      if (ready || failed) this.clearStartTimer()
      if (ready) this.setPreview({ status: 'running', url: ready[1] })
      else if (failed) this.setPreview({ status: 'failed', error: failed[1] })
      else if (line.trim()) this.emit({ type: 'log', line: line.replace(/\x1b\[[0-9;]*m/g, '') })
    }
    for (const stream of [child.stdout!, child.stderr!]) {
      let buf = ''
      stream.setEncoding('utf8')
      stream.on('data', (d: string) => {
        buf += d
        const lines = buf.split('\n')
        buf = lines.pop()!
        lines.forEach(onLine)
      })
    }
    child.on('exit', (code) => {
      if (this.child !== child) return
      this.child = null
      this.clearStartTimer()
      if (this.preview.status !== 'failed') this.setPreview({ status: code === 0 ? 'stopped' : 'failed', url: null, error: code === 0 ? null : this.preview.error ?? `Preview stopped (exit ${code}).` })
    })
    return this.preview
  }

  private clearStartTimer() {
    if (this.startTimer) clearTimeout(this.startTimer)
    this.startTimer = null
  }

  async stopPreview() {
    this.clearStartTimer()
    this.child?.kill()
    this.child = null
    await new Promise<void>((r) => (this.staticServer ? this.staticServer.close(() => r()) : r()))
    this.staticServer = null
    this.setPreview({ status: 'stopped', url: null, error: null })
  }

  async dispose() {
    this.watcher?.close()
    this.watcher = null
    for (const t of this.debounce.values()) clearTimeout(t)
    await this.stopPreview()
  }

  relative(abs: string) {
    return toPosix(relative(this.root, abs))
  }
}
