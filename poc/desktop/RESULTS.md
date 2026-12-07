# Desktop shell PoC: Electron vs Tauri 2 — results

Throwaway proof of concept. Run on **6 December 2026**, on one machine:

- Windows 11 Pro 10.0.26300, NVIDIA GeForce G210.
- **Smart App Control on.** It enforces code-signing and reputation checks.
- No Visual C++ runtime, no Rust toolchain and no MSVC build tools installed.

Each shell wraps the unchanged `npm run build` output (`dist/`). How to reproduce: [README.md](README.md).

This document keeps four kinds of statement apart:

- **Measured:** numbers from runs in this PoC.
- **Verified:** facts checked in this session, by running something or by reading source or docs. The source is named.
- **Not verified:** things the PoC could not test, with the reason.
- **Opinion:** judgement, marked as such.

## Versions used

| Component | Version | How it was checked |
| --- | --- | --- |
| Electron | 45.6.1 (Chromium 156.0.8078.129, Node 24.23.0) | `npm view`; `process.versions` at runtime |
| electron-builder | 26.18.0 (`latest`; 27.0.0-alpha.16 on `next`) | `npm view` |
| electron-updater | 6.8.11 | `npm view` |
| @tauri-apps/cli / api | 2.13.0 | `npm view` |
| @tauri-apps/plugin-updater | 2.14.1 (JS), crate 2.14.1 | `npm view`; plugin `Cargo.toml` on the `v2` branch |
| WebView2 runtime | 158.0.4370.61 (Evergreen) | `CoreWebView2Environment.BrowserVersionString` |

## Measured

### 1. Local Source Engine (`engine/`)

