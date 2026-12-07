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
  // tracking is in em, so tight display type packs more characters into a line
  const charW = fontSize * Math.max(0.3, 0.56 + (n.style.letterSpacing || 0))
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
    // a single wrapper (a floating pill nav, say) spans the width and its own items become the bar
    const only = kids.length === 1 && kids[0].type === 'frame' && kids[0].children.length > 0 ? kids[0] : null
    if (only) {
      out[only.id] = { x: m, w: avail }
      const inner = only.children.map((c) => p.nodes[c]).filter((n): n is CrakenNode => !!n && !n.style.hidden)
      const pad = Math.max(8, Math.min(...inner.map((n) => n.style.x)))
      Object.assign(out, barLayout(inner, only.style.w, avail, pad, bp))
      return out
    }
    return Object.assign(out, barLayout(kids, 1440, W, m, bp))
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
  // how much of an accent shows: enough to read as a sticker, never far into the content
  const peek = (w: number) => Math.round(Math.min(w * 0.6, m + 6))
  for (const n of decor) {
    const w = Math.round(n.style.w * k)
    const h = Math.round(n.style.h * k)
    out[n.id] = {
      w,
      h,
      // hug the nearer edge and bleed a little past it, so the text column stays clear
      x: Math.round(n.style.x + n.style.w / 2 < 720 ? peek(w) - w : W - peek(w)),
      y: Math.round(Math.min(Math.max(0, (n.style.y / Math.max(1, section.style.h)) * H), H - h)),
    }
  }
  return out
}

/**
 * A row of items, such as a navigation bar, re-fitted to a narrower width. Items in the left
 * half of the desktop design stay together on the left (a logo and its mark); items in the
 * right half are packed against the right edge with their original gaps. When they do not
 * fit, the right group keeps only its last item (usually the call to action) on a phone,
 * and as many trailing items as fit on a tablet.
 */
function barLayout(items: CrakenNode[], fromW: number, W: number, pad: number, bp: 'tablet' | 'mobile'): Record<string, StyleOverrides> {
  const out: Record<string, StyleOverrides> = {}
  const sorted = [...items].sort((a, b) => a.style.x - b.style.x)
  const left = sorted.filter((n) => n.style.x + n.style.w / 2 < fromW / 2)
  const right = sorted.filter((n) => !left.includes(n))
  const fsMax = (n: CrakenNode) => (n.type === 'text' || n.type === 'button' ? { fontSize: Math.min(n.style.fontSize, bp === 'mobile' ? 15 : n.style.fontSize) } : {})
  // left group keeps its spacing, shifted to the padding
  const x0 = left.length ? left[0].style.x : 0
  let leftEnd = pad
  for (const n of left) {
    const x = pad + (n.style.x - x0)
    out[n.id] = { x, ...fsMax(n) }
    leftEnd = Math.max(leftEnd, x + n.style.w)
  }
  // right group: drop items from the front until it fits beside the left group
  let keep = [...right]
  const width = (g: CrakenNode[]) => (g.length ? g[g.length - 1].style.x + g[g.length - 1].style.w - g[0].style.x : 0)
  if (bp === 'mobile' && keep.length > 1) keep = keep.slice(-1)
  while (keep.length > 1 && leftEnd + 16 + width(keep) > W - pad) keep = keep.slice(1)
  for (const n of right) if (!keep.includes(n)) out[n.id] = { hidden: true }
  if (keep.length) {
    const shift = W - pad - (keep[keep.length - 1].style.x + keep[keep.length - 1].style.w)
    for (const n of keep) {
      const o: StyleOverrides = { x: Math.round(n.style.x + shift), ...fsMax(n) }
      // a lone item that is still too wide shrinks to the space left
      if (keep.length === 1 && n.style.w > W - pad - leftEnd - 16) {
        o.w = Math.max(80, Math.round(W - pad - leftEnd - 16))
        o.x = W - pad - o.w
      }
      out[n.id] = o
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
