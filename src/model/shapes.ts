import type { CrakenNode, ShapeKind } from './types'

/**
 * Decorative vector shapes: paper-cut blobs, sunbursts, arches, flowers,
 * squiggles and stars. Each is a pure function of (kind, points, seed) that
 * returns SVG path data in a 0–100 box, so the canvas and the exported page
 * draw the exact same outline and a shape never needs an image file.
 */

export const VECTOR_SHAPES = ['blob', 'burst', 'arch', 'flower', 'squiggle', 'star'] as const
export type VectorShape = (typeof VECTOR_SHAPES)[number]

export const SHAPE_INFO: Record<VectorShape, { label: string; points?: [min: number, max: number, def: number]; pointsLabel?: string; seeded?: boolean; stroke?: boolean }> = {
  blob: { label: 'Blob', points: [4, 10, 6], pointsLabel: 'Lobes', seeded: true },
  burst: { label: 'Burst', points: [6, 32, 14], pointsLabel: 'Rays' },
  arch: { label: 'Arch' },
  flower: { label: 'Flower', points: [3, 12, 6], pointsLabel: 'Petals' },
  squiggle: { label: 'Squiggle', points: [2, 12, 4], pointsLabel: 'Waves', stroke: true },
  star: { label: 'Star', points: [4, 12, 5], pointsLabel: 'Points' },
}

export const isVectorShape = (k: ShapeKind | undefined): k is VectorShape => !!k && (VECTOR_SHAPES as readonly string[]).includes(k)

/** Is this node drawn as an SVG outline (fill becomes the SVG colour, not a box background)? */
export const isVectorNode = (n: CrakenNode) => n.type === 'shape' && isVectorShape(n.props.shape)

/** Small, fast, seedable PRNG (mulberry32) so a seed always gives the same blob. */
function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100
type Pt = [number, number]
const polar = (r: number, a: number): Pt => [50 + r * Math.cos(a), 50 + r * Math.sin(a)]
const poly = (pts: Pt[]) => `M${pts.map(([x, y]) => `${r2(x)} ${r2(y)}`).join('L')}Z`

/** A closed smooth curve through the points (Catmull-Rom turned into cubic Béziers). */
function smooth(pts: Pt[]): string {
  const n = pts.length
  let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % n]
    const p3 = pts[(i + 2) % n]
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += `C${r2(c1[0])} ${r2(c1[1])} ${r2(c2[0])} ${r2(c2[1])} ${r2(p2[0])} ${r2(p2[1])}`
  }
  return d + 'Z'
}

/** Clamp the count to the shape's range so a pasted or old value never draws nonsense. */
export function shapePoints(kind: VectorShape, points: number | undefined): number {
  const range = SHAPE_INFO[kind].points
  if (!range) return 0
  const v = Math.round(points ?? range[2])
  return Math.min(range[1], Math.max(range[0], Number.isFinite(v) ? v : range[2]))
}

export function shapePath(kind: VectorShape, points?: number, seed = 1): string {
  const n = shapePoints(kind, points)
  const start = -Math.PI / 2
  switch (kind) {
    case 'blob': {
      const rand = rng(seed)
      const pts: Pt[] = []
      for (let i = 0; i < n; i++) {
        const a = start + (i / n) * Math.PI * 2 + (rand() - 0.5) * (Math.PI / n) * 0.6
        pts.push(polar(36 + rand() * 13, a))
      }
      return smooth(pts)
    }
    case 'burst': {
      const pts: Pt[] = []
      for (let i = 0; i < n * 2; i++) pts.push(polar(i % 2 ? 40 : 50, start + (i / (n * 2)) * Math.PI * 2))
      return poly(pts)
    }
    case 'star': {
      const inner = n <= 5 ? 20 : 26
      const pts: Pt[] = []
      for (let i = 0; i < n * 2; i++) pts.push(polar(i % 2 ? inner : 50, start + (i / (n * 2)) * Math.PI * 2))
      return poly(pts)
    }
    case 'flower': {
      // petals as a polar rose that never dips to the centre: r = 34 + 16·|cos(nθ/2)|
      const pts: Pt[] = []
      const steps = Math.max(72, n * 24)
      for (let i = 0; i < steps; i++) {
        const t = (i / steps) * Math.PI * 2
        pts.push(polar(30 + 20 * Math.abs(Math.cos((n * t) / 2)), start + t))
      }
      return poly(pts)
    }
    case 'arch':
      return 'M0 100L0 50A50 50 0 0 1 100 50L100 100Z'
    case 'squiggle': {
      // an open wave from edge to edge; drawn with a stroke, not a fill
      const w = 100 / n
      let d = 'M0 50'
      for (let i = 0; i < n; i++) {
        const x = i * w
        const up = i % 2 ? 1 : -1
        d += `C${r2(x + w * 0.35)} ${50 + up * 42} ${r2(x + w * 0.65)} ${50 + up * 42} ${r2(x + w)} 50`
      }
      return d
    }
  }
}

/** Squiggle line weight in pixels (the stroke does not stretch with the box). */
export const squiggleWeight = (n: CrakenNode) => Math.min(80, Math.max(1, n.props.weight ?? 10))

/** The SVG markup for a vector shape node. `preserveAspectRatio="none"` lets the outline follow the box. */
export function shapeSVG(n: CrakenNode): string {
  const kind = n.props.shape as VectorShape
  const d = shapePath(kind, n.props.points, n.props.seed)
  const body = SHAPE_INFO[kind].stroke
    ? `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${squiggleWeight(n)}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`
    : `<path d="${d}" fill="currentColor"/>`
  return `<svg class="ck-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${body}</svg>`
}
