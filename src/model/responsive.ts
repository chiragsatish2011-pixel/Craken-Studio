import { BREAKPOINTS, type CrakenNode, type Project, type StyleOverrides } from './types'
import { isVectorNode } from './shapes'

/**
 * Auto-arrange: generate tablet/mobile overrides from the desktop design.
 *
 * Free-layout sections are re-flowed into a single column in reading order
 * (top-to-bottom, then left-to-right), type is scaled down on a curve that
 * keeps body text readable, and media keeps its aspect ratio. Bars (short
 * sections such as navigation) keep a row: first item left, last item right.
 * The result is ordinary per-breakpoint overrides the user can keep editing.
 */

/**
 * How a desktop font size shrinks when Auto-arrange re-flows a page for a smaller screen.
 * Body copy should stay readable; display type should shrink enough to fit a 390px phone.
 */
export function scaleFont(size: number, bp: 'tablet' | 'mobile'): number {
  // TODO(human): choose the type-scaling rule. Working default: sizes up to 18px are
  // untouched, and anything above shrinks linearly towards 18px (×0.7 tablet, ×0.44 mobile).
  if (size <= 18) return size
  const k = bp === 'mobile' ? 0.44 : 0.7
  return Math.round(18 + (size - 18) * k)
}

function estimateTextHeight(n: CrakenNode, width: number, fontSize: number): number {
  const text = n.props.text ?? ''
  const lh = n.style.lineHeight * fontSize
  const charW = fontSize * 0.56
  const lines = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * charW) / Math.max(40, width))), 0)
  return Math.ceil(lines * lh)
}

export function autoArrangeSection(p: Project, sectionId: string, bp: 'tablet' | 'mobile'): Record<string, StyleOverrides> {
  const section = p.nodes[sectionId]
  const out: Record<string, StyleOverrides> = {}
  if (!section || section.style.layout !== 'free') return out
  const W = BREAKPOINTS[bp].width
  const m = bp === 'mobile' ? 24 : 48
  const avail = W - m * 2
  const kids = section.children.map((c) => p.nodes[c]).filter((n): n is CrakenNode => !!n && !n.style.hidden)

  // bar layout for short sections
  if (section.style.h <= 140 && kids.length > 0) {
    const sorted = [...kids].sort((a, b) => a.style.x - b.style.x)
    sorted.forEach((n, i) => {
      const o: StyleOverrides = {}
      const first = i === 0
      const last = i === sorted.length - 1
      if (bp === 'mobile' && !first && !last) o.hidden = true
      else if (first) o.x = m
      else if (last) o.x = W - m - Math.min(n.style.w, avail / 2)
      else o.x = Math.round((n.style.x / 1440) * W)
      if (last && n.style.w > avail / 2) o.w = Math.round(avail / 2)
      if (n.type === 'text' || n.type === 'button') o.fontSize = Math.min(n.style.fontSize, bp === 'mobile' ? 15 : n.style.fontSize)
      out[n.id] = o
    })
    return out
  }

  // decorative shapes are accents, not content: they float over the column instead of taking a row
  const decor = kids.filter(isVectorNode)
  const order = kids.filter((n) => !isVectorNode(n)).sort((a, b) => (Math.abs(a.style.y - b.style.y) < 40 ? a.style.x - b.style.x : a.style.y - b.style.y))
  let y = bp === 'mobile' ? 72 : 96
  let i = 0
  while (i < order.length) {
    const n = order[i]
    // keep side-by-side buttons in a row when they fit
    if (n.type === 'button') {
      const row: CrakenNode[] = [n]
      while (i + row.length < order.length) {
        const nx = order[i + row.length]
        if (nx.type !== 'button' || Math.abs(nx.style.y - n.style.y) > 40) break
        row.push(nx)
      }
      const total = row.reduce((s, b) => s + b.style.w, 0) + (row.length - 1) * 12
      let x = m
      const fits = total <= avail
      for (const b of row) {
        const w = fits ? b.style.w : avail
        out[b.id] = { x, y, w: Math.round(w), fontSize: Math.min(b.style.fontSize, 16) }
        if (fits) x += b.style.w + 12
        else y += b.style.h + 12
      }
      if (fits) y += Math.max(...row.map((b) => b.style.h))
      y += 28
      i += row.length
      continue
    }
    const o: StyleOverrides = {}
    if (n.type === 'text') {
      const fs = scaleFont(n.style.fontSize, bp)
      o.fontSize = fs
      o.x = m
      o.y = y
      if (n.style.wMode === 'hug') {
        // single-line marquees etc. keep their nowrap width
        y += Math.ceil(fs * n.style.lineHeight) + 24
      } else {
        o.w = avail
        o.wMode = 'fixed'
        y += estimateTextHeight(n, avail, fs) + (fs > 30 ? 28 : 20)
      }
    } else {
      const w = Math.min(avail, n.style.w)
      const ratio = n.style.h / Math.max(1, n.style.w)
      const h = Math.round(Math.min(w * ratio, n.type === 'scene3d' ? (bp === 'mobile' ? 380 : 520) : 9999))
      Object.assign(o, { x: Math.round(m + (avail - w) / 2), y, w: Math.round(w), h })
      y += h + 28
    }
    out[n.id] = o
    i++
  }
  const H = Math.max(bp === 'mobile' ? 240 : 320, Math.round(y + (bp === 'mobile' ? 48 : 72)))
  out[section.id] = { h: H }
  const k = bp === 'mobile' ? 0.42 : 0.62
  for (const n of decor) {
    const w = Math.round(n.style.w * k)
    const h = Math.round(n.style.h * k)
    out[n.id] = {
      w,
      h,
      // hug the nearer edge and bleed a little past it, so the text column stays clear
      x: Math.round(n.style.x + n.style.w / 2 < 720 ? -w * 0.28 : W - w * 0.72),
      y: Math.round(Math.min(Math.max(0, (n.style.y / Math.max(1, section.style.h)) * H), H - h)),
    }
  }
  return out
}

/** Auto-arrange every free section on a page for one breakpoint. */
export function autoArrangePage(p: Project, rootId: string, bp: 'tablet' | 'mobile'): Record<string, StyleOverrides> {
  const all: Record<string, StyleOverrides> = {}
  for (const sid of p.nodes[rootId]?.children ?? []) Object.assign(all, autoArrangeSection(p, sid, bp))
  return all
}

export function applyOverrides(p: Project, bp: 'tablet' | 'mobile', o: Record<string, StyleOverrides>) {
  for (const [id, patch] of Object.entries(o)) {
    const n = p.nodes[id]
    if (!n) continue
    n.overrides[bp] = { ...n.overrides[bp], ...patch }
  }
}
