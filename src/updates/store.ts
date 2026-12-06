import { create } from 'zustand'
import { UpdateManager, type Snapshot } from './manager'
import type { BuildIdentity, Channel } from './types'
import { webProvider } from './web'

/**
 * Runs the Update Manager inside the app: settings, scheduling, the record of
 * versions this browser has run, and the list of work that must finish before
 * a reload. Update settings belong to the person, never to a project.
 */

export const CURRENT: BuildIdentity = __CRAKEN_BUILD__

export interface UpdateSettings {
  /** Check the feed on launch and every half hour while Craken is open. */
  autoCheck: boolean
  /** Show the small "update ready" notice. Settings → Updates always shows status. */
  notify: boolean
}

export interface VersionRecord {
  version: string
  build: string
  firstRunAt: number
}

export type LaunchOutcome =
  | { kind: 'first-run' }
  | { kind: 'same' }
  | { kind: 'updated'; from: VersionRecord }
  | { kind: 'missed'; expected: string } // reloaded for an update, but the server still sent the old build

interface UpdatesState {
  snapshot: Snapshot
  settings: UpdateSettings
  versions: VersionRecord[]
  launch: LaunchOutcome
  /** "Remind me later" hides the notice for this build until the next launch. */
  snoozedBuild: string | null
  /** What stopped the last "Reload now", shown next to the button. */
  blocked: string[]
  dialogOpen: boolean
  set(p: Partial<UpdatesState>): void
}

const KEY = {
  settings: 'craken.updates.settings',
  versions: 'craken.updates.versions',
  installId: 'craken.updates.installId',
  pending: 'craken.updates.pending',
  snoozed: 'craken.updates.snoozed',
}

const DEFAULTS: UpdateSettings = { autoCheck: true, notify: true }

function read<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}

function readList<T>(key: string): T[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

function installId(): string {
  let id = localStorage.getItem(KEY.installId)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(KEY.installId, id)
  }
  return id
}

/**
 * Startup check: record this build, and tell an update that landed from a
 * reload that didn't (a CDN can keep serving the old build for a moment).
 */
export function recordLaunch(now = Date.now()): { versions: VersionRecord[]; launch: LaunchOutcome } {
  const versions = readList<VersionRecord>(KEY.versions)
  const pending = localStorage.getItem(KEY.pending)
  localStorage.removeItem(KEY.pending)
  const last = versions.at(-1)
  let launch: LaunchOutcome
  if (pending && pending !== CURRENT.build) launch = { kind: 'missed', expected: pending }
  else if (!last) launch = { kind: 'first-run' }
  else if (last.build === CURRENT.build) launch = { kind: 'same' }
  else launch = { kind: 'updated', from: last }
  if (last?.build !== CURRENT.build) {
    versions.push({ version: CURRENT.version, build: CURRENT.build, firstRunAt: now })
    localStorage.setItem(KEY.versions, JSON.stringify(versions.slice(-30)))
  }
  return { versions, launch }
}

/* ── Work that must not be interrupted ─────────────────────────────────── */

const blockerSources = new Map<string, () => string | null>()

/** Register something that can make a reload unsafe. Returns a function that removes it. */
export function addBlocker(id: string, check: () => string | null): () => void {
  blockerSources.set(id, check)
  return () => blockerSources.delete(id)
}

export function activeBlockers(): string[] {
  const out: string[] = []
  for (const check of blockerSources.values()) {
    const why = check()
    if (why) out.push(why)
  }
  return out
}

/* ── The store ─────────────────────────────────────────────────────────── */

let manager: UpdateManager | null = null
const launchInfo = recordLaunch()

export const useUpdates = create<UpdatesState>()((set) => ({
  snapshot: { state: 'idle', release: null, decision: null, failure: null, progress: 0, lastChecked: null, history: [] },
  settings: read(localStorage, KEY.settings, DEFAULTS),
  versions: launchInfo.versions,
  launch: launchInfo.launch,
  snoozedBuild: sessionStorage.getItem(KEY.snoozed),
  blocked: [],
  dialogOpen: false,
  set: (p) => set(p),
}))

export function setUpdateSettings(patch: Partial<UpdateSettings>) {
  const settings = { ...useUpdates.getState().settings, ...patch }
  localStorage.setItem(KEY.settings, JSON.stringify(settings))
  useUpdates.setState({ settings })
  schedule()
}

export function snooze() {
  const build = useUpdates.getState().snapshot.release?.build ?? null
  if (build) sessionStorage.setItem(KEY.snoozed, build)
  useUpdates.setState({ snoozedBuild: build })
}

export const checkNow = () => manager?.check()

/**
 * Apply the staged update. Runs `beforeReload` (saving the open project) first,
 * then refuses if anything is still in flight, and says what.
 */
export async function installNow(beforeReload: () => Promise<void>): Promise<string[]> {
  if (!manager) return []
  await beforeReload()
  const release = manager.snapshot.release
  if (release) localStorage.setItem(KEY.pending, release.build)
  const blocked = await manager.install()
  if (blocked.length) localStorage.removeItem(KEY.pending)
  useUpdates.setState({ blocked })
  return blocked
}

/* ── Scheduling ────────────────────────────────────────────────────────── */

const INTERVAL = 30 * 60_000
const BACKOFF = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3600_000, 6 * 3600_000]
let timer: ReturnType<typeof setTimeout> | null = null
let failures = 0

function schedule(delay?: number) {
  if (timer) clearTimeout(timer)
  timer = null
  if (!manager || !useUpdates.getState().settings.autoCheck) return
  const wait = delay ?? (failures ? BACKOFF[Math.min(failures - 1, BACKOFF.length - 1)] : INTERVAL)
  timer = setTimeout(async () => {
    if (document.visibilityState === 'visible') await manager?.check()
    schedule()
  }, wait)
}

/**
 * Start the manager once, after the app has rendered. The first check waits a
 * few seconds so it never competes with loading a project.
 */
export function startUpdates(opts: { channel?: Channel; beforeReload: () => Promise<void>; firstCheckDelay?: number }) {
  if (manager) return manager
  manager = new UpdateManager({
    provider: webProvider(opts.beforeReload),
    current: CURRENT,
    context: () => ({ installId: installId(), channel: opts.channel ?? CURRENT.channel, now: Date.now() }),
    blockers: activeBlockers,
  })
  manager.subscribe((snapshot) => {
    if (snapshot.state === 'failed' && snapshot.failure?.kind === 'check') failures++
    else if (snapshot.state === 'up-to-date' || snapshot.state === 'available') failures = 0
    // A web release has nothing to download: stage it as soon as it is offered.
    // (Deferred: a listener must not start a new transition while the current one is being announced.)
    if (snapshot.state === 'available') queueMicrotask(() => void manager?.download())
    useUpdates.setState({ snapshot })
  })
  document.addEventListener('visibilitychange', () => {
    const last = manager?.snapshot.lastChecked ?? 0
    if (document.visibilityState === 'visible' && useUpdates.getState().settings.autoCheck && Date.now() - last > INTERVAL) void manager?.check()
  })
  // A lazily loaded chunk that 404s usually means a newer deployment replaced this one.
  window.addEventListener('vite:preloadError', () => void manager?.check())
  schedule(opts.firstCheckDelay ?? 8_000)
  return manager
}
