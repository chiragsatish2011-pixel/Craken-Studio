import { resolveStyle } from '../model/factory'
import { isVectorNode } from '../model/shapes'
import { EFFECT_KEYFRAMES, effectCSS, usesEffectKeyframes } from '../model/effects'
import { fontHref, SYSTEM } from '../lib/fonts'
import { BREAKPOINTS, type Breakpoint, type CrakenNode, type Page, type Project, type Style } from '../model/types'

/**
 * Style compiler shared by the editor canvas and the site exporter.
 *
 *  - Free-layout children are absolutely positioned. Horizontal geometry is
 *    emitted as a percentage of the parent's design width so compositions
 *    scale within a breakpoint range; vertical geometry stays in px.
 *  - Full-width free frames (sections) get an inner content box capped at
 *    the desktop design width, so very wide screens grow gutters, not gaps.
 *  - Stack frames compile to flexbox.
 */

export type Decls = Record<string, string>

const px = (n: number) => `${round(n)}px`
const pct = (n: number) => `${round(n, 4)}%`
function round(n: number, d = 2) {
  const m = 10 ** d
  return Math.round(n * m) / m
}

export const fontStack = (f: string) => `"${f.replace(/"/g, '')}", ui-sans-serif, system-ui, sans-serif`

export function isRootNode(project: Project, id: string) {
  return project.pages.some((p) => p.rootId === id)
}

/** Whether a frame wraps its children in a capped `.ck-inner` content box. */
export function hasInner(project: Project, node: CrakenNode, bp: Breakpoint) {
  if (node.type !== 'frame' || isRootNode(project, node.id)) return false
  const s = resolveStyle(node, bp)
  return s.layout === 'free' && s.wMode === 'fill'
}

/** Width (px at the design breakpoint) that a node's children are positioned against. */
export function contentWidth(project: Project, node: CrakenNode, bp: Breakpoint): number {
  if (isRootNode(project, node.id)) return BREAKPOINTS[bp].width
  const s = resolveStyle(node, bp)
  if (s.wMode === 'fill' && node.parent) {
    const parent = project.nodes[node.parent]
    const ps = resolveStyle(parent, bp)
    const base = contentWidth(project, parent, bp) - (ps.layout === 'stack' ? ps.padding * 2 : 0)
    return Math.min(base, hasInner(project, node, bp) ? BREAKPOINTS.desktop.width : base)
  }
  return s.w - (s.layout === 'stack' ? s.padding * 2 : 0)
}

const ALIGN: Record<Style['align'], string> = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' }
const JUSTIFY: Record<Style['justify'], string> = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' }

