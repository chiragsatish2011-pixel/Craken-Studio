import type { BuildIdentity, Channel, ReleaseInfo } from './types.ts'

/* ── Versions ──────────────────────────────────────────────────────────── */

interface SemVer {
  major: number
  minor: number
  patch: number
  pre: string[]
}

const SEMVER = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

export function parseVersion(v: string): SemVer | null {
  const m = SEMVER.exec(v.trim())
  if (!m) return null
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [] }
}

/** SemVer 2.0 precedence: negative when a < b. Build metadata is ignored. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a)
  const y = parseVersion(b)
  if (!x || !y) throw new Error(`Not a version: ${!x ? a : b}`)
  for (const k of ['major', 'minor', 'patch'] as const) if (x[k] !== y[k]) return x[k] - y[k]
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length // a release outranks its pre-releases
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i]
    const q = y.pre[i]
    if (p === undefined) return -1
    if (q === undefined) return 1
    if (p === q) continue
    const pn = /^\d+$/.test(p)
    const qn = /^\d+$/.test(q)
    if (pn && qn) return +p - +q
    if (pn !== qn) return pn ? -1 : 1
    return p < q ? -1 : 1
  }
  return 0
}

/** The channel a version belongs to: 1.2.0 is stable, 1.2.0-beta.1 beta, anything else pre-release is nightly. */
export function channelOf(version: string): Channel {
  const v = parseVersion(version)
  if (!v || !v.pre.length) return 'stable'
  return /^(beta|rc)$/i.test(v.pre[0]) ? 'beta' : 'nightly'
}

const RANK: Record<Channel, number> = { stable: 0, beta: 1, nightly: 2 }

/** Stable installs see only stable; beta sees beta and stable; nightly sees everything. */
export const channelAccepts = (subscribed: Channel, release: Channel) => RANK[release] <= RANK[subscribed]

/* ── Rollout cohorts ───────────────────────────────────────────────────── */

/** FNV-1a, 32-bit. Not cryptographic; it only has to spread installs evenly and repeatably. */
function fnv1a(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * Which rollout bucket (0–99) this install falls into for a release.
 * The same install always gets the same answer for the same release, so
 * repeated checks never flicker between "available" and "not yet".
 */
export function rolloutBucket(installId: string, release: Pick<ReleaseInfo, 'app' | 'version'>): number {
  // TODO(human): decide the cohort key. Hashing installId + version (below) gives
  // every release a fresh random 5%. Hashing installId alone would keep the same
  // installs as early adopters for every release. Pick one and explain why here.
  return fnv1a(`${release.app}:${release.version}:${installId}`) % 100
}

/* ── Selection ─────────────────────────────────────────────────────────── */

export type Decision =
  | { offer: true; reason: 'newer-version' | 'new-build' }
  | {
      offer: false
      reason:
        | 'same-build'
        | 'older-version'
        | 'other-app'
        | 'other-channel'
        | 'withdrawn'
        | 'not-in-rollout'
        | 'expired'
        | 'invalid-version'
    }

export interface SelectionContext {
  installId: string
  channel: Channel
  now: number
}

/**
 * Decide whether a release should be offered to this build. Pure, so every
 * rule is unit-tested. Order matters: identity and trust checks come before
 * rollout, and a downgrade is never offered as an update.
 */
export function decide(current: BuildIdentity, release: ReleaseInfo, ctx: SelectionContext): Decision {
  if (release.app !== current.app) return { offer: false, reason: 'other-app' }
  if (!parseVersion(release.version) || !parseVersion(current.version)) return { offer: false, reason: 'invalid-version' }
  if (release.expiresAt && Date.parse(release.expiresAt) <= ctx.now) return { offer: false, reason: 'expired' }
  if (release.build === current.build) return { offer: false, reason: 'same-build' }
  if (release.withdrawn) return { offer: false, reason: 'withdrawn' }
  if (!channelAccepts(ctx.channel, channelOf(release.version))) return { offer: false, reason: 'other-channel' }
  const order = compareVersions(release.version, current.version)
  if (order < 0) return { offer: false, reason: 'older-version' }
  const pct = Math.max(0, Math.min(100, release.rollout))
  if (rolloutBucket(ctx.installId, release) >= pct) return { offer: false, reason: 'not-in-rollout' }
  return { offer: true, reason: order > 0 ? 'newer-version' : 'new-build' }
}
