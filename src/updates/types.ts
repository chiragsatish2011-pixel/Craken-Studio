/**
 * Shared types for the Craken Update Manager.
 *
 * One manager, many delivery mechanisms ("providers"). The hosted web editor
 * updates by reloading a newer deployment; a future desktop shell will wrap
 * its platform updater (electron-updater or the Tauri updater plugin), which
 * owns downloading, signature checks and installing. The manager never
 * implements an installer or update cryptography itself.
 */

export type Channel = 'stable' | 'beta' | 'nightly'

/** What a running build knows about itself. Baked in at build time. */
export interface BuildIdentity {
  /** Distribution identity. Forks must use their own, so they never receive official updates. */
  app: string
  version: string
  /** Unique per build: a commit SHA for CI builds, or "dev". */
  build: string
  channel: Channel
  builtAt: string
}

/** One release as described by the release feed (release.json for the web). */
export interface ReleaseInfo extends BuildIdentity {
  notes: ReleaseNotes
  /** Percentage of eligible installs offered this release, 0–100. */
  rollout: number
  /** A withdrawn release is never offered, even to installs already in its cohort. */
  withdrawn: boolean
  /** Security fixes raise the notice priority, but never force a restart. */
  security: boolean
  /** Feed metadata older than this must not be trusted (protects against replaying stale feeds). */
  expiresAt: string | null
}

export interface ReleaseNotes {
  features: string[]
  improvements: string[]
  fixes: string[]
  security: string[]
  knownIssues: string[]
}

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'staged'
  | 'installing'
  | 'failed'

/** Failures are kept apart so a network blip is never reported as a bad signature. */
export type FailureKind = 'check' | 'download' | 'verification' | 'install' | 'startup'

export interface UpdateFailure {
  kind: FailureKind
  message: string
}

export interface TransitionRecord {
  at: number
  from: UpdateState
  to: UpdateState
  detail?: string
}

/** The delivery mechanism. Desktop providers wrap a platform updater; the web provider reloads. */
export interface UpdateProvider {
  readonly kind: 'web' | 'desktop'
  /** Fetch the release the feed currently offers, or null when the feed has none. */
  fetchRelease(signal: AbortSignal): Promise<ReleaseInfo | null>
  /** Desktop only: download and verify the artifact. Web releases need no download. */
  download?(release: ReleaseInfo, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<void>
  /** Apply a staged release. For the web this reloads the page. */
  install(release: ReleaseInfo): Promise<void>
}