export function nodeDecls(project: Project, node: CrakenNode, bp: Breakpoint): Decls {
  const s = resolveStyle(node, bp)
  const d: Decls = {}
  const root = isRootNode(project, node.id)
  const parent = node.parent ? project.nodes[node.parent] : null
  const ps = parent ? resolveStyle(parent, bp) : null
  const inStack = !!ps && ps.layout === 'stack'

  if (s.hidden) {
    d.display = 'none'
    return d
  }

  // ---- geometry
  if (root) {
    d.position = 'relative'
    d.width = '100%'
    d['min-height'] = s.layout === 'stack' ? '100vh' : px(s.h)
    if (s.layout !== 'stack') d.height = px(s.h)
  } else if (inStack) {
    d.position = 'relative'
    d['flex-shrink'] = '0'
    const row = ps!.direction === 'row'
    // main axis
    const main = row ? s.wMode : s.hMode
    const cross = row ? s.hMode : s.wMode
    const mainProp = row ? 'width' : 'height'
    const crossProp = row ? 'height' : 'width'
    const mainVal = row ? s.w : s.h
    const crossVal = row ? s.h : s.w
    if (main === 'fill') d.flex = '1 1 0'
    else if (main === 'fixed') d[mainProp] = px(mainVal)
    else d[mainProp] = 'auto'
    if (cross === 'fill') {
      d['align-self'] = 'stretch'
      if (crossProp === 'width') d.width = 'auto'
    } else if (cross === 'fixed') d[crossProp] = px(crossVal)
    else d[crossProp] = 'auto'
    if (!row && s.wMode === 'fixed') d['max-width'] = '100%'
  } else {
    const refW = parent ? contentWidth(project, parent, bp) : BREAKPOINTS[bp].width
    d.position = 'absolute'
    d.top = px(s.y)
    if (s.wMode === 'fill') {
      d.left = '0'
      d.width = '100%'
    } else {
      d.left = pct((s.x / refW) * 100)
      d.width = s.wMode === 'hug' ? 'max-content' : pct((s.w / refW) * 100)
    }
    d.height = s.hMode === 'hug' ? 'auto' : s.hMode === 'fill' ? '100%' : px(s.h)
    if (s.hMode === 'fill') d.top = '0'
  }

  if (s.rotation) d.rotate = `${round(s.rotation)}deg`
  if (s.opacity !== 1) d.opacity = String(round(s.opacity, 3))

  // ---- appearance
  // a vector shape paints its outline in currentColor, so its fill becomes the colour, not a box background
  const vector = isVectorNode(node)
  if (s.fill && s.fill !== 'transparent') d[vector ? 'color' : 'background'] = s.fill
  if (vector) {
    // the outline is the shape: no corner radius
  } else if (node.type === 'shape' && node.props.shape === 'ellipse') d['border-radius'] = '50%'
  else if (s.radius) d['border-radius'] = px(s.radius)
  if (s.borderWidth) d.border = `${px(s.borderWidth)} ${s.borderStyle} ${s.borderColor}`
  if (s.shadow) d['box-shadow'] = s.shadow
  if (s.blur) d.filter = `blur(${px(s.blur)})`
  if (s.backdropBlur) {
    d['backdrop-filter'] = `blur(${px(s.backdropBlur)})`
    d['-webkit-backdrop-filter'] = d['backdrop-filter']
  }
  if (s.blendMode && s.blendMode !== 'normal') d['mix-blend-mode'] = s.blendMode
  if (s.overflow === 'hidden') d.overflow = 'clip'
  if (s.cursor && s.cursor !== 'auto') d.cursor = s.cursor

  // ---- layout
  if (node.type === 'frame' && s.layout === 'stack') {
    d.display = 'flex'
    d['flex-direction'] = s.direction
    d.gap = px(s.gap)
    if (s.padding) d.padding = px(s.padding)
    d['align-items'] = ALIGN[s.align]
    d['justify-content'] = JUSTIFY[s.justify]
    if (s.wrap) d['flex-wrap'] = 'wrap'
    d['box-sizing'] = 'border-box'
  }

  // ---- typography
  if (node.type === 'text' || node.type === 'button') {
    d['font-family'] = fontStack(s.fontFamily)
    d['font-size'] = px(s.fontSize)
    d['font-weight'] = String(s.fontWeight)
    d['line-height'] = String(s.lineHeight)
    if (s.letterSpacing) d['letter-spacing'] = `${round(s.letterSpacing, 3)}em`
    d.color = s.color
    if (s.textTransform !== 'none') d['text-transform'] = s.textTransform
    if (s.fontStyle !== 'normal') d['font-style'] = s.fontStyle
    if (s.textDecoration !== 'none') d['text-decoration'] = s.textDecoration
    if (node.type === 'text') {
      d['text-align'] = s.textAlign
      d.margin = '0'
      d['overflow-wrap'] = 'break-word'
      if (s.wMode === 'hug') d['white-space'] = 'nowrap'
    } else {
      d.display = 'flex'
      d['align-items'] = 'center'
      d['justify-content'] = s.textAlign === 'left' ? 'flex-start' : s.textAlign === 'right' ? 'flex-end' : 'center'
      d['text-decoration'] = s.textDecoration
      d['box-sizing'] = 'border-box'
      d['padding-inline'] = '1em'
      d['white-space'] = 'nowrap'
    }
  }
  return d
}

function declsToString(d: Decls) {
  return Object.entries(d)
    .map(([k, v]) => `${k}:${cssValue(String(v))}`)
    .join(';')
}

/**
 * Style values come from the project document, which may be a file someone else
 * made. Nothing in a value may end the declaration, the rule or the <style>
 * element (the HTML parser closes <style> at "</style>" even inside a CSS
 * string), and script-capable URL schemes are dropped.
 */