| Test | Electron (engine in the main process) | Tauri (engine as a Node sidecar) |
| --- | --- | --- |
| Engine imports and starts, unchanged (the `.ts` files run with Node's type stripping) | **Yes.** Dev and packaged, including when loaded from inside `app.asar`. | **Yes**, under plain Node 26.13.1. That is the runtime a sidecar `node.exe` would provide. |
| The real editor connects through its normal `#/source?engine=…&token=…` link and scans a project | **Yes.** Origin `craken://app`; static-site and React/Vite fixtures. | **Yes**, in the system WebView2 at origin `http://tauri.localhost`, with the engine started by `--editor http://tauri.localhost`. |
| Static-site preview (runs inside the engine process) | **Yes**, dev and packaged | Not run under WebView2. It doesn't depend on the shell. |
| Vite preview: the engine runs `spawn(process.execPath, [runner.ts, …])` with a minimal env | **Dev: works**, because `electron.exe <script>` runs the script. **Packaged: broken.** The packaged exe ignores the script argument and starts the app again. The preview stays at `starting` forever (observed for 10 s, then reproduced in isolation). **With `ELECTRON_RUN_AS_NODE=1` the same spawn works** (`CRAKEN_READY http://127.0.0.1:5800/`). | Not affected: `process.execPath` is a real `node.exe`. |

**Measured verdict:**

- **Electron:** the engine runs unchanged *except* for the Vite preview launcher. **Fixed on this branch** (see "What the engine would need"). Re-measured on 7 December 2026 with a rebuilt packaged app: the React/Vite preview now reaches `running` (`http://127.0.0.1:5800/`). Before the fix it stayed at `starting`.
- **Tauri:** the engine runs unchanged, but only by shipping a Node runtime as a sidecar. Tauri's own Rust backend can't host it.

### 2. Rendering of the three.js editor canvas

The probe (`probe/`) mounts the editor's real `mountScene()` from `src/runtime/scene3d.ts` in a fixed 640×480 state with motion off, at DPR 1. It then reads the pixels back.

| | Electron 45.6.1 (Chromium 156) | WebView2 158 (Tauri's engine on Windows) |
| --- | --- | --- |
| WebGL | WebGL 2.0 (OpenGL ES 3.0 Chromium) | same |
| Backend | ANGLE (NVIDIA GeForce G210, Direct3D11 vs_4_1 ps_4_1, D3D11) | same |
| MAX_TEXTURE_SIZE / extensions | 8192 / 27 | 8192 / 27 |
| Pixel hash (FNV-1a over RGBA) | `9ce8cd8` | `9ce8cd8` |
| PNG data URL | — | **byte-identical** to Electron's |
| Time to first readback | 1097 ms | 1143 ms |

The render is real, not a blank frame: 9,635 distinct colours. See `results/probe-render.png`.

The full editor also boots in WebView2 at `http://tauri.localhost`; its absolute `/assets/` paths resolve there. Electron can't load the build from `file://` because of those same absolute paths, so it serves it from a privileged `craken://app` scheme.

**Limits of this measurement:** one GPU, one OS, and the same ANGLE/D3D11 backend on both sides. It shows the two Chromium engines agree on Windows. It says nothing about macOS or Linux, where Tauri uses a different engine (see Verified).

### 3. Size and start time

| | Electron | Tauri |
| --- | --- | --- |
| Unpacked app | **393 MB**: app exe 240 MB, `locales/` 49 MB, `app.asar` 11.6 MB, rolldown native binding 24 MB unpacked | Not built |
| Compressed payload | **129.5 MB**: electron-builder's NSIS `.7z`. A plain `xz -6` of `win-unpacked` gives 125.0 MB, so the estimating method is calibrated. | **34.2 MB** (`xz -6`) for `web/` + engine + its node_modules + the `node.exe` sidecar (96 MB uncompressed). **The Tauri executable itself is not included**: it was never built. |
| Installer `.exe` | **Not produced**: Smart App Control blocked the build (see 4) | Not produced |
| Start, packaged, first ever launch | **18,462 ms** to editor rendered (main module ran at 17,926 ms) | Not measured |
| Start, packaged, the 6 launches after the first | **368–443 ms** to editor rendered (median 407). `app.ready` at 153–178 ms. | Not measured |
| Start, dev (`electron .`) | 1,362 ms | Not measured |

"Editor rendered" means the time from process spawn until React has mounted the home screen (`#root` has children).

### 4. Smart App Control (affects both shells)

- electron-builder built `win-unpacked` but **could not produce the NSIS installer**. Smart App Control blocked the freshly compiled, unsigned uninstaller stub when electron-builder ran it (`spawn UNKNOWN`; Code Integrity events 3033/3077/3118).
- The unsigned packaged Electron exe *was* allowed to run, after the 18 s first-launch delay above. Later launches were normal.
- **The Tauri CLI could not run at all.** Its prebuilt native module `@tauri-apps/cli-win32-x64-msvc/cli.win32-x64-msvc.node` was refused: "An Application Control policy has blocked this file". So `tauri signer generate`, `tauri dev` and `tauri build` were impossible on this machine, before Rust even comes into it.
- Electron's own installer helper (`@electron-internal/extract-zip`) and oxlint's native binding also fail to load here, for lack of `vcruntime140.dll`. Electron was installed from the official release zip instead; its SHA-256 matched the release's `SHASUMS256.txt`.

### 5. electron-updater against a local generic feed

The packaged v0.1.0 app ran against a local `latest.yml` offering 0.1.1. The artifact was a 129 MB stand-in: the real NSIS payload, because no installer exe could be built. Every event was recorded (`results/raw/e-upd-*.json`).

| Case | Events, in order | Error `code` |
| --- | --- | --- |
| Valid feed | `checking-for-update` → `update-available` (+107 ms) → 8× `download-progress` (`percent`, `transferred`, `total`) → `update-downloaded` (+7.6 s) | — |
| Feed unreachable | `checking-for-update` → `error` "net::ERR_CONNECTION_REFUSED" | **none** |
| Wrong `sha512` in `latest.yml` | … → `download-progress` to 100% → `error` "sha512 checksum mismatch" | **`ERR_CHECKSUM_MISMATCH`** |
| `publisherName` set, artifact unsigned | … → download completes → `error` "New version 0.1.1 is not signed by the application owner" | **`ERR_UPDATER_INVALID_SIGNATURE`** |
| `stagingPercentage: 0` | `checking-for-update` → `update-not-available`. The log shows a generated random per-install "staging user ID" (UUID) and a percentage derived from it. | — |
| Second run after a successful download | `update-downloaded` after 0.4 s, "already downloaded". The cached file is re-hashed. The `publisherName` check did **not** run on this cache-hit path. | — |

The installer's own run (`quitAndInstall`) was not exercised, because no installer could be built.

## Verified (source or docs, read in this session)

- **Tauri updater errors carry no code.** `plugins/updater/src/error.rs` (v2 branch, crate 2.14.1) serialises every error as `self.to_string()`. The JS `check()`, `download()` and `install()` therefore reject with plain strings. Signature failures come through `Minisign(#[from] minisign_verify::Error)`, as that crate's message text.
- **Tauri updater JS API** (`@tauri-apps/plugin-updater` 2.14.1, `index.d.ts`):
  - `check(options?)` resolves an `Update` or `null`.
  - `update.download(onEvent?, options?)`, where `onEvent` receives `Started{contentLength?}`, `Progress{chunkLength}` and `Finished`.
  - `update.install()`: "Windows: exits the app after launching the updater installer".
  - `update.close()`.
  - There is **no cancel or AbortSignal**, only a `timeout`. A total size is known only if the server sends `Content-Length`.
- The Tauri updater refuses a non-HTTPS endpoint unless `dangerousInsecureTransportProtocol` is set. It also has a `requireSignedVersion` option that binds the signature to the announced version. Source: `config.rs`, `error.rs`.
- electron-updater's signature error is thrown in `NsisUpdater.js` with `ERR_UPDATER_INVALID_SIGNATURE`, which matches the run above.

## Not verified

- **Every Tauri number:** installer size, cold start, the sidecar's Rust code (`tauri/src-tauri/src/main.rs`), the updater run and the minisign test-key flow. Smart App Control blocks the Tauri CLI, and there is no Rust/MSVC toolchain. Installing Build Tools needs administrator rights. The Tauri files here are written against the Tauri 2 docs and **have never been compiled**.
- Whether a locally built, unsigned Tauri app would pass Smart App Control the way the unsigned Electron exe did.
- Whether a Tauri app built with default settings needs the Visual C++ runtime, which this machine lacks. *Hypothesis:* it does, unless built with a static CRT.
- macOS and Linux rendering. *Known from the Tauri docs, not tested here:* Tauri uses WKWebView on macOS and WebKitGTK on Linux, while Electron ships Chromium everywhere.
- What causes the 18 s first launch. *Hypothesis:* a Smart App Control or Defender cloud reputation lookup for a new, unsigned binary.
- *From the Electron docs, not re-checked in this session:* a `RunAsNode` fuse controls whether `ELECTRON_RUN_AS_NODE` is honoured. Hardening guides recommend turning that fuse off.

## Mapping onto `UpdateProvider` and `UpdateManager`

The sketch provider is in `src/updates/desktop.ts`. Nothing imports it yet.

**Shared design.** `fetchRelease` reads Craken's own `release.json` with the existing parser, so `decide()` keeps owning channels, rollout, withdrawals and expiry. The platform updater is used only to download, verify and install. Before downloading, the provider checks that the platform updater offers the same version. That way two feeds can never disagree silently.

| Manager step | electron-updater 6.8.11 (measured) | @tauri-apps/plugin-updater 2.14.1 (API read, not run) |
| --- | --- | --- |
| `fetchRelease` → `checking`, then `available` or `up-to-date` | Craken `release.json`. Don't put `stagingPercentage` in `latest.yml`: its random-UUID cohort would fight `decide()`'s deterministic one. | Craken `release.json`. The updater has no rollout of its own. |
| `download` start (`downloading`) | `checkForUpdates()` (compare `updateInfo.version`), then `downloadUpdate(cancellationToken)` | `check()` (compare `update.version`), then `update.download(onEvent)` |
| progress | `download-progress.percent / 100` | Sum of `Progress.chunkLength` ÷ `Started.contentLength`. The fraction is unknown when that is absent. |
| cancel → back to `available` | `CancellationToken.cancel()` | **Not possible.** Hide the cancel button. |
| `verifying` → `staged` | Verification happens inside `downloadUpdate`, so `verifying` lasts no time | Same: verification happens inside `download` |
| failure `verification` | `code` is `ERR_CHECKSUM_MISMATCH` or `ERR_UPDATER_INVALID_SIGNATURE` | Only by matching the message text (minisign errors) |
| failure `download` / `check` | Any error with no code (network) | Every other rejection |
| `install` → `installing` | `quitAndInstall()`, after the manager's blocker check. The app quits. | `update.install()`. The app exits on Windows. |
| `startup` failure / launch record | Unchanged: the existing launch record compares the expected build | Unchanged |

## What the engine would need

- **Electron: done on this branch** (`engine/engine.ts`, tested in `tests/engine-preview-launcher.test.ts`):
  - `Engine` and `startEngineServer` accept a `launchRunner` option, so a hardened shell can inject `utilityProcess.fork()`. The `RunnerProcess` interface fits both a Node `ChildProcess` and an Electron `UtilityProcess`.
  - The default launcher still spawns `process.execPath`. Under Electron (`process.versions.electron`) it adds `ELECTRON_RUN_AS_NODE=1`. The child gets no token either way.
  - A preview that hasn't reported ready within 90 s is reported as `failed` and its process stopped, instead of staying at `starting` forever.

  *Opinion:* a shipped app should inject `utilityProcess.fork()`. The `ELECTRON_RUN_AS_NODE` default stops working once the `RunAsNode` fuse is turned off for hardening.
- **Both shells:** the engine's runtime dependencies are not declared in `package.json`. They arrive through Vite: `magic-string`, `parse5` and `rolldown`, whose native binding is 24 MB. A packaged app must declare and ship them.

## Opinion

These are judgements, not measurements.

- **Rendering is not a differentiator on Windows.** The pixels were identical. The consistency argument for Electron is cross-platform: one Chromium everywhere, against WebKit on macOS and Linux for Tauri. For a builder whose editor canvas must match what users publish, that matters more than on Windows.
- **Tauri's size advantage mostly disappears for Craken.** The engine needs a 96 MB `node.exe` sidecar, plus extra signing and notarisation surface for that second binary. Even so, the estimated installer is still smaller: about 35–45 MB, against about 130 MB.
- **electron-updater maps onto the manager more cleanly.** It has structured error codes, cancellation and a percentage. Tauri gives string errors, no cancel and an unknown total when `Content-Length` is missing.
- **Code signing is not optional on Windows in 2026, whichever shell is chosen.** Smart App Control blocked unsigned build tooling outright and delayed the unsigned app by 18 s. The release pipeline (Authenticode, plus SignPath or Azure Trusted Signing for an MIT project) belongs before any desktop beta.
- **On electron-builder 26.x, update integrity rests on HTTPS, `sha512` in `latest.yml` and Authenticode `publisherName` checks.** Signed manifests wait for v27 stable, as `docs/UPDATES.md` already says.

## Recommendation

**Choose Electron** (electron-builder 26.x + electron-updater 6.8.x) for the desktop shell, then:

1. Inject `utilityProcess.fork()` through the new `launchRunner` option (the launcher is now injectable; done on this branch).
2. Declare the engine's runtime dependencies.
3. Wire `src/updates/desktop.ts` to a preload bridge over `autoUpdater`, and keep `decide()` as the only rollout authority.
4. Set up Authenticode signing with `publisherName` before the first build leaves a developer machine. Plan the move to signed manifests when electron-builder 27 ships stable.

**What would change this recommendation:** a Tauri build on a machine with the toolchain, measuring:

- installer size including the sidecar;
- cold start;
- the real updater flow.

That build would settle Tauri's numbers. Only a large start-time gap in Tauri's favour, or a requirement to keep the installer under about 50 MB, should reopen the choice. The engine's Node dependency and the cross-platform rendering argument both favour Electron.
