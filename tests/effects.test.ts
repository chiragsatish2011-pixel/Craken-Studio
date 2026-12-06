import { describe, expect, it } from 'vitest'
import { EFFECT_KEYFRAMES, EFFECTS, effectCSS, newEffect, usesEffectKeyframes } from '../src/model/effects'
import { createNode } from '../src/model/factory'
import type { NodeType } from '../src/model/types'

const node = (type: NodeType, kind: Parameters<typeof newEffect>[0]) => createNode(type, {}, { effect: newEffect(kind) })

describe('effects', () => {
  it('every effect compiles for every type it claims to support', () => {
    for (const def of EFFECTS)
      for (const t of def.types) {
        const css = effectCSS(node(t, def.kind), '.n-x', '#111111')
        expect(css, `${def.kind} on ${t}`).toContain('.n-x')
      }
  })

  it('ignores effects on node types they do not suit', () => {
    expect(effectCSS(node('frame', 'shine'), '.n-x', '#000')).toBe('')
    expect(effectCSS(node('text', 'aurora'), '.n-x', '#000')).toBe('')
  })

  it('stops every animated effect for reduced motion, and only animated ones', () => {
    for (const def of EFFECTS) {
      const css = effectCSS(node(def.types[0], def.kind), '.n-x', '#000')
      expect(css.includes('prefers-reduced-motion'), def.kind).toBe(def.animated)
    }
  })

  it('a speed of 0 holds the effect still', () => {
    const n = node('text', 'shine')
    n.props.effect!.speed = 0
    const css = effectCSS(n, '.n-x', '#000')
    expect(css).not.toContain('animation:')
    expect(css).not.toContain('prefers-reduced-motion')
    expect(usesEffectKeyframes([n])).toBe(false)
  })

  it('rejects colours that could break out of the rule', () => {
    const n = node('text', 'gradient-text')
    n.props.effect!.colors = ['red;}body{display:none', '</style><script>', 'rgb(1 2 3 / 50%)']
    const css = effectCSS(n, '.n-x', '#000')
    expect(css).not.toMatch(/[;{}<>]\s*body|<\/?s/)
    expect(css).toContain('#7c5cff') // fell back to the default
    expect(css).toContain('rgb(1 2 3 / 50%)') // a real colour is kept
  })

  it('new effects take their colours from the ink they land on', () => {
    // dark ink = light page: the shine keeps the words their own colour
    expect(newEffect('shine', '#181814').colors[0]).toBe('#181814')
    // light ink = dark page: the ink becomes the shine itself
    expect(newEffect('shine', '#ffffff').colors[1]).toBe('#ffffff')
    expect(newEffect('grid', '#222').colors).toEqual(['#222'])
    // a colour we cannot read keeps the catalogue defaults
    expect(newEffect('shine', 'var(--x)').colors).toEqual(['#9aa0ad', '#ffffff'])
  })

  it('keyframes are only needed when something animates', () => {
    expect(usesEffectKeyframes([node('frame', 'grid')])).toBe(false)
    expect(usesEffectKeyframes([node('frame', 'aurora')])).toBe(true)
    expect(EFFECT_KEYFRAMES).toContain('@keyframes ck-fx-orbit')
  })
})
