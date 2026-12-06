import { describe, expect, it } from 'vitest'
import { cubicBezier, easeFn, springEase } from '../src/motion/easing'
import { compose, iterationProgress, sampleTrack, toCSS, totalDuration, valuesAt } from '../src/motion/evaluate'
import { animationFromPreset, PRESETS, presetById } from '../src/motion/presets'
import type { Timing, Track } from '../src/model/types'

const timing = (p: Partial<Timing> = {}): Timing => ({ duration: 1, delay: 0, speed: 1, repeat: 0, direction: 'normal', ease: { type: 'linear' }, ...p })
const track = (frames: [number, number][], property: Track['property'] = 'x'): Track => ({
  id: 't',
  property,
  keyframes: frames.map(([t, value], i) => ({ id: String(i), t, value })),
})

describe('easing', () => {
  it('cubic-bezier endpoints and monotonic ease-out', () => {
    const e = cubicBezier(0, 0, 0.58, 1)
    expect(e(0)).toBe(0)
    expect(e(1)).toBe(1)
    expect(e(0.5)).toBeGreaterThan(0.5)
    let prev = 0
    for (let t = 0; t <= 1; t += 0.05) {
      expect(e(t)).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = e(t)
    }
  })
  it('linear bezier is identity', () => {
    const e = cubicBezier(0.3, 0.3, 0.7, 0.7)
    expect(e(0.37)).toBeCloseTo(0.37, 6)
  })
  it('underdamped spring overshoots and settles at 1', () => {
    const s = springEase(260, 10, 1)
    let max = 0
    for (let t = 0; t <= 1; t += 0.01) max = Math.max(max, s(t))
    expect(max).toBeGreaterThan(1)
    expect(s(1)).toBe(1)
    expect(s(0)).toBe(0)
  })
  it('steps quantise', () => {
    const s = easeFn({ type: 'steps', n: 4 })
    expect(s(0.3)).toBe(0.25)
    expect(s(1)).toBe(1)
  })
})

describe('timing', () => {
  it('maps elapsed to progress with delay', () => {
    expect(iterationProgress(timing({ delay: 0.5 }), 0.25)).toMatchObject({ p: 0, started: false })
    expect(iterationProgress(timing({ delay: 0.5 }), 1).p).toBeCloseTo(0.5)
    expect(iterationProgress(timing({ delay: 0.5 }), 3)).toMatchObject({ p: 1, done: true })
  })
  it('speed scales the whole clock (timeScale), separately from duration', () => {
    const t = timing({ duration: 2, speed: 2 })
    expect(iterationProgress(t, 0.5).p).toBeCloseTo(0.5)
    expect(totalDuration(t)).toBe(1)
    expect(totalDuration(timing({ duration: 2 }))).toBe(2)
  })
  it('repeat and alternate', () => {
    const t = timing({ repeat: 2, direction: 'alternate' })
    expect(iterationProgress(t, 0.25).p).toBeCloseTo(0.25)
    expect(iterationProgress(t, 1.25).p).toBeCloseTo(0.75) // second iteration runs backwards
    expect(iterationProgress(t, 2.25).p).toBeCloseTo(0.25)
    expect(totalDuration(t)).toBe(3)
  })
  it('infinite repeat never finishes', () => {
    expect(totalDuration(timing({ repeat: -1 }))).toBe(Infinity)
    expect(iterationProgress(timing({ repeat: -1 }), 1000.5).done).toBe(false)
  })
  it('reverse starts at the end', () => {
    expect(iterationProgress(timing({ direction: 'reverse' }), 0).p).toBe(1)
  })
})

describe('keyframes', () => {
  it('interpolates between unsorted keyframes', () => {
    const tr = track([[1, 100], [0, 0], [0.5, 20]])
    expect(sampleTrack(tr, 0.25, { type: 'linear' })).toBeCloseTo(10)
    expect(sampleTrack(tr, 0.75, { type: 'linear' })).toBeCloseTo(60)
  })
  it('holds before first / after last', () => {
    const tr = track([[0.2, 5], [0.8, 9]])
    expect(sampleTrack(tr, 0, { type: 'linear' })).toBe(5)
    expect(sampleTrack(tr, 1, { type: 'linear' })).toBe(9)
  })
  it('per-keyframe ease overrides the animation ease', () => {
    const tr = track([[0, 0], [1, 1]])
    tr.keyframes[1].ease = { type: 'steps', n: 2 }
    expect(sampleTrack(tr, 0.4, { type: 'linear' })).toBe(0)
  })
  it('changing duration rescales keyframes (normalised offsets)', () => {
    const a = animationFromPreset(presetById('fade-in')!)
    a.timing.ease = { type: 'linear' }
    expect(valuesAt(a, 0.35).opacity).toBeCloseTo(0.5)
    a.timing.duration = 2
    expect(valuesAt(a, 1).opacity).toBeCloseTo(0.5)
  })
  it('stagger delays later pieces', () => {
    const a = animationFromPreset(presetById('text-chars-fade')!)
    a.timing.ease = { type: 'linear' }
    expect(valuesAt(a, 0.25, 0).opacity).toBeCloseTo(0.5)
    expect(valuesAt(a, 0.25, 0.25).opacity).toBe(0)
  })
})

describe('composition and CSS', () => {
  it('adds offsets and multiplies scale/opacity', () => {
    const v = compose([{ x: 10, scale: 2, opacity: 0.5 }, { x: 5, scale: 1.5, opacity: 0.5 }])
    expect(v).toEqual({ x: 15, scale: 3, opacity: 0.25 })
  })
  it('emits composite-only CSS and respects base values', () => {
    const css = toCSS({ x: 10, y: -4, rotate: 5, opacity: 0.5, blur: 3, clipTop: 20 }, { rotate: 10, opacity: 0.8, letterSpacing: 0 })
    expect(css.translate).toBe('10px -4px')
    expect(css.rotate).toBe('15deg')
    expect(css.opacity).toBe('0.4')
    expect(css.filter).toBe('blur(3px)')
    expect(css.clipPath).toBe('inset(20% 0% 0% 0%)')
    expect(css.scale).toBe('')
  })
})

describe('preset library', () => {
  it('every preset builds valid editable tracks with Craken provenance', () => {
    for (const p of PRESETS) {
      const a = animationFromPreset(p)
      expect(a.tracks.length, p.id).toBeGreaterThan(0)
      expect(a.provenance?.license).toBe('MIT')
      for (const t of a.tracks) for (const k of t.keyframes) {
        expect(k.t).toBeGreaterThanOrEqual(0)
        expect(k.t).toBeLessThanOrEqual(1)
        expect(Number.isFinite(k.value), `${p.id}.${t.property}`).toBe(true)
      }
    }
  })
  it('preset ids are unique', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length)
  })
  it('animation documents survive JSON round-trip', () => {
    const a = animationFromPreset(presetById('fade-slide')!)
    expect(JSON.parse(JSON.stringify(a))).toEqual(a)
  })
})
