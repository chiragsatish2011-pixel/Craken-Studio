import type { Page, Project } from '../model/types'
import { exportSite, loadExportAssets, pagePath } from './exportSite'

/**
 * Preview = the real exported site, opened in a new tab.
 * Every file becomes a Blob URL and references between files are rewritten,
 * including ES-module imports inside three.js (blob URLs cannot resolve
 * relative imports, so those are rewritten too).
 */
export async function openPreview(project: Project, page: Page): Promise<void> {
  const win = window.open('', '_blank')
  const assets = await loadExportAssets()
  const files = exportSite(project, assets)
  const urls = new Map<string, string>()
  const mime = (p: string) =>
    p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.html') ? 'text/html' : p.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream'

  // three.js internals first (dependency order), rewriting their relative imports
  const order = [
    'assets/three/three.core.js',
    'assets/three/three.module.js',
    'assets/three/addons/utils/BufferGeometryUtils.js',
    'assets/three/addons/loaders/GLTFLoader.js',
    'assets/three/addons/controls/OrbitControls.js',
    'assets/three/addons/environments/RoomEnvironment.js',
  ]
  for (const p of order) {
    let src = files.get(p)
    if (typeof src !== 'string') continue
    src = src.replace(/(['"])\.\/three\.core\.js\1/g, `"${urls.get('assets/three/three.core.js')}"`)
    src = src.replace(/(['"])\.\.\/utils\/BufferGeometryUtils\.js\1/g, `"${urls.get('assets/three/addons/utils/BufferGeometryUtils.js')}"`)
    urls.set(p, URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
  }
  for (const [p, data] of files) {
    if (urls.has(p) || p.endsWith('.html')) continue
    const blob = typeof data === 'string' ? new Blob([data], { type: mime(p) }) : new Blob([data as BlobPart])
    urls.set(p, URL.createObjectURL(blob))
  }

  let html = files.get(pagePath(page)) as string
  const prefix = '../'.repeat(pagePath(page).split('/').length - 1)
  const importMap = {
    imports: {
      three: urls.get('assets/three/three.module.js'),
      'three/addons/loaders/GLTFLoader.js': urls.get('assets/three/addons/loaders/GLTFLoader.js'),
      'three/addons/controls/OrbitControls.js': urls.get('assets/three/addons/controls/OrbitControls.js'),
      'three/addons/environments/RoomEnvironment.js': urls.get('assets/three/addons/environments/RoomEnvironment.js'),
    },
  }
  html = html.replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">${JSON.stringify(importMap)}</script>`)
  for (const [p, u] of urls) html = html.split(`"${prefix}${p}"`).join(`"${u}"`)
  // in-page links to other pages cannot resolve inside a blob preview
  html = html.replace('</body>', `<div style="position:fixed;left:12px;bottom:12px;z-index:2147483647;font:500 12px/1 system-ui;background:#111;color:#fff;padding:8px 10px;border-radius:6px;opacity:.85">Craken preview: ${escapeHTML(page.name)}</div></body>`)
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  if (win) win.location.href = url
  else window.open(url, '_blank')
}

const escapeHTML = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
