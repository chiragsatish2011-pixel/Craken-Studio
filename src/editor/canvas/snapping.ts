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

export function snapBox(box: Box, targets: Box[], threshold: number): SnapResult {
  const tx = targets.flatMap(xs)
  const ty = targets.flatMap(ys)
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
