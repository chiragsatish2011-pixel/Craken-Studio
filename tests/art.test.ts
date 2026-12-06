import { describe, expect, it } from 'vitest'
import { ART_PALETTES, artSVG, themeArt } from '../src/model/art'
import { BLOCKS, TEMPLATES, THEMES, projectFromTemplate } from '../src/model/blocks'

describe('starter art', () => {
  it('is deterministic for a seed', () => {
    const o = { palette: ART_PALETTES[0].colors, seed: 42 }
    expect(artSVG(o)).toBe(artSVG(o))
    expect(artSVG(o)).not.toBe(artSVG({ ...o, seed: 43 }))
  })

  it('gives light themes light palettes and dark themes dark ones', () => {
    const lightBases = ART_PALETTES.filter((p) => p.light).map((p) => encodeURIComponent(p.colors[0]))
    for (let i = 0; i < 6; i++) {
      expect(lightBases.some((b) => themeArt(false, i).includes(b))).toBe(true)
      expect(lightBases.some((b) => themeArt(true, i).includes(b))).toBe(false)
    }
  })
})

describe('templates', () => {
  it('only reference blocks and themes that exist', () => {
    for (const t of TEMPLATES) {
      expect(THEMES[t.theme], t.id).toBeTruthy()
      for (const b of t.blocks) expect(BLOCKS.some((x) => x.id === b), `${t.id}:${b}`).toBe(true)
    }
  })

  it('build into a project with every image filled', () => {
    for (const t of TEMPLATES) {
      const p = projectFromTemplate(t)
      const images = Object.values(p.nodes).filter((n) => n.type === 'image')
      for (const img of images) expect(img.props.src, t.id).toMatch(/^data:image\/svg\+xml/)
    }
  })
})