export function cssValue(v: string): string {
  return v
    .replace(/[<>{};\\]/g, '')
    .replace(/\/\*|\*\//g, '')
    .replace(/(java|vb)script\s*:|expression\s*\(/gi, '')
}

function diff(prev: Decls, next: Decls): Decls {
  const out: Decls = {}
  for (const k in next) if (prev[k] !== next[k]) out[k] = next[k]
  // properties that disappeared must be reset
  for (const k in prev) if (!(k in next)) out[k] = RESET[k] ?? 'initial'
  return out
}

const RESET: Record<string, string> = {
  rotate: 'none',
  opacity: '1',
  background: 'none',
  'border-radius': '0',
  border: '0',
  'box-shadow': 'none',
  filter: 'none',
  'backdrop-filter': 'none',
  '-webkit-backdrop-filter': 'none',
  'mix-blend-mode': 'normal',
  overflow: 'visible',
  display: 'block',
  'letter-spacing': 'normal',
  'text-transform': 'none',
  'font-style': 'normal',
  'white-space': 'normal',
  'max-width': 'none',
  'min-height': '0',
}

export const BASE_CSS = `*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;overflow-x:clip}
body{-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
img,video,canvas{display:block}
:where(a.ck){color:inherit}
:where(a.ck,.ck [tabindex]):focus-visible{outline:2px solid currentColor;outline-offset:3px}
.ck-inner{position:relative;width:100%;max-width:${BREAKPOINTS.desktop.width}px;height:100%;margin:0 auto}
.ck-media{width:100%;height:100%;object-fit:var(--ck-fit,cover);border-radius:inherit}
.ck-shape{display:block;width:100%;height:100%;overflow:visible}
.ck-scene{position:relative}
.ck-scene-fallback{position:absolute;inset:0;display:grid;place-items:center;font:500 13px/1.4 system-ui,sans-serif;opacity:.5}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}`

function mediaFit(node: CrakenNode, bp: Breakpoint) {
  return node.type === 'image' || node.type === 'video' ? `--ck-fit:${resolveStyle(node, bp).objectFit}` : ''
}

/** Nodes of a page in document order. */
export function pageNodes(project: Project, page: Page): CrakenNode[] {
  const out: CrakenNode[] = []
  const walk = (id: string) => {
    const n = project.nodes[id]
    if (!n) return
    out.push(n)
    n.children.forEach(walk)
  }
  walk(page.rootId)
  return out
}

/** Whether a node's entrance would flash before the runtime starts (first opacity keyframe 0, or a full clip). */
export function needsPreHide(node: CrakenNode) {
  return node.animations.some(
    (a) =>
      a.enabled &&
      (a.trigger === 'load' || a.trigger === 'inView') &&
      a.tracks.some((t) => {
        const first = [...t.keyframes].sort((x, y) => x.t - y.t)[0]
        if (!first) return false
        return (t.property === 'opacity' && first.value === 0) || (t.property.startsWith('clip') && first.value >= 100)
      }),
  )
}

/** CSS for one breakpoint only, no media queries — used by the editor canvas. */
export function compileBreakpointCSS(project: Project, page: Page, bp: Breakpoint, scope = ''): string {
  const rules: string[] = []
  for (const n of pageNodes(project, page)) {
    const fit = mediaFit(n, bp)
    rules.push(`${scope}.n-${n.id}{${declsToString(nodeDecls(project, n, bp))}${fit ? ';' + fit : ''}}`)
    if (n.props.effect) rules.push(effectCSS(n, `${scope}.n-${n.id}`, resolveStyle(n, bp).color))
  }
  if (usesEffectKeyframes(pageNodes(project, page))) rules.unshift(EFFECT_KEYFRAMES)
  return rules.join('\n')
}

/** Full responsive stylesheet for an exported page. */
export function compileSiteCSS(project: Project, page: Page): string {
  const nodes = pageNodes(project, page)
  const out: string[] = [BASE_CSS]
  out.push(`body{background:${cssValue(project.settings.background)}}`)
  const prev = new Map<string, Decls>()
  for (const n of nodes) {
    const d = nodeDecls(project, n, 'desktop')
    prev.set(n.id, d)
    const fit = mediaFit(n, 'desktop')
    out.push(`.n-${n.id}{${declsToString(d)}${fit ? ';' + fit : ''}}`)
  }
  for (const bp of ['tablet', 'mobile'] as const) {
    const rules: string[] = []
    for (const n of nodes) {
      const d = nodeDecls(project, n, bp)
      const changed = diff(prev.get(n.id)!, d)
      prev.set(n.id, d)
      const fitPrev = mediaFit(n, bp === 'tablet' ? 'desktop' : 'tablet')
      const fit = mediaFit(n, bp)
      const extra = fit && fit !== fitPrev ? fit : ''
      if (Object.keys(changed).length || extra) rules.push(`.n-${n.id}{${declsToString(changed)}${extra ? ';' + extra : ''}}`)
    }
    if (bp === 'tablet') rules.unshift(`.ck-inner{max-width:none}`)
    if (rules.length) out.push(`@media (max-width:${BREAKPOINTS[bp].max}px){\n${rules.join('\n')}\n}`)
  }
  // effects are not responsive: one rule set, after the breakpoint geometry
  const fx = nodes.filter((n) => n.props.effect).map((n) => effectCSS(n, `.n-${n.id}`, resolveStyle(n, 'desktop').color)).filter(Boolean)
  if (fx.length) out.push(...(usesEffectKeyframes(nodes) ? [EFFECT_KEYFRAMES] : []), ...fx)
  const pre = nodes.filter(needsPreHide).map((n) => `html.ck-js:not(.ck-ready) .n-${n.id}`)
  if (pre.length) out.push(`${pre.join(',')}{opacity:0}`)
  return out.join('\n')
}

/** Font families referenced anywhere in the project. */
export function usedFonts(project: Project): string[] {
  const set = new Set<string>(project.settings.fonts)
  for (const n of Object.values(project.nodes)) {
    if (n.type !== 'text' && n.type !== 'button') continue
    set.add(n.style.fontFamily)
    for (const o of Object.values(n.overrides)) if (o?.fontFamily) set.add(o.fontFamily)
  }
  return [...set].filter((f) => !SYSTEM_FONTS.has(f))
}

export const SYSTEM_FONTS = SYSTEM

/** One stylesheet link per family, so one unavailable family cannot break the others. */
export function googleFontsLinks(families: string[]): string[] {
  return families.map(fontHref)
}
