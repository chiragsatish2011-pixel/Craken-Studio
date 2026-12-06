# poc/desktop — throwaway shell proof of concept

Compares an Electron shell with a Tauri 2 shell around the unchanged Craken build. **Results and recommendation: [RESULTS.md](RESULTS.md).**

Nothing here is product code. Nothing in the main `package.json` changes. Each shell has its own `package.json` here.

## Layout

| Path | What it is |
| --- | --- |
| `probe/` | Deterministic render probe: the editor's real `mountScene()` (`src/runtime/scene3d.ts`) at a fixed state, read back as pixels. |
| `electron/` | Electron 45 + electron-builder 26.18 + electron-updater 6.8.11. `main.mjs` has four modes: `start`, `probe`, `engine`, `update`. |
| `tauri/` | Tauri 2 + plugin-updater 2.14.1, with the engine as a `node.exe` sidecar. **Written, never compiled** (see RESULTS.md). |
| `scripts/` | Launcher with timing (`run.mjs`), local update feed, feed generator, WebView2 probe host, spawn reproduction. |
| `results/` | `probe-render.png`, plus raw JSON reports in `results/raw/` (git-ignored). |

## Reproduce (Windows, from the repo root)

```powershell
npm ci; npm run build
npx vite build --config poc/desktop/probe/vite.config.mjs
cd poc/desktop/electron; npm install; node prepare.mjs
node ../scripts/run.mjs start e-dev-start node_modules/electron/dist/electron.exe .
node ../scripts/run.mjs probe e-dev-probe node_modules/electron/dist/electron.exe .
npx electron-builder --win nsis --publish never   # the NSIS step fails under Smart App Control; win-unpacked is still built
```

Updater test: generate a feed, serve it, then run the packaged app in `update` mode.

```powershell
node ../scripts/make-electron-feed.mjs feed/ok release/craken-desktop-poc-electron-0.1.0-x64.nsis.7z 0.1.1
node ../scripts/feed-server.mjs feed/ok 8765
node ../scripts/run.mjs update e-upd-ok "release/win-unpacked/Craken PoC Electron.exe"
```

WebView2 probe: extract the official `Microsoft.Web.WebView2` NuGet package to a folder, then run:

```powershell
powershell -File scripts/webview2-probe.ps1 -Sdk <pkg> -Web probe/dist -Out results/raw/wv2-probe.json
```

Tauri, on a machine with Rust, the MSVC build tools and no Smart App Control block:

```powershell
cd tauri; npm install; node prepare.mjs
npx tauri signer generate -w keys/updater.key   # test key; keys/ is git-ignored
# paste the public key into src-tauri/tauri.conf.json, then:
npx tauri build
```

## Keys

No real signing keys are used or stored. electron-builder 26.x has no update-manifest key: integrity comes from `sha512` in `latest.yml`, plus Authenticode when `publisherName` is set. `.gitignore` excludes `*.key`, `*.key.pub` and `keys/`.
