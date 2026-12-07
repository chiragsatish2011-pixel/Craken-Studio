import { slugify } from '../lib/id'
import type { Page, Project } from '../model/types'
import type { InteractionEntry } from '../runtime/interactions'
import type { RuntimeEntry } from '../runtime/runtime'
import { compileSiteCSS, googleFontsLinks, pageNodes, usedFonts } from './css'
import { esc, renderNodeHTML } from './html'

export type SiteFiles = Map<string, string | Uint8Array>

export interface ExportAssets {
  runtimeJS: string
  sceneJS: string
  threeFiles: Record<string, string>
  threeLicense: string
}

/** Load the compiled runtime bundle lazily — it is only needed at export time. */
export async function loadExportAssets(): Promise<ExportAssets> {
  return import('virtual:craken-export-assets')
}

export function pagePath(page: Page): string {
  return page.slug ? `${page.slug}/index.html` : 'index.html'
}

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'model/gltf-binary': 'glb',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
}

export function assetFileName(project: Project, id: string): string | null {
  const a = project.assets[id]
  if (!a) return null
  const base = slugify(a.name.replace(/\.[a-z0-9]+$/i, '')) || a.kind
  const ext = EXT[a.mime] ?? a.name.split('.').pop() ?? 'bin'
  return `assets/media/${base}-${id.slice(-6)}.${ext}`
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',')
  const meta = dataUrl.slice(0, comma)
  const body = dataUrl.slice(comma + 1)
  if (meta.endsWith(';base64')) {
    const bin = atob(body)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  }
  return new TextEncoder().encode(decodeURIComponent(body))
}

/** JSON inside <script> must not be able to close the tag. */
const scriptJSON = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c')

export function motionEntries(project: Project, page: Page): RuntimeEntry[] {
  return pageNodes(project, page)
    .filter((n) => n.animations.some((a) => a.enabled && a.tracks.length))
    .map((n) => ({ id: n.id, anims: n.animations.filter((a) => a.enabled && a.tracks.length) }))
}

export function interactionEntries(project: Project, page: Page): InteractionEntry[] {
  return pageNodes(project, page)
    .filter((n) => n.props.interactions?.length)
    .map((n) => ({ id: n.id, ix: n.props.interactions! }))
}

/** Does the page need the runtime script: keyframe motion or pointer interactions. */
export function pageHasMotion(project: Project, page: Page): boolean {
  return pageNodes(project, page).some((n) => n.animations.some((a) => a.enabled && a.tracks.length) || !!n.props.interactions?.length)
}

