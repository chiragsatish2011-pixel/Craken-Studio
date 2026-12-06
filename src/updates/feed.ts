import { parseVersion } from './policy.ts'
import type { Channel, ReleaseInfo, ReleaseNotes } from './types.ts'

/**
 * Validates a release feed document. The feed is network input, so every field
 * is checked and anything unexpected is rejected rather than guessed at.
 */
export function parseRelease(input: unknown): ReleaseInfo {
  if (!input || typeof input !== 'object') throw new Error('The release feed is not a JSON object.')
  const o = input as Record<string, unknown>
  const str = (k: string) => {
    const v = o[k]
    if (typeof v !== 'string' || !v.trim() || v.length > 200) throw new Error(`The release feed has no valid "${k}".`)
    return v
  }
  const version = str('version')
  if (!parseVersion(version)) throw new Error(`"${version}" is not a version.`)
  const channel = str('channel') as Channel
  if (!['stable', 'beta', 'nightly'].includes(channel)) throw new Error(`Unknown channel "${channel}".`)
  const builtAt = str('builtAt')
  if (Number.isNaN(Date.parse(builtAt))) throw new Error('The release feed has an invalid build date.')
  const rollout = o.rollout === undefined ? 100 : o.rollout
  if (typeof rollout !== 'number' || !Number.isFinite(rollout)) throw new Error('The release feed has an invalid rollout.')
  const expiresAt = o.expiresAt == null ? null : str('expiresAt')
  if (expiresAt && Number.isNaN(Date.parse(expiresAt))) throw new Error('The release feed has an invalid expiry.')
  return {
    app: str('app'),
    version,
    build: str('build'),
    channel,
    builtAt,
    notes: parseNotes(o.notes),
    rollout,
    withdrawn: o.withdrawn === true,
    security: o.security === true,
    expiresAt,
  }
}

const SECTIONS = ['features', 'improvements', 'fixes', 'security', 'knownIssues'] as const

function parseNotes(input: unknown): ReleaseNotes {
  const notes: ReleaseNotes = { features: [], improvements: [], fixes: [], security: [], knownIssues: [] }
  if (!input || typeof input !== 'object') return notes
  for (const k of SECTIONS) {
    const v = (input as Record<string, unknown>)[k]
    if (Array.isArray(v)) notes[k] = v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 500)).slice(0, 50)
  }
  return notes
}

/**
 * Release notes for one version from CHANGELOG.md, written as
 * "## 1.2.0" followed by "### Features", "### Fixes"… and "- item" lines.
 */
export function notesFromChangelog(markdown: string, version: string): ReleaseNotes {
  const notes: ReleaseNotes = { features: [], improvements: [], fixes: [], security: [], knownIssues: [] }
  const heading: Record<string, keyof ReleaseNotes> = {
    features: 'features',
    'new features': 'features',
    improvements: 'improvements',
    fixes: 'fixes',
    'bug fixes': 'fixes',
    security: 'security',
    'known issues': 'knownIssues',
  }
  let inVersion = false
  let section: keyof ReleaseNotes | null = null
  for (const line of markdown.split(/\r?\n/)) {
    const h2 = /^##\s+\[?v?([^\]\s]+)\]?/.exec(line)
    if (h2 && !line.startsWith('###')) {
      inVersion = h2[1] === version
      section = null
      continue
    }
    if (!inVersion) continue
    const h3 = /^###\s+(.+?)\s*$/.exec(line)
    if (h3) {
      section = heading[h3[1].toLowerCase()] ?? null
      continue
    }
    const item = /^\s*[-*]\s+(.+)$/.exec(line)
    if (item && section) notes[section].push(item[1].trim())
  }
  return notes
}
