/**
 * SKETCH, not wired in. The desktop UpdateProvider proposed by the shell proof
 * of concept (poc/desktop/RESULTS.md). Nothing imports this yet.
 *
 * Split of responsibilities:
 *  - `fetchRelease` reads Craken's own release.json (the same feed and parser
 *    as the web), so `decide()` keeps owning channels, rollout cohorts,
 *    withdrawals and expiry. The platform updaters' own rollout logic is not
 *    used: electron-updater's `stagingPercentage` uses a random per-install
 *    UUID, and the Tauri updater has none.
 *  - `download` and `install` go through the shell's official updater
 *    (electron-updater or @tauri-apps/plugin-updater), which owns the
 *    download, checksum/signature verification and the installer. Craken never
 *    implements any of that itself.
 */
import { VerificationError } from './manager'
import type { ReleaseInfo, UpdateProvider } from './types'
import { webProvider } from './web'

/** What a desktop shell exposes to the editor. Electron: preload + IPC to autoUpdater. Tauri: @tauri-apps/plugin-updater. */
export interface DesktopUpdaterBridge {
  /** Ask the platform updater what it would install: its version, or null when it sees nothing newer. */
  check(): Promise<{ version: string } | null>
  /**
   * Download and verify the artifact. Progress is a fraction from 0 to 1, or null while the size is unknown
   * (Tauri reports byte chunks, and the total only when the server sends Content-Length).
   * Rejects with a BridgeFailure.
   */
  download(onProgress: (fraction: number | null) => void): Promise<void>
  /** Electron supports cancelling a download; @tauri-apps/plugin-updater 2.14 does not, so Tauri leaves this out. */
  cancel?(): void
  /** Run the installer. Windows quits the app here, so in practice this does not return. */
  install(): Promise<void>
}

/**
 * A platform updater failure, as the bridge forwards it.
 * electron-updater sets `code` (measured: ERR_CHECKSUM_MISMATCH, ERR_UPDATER_INVALID_SIGNATURE; network errors have none).
 * The Tauri updater rejects with a plain message string and no code.
 */
export interface BridgeFailure {
  code?: string
  message: string
}

export function desktopProvider(bridge: DesktopUpdaterBridge, feedUrl: string): UpdateProvider {
  const feed = webProvider(async () => {}, feedUrl)
  return {
    kind: 'desktop',
    fetchRelease: (signal) => feed.fetchRelease(signal),
    async download(release: ReleaseInfo, onProgress, signal) {
      // Two feeds (release.json and the platform updater's manifest) must agree, or we would install something decide() never approved.
      const found = await bridge.check()
      if (!found) throw new Error(`release.json offers ${release.version}, but the installer feed has nothing newer.`)
      if (found.version !== release.version) throw new Error(`release.json offers ${release.version}, but the installer feed offers ${found.version}.`)
      const abort = () => bridge.cancel?.()
      signal.addEventListener('abort', abort, { once: true })
      try {
        await bridge.download((f) => onProgress(f ?? 0))
      } catch (e) {
        if (signal.aborted) throw e
        throw classifyFailure(toFailure(e))
      } finally {
        signal.removeEventListener('abort', abort)
      }
    },
    install: () => bridge.install(),
  }
}

function toFailure(e: unknown): BridgeFailure {
  if (typeof e === 'string') return { message: e }
  if (e && typeof e === 'object' && 'message' in e) return { message: String(e.message), code: 'code' in e && typeof e.code === 'string' ? e.code : undefined }
  return { message: String(e) }
}

/**
 * Turn a platform updater failure into the error the manager reports. A
 * VerificationError makes the manager record the failure as 'verification'
 * (a bad checksum or signature); any other Error is recorded as 'download'.
 */
export function classifyFailure(f: BridgeFailure): Error {
  if (f.code) return VERIFICATION_CODES.has(f.code) ? new VerificationError(f.message) : new Error(f.message)
  // No code: the Tauri updater. Match the texts of minisign-verify and the updater's own signature errors.
  // Anything unrecognised stays a download failure: retrying is harmless, a false alarm about tampering is not.
  return TAURI_VERIFICATION.test(f.message) ? new VerificationError(f.message) : new Error(f.message)
}

/** electron-updater 6.8.11 codes, both measured in the PoC. */
const VERIFICATION_CODES = new Set(['ERR_CHECKSUM_MISMATCH', 'ERR_UPDATER_INVALID_SIGNATURE'])

/**
 * Texts from minisign-verify 0.3 ("The signature verification failed", "…created with a different key…",
 * "Unexpected signature algorithm", "Invalid encoding in minisign data") and tauri-plugin-updater 2.14
 * ("The update was signed for version…", "…does not specify the version it was signed for…", "The signature … could not be decoded").
 */
const TAURI_VERIFICATION = /signature|signed for version|minisign/i
