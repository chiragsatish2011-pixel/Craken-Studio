import { describe, expect, it } from 'vitest'
import { animationFromPreset, CATEGORIES, PRESETS } from '../src/motion/presets'

describe('motion presets', () => {
  it('have unique ids and known categories', () => {
    const ids = PRESETS.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const p of PRESETS) expect(CATEGORIES).toContain(p.category)
  })

  it('every preset builds finite, ordered keyframes', () => {
    for (const p of PRESETS) {
      const a = animationFromPreset(p)
      expect(a.tracks.length, p.id).toBeGreaterThan(0)
      for (const t of a.tracks) {
        const ts = t.keyframes.map((k) => k.t)
        expect(ts, `${p.id}.${t.property}`).toEqual([...ts].sort((x, y) => x - y))
        for (const k of t.keyframes) expect(Number.isFinite(k.value), `${p.id}.${t.property}`).toBe(true)
      }
    }
  })

  it('split-text presets only apply to text', () => {
    for (const p of PRESETS.filter((x) => x.split && x.split !== 'none')) expect(p.appliesTo, p.id).toEqual(['text', 'button'])
  })

  it('there is a real choice of text animations', () => {
    expect(PRESETS.filter((p) => p.category === 'Text reveal').length).toBeGreaterThanOrEqual(10)
  })
})
