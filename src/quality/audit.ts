import { pageNodes } from '../export/css'
import { safeHref } from '../export/html'
import { resolveStyle } from '../model/factory'
import type { Breakpoint, CrakenNode, Page, Project } from '../model/types'

/**
 * Quality Studio: checks a project the way a careful reviewer would before it
 * ships, against WCAG 2.2 (contrast, names, language, headings), basic search
 * hygiene and page weight.
 *
 * It is a pure function of the project: no DOM, no network, nothing leaves the
 * machine. Every issue says what is wrong, why it matters and, where there is
 * one unambiguous answer, carries a fix as plain data so applying it is one
 * undoable step.
 *
 * It only reports what it can measure. Text on gradients or photos, focus order
 * and real Core Web Vitals need the rendered page, so they are not guessed here.
 */

export type Severity = 'blocker' | 'warning' | 'tip'
export type Category = 'Accessibility' | 'Search' | 'Links' | 'Performance'

export const CATEGORIES: Category[] = ['Accessibility', 'Search', 'Links', 'Performance']

export type Fix =
  | { kind: 'set-lang' }
  | { kind: 'site-name' }
  | { kind: 'page-title'; pageId: string }
  | { kind: 'mute-video'; nodeId: string }
  | { kind: 'text-colour'; nodeId: string; color: string; bp: Breakpoint }

export interface Issue {
  /** stable across runs: rule plus subject, so the list does not jump while you fix things */
  id: string
  rule: string
  severity: Severity
  category: Category
  title: string
  detail: string
  pageId?: string
  nodeId?: string
  fix?: Fix
  fixLabel?: string
}

export interface AuditReport {
  issues: Issue[]
  /** 0–100 per category; 100 means nothing found */
  scores: Record<Category, number>
  score: number
  counts: Record<Severity, number>
}

const KB = 1024
const MB = 1024 * KB

export function auditProject(project: Project): AuditReport {
  const issues: Issue[] = []
  const add = (i: Issue) => issues.push(i)
  const s = project.settings

  // ------------------------------------------------------------ site
  if (!s.lang?.trim())
    add({ id: 'lang', rule: 'lang', severity: 'warning', category: 'Accessibility', title: 'Site language is not set', detail: 'Screen readers pick a voice and pronunciation from it (WCAG 3.1.1).', fix: { kind: 'set-lang' }, fixLabel: 'Set to English' })
  if (!s.siteName?.trim())
    add({ id: 'site-name', rule: 'site-name', severity: 'tip', category: 'Search', title: 'No site name', detail: 'It ends every page title in search results and browser tabs.', fix: { kind: 'site-name' }, fixLabel: `Use “${project.name}”` })
  if (!s.favicon)
    add({ id: 'favicon', rule: 'favicon', severity: 'tip', category: 'Search', title: 'No favicon', detail: 'Tabs, bookmarks and some search results show a blank icon. Add one in Page settings.' })
  if ((s.fonts?.length ?? 0) > 3)
    add({ id: 'fonts', rule: 'fonts', severity: 'tip', category: 'Performance', title: `${s.fonts.length} font families load on every page`, detail: 'Each family is another download before text settles. Two or three is usually plenty.' })

  // ------------------------------------------------------------ pages
  const titles = new Map<string, Page[]>()
  const slugs = new Map<string, Page[]>()
  for (const p of project.pages) {
    const t = p.title.trim().toLowerCase()
    if (t) titles.set(t, [...(titles.get(t) ?? []), p])
    slugs.set(p.slug, [...(slugs.get(p.slug) ?? []), p])
  }
  for (const [slug, ps] of slugs)
    if (ps.length > 1)
      add({ id: `dup-slug:${slug}`, rule: 'dup-slug', severity: 'blocker', category: 'Links', title: `${ps.length} pages share the address /${slug}`, detail: `Only one can be published there: ${ps.map((p) => p.name).join(', ')}.`, pageId: ps[1].id })
  for (const [, ps] of titles)
    if (ps.length > 1)
      add({ id: `dup-title:${ps.map((p) => p.id).join()}`, rule: 'dup-title', severity: 'warning', category: 'Search', title: 'Pages share a title', detail: `${ps.map((p) => p.name).join(', ')} look identical in search results and tabs.`, pageId: ps[1].id })

  const pageSlugs = new Set(project.pages.map((p) => p.slug))
  for (const page of project.pages) auditPage(project, page, pageSlugs, add)

  return summarise(issues)
}

