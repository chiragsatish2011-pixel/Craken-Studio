/**
 * Craken desktop PoC, Electron shell. Throwaway measurement harness, not a product.
 *
 * POC_MODE selects what to measure; every mode writes one JSON report to POC_REPORT:
 *   start  — open the editor, report timings, quit (cold start).
 *   probe  — render the deterministic three.js probe, report pixels + WebGL backend.
 *   engine — host the Local Source Engine in this main process, unchanged, and connect the editor to it.
 *   update — run electron-updater against a local generic feed and record every event.
 */
import { app, BrowserWindow, net, protocol } from 'electron'
import electronUpdater from 'electron-updater'
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const spawnedAt = Number(process.env.POC_SPAWNED_AT || 0)
const mode = process.env.POC_MODE || 'start'
const reportPath = process.env.POC_REPORT || join(app.getPath('temp'), `craken-poc-${mode}.json`)
const here = dirname(fileURLToPath(import.meta.url))
const appDir = join(here, 'app')
const report = { shell: 'electron', mode, versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node }, appVersion: app.getVersion(), packaged: app.isPackaged, marks: {}, events: [] }
const mark = (name) => (report.marks[name] = spawnedAt ? Date.now() - spawnedAt : Math.round(performance.now()))
const finish = (extra = {}) => {
  Object.assign(report, extra)
  writeFileSync(reportPath, JSON.stringify(report, null, 2))
  if (process.env.POC_KEEP_OPEN !== '1') app.exit(0)
}
mark('mainModuleEvaluated')

// craken://app/... serves the unchanged Vite build. It uses absolute /assets/ paths, so file:// cannot load it.
protocol.registerSchemesAsPrivileged([{ scheme: 'craken', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])
const ORIGIN = 'craken://app'

function serveApp() {
  protocol.handle('craken', (req) => {
    const { pathname } = new URL(req.url)
    const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname)
    const file = join(appDir, 'web', rel)
    if (!file.startsWith(join(appDir, 'web'))) return new Response('forbidden', { status: 403 })
    return net.fetch(pathToFileURL(file).href)
  })
}

function window(width = 1280, height = 800) {
  return new BrowserWindow({ width, height, useContentSize: true, show: true, backgroundColor: '#0e0f12', webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } })
}

async function startMode() {
  const win = window()
  win.once('ready-to-show', () => mark('readyToShow'))
  win.webContents.once('did-finish-load', () => mark('didFinishLoad'))
  await win.loadURL(`${ORIGIN}/index.html`)
  // "Editor usable": React has rendered the home screen.
  await win.webContents.executeJavaScript(`new Promise(r => { const t = () => document.querySelector('#root')?.childElementCount ? r() : requestAnimationFrame(t); t() })`)
  mark('editorRendered')
  finish()
}

async function probeMode() {
  const win = window(640, 480)
  await win.loadURL(`${ORIGIN}/probe/index.html`)
  const probe = await win.webContents.executeJavaScript(`new Promise(r => window.__probe ? r(window.__probe) : addEventListener('probe-done', () => r(window.__probe)))`)
  finish({ probe })
}

async function engineMode() {
  const root = process.env.POC_ENGINE_ROOT || join(appDir, 'fixtures', 'static-site')
  const result = { root }
  try {
    // The engine is TypeScript run directly by Node's type stripping. Import it as-is.
    const { startEngineServer } = await import(pathToFileURL(join(appDir, 'engine', 'server.ts')).href)
    const s = await startEngineServer({ root, port: 0, editorOrigins: [ORIGIN] })
    result.engineStarted = true
    const base = `http://127.0.0.1:${s.port}`
    const info = await (await fetch(`${base}/api/info`, { headers: { authorization: `Bearer ${s.token}` } })).json()
    result.info = { version: info.version ?? info.engineVersion, keys: Object.keys(info) }
    // Connect the real editor UI to the engine through its normal link.
    const win = window()
    await win.loadURL(`${ORIGIN}/index.html#/source?engine=${encodeURIComponent(base)}&token=${encodeURIComponent(s.token)}`)
    result.editorSaw = await win.webContents.executeJavaScript(`new Promise(r => { const t0 = Date.now(); const t = () => { const txt = document.body.innerText; if (/index\\.html|about\\.html|Static|static/.test(txt) || Date.now() - t0 > 15000) r(txt.slice(0, 600)); else setTimeout(t, 100) }; t() })`)
    // Exercise the preview: static sites run in-process; Vite projects spawn process.execPath + runner.ts.
    try {
      result.preview = await s.engine.startPreview()
    } catch (e) {
      result.preview = { error: String(e?.message ?? e) }
    }
    await new Promise((r) => setTimeout(r, Number(process.env.POC_PREVIEW_WAIT || 4000)))
    result.previewAfterWait = s.engine.info().preview
    result.logs = []
    s.engine.on((e) => e.type === 'log' && result.logs.push(e.line))
    await s.close()
  } catch (e) {
    result.error = String(e?.stack ?? e)
  }
  finish({ engine: result })
}

async function updateMode() {
  const { autoUpdater } = electronUpdater
  const log = (event, data) => report.events.push({ t: Date.now(), event, data })
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = { info: (m) => log('log:info', String(m)), warn: (m) => log('log:warn', String(m)), error: (m) => log('log:error', String(m)), debug: () => {} }
  if (!app.isPackaged) autoUpdater.forceDevUpdateConfig = true
  for (const ev of ['checking-for-update', 'update-not-available', 'update-cancelled']) autoUpdater.on(ev, (d) => log(ev, d && { version: d.version }))
  autoUpdater.on('update-available', (i) => log('update-available', { version: i.version, files: i.files, releaseDate: i.releaseDate, stagingPercentage: i.stagingPercentage }))
  autoUpdater.on('download-progress', (p) => log('download-progress', { percent: p.percent, transferred: p.transferred, total: p.total }))
  autoUpdater.on('update-downloaded', (i) => log('update-downloaded', { version: i.version, downloadedFile: i.downloadedFile }))
  autoUpdater.on('error', (e) => log('error', { message: e.message, code: e.code }))
  try {
    const r = await autoUpdater.checkForUpdates()
    if (r?.isUpdateAvailable) {
      await autoUpdater.downloadUpdate()
      if (process.env.POC_INSTALL === '1') {
        writeFileSync(reportPath, JSON.stringify(report, null, 2))
        log('quitAndInstall', null)
        writeFileSync(reportPath, JSON.stringify(report, null, 2))
        return autoUpdater.quitAndInstall(true, true)
      }
    }
  } catch (e) {
    log('rejected', { message: e.message, code: e.code })
  }
  finish()
}

app.whenReady().then(() => {
  mark('appReady')
  serveApp()
  return { start: startMode, probe: probeMode, engine: engineMode, update: updateMode }[mode]()
}).catch((e) => finish({ fatal: String(e?.stack ?? e) }))
