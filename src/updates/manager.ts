import { decide, type Decision, type SelectionContext } from './policy'
import type { BuildIdentity, ReleaseInfo, TransitionRecord, UpdateFailure, UpdateProvider, UpdateState } from './types'

/** Every legal move. Anything else is a bug and throws, instead of leaving the UI in a made-up state. */
const NEXT: Record<UpdateState, UpdateState[]> = {
  idle: ['checking'],
  checking: ['up-to-date', 'available', 'failed'],
  'up-to-date': ['checking'],
  available: ['checking', 'downloading', 'staged'],
  downloading: ['verifying', 'available', 'failed'],
  verifying: ['staged', 'failed'],
  staged: ['checking', 'installing'],
  installing: ['failed'],
  failed: ['checking', 'available', 'staged'],
}

export interface ManagerOptions {
  provider: UpdateProvider
  current: BuildIdentity
  context: () => SelectionContext
  /** Names of work that must finish before a restart: unsaved changes, a source write, a publish. */
  blockers: () => string[]
}

export interface Snapshot {
  state: UpdateState
  release: ReleaseInfo | null
  decision: Decision | null
  failure: UpdateFailure | null
  progress: number
  lastChecked: number | null
  history: TransitionRecord[]
}

const HISTORY_LIMIT = 50

export class UpdateManager {
  private readonly opts: ManagerOptions
  private snap: Snapshot = { state: 'idle', release: null, decision: null, failure: null, progress: 0, lastChecked: null, history: [] }
  private listeners = new Set<(s: Snapshot) => void>()
  private inflight: AbortController | null = null

  constructor(opts: ManagerOptions) {
    this.opts = opts
  }

  get snapshot(): Snapshot {
    return this.snap
  }

  subscribe(fn: (s: Snapshot) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private go(to: UpdateState, patch: Partial<Snapshot> = {}, detail?: string) {
    const from = this.snap.state
    if (!NEXT[from].includes(to)) throw new Error(`Illegal update transition ${from} → ${to}`)
    const rec: TransitionRecord = { at: this.opts.context().now, from, to, detail }
    this.snap = { ...this.snap, ...patch, state: to, history: [...this.snap.history, rec].slice(-HISTORY_LIMIT) }
    for (const l of this.listeners) l(this.snap)
  }

  /** Ask the feed for a release. A second call while one is running joins nothing and returns at once. */
  async check(): Promise<void> {
    const s = this.snap.state
    if (s === 'checking' || s === 'downloading' || s === 'verifying' || s === 'installing') return
    // A staged release survives a re-check unless the feed now offers something else.
    const staged = s === 'staged' ? this.snap.release : null
    this.go('checking', { failure: null })
    const ctrl = (this.inflight = new AbortController())
    try {
      const release = await this.opts.provider.fetchRelease(ctrl.signal)
      const ctx = this.opts.context()
      const decision = release ? decide(this.opts.current, release, ctx) : null
      const patch = { release, decision, lastChecked: ctx.now }
      // The release is kept even when not offered, so Settings can say what the feed published and why it was skipped.
      if (!release || !decision?.offer) return this.go('up-to-date', patch, decision?.reason ?? 'feed is empty')
      this.go('available', patch, `${release.version} (${release.build.slice(0, 7)})`)
      if (staged && staged.build === release.build) this.go('staged', {}, 'already staged')
    } catch (e) {
      this.go('failed', { failure: { kind: 'check', message: messageOf(e) }, lastChecked: this.opts.context().now })
    } finally {
      if (this.inflight === ctrl) this.inflight = null
    }
  }

  /** Download and verify through the provider. Web releases need no download and go straight to staged. */
  async download(): Promise<void> {
    const release = this.snap.release
    if (this.snap.state !== 'available' || !release) return
    const { provider } = this.opts
    if (!provider.download) return this.go('staged', {}, 'nothing to download')
    const ctrl = (this.inflight = new AbortController())
    this.go('downloading', { progress: 0 })
    try {
      await provider.download(release, (f) => this.setProgress(f), ctrl.signal)
    } catch (e) {
      if (ctrl.signal.aborted) return this.go('available', { progress: 0 }, 'download cancelled')
      const verification = e instanceof VerificationError
      return this.go('failed', { failure: { kind: verification ? 'verification' : 'download', message: messageOf(e) } })
    } finally {
      if (this.inflight === ctrl) this.inflight = null
    }
    this.go('verifying')
    this.go('staged', { progress: 1 })
  }

  cancel() {
    if (this.snap.state === 'downloading') this.inflight?.abort()
  }

  /** Install a staged release, but never while work is still in flight. Returns what is blocking it. */
  async install(): Promise<string[]> {
    const release = this.snap.release
    if (this.snap.state !== 'staged' || !release) return []
    const blockers = this.opts.blockers()
    if (blockers.length) return blockers
    this.go('installing')
    try {
      await this.opts.provider.install(release)
    } catch (e) {
      this.go('failed', { failure: { kind: 'install', message: messageOf(e) } })
    }
    return []
  }

  private setProgress(f: number) {
    this.snap = { ...this.snap, progress: Math.max(0, Math.min(1, f)) }
    for (const l of this.listeners) l(this.snap)
  }
}

/** Thrown by a provider when an artifact fails its signature or hash check. */
export class VerificationError extends Error {}

function messageOf(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}
