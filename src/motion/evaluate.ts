import type { AnimProperty, Animation, Timing, Track } from '../model/types'
import { easeFn } from './easing'

/**
 * Pure animation evaluation. No DOM access — shared by the editor timeline,
 * the canvas preview and the exported-site runtime so all three agree exactly.
 */

export const IDENTITY: Record<AnimProperty, number> = {
  x: 0,
  y: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  rotate: 0,
  rotateX: 0,
  rotateY: 0,
  skewX: 0,
  opacity: 1,
  blur: 0,
  clipTop: 0,
  clipRight: 0,
  clipBottom: 0,
  clipLeft: 0,
  letterSpacing: 0,
  textReveal: 1,
}

const MULTIPLICATIVE = new Set<AnimProperty>(['scale', 'scaleX', 'scaleY', 'opacity'])

export type Values = Partial<Record<AnimProperty, number>>

export function iterations(t: Timing): number {
  return t.repeat < 0 ? Infinity : Math.floor(t.repeat) + 1
}

/** Wall-clock seconds the animation takes, including delay, at its playback speed. */
export function totalDuration(t: Timing, extraDelay = 0): number {
  const n = iterations(t)
  if (!Number.isFinite(n)) return Infinity
  return (t.delay + extraDelay + Math.max(t.duration, 0.001) * n) / Math.max(t.speed, 0.01)
}

/**
 * Map elapsed wall-clock seconds to progress within the current iteration.
 * Speed scales the whole clock (including delay), like a timeline's timeScale.
 */
export function iterationProgress(t: Timing, elapsed: number, extraDelay = 0): { p: number; done: boolean; started: boolean } {
  const dur = Math.max(t.duration, 0.001)
  const local = elapsed * Math.max(t.speed, 0.01) - t.delay - extraDelay
  const n = iterations(t)
  const startP = t.direction === 'reverse' ? 1 : 0
  if (local < 0) return { p: startP, done: false, started: false }
  let iter = Math.floor(local / dur)
  let frac = (local - iter * dur) / dur
  let done = false
  if (iter >= n) {
    iter = n - 1
    frac = 1
    done = true
  }
  let p = frac
  if (t.direction === 'reverse') p = 1 - frac
  else if (t.direction === 'alternate' && iter % 2 === 1) p = 1 - frac
  return { p, done, started: true }
}

export function sampleTrack(track: Track, p: number, fallbackEase: Timing['ease']): number {
  const kfs = track.keyframes
  if (kfs.length === 0) return IDENTITY[track.property]
  const sorted = kfs.length > 1 && !isSorted(kfs) ? [...kfs].sort((a, b) => a.t - b.t) : kfs
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (p <= first.t) return first.value
  if (p >= last.t) return last.value
  for (let i = 1; i < sorted.length; i++) {
    const b = sorted[i]
    if (p <= b.t) {
      const a = sorted[i - 1]
      const span = b.t - a.t
      const u = span <= 0 ? 1 : (p - a.t) / span
      const e = easeFn(b.ease ?? fallbackEase)(u)
      return a.value + (b.value - a.value) * e
    }
  }
  return last.value
}

function isSorted(k: { t: number }[]) {
  for (let i = 1; i < k.length; i++) if (k[i].t < k[i - 1].t) return false
  return true
}

/** Values of one animation at iteration progress p. */
export function sampleAnimation(anim: Animation, p: number): Values {
  const out: Values = {}
  for (const tr of anim.tracks) out[tr.property] = sampleTrack(tr, p, anim.timing.ease)
  return out
}

/** Values of one animation at wall-clock time (seconds since its trigger fired). */
export function valuesAt(anim: Animation, elapsed: number, extraDelay = 0): Values {
  const { p } = iterationProgress(anim.timing, elapsed, extraDelay)
  return sampleAnimation(anim, p)
}

/** Combine several animations on one element: additive offsets, multiplicative scales/opacity. */
export function compose(list: Values[]): Values {
  const out: Values = {}
  for (const v of list) {
    for (const k in v) {
      const prop = k as AnimProperty
      const val = v[prop]!
      if (out[prop] === undefined) out[prop] = val
      else if (MULTIPLICATIVE.has(prop)) out[prop] = out[prop]! * val
      else out[prop] = out[prop]! + val
    }
  }
  return out
}

export interface CSSOut {
  translate: string
  rotate: string
  scale: string
  transform: string
  opacity: string
  filter: string
  clipPath: string
  letterSpacing: string
}

/**
 * Convert composed values to inline CSS. Base rotation/opacity/letter-spacing
 * of the element are passed in so animations compose with the design values.
 */
export function toCSS(v: Values, base: { rotate: number; opacity: number; letterSpacing: number }): CSSOut {
  const has = (k: AnimProperty) => v[k] !== undefined
  const x = v.x ?? 0
  const y = v.y ?? 0
  const s = v.scale ?? 1
  const sx = (v.scaleX ?? 1) * s
  const sy = (v.scaleY ?? 1) * s
  const r = base.rotate + (v.rotate ?? 0)
  const parts: string[] = []
  if (has('rotateX') || has('rotateY')) parts.push('perspective(1000px)')
  if (has('rotateX')) parts.push(`rotateX(${fmt(v.rotateX!)}deg)`)
  if (has('rotateY')) parts.push(`rotateY(${fmt(v.rotateY!)}deg)`)
  if (has('skewX')) parts.push(`skewX(${fmt(v.skewX!)}deg)`)
  const clip = has('clipTop') || has('clipRight') || has('clipBottom') || has('clipLeft')
  return {
    translate: has('x') || has('y') ? `${fmt(x)}px ${fmt(y)}px` : '',
    rotate: has('rotate') ? `${fmt(r)}deg` : '',
    scale: has('scale') || has('scaleX') || has('scaleY') ? `${fmt(sx)} ${fmt(sy)}` : '',
    transform: parts.join(' '),
    opacity: has('opacity') ? fmt(Math.max(0, Math.min(1, base.opacity * v.opacity!)), 4) : '',
    filter: has('blur') ? `blur(${fmt(Math.max(0, v.blur!))}px)` : '',
    clipPath: clip
      ? `inset(${fmt(v.clipTop ?? 0)}% ${fmt(v.clipRight ?? 0)}% ${fmt(v.clipBottom ?? 0)}% ${fmt(v.clipLeft ?? 0)}%)`
      : '',
    letterSpacing: has('letterSpacing') ? `${fmt(base.letterSpacing + v.letterSpacing!, 4)}em` : '',
  }
}

function fmt(n: number, d = 3) {
  const m = 10 ** d
  return String(Math.round(n * m) / m)
}

/** Seconds on the timeline where a keyframe sits (for the timeline UI). */
export function keyframeTime(anim: Animation, t: number) {
  return anim.timing.delay + t * anim.timing.duration
}