export function renderPageHTML(project: Project, page: Page, opts: { prefix: string; hasMotion: boolean; hasScene: boolean }): string {
  const { prefix } = opts
  const resolve = (src: string | undefined) => {
    if (!src) return ''
    if (src.startsWith('asset:')) {
      const f = assetFileName(project, src.slice(6))
      return f ? prefix + f : ''
    }
    return src
  }
  const body = renderNodeHTML(project, page.rootId, resolve, 1)
  const css = compileSiteCSS(project, page)
  const fonts = googleFontsLinks(usedFonts(project))
  const title = page.title || page.name
  const site = project.settings.siteName || project.name
  const fullTitle = page.slug ? `${title} — ${site}` : title
  const domain = project.settings.customDomain.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')
  const canonical = domain ? `https://${domain}/${page.slug ? page.slug + '/' : ''}` : ''
  const favicon = project.settings.favicon ? resolve(project.settings.favicon) : ''

  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(fullTitle)}</title>`,
    page.description && `<meta name="description" content="${esc(page.description)}">`,
    `<meta property="og:title" content="${esc(fullTitle)}">`,
    page.description && `<meta property="og:description" content="${esc(page.description)}">`,
    '<meta property="og:type" content="website">',
    canonical && `<link rel="canonical" href="${esc(canonical)}">`,
    favicon && `<link rel="icon" href="${esc(favicon)}">`,
    '<meta name="generator" content="Craken Studio">',
    fonts.length && '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    ...fonts.map((f) => `<link rel="stylesheet" href="${esc(f)}">`),
    opts.hasMotion && `<script>document.documentElement.classList.add('ck-js');setTimeout(function(){document.documentElement.classList.add('ck-ready')},2500)</script>`,
    `<style>\n${css}\n</style>`,
    opts.hasScene &&
      `<script type="importmap">${scriptJSON({ imports: { three: `${prefix}assets/three/three.module.js`, 'three/addons/': `${prefix}assets/three/addons/` } })}</script>`,
  ]
    .filter(Boolean)
    .join('\n  ')

  const tail = [
    opts.hasMotion && `<script type="application/json" id="ck-motion">${scriptJSON(motionEntries(project, page))}</script>`,
    opts.hasMotion && `<script type="application/json" id="ck-ix">${scriptJSON(interactionEntries(project, page))}</script>`,
    opts.hasMotion && `<script src="${prefix}assets/craken.js" defer></script>`,
    opts.hasScene && `<script type="module" src="${prefix}assets/craken-scene.js"></script>`,
  ]
    .filter(Boolean)
    .join('\n')

  return `<!doctype html>\n<html lang="${esc(project.settings.lang || 'en')}">\n<head>\n  ${head}\n</head>\n<body>\n${body}\n${tail}\n</body>\n</html>\n`
}

/** Collect asset ids referenced by nodes, settings and scenes. */
export function referencedAssets(project: Project): Set<string> {
  const ids = new Set<string>()
  const add = (src?: string | null) => {
    if (src && src.startsWith('asset:')) ids.add(src.slice(6))
  }
  for (const n of Object.values(project.nodes)) {
    add(n.props.src)
    if (n.props.scene?.source === 'model' && n.props.scene.modelAssetId) ids.add(n.props.scene.modelAssetId)
  }
  add(project.settings.favicon)
  return ids
}

export function exportSite(project: Project, assets: ExportAssets): SiteFiles {
  const files: SiteFiles = new Map()
  let anyMotion = false
  let anyScene = false

  for (const page of project.pages) {
    const nodes = pageNodes(project, page)
    const hasMotion = pageHasMotion(project, page)
    const hasScene = nodes.some((n) => n.type === 'scene3d')
    anyMotion ||= hasMotion
    anyScene ||= hasScene
    const path = pagePath(page)
    const prefix = '../'.repeat(path.split('/').length - 1)
    files.set(path, renderPageHTML(project, page, { prefix, hasMotion, hasScene }))
  }

  // 404 falls back to the home page design
  const home = project.pages.find((p) => !p.slug) ?? project.pages[0]
  if (home) {
    const nodes = pageNodes(project, home)
    files.set(
      '404.html',
      renderPageHTML(project, home, {
        prefix: '/',
        hasMotion: pageHasMotion(project, home),
        hasScene: nodes.some((n) => n.type === 'scene3d'),
      }),
    )
  }

  for (const id of referencedAssets(project)) {
    const a = project.assets[id]
    const f = assetFileName(project, id)
    if (a && f) files.set(f, dataUrlToBytes(a.data))
  }

  const notices: string[] = ['This site was made with Craken Studio (MIT). https://github.com/chiragsatish2011-pixel/Craken-Studio']
  if (anyMotion) {
    files.set('assets/craken.js', assets.runtimeJS)
    notices.push('Craken motion runtime — MIT License, Craken Studio contributors.')
  }
  if (anyScene) {
    files.set('assets/craken-scene.js', assets.sceneJS)
    for (const [p, src] of Object.entries(assets.threeFiles)) files.set(`assets/three/${p}`, src)
    notices.push(`three.js — MIT License\n\n${assets.threeLicense}`)
  }
  files.set('THIRD_PARTY_NOTICES.txt', notices.join('\n\n---\n\n') + '\n')
  files.set('robots.txt', 'User-agent: *\nAllow: /\n')

  const domain = project.settings.customDomain.trim().replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (domain) {
    const urls = project.pages.map((p) => `  <url><loc>https://${esc(domain)}/${p.slug ? p.slug + '/' : ''}</loc></url>`).join('\n')
    files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`)
    files.set('CNAME', domain + '\n')
  }
  return files
}

export async function zipSite(files: SiteFiles): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const [p, data] of files) zip.file(p, data)
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
}

export function toBase64(data: string | Uint8Array): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  let bin = ''
  const CH = 0x8000
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode(...bytes.subarray(i, i + CH))
  return btoa(bin)
}