function auditPage(project: Project, page: Page, pageSlugs: Set<string>, add: (i: Issue) => void) {
  const pid = page.id
  const on = (i: Omit<Issue, 'pageId'>) => add({ ...i, pageId: pid })
  const where = project.pages.length > 1 ? ` on ${page.name}` : ''

  const title = page.title.trim()
  if (!title)
    on({ id: `title:${pid}`, rule: 'title', severity: 'warning', category: 'Search', title: `Page has no title${where}`, detail: 'The title is the headline of the search result and the name of the tab.', fix: { kind: 'page-title', pageId: pid }, fixLabel: `Use “${page.name}”` })
  else if (title.length > 60)
    on({ id: `title-long:${pid}`, rule: 'title-long', severity: 'tip', category: 'Search', title: `Title is ${title.length} characters${where}`, detail: 'Search results cut titles at around 60 characters.' })
  const desc = page.description.trim()
  if (!desc)
    on({ id: `desc:${pid}`, rule: 'desc', severity: 'warning', category: 'Search', title: `No description${where}`, detail: 'Without one, search engines quote whatever text they find first. Write one sentence in Page settings.' })
  else if (desc.length < 50 || desc.length > 160)
    on({ id: `desc-len:${pid}`, rule: 'desc-len', severity: 'tip', category: 'Search', title: `Description is ${desc.length} characters${where}`, detail: 'Between 50 and 160 reads well in search results without being cut.' })

  const nodes = pageNodes(project, page)
  const headings: { level: number; node: CrakenNode }[] = []
  const usedAssets = new Set<string>()
  let scenes = 0

  for (const n of nodes) {
    const name = n.name || n.type
    const tag = n.props.tag ?? ''
    if (/^h[1-6]$/.test(tag) && (n.type === 'text' || n.type === 'frame')) headings.push({ level: +tag[1], node: n })
    const src = n.props.src
    if (src?.startsWith('asset:')) usedAssets.add(src.slice(6))

    switch (n.type) {
      case 'image':
        if (src && !n.props.alt?.trim())
          on({ id: `alt:${n.id}`, rule: 'alt', severity: 'blocker', category: 'Accessibility', title: `Image “${name}” has no description`, detail: 'Screen readers skip it or read the file name (WCAG 1.1.1). Describe what it shows in the Content section.', nodeId: n.id })
        break
      case 'scene3d':
        scenes++
        if (n.props.scene?.source === 'model' && n.props.scene.modelAssetId) usedAssets.add(n.props.scene.modelAssetId)
        if (!n.props.ariaLabel?.trim())
          on({ id: `scene-label:${n.id}`, rule: 'scene-label', severity: 'warning', category: 'Accessibility', title: `3D scene “${name}” has no description`, detail: 'A canvas is invisible to screen readers without one (WCAG 1.1.1).', nodeId: n.id })
        break
      case 'video':
        if (n.props.autoplay && !n.props.muted)
          on({ id: `autoplay:${n.id}`, rule: 'autoplay', severity: 'blocker', category: 'Accessibility', title: `Video “${name}” autoplays with sound`, detail: 'Browsers refuse to start it, and sound that plays by itself fails WCAG 1.4.2.', nodeId: n.id, fix: { kind: 'mute-video', nodeId: n.id }, fixLabel: 'Mute it' })
        break
      case 'button': {
        const text = (n.props.text ?? '').trim()
        if (!text && !n.props.ariaLabel?.trim())
          on({ id: `name:${n.id}`, rule: 'name', severity: 'blocker', category: 'Accessibility', title: `Button “${name}” has no name`, detail: 'Screen readers announce just “link”. Give it words or a label (WCAG 4.1.2).', nodeId: n.id })
        const href = (n.props.href ?? '').trim()
        if (!href)
          on({ id: `nowhere:${n.id}`, rule: 'nowhere', severity: 'tip', category: 'Links', title: `“${text || name}” goes nowhere`, detail: 'It looks clickable. Link it to a page, a section or another site.', nodeId: n.id })
        else if (href !== '#' && safeHref(href) === '#') // the exporter rewrites javascript:, data: and friends to '#'
          on({ id: `unsafe:${n.id}`, rule: 'unsafe', severity: 'blocker', category: 'Links', title: `“${text || name}” has a link that will be removed`, detail: `“${href.slice(0, 40)}” is not a web address, so the published site drops it.`, nodeId: n.id })
        else if (href === '#')
          on({ id: `placeholder:${n.id}`, rule: 'placeholder', severity: 'warning', category: 'Links', title: `“${text || name}” links to “#”`, detail: 'A placeholder: clicking it jumps to the top of the page.', nodeId: n.id })
        else if (href.startsWith('/') && !href.startsWith('//')) {
          const slug = href.replace(/^\/+|\/+$/g, '').split(/[?#]/)[0]
          if (!pageSlugs.has(slug))
            on({ id: `dead:${n.id}`, rule: 'dead', severity: 'warning', category: 'Links', title: `“${text || name}” points to a page that does not exist`, detail: `No page has the address ${href}.`, nodeId: n.id })
        }
        break
      }
    }

    if (n.type === 'text' || n.type === 'button') contrastIssues(project, n, on)
    if ((n.type === 'text' || n.type === 'button') && resolveStyle(n, 'mobile').fontSize < 12 && (n.props.text ?? '').trim())
      on({ id: `tiny:${n.id}`, rule: 'tiny', severity: 'tip', category: 'Accessibility', title: `“${short(n.props.text)}” is under 12px on phones`, detail: 'Small type is hard to read on a phone. Raise it in the mobile breakpoint.', nodeId: n.id })
  }

  // headings: one h1, and no skipped levels
  const h1 = headings.filter((h) => h.level === 1)
  if (!h1.length)
    on({ id: `h1:${pid}`, rule: 'h1', severity: 'warning', category: 'Accessibility', title: `No main heading${where}`, detail: 'Give the page one H1 (Content → HTML tag). Screen readers and search engines use it as the page’s name.' })
  else if (h1.length > 1)
    on({ id: `h1s:${pid}`, rule: 'h1s', severity: 'tip', category: 'Accessibility', title: `${h1.length} main headings${where}`, detail: 'Keep one H1 and make the rest H2.', nodeId: h1[1].node.id })
  for (let i = 1; i < headings.length; i++) {
    const a = headings[i - 1].level
    const b = headings[i].level
    if (b > a + 1)
      on({ id: `skip:${headings[i].node.id}`, rule: 'skip', severity: 'tip', category: 'Accessibility', title: `Heading jumps from H${a} to H${b}`, detail: `“${short(headings[i].node.props.text)}” skips a level, which breaks the outline screen-reader users navigate by.`, nodeId: headings[i].node.id })
  }

  // weight
  if (scenes > 2)
    on({ id: `scenes:${pid}`, rule: 'scenes', severity: 'warning', category: 'Performance', title: `${scenes} 3D scenes${where}`, detail: 'Each one runs its own renderer. More than two strains phones and laptops on battery.' })
  let total = 0
  for (const id of usedAssets) {
    const a = project.assets[id]
    if (!a) continue
    total += a.size
    const limit = a.kind === 'image' ? 500 * KB : a.kind === 'video' ? 8 * MB : a.kind === 'model' ? 10 * MB : Infinity
    if (a.size > limit)
      on({
        id: `heavy:${pid}:${id}`,
        rule: 'heavy',
        severity: a.kind === 'image' && a.size > 2 * MB ? 'blocker' : 'warning',
        category: 'Performance',
        title: `${a.name} is ${fmtBytes(a.size)}`,
        detail:
          a.kind === 'image'
            ? `Images over ${fmtBytes(limit)} slow the first paint (LCP). Export it at the size it is shown, as WebP or AVIF.`
            : a.kind === 'video'
              ? 'Long or high-bitrate video delays everything else. Trim it or lower the bitrate.'
              : 'Large models take seconds to appear. Compress meshes and textures (for example with Draco or KTX2).',
      })
  }
  if (total > 3 * MB)
    on({ id: `weight:${pid}`, rule: 'weight', severity: 'warning', category: 'Performance', title: `${fmtBytes(total)} of media${where}`, detail: 'The median home page is about 2 MB in total. Visitors on mobile data feel every extra megabyte.' })
}

// ------------------------------------------------------------ contrast

function contrastIssues(project: Project, n: CrakenNode, on: (i: Omit<Issue, 'pageId'>) => void) {
  if (!(n.props.text ?? '').trim()) return
  if (n.props.effect && ['shine', 'gradient-text', 'outline'].includes(n.props.effect.kind)) return // painted, not a flat colour
  for (const bp of ['desktop', 'mobile'] as Breakpoint[]) {
    const st = resolveStyle(n, bp)
    if (st.hidden) continue
    const fg = parseColor(st.color)
    const bg = backgroundBehind(project, n, bp)
    if (!fg || !bg) return
    const ink = blend(fg, bg)
    const ratio = contrast(ink, bg)
    const large = st.fontSize >= 24 || (st.fontSize >= 18.66 && st.fontWeight >= 700)
    const need = large ? 3 : 4.5
    if (ratio >= need) continue
    const lightBg = luminance(bg) > 0.4
    const color = lightBg ? '#111111' : '#ffffff'
    on({
      id: `contrast:${n.id}`,
      rule: 'contrast',
      severity: ratio < 3 ? 'blocker' : 'warning',
      category: 'Accessibility',
      title: `“${short(n.props.text)}” is hard to read`,
      detail: `Contrast is ${ratio.toFixed(2)}:1; ${large ? 'large' : 'body'} text needs ${need}:1 (WCAG 1.4.3).${bp === 'mobile' ? ' Seen on phones.' : ''}`,
      nodeId: n.id,
      fix: { kind: 'text-colour', nodeId: n.id, color, bp },
      fixLabel: `Use ${lightBg ? 'near-black' : 'white'}`,
    })
    return
  }
}

/** The first solid fill behind a node, walking up through its parents. Gradients and images return null: unknown. */
function backgroundBehind(project: Project, n: CrakenNode, bp: Breakpoint): RGBA | null {
  if (n.type === 'button') {
    const own = parseColor(resolveStyle(n, bp).fill)
    if (own && own[3] > 0.99) return own
    if (own === null && !isClear(resolveStyle(n, bp).fill)) return null
  }
  let id = n.parent
  while (id) {
    const p = project.nodes[id]
    if (!p) break
    const fill = resolveStyle(p, bp).fill
    if (p.type === 'image' || p.type === 'video' || p.type === 'scene3d') return null
    if (!isClear(fill)) {
      const c = parseColor(fill)
      if (!c) return null // gradient or image: cannot measure honestly
      if (c[3] > 0.99) return c
    }
    id = p.parent
  }
  return parseColor(project.settings.background) ?? [255, 255, 255, 1]
}

const isClear = (f: string | undefined) => !f || f === 'transparent' || f === 'none' || /^rgba?\([^)]*,\s*0\)$/.test(f.replace(/\s+/g, ' '))

type RGBA = [number, number, number, number]

export function parseColor(c: string | undefined): RGBA | null {
  if (!c) return null
  const v = c.trim().toLowerCase()
  if (v === 'white') return [255, 255, 255, 1]
  if (v === 'black') return [0, 0, 0, 1]
  let m = v.match(/^#([0-9a-f]{3,8})$/)
  if (m) {
    let h = m[1]
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('')
    if (h.length !== 6 && h.length !== 8) return null
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), a]
  }
  m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/)
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    return [+m[1], +m[2], +m[3], a]
  }
  return null
}

