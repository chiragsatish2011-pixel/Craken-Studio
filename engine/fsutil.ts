import { createHash, randomBytes } from 'node:crypto'
import { promises as fs, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

/** Directories that are generated or third-party, never user source. */
export const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.craken',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.astro',
  '.output',
  '.vercel',
  '.netlify',
  '.turbo',
  '.cache',
  '.parcel-cache',
  'dist',
  'build',
  'out',
  'coverage',
  '.idea',
  '.vscode',
])

export const hashText = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 16)

export const toPosix = (p: string) => p.split(sep).join('/')

/**
 * Resolve a project-relative path, refusing anything that escapes the root,
 * including through a symlink. Every file the engine touches goes through here.
 */
export function safeResolve(root: string, rel: string): string {
  if (!rel || rel.includes('\0') || isAbsolute(rel)) throw new Error('Path must be relative to the project')
  const abs = resolve(root, rel)
  const r = relative(root, abs)
  if (!r || r.startsWith('..') || isAbsolute(r)) throw new Error('Path is outside the project')
  if (r.split(/[\\/]/).some((part) => IGNORED_DIRS.has(part))) throw new Error('That folder is not editable')
  try {
    const real = realpathSync(abs)
    const rr = relative(realpathSync(root), real)
    if (rr.startsWith('..') || isAbsolute(rr)) throw new Error('Path is outside the project')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
  return abs
}

/**
 * Write through a temporary file and rename, so an editor reading the file
 * never sees half of it and a crash never leaves it truncated. Windows can
 * briefly lock a file another program is reading, so the rename retries.
 */
export async function atomicWrite(file: string, content: string) {
  const tmp = `${file}.craken-${randomBytes(4).toString('hex')}.tmp`
  await fs.writeFile(tmp, content, 'utf8')
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, file)
      return
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (attempt < 5 && (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES')) {
        await new Promise((r) => setTimeout(r, 40 * (attempt + 1)))
        continue
      }
      await fs.rm(tmp, { force: true })
      throw e
    }
  }
}

export interface WalkResult {
  files: string[]
  truncated: boolean
}

/** List project files (posix, relative), skipping generated folders. Bounded so a huge repo can't stall us. */
export async function walk(root: string, limit = 20000): Promise<WalkResult> {
  const files: string[] = []
  let truncated = false
  const visit = async (dir: string) => {
    if (truncated) return
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const e of entries) {
      if (files.length >= limit) {
        truncated = true
        return
      }
      if (e.isSymbolicLink()) continue
      const abs = join(dir, e.name)
      if (e.isDirectory()) {
        if (!IGNORED_DIRS.has(e.name)) await visit(abs)
      } else if (e.isFile()) {
        files.push(toPosix(relative(root, abs)))
      }
    }
  }
  await visit(root)
  return { files, truncated }
}

export async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T
  } catch {
    return null
  }
}

/** Minimal unified-style line diff for showing the user exactly what changed. */
export function lineDiff(before: string, after: string, file: string): string {
  const a = before.split('\n')
  const b = after.split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length - 1
  let endB = b.length - 1
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--
    endB--
  }
  if (start > endA && start > endB) return ''
  const ctx = 2
  const from = Math.max(0, start - ctx)
  const out = [`--- ${file}`, `+++ ${file}`, `@@ line ${from + 1} @@`]
  for (let i = from; i < start; i++) out.push(` ${a[i]}`)
  for (let i = start; i <= endA; i++) out.push(`-${a[i]}`)
  for (let i = start; i <= endB; i++) out.push(`+${b[i]}`)
  for (let i = endA + 1; i < Math.min(a.length, endA + 1 + ctx); i++) out.push(` ${a[i]}`)
  return out.join('\n')
}

/** Offset → 1-based line/column, and back. */
export class LineIndex {
  private starts: number[] = [0]
  constructor(text: string) {
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) this.starts.push(i + 1)
  }
  pos(offset: number) {
    let lo = 0
    let hi = this.starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.starts[mid] <= offset) lo = mid
      else hi = mid - 1
    }
    return { line: lo + 1, column: offset - this.starts[lo] + 1 }
  }
  offset(line: number, column: number) {
    const s = this.starts[line - 1]
    return s === undefined ? -1 : s + column - 1
  }
}
