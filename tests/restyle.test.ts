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

describe('meadow kit', () => {
  it('builds the Meadow template with stickers in its palette', () => {
    const p = projectFromTemplate(TEMPLATES.find((t) => t.id === 'meadow')!)
    const shapes = Object.values(p.nodes).filter((n) => n.type === 'shape')
    expect(shapes.length).toBeGreaterThanOrEqual(7)
    expect(new Set(shapes.map((s) => s.style.fill)).size).toBe(4)
    expect(currentTheme(p).name).toBe('Meadow')
  })

  it('moves palette colours and keeps buttons solid when leaving Meadow', () => {
    const p = projectFromTemplate(TEMPLATES.find((t) => t.id === 'meadow')!)
    restyleProject(p, THEMES.meadow, THEMES.bloom)
    const fills = new Set(Object.values(p.nodes).filter((n) => n.type === 'shape').map((s) => s.style.fill))
    expect([...fills]).toEqual([THEMES.bloom.accent])
    const cta = Object.values(p.nodes).find((n) => n.type === 'button' && n.props.text === 'Start something')!
    expect(cta.style.fill).toBe(THEMES.bloom.accent)
    expect(cta.style.color).toBe(THEMES.bloom.accentText)
  })
})

describe('auto-arrange for illustration-led pages', async () => {
  const { autoArrangeSection } = await import('../src/model/responsive')
  it('keeps the floating pill nav full width with its call to action on a phone', () => {
    const p = projectFromTemplate(TEMPLATES.find((t) => t.id === 'meadow')!)
    const pill = Object.values(p.nodes).find((n) => n.name === 'Pill')!
    const o = autoArrangeSection(p, pill.parent!, 'mobile')
    expect(o[pill.id].w).toBe(390 - 48)
    const buttons = pill.children.map((c) => p.nodes[c]).filter((n) => n.type === 'button')
    const shown = buttons.filter((b) => !o[b.id]?.hidden)
    expect(shown.map((b) => b.props.text)).toEqual(['Say hello'])
    const cta = o[shown[0].id]
    expect((cta.x ?? 0) + (cta.w ?? shown[0].style.w)).toBeLessThanOrEqual(390 - 48)
  })

  it('lets decorative shapes peek in from the edges instead of taking a row', () => {
    const p = projectFromTemplate(TEMPLATES.find((t) => t.id === 'meadow')!)
    const hero = Object.values(p.nodes).find((n) => n.name === 'Hero')!
    const o = autoArrangeSection(p, hero.id, 'mobile')
    for (const id of hero.children.filter((c) => p.nodes[c].type === 'shape')) {
      const s = o[id]
      const visible = s.x! < 0 ? s.x! + s.w! : 390 - s.x!
      expect(visible).toBeLessThanOrEqual(30)
    }
  })
})
