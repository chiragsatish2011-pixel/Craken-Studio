import type { Ease } from '../model/types'

/** Cubic-bezier solver (same maths browsers use for CSS timing functions). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  if (x1 === y1 && x2 === y2) return (t) => t
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  const solveX = (x: number) => {
    let t = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x
      if (Math.abs(err) < 1e-6) return t
      const d = sampleDX(t)
      if (Math.abs(d) < 1e-6) break
      t -= err / d
    }
    // bisection fallback
    let lo = 0
    let hi = 1
    t = x
    for (let i = 0; i < 30; i++) {
      const v = sampleX(t)
      if (Math.abs(v - x) < 1e-6) return t
      if (x > v) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return t
  }
  return (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : sampleY(solveX(x)))
}

/**
 * Damped-spring step response normalised to the animation's duration.
 * The spring is simulated until it settles; that settle time maps to t = 1.
 */
export function springEase(stiffness: number, damping: number, mass: number): (t: number) => number {
  const k = Math.max(1, stiffness)
  const c = Math.max(0.01, damping)
  const m = Math.max(0.01, mass)
  const w0 = Math.sqrt(k / m)
  const zeta = c / (2 * Math.sqrt(k * m))
  const x = (t: number): number => {
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta)
      return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
    }
    if (zeta === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t)
    const r1 = -w0 * (zeta - Math.sqrt(zeta * zeta - 1))
    const r2 = -w0 * (zeta + Math.sqrt(zeta * zeta - 1))
    const A = r2 / (r2 - r1)
    const B = -r1 / (r2 - r1)
    return 1 - (A * Math.exp(r1 * t) + B * Math.exp(r2 * t))
  }
  // find settle time: |1 - x| < 0.001 for the remainder
  let settle = 0
  const dt = 1 / 120
  let calm = 0
  for (let t = 0; t < 20; t += dt) {
    if (Math.abs(1 - x(t)) < 0.001) {
      calm += dt
      if (calm > 0.25) {
        settle = t - 0.25
        break
      }
    } else calm = 0
    settle = t
  }
  settle = Math.max(settle, 0.05)
  return (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : x(t * settle))
}

const cache = new Map<string, (t: number) => number>()

export function easeFn(ease: Ease | undefined): (t: number) => number {
  if (!ease || ease.type === 'linear') return (t) => t
  const key = JSON.stringify(ease)
  const hit = cache.get(key)
  if (hit) return hit
  let fn: (t: number) => number
  switch (ease.type) {
    case 'cubic':
      fn = cubicBezier(...ease.p)
      break
    case 'spring':
      fn = springEase(ease.stiffness, ease.damping, ease.mass)
      break
    case 'steps': {
      const n = Math.max(1, Math.round(ease.n))
      fn = (t) => (t >= 1 ? 1 : Math.floor(t * n) / n)
      break
    }
    default:
      fn = (t) => t
  }
  cache.set(key, fn)
  return fn
}

/** Named curves offered in the UI. Values come from well-known Penner/CSS-equivalent curves. */
export const EASE_PRESETS: { id: string; label: string; ease: Ease }[] = [
  { id: 'linear', label: 'Linear', ease: { type: 'linear' } },
  { id: 'ease', label: 'Ease', ease: { type: 'cubic', p: [0.25, 0.1, 0.25, 1] } },
  { id: 'easeIn', label: 'Ease in', ease: { type: 'cubic', p: [0.42, 0, 1, 1] } },
  { id: 'easeOut', label: 'Ease out', ease: { type: 'cubic', p: [0, 0, 0.58, 1] } },
  { id: 'easeInOut', label: 'Ease in-out', ease: { type: 'cubic', p: [0.42, 0, 0.58, 1] } },
  { id: 'quartOut', label: 'Quart out', ease: { type: 'cubic', p: [0.25, 1, 0.5, 1] } },
  { id: 'expoOut', label: 'Expo out', ease: { type: 'cubic', p: [0.16, 1, 0.3, 1] } },
  { id: 'expoInOut', label: 'Expo in-out', ease: { type: 'cubic', p: [0.87, 0, 0.13, 1] } },
  { id: 'circOut', label: 'Circ out', ease: { type: 'cubic', p: [0, 0.55, 0.45, 1] } },
  { id: 'backOut', label: 'Back out', ease: { type: 'cubic', p: [0.34, 1.56, 0.64, 1] } },
  { id: 'backInOut', label: 'Back in-out', ease: { type: 'cubic', p: [0.68, -0.6, 0.32, 1.6] } },
  { id: 'springSoft', label: 'Spring — soft', ease: { type: 'spring', stiffness: 120, damping: 14, mass: 1 } },
  { id: 'springSnappy', label: 'Spring — snappy', ease: { type: 'spring', stiffness: 400, damping: 28, mass: 1 } },
  { id: 'springBouncy', label: 'Spring — bouncy', ease: { type: 'spring', stiffness: 260, damping: 10, mass: 1 } },
  { id: 'steps4', label: 'Steps (4)', ease: { type: 'steps', n: 4 } },
]

export function easeLabel(e: Ease): string {
  const k = JSON.stringify(e)
  return EASE_PRESETS.find((p) => JSON.stringify(p.ease) === k)?.label ?? (e.type === 'cubic' ? 'Custom curve' : e.type)
}
