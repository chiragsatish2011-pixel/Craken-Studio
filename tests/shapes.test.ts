import { describe, expect, it } from 'vitest'
import { SHAPE_INFO, VECTOR_SHAPES, isVectorNode, shapePath, shapePoints, shapeSVG } from '../src/model/shapes'
import { createNode } from '../src/model/factory'

describe('decorative shapes', () => {
  it('draws every kind as finite path data', () => {
    for (const k of VECTOR_SHAPES) {
      const d = shapePath(k, undefined, 42)
      expect(d.startsWith('M')).toBe(true)
      expect(d).not.toMatch(/NaN|Infinity/)
    }
  })

  it('is deterministic for a seed and varies across seeds', () => {
    expect(shapePath('blob', 6, 7)).toBe(shapePath('blob', 6, 7))
    expect(shapePath('blob', 6, 7)).not.toBe(shapePath('blob', 6, 8))
  })

  it('clamps point counts to each shape range', () => {
    expect(shapePoints('star', 999)).toBe(SHAPE_INFO.star.points![1])
    expect(shapePoints('burst', -3)).toBe(SHAPE_INFO.burst.points![0])
    expect(shapePoints('flower', NaN)).toBe(SHAPE_INFO.flower.points![2])
  })

  it('renders fills in currentColor and squiggles as strokes', () => {
    const blob = createNode('shape', {}, { shape: 'blob', seed: 3 })
    const sq = createNode('shape', {}, { shape: 'squiggle', weight: 12 })
    expect(isVectorNode(blob)).toBe(true)
    expect(shapeSVG(blob)).toContain('fill="currentColor"')
    expect(shapeSVG(sq)).toContain('stroke-width="12"')
    expect(isVectorNode(createNode('shape', {}, { shape: 'rect' }))).toBe(false)
  })
})

describe('shape export', () => {
  it('writes the SVG into the exported page and colours it through CSS color', async () => {
    const { projectFromTemplate, TEMPLATES } = await import('../src/model/blocks')
    const { renderNodeHTML } = await import('../src/export/html')
    const { nodeDecls } = await import('../src/export/css')
    const p = projectFromTemplate(TEMPLATES.find((t) => t.id === 'meadow')!)
    const blob = Object.values(p.nodes).find((n) => n.props.shape === 'blob')!
    const html = renderNodeHTML(p, blob.id, (s) => s ?? '')
    expect(html).toContain('<svg class="ck-shape"')
    expect(html).toContain('aria-hidden="true"')
    const d = nodeDecls(p, blob, 'desktop') as Record<string, string>
    expect(d.color).toBe(blob.style.fill)
    expect(d.background).toBeUndefined()
    expect(d['border-radius']).toBeUndefined()
  })
})
