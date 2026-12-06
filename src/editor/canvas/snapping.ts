/**
 * Smart-guide snapping, in design pixels.
 *
 * The moving box snaps its left/centre/right edges to the same edges of its
 * siblings and of the parent's content box (and likewise vertically). The
 * closest candidate within `threshold` wins per axis; matching guide lines are
 * returned so the overlay can draw them.
 */

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface SnapResult {
  dx: number
  dy: number
  guidesX: number[]
  guidesY: number[]
}

const xs = (b: Box) => [b.x, b.x + b.w / 2, b.x + b.w]
const ys = (b: Box) => [b.y, b.y + b.h / 2, b.y + b.h]

function axis(moving: number[], targets: number[], threshold: number): { delta: number; lines: number[] } {
  let best = Infinity
  let delta = 0
  for (const m of moving)
    for (const t of targets) {
      const d = t - m
      if (Math.abs(d) < Math.abs(best) && Math.abs(d) <= threshold) {
        best = d
        delta = d
      }
    }
  if (!Number.isFinite(best)) return { delta: 0, lines: [] }
  const lines = new Set<number>()
  for (const m of moving) for (const t of targets) if (Math.abs(t - (m + delta)) < 0.5) lines.add(t)
  return { delta, lines: [...lines] }
}

export function snapBox(box: Box, targets: Box[], threshold: number, extra: { x: number[]; y: number[] } = { x: [], y: [] }): SnapResult {
  const tx = targets.flatMap(xs).concat(extra.x)
  const ty = targets.flatMap(ys).concat(extra.y)
  const ax = axis(xs(box), tx, threshold)
  const ay = axis(ys(box), ty, threshold)
  return { dx: ax.delta, dy: ay.delta, guidesX: ax.lines, guidesY: ay.lines }
}

/** Snap a single coordinate (for resize edges). */
export function snapValue(v: number, targets: number[], threshold: number): { v: number; line: number | null } {
  let best: number | null = null
  for (const t of targets) if (Math.abs(t - v) <= threshold && (best === null || Math.abs(t - v) < Math.abs(best - v))) best = t
  return best === null ? { v, line: null } : { v: best, line: best }
}

export function boxEdges(targets: Box[]) {
  return { x: targets.flatMap(xs), y: targets.flatMap(ys) }
}

// ---------------------------------------------------------------- measurement

/** A measured segment in design px. `x1,y1 → x2,y2` is always axis-aligned. */
export interface Measure {
  x1: number
  y1: number
  x2: number
  y2: number
  value: number
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0)

/**
 * Figma-style redlines between a selected box `a` and a hovered box `b`.
 * If one contains the other: the four inner distances. Otherwise: the horizontal
 * and/or vertical gap between them, drawn from the middle of their shared span.
 */
export function redlines(a: Box, b: Box): Measure[] {
  const contains = (o: Box, i: Box) => i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h
  const out: Measure[] = []
  const push = (x1: number, y1: number, x2: number, y2: number) => {
    const value = Math.abs(x2 - x1) + Math.abs(y2 - y1)
    if (value > 0.5) out.push({ x1, y1, x2, y2, value })
  }
  const inner = contains(b, a) ? a : contains(a, b) ? b : null
  if (inner) {
    const outer = inner === a ? b : a
    const cy = inner.y + inner.h / 2
    const cx = inner.x + inner.w / 2
    push(outer.x, cy, inner.x, cy)
    push(inner.x + inner.w, cy, outer.x + outer.w, cy)
    push(cx, outer.y, cx, inner.y)
    push(cx, inner.y + inner.h, cx, outer.y + outer.h)
    return out
  }
  // horizontal gap
  if (a.x + a.w <= b.x || b.x + b.w <= a.x) {
    const [l, r] = a.x < b.x ? [a, b] : [b, a]
    const ov = overlap(a.y, a.y + a.h, b.y, b.y + b.h)
    const y = ov > 0 ? Math.max(a.y, b.y) + ov / 2 : a.y + a.h / 2
    push(l.x + l.w, y, r.x, y)
  }
  // vertical gap
  if (a.y + a.h <= b.y || b.y + b.h <= a.y) {
    const [t, btm] = a.y < b.y ? [a, b] : [b, a]
    const ov = overlap(a.x, a.x + a.w, b.x, b.x + b.w)
    const x = ov > 0 ? Math.max(a.x, b.x) + ov / 2 : a.x + a.w / 2
    push(x, t.y + t.h, x, btm.y)
  }
  return out
}

/**
 * Distances from a moving box to its nearest neighbour on each side, considering
 * only neighbours that share a span on the other axis (what the eye compares).
 */
export function neighbourGaps(box: Box, targets: Box[]): Measure[] {
  let left: Measure | null = null
  let right: Measure | null = null
  let up: Measure | null = null
  let down: Measure | null = null
  for (const t of targets) {
    const oy = overlap(box.y, box.y + box.h, t.y, t.y + t.h)
    const ox = overlap(box.x, box.x + box.w, t.x, t.x + t.w)
    if (oy > 0) {
      const y = Math.max(box.y, t.y) + oy / 2
      const gl = box.x - (t.x + t.w)
      if (gl >= 0 && (!left || gl < left.value)) left = { x1: t.x + t.w, y1: y, x2: box.x, y2: y, value: gl }
      const gr = t.x - (box.x + box.w)
      if (gr >= 0 && (!right || gr < right.value)) right = { x1: box.x + box.w, y1: y, x2: t.x, y2: y, value: gr }
    }
    if (ox > 0) {
      const x = Math.max(box.x, t.x) + ox / 2
      const gu = box.y - (t.y + t.h)
      if (gu >= 0 && (!up || gu < up.value)) up = { x1: x, y1: t.y + t.h, x2: x, y2: box.y, value: gu }
      const gd = t.y - (box.y + box.h)
      if (gd >= 0 && (!down || gd < down.value)) down = { x1: x, y1: box.y + box.h, x2: x, y2: t.y, value: gd }
    }
  }
  return [left, right, up, down].filter((m): m is Measure => !!m && m.value > 0.5)
}

/**
 * Equal-spacing snap lines. For every pair of targets already sitting side by side,
 * their gap is a "rhythm"; offering `neighbour edge ± gap` as extra snap lines lets a
 * moved box fall into the same rhythm. Returned as plain coordinates so `snapBox`
 * treats them like any other guide.
 */
export function rhythmLines(targets: Box[]): { x: number[]; y: number[] } {
  const gapsX = new Set<number>()
  const gapsY = new Set<number>()
  for (const a of targets)
    for (const b of targets) {
      if (a === b) continue
      if (overlap(a.y, a.y + a.h, b.y, b.y + b.h) > 0 && b.x >= a.x + a.w) gapsX.add(Math.round(b.x - (a.x + a.w)))
      if (overlap(a.x, a.x + a.w, b.x, b.x + b.w) > 0 && b.y >= a.y + a.h) gapsY.add(Math.round(b.y - (a.y + a.h)))
    }
  const x: number[] = []
  const y: number[] = []
  for (const t of targets) {
    for (const g of gapsX) if (g > 0) x.push(t.x + t.w + g, t.x - g)
    for (const g of gapsY) if (g > 0) y.push(t.y + t.h + g, t.y - g)
  }
  return { x, y }
}

/** Boxes touched by a marquee rectangle (any overlap selects, as in Figma). */
export function hitByMarquee(m: Box, boxes: { id: string; box: Box }[]): string[] {
  return boxes.filter(({ box: b }) => b.x < m.x + m.w && b.x + b.w > m.x && b.y < m.y + m.h && b.y + b.h > m.y).map((b) => b.id)
}