function blend(fg: RGBA, bg: RGBA): RGBA {
  const a = fg[3]
  return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1]
}

export function luminance(c: RGBA | [number, number, number]): number {
  const ch = (v: number) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2])
}

export function contrast(a: RGBA, b: RGBA): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

// ------------------------------------------------------------ fixes

/** Apply a fix to a draft project (call inside a store commit). */
export function applyFix(d: Project, fix: Fix) {
  switch (fix.kind) {
    case 'set-lang':
      d.settings.lang = 'en'
      break
    case 'site-name':
      d.settings.siteName = d.name
      break
    case 'page-title': {
      const p = d.pages.find((x) => x.id === fix.pageId)
      if (p) p.title = p.name
      break
    }
    case 'mute-video': {
      const n = d.nodes[fix.nodeId]
      if (n) n.props.muted = true
      break
    }
    case 'text-colour': {
      const n = d.nodes[fix.nodeId]
      if (!n) break
      // write where the problem is: the base style for desktop, an override for phones
      if (fix.bp === 'desktop') n.style.color = fix.color
      else n.overrides[fix.bp] = { ...n.overrides[fix.bp], color: fix.color }
      break
    }
  }
}

// ------------------------------------------------------------ scoring

const WEIGHT: Record<Severity, number> = { blocker: 18, warning: 6, tip: 1.5 }

function summarise(issues: Issue[]): AuditReport {
  const order: Record<Severity, number> = { blocker: 0, warning: 1, tip: 2 }
  issues.sort((a, b) => order[a.severity] - order[b.severity])
  const scores = Object.fromEntries(CATEGORIES.map((c) => [c, 100])) as Record<Category, number>
  const counts: Record<Severity, number> = { blocker: 0, warning: 0, tip: 0 }
  for (const i of issues) {
    scores[i.category] = Math.max(0, scores[i.category] - WEIGHT[i.severity])
    counts[i.severity]++
  }
  for (const c of CATEGORIES) scores[c] = Math.round(scores[c])
  const score = Math.round(CATEGORIES.reduce((s, c) => s + scores[c], 0) / CATEGORIES.length)
  return { issues, scores, score, counts }
}

function short(t: string | undefined, n = 28) {
  const s = (t ?? '').trim().replace(/\s+/g, ' ')
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}

export function fmtBytes(b: number) {
  return b >= MB ? `${(b / MB).toFixed(1)} MB` : `${Math.round(b / KB)} KB`
}
