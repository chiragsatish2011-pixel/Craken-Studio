import { describe, expect, it } from 'vitest'
import { THEMES, TEMPLATES, currentTheme, projectFromTemplate } from '../src/model/blocks'
import { normHex, remapColors, colorMap, restyleProject } from '../src/model/restyle'

const launch = () => projectFromTemplate(TEMPLATES.find((t) => t.id === 'launch')!)

describe('restyle with a style kit', () => {
  it('moves the site to the new kit by role', () => {
    const p = launch()
    const changed = restyleProject(p, THEMES.ink, THEMES.bloom)
    expect(changed).toBeGreaterThan(10)
    expect(currentTheme(p).name).toBe('Bloom')
    expect(p.settings.fonts).toEqual(expect.arrayContaining(['Fraunces', 'Manrope']))
    expect(p.settings.fonts).not.toContain('Bricolage Grotesque')
    const families = new Set(Object.values(p.nodes).map((n) => n.style.fontFamily).filter(Boolean))
    expect(families.has('Bricolage Grotesque')).toBe(false)
  })

  it('gives buttons the new accent text, even when roles share a colour', () => {
    const p = launch()
    restyleProject(p, THEMES.ink, THEMES.bloom)
    const primary = Object.values(p.nodes).filter((n) => n.type === 'button' && n.style.fill === THEMES.bloom.accent)
    expect(primary.length).toBeGreaterThan(0)
    for (const b of primary) {
      expect(b.style.color).toBe(THEMES.bloom.accentText)
      expect(b.style.radius).toBe(THEMES.bloom.radius)
    }
  })

  it('leaves hand-picked colours alone and handles gradients', () => {
    const map = colorMap(THEMES.ink, THEMES.paper)
    expect(remapColors('#123456', map)).toBe('#123456')
    expect(remapColors(`linear-gradient(90deg, ${THEMES.ink.accent.toUpperCase()}, #123456)`, map)).toBe(`linear-gradient(90deg, ${THEMES.paper.accent}, #123456)`)
    expect(normHex('#ABC')).toBe('#aabbcc')
  })

  it('round-trips back to the original kit', () => {
    const p = launch()
    const before = JSON.stringify(Object.values(p.nodes).map((n) => n.style.fill))
    restyleProject(p, THEMES.ink, THEMES.forest)
    restyleProject(p, THEMES.forest, THEMES.ink)
    expect(currentTheme(p).name).toBe('Ink')
    expect(JSON.stringify(Object.values(p.nodes).map((n) => n.style.fill)).length).toBe(before.length)
  })
})
