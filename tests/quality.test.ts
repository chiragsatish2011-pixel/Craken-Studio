import { describe, expect, it } from 'vitest'
import { produce } from 'immer'
import { createNode, createProject } from '../src/model/factory'
import { insertNode } from '../src/model/tree'
import { applyFix, auditProject, contrast, parseColor } from '../src/quality/audit'
import type { NodeProps, NodeType, Project, Style } from '../src/model/types'

function site() {
  const p = createProject('Audit')
  const section = p.nodes[p.nodes[p.pages[0].rootId].children[0]]
  const add = (type: NodeType, props: NodeProps = {}, style: Partial<Style> = {}) => {
    const n = createNode(type, { x: 0, y: 0, w: 200, h: 60, ...style }, props)
    insertNode(p, n, section.id)
    return n
  }
  return { p, section, add }
}
const rules = (p: Project) => auditProject(p).issues.map((i) => i.rule)

describe('colour maths', () => {
  it('parses hex and rgb', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255, 1])
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toEqual([0, 0, 0, 0.5])
    expect(parseColor('linear-gradient(red, blue)')).toBeNull()
  })
  it('matches the WCAG reference ratios', () => {
    expect(contrast([0, 0, 0, 1], [255, 255, 255, 1])).toBeCloseTo(21, 1)
    expect(contrast([118, 118, 118, 1], [255, 255, 255, 1])).toBeCloseTo(4.54, 1)
  })
})

describe('audit', () => {
  it('flags an image without a description as a blocker', () => {
    const { p, add } = site()
    const img = add('image', { src: 'https://example.com/a.jpg', alt: '' })
    const i = auditProject(p).issues.find((x) => x.rule === 'alt')!
    expect(i.severity).toBe('blocker')
    expect(i.nodeId).toBe(img.id)
  })

  it('measures text contrast against the fill behind it and fixes it', () => {
    const { p, section, add } = site()
    section.style.fill = '#ffffff'
    const t = add('text', { text: 'Pale words', tag: 'p' }, { color: '#cccccc', fontSize: 16 })
    const issue = auditProject(p).issues.find((x) => x.rule === 'contrast')!
    expect(issue.nodeId).toBe(t.id)
    expect(issue.severity).toBe('blocker')
    const fixed = produce(p, (d) => applyFix(d, issue.fix!))
    expect(fixed.nodes[t.id].style.color).toBe('#111111')
    expect(rules(fixed)).not.toContain('contrast')
  })

  it('does not guess contrast over a gradient', () => {
    const { p, section, add } = site()
    section.style.fill = 'linear-gradient(#000, #fff)'
    add('text', { text: 'Over a gradient' }, { color: '#777777' })
    expect(rules(p)).not.toContain('contrast')
  })

  it('checks links', () => {
    const { p, add } = site()
    add('button', { text: 'Go', href: 'javascript:alert(1)' })
    add('button', { text: 'Soon', href: '#' })
    add('button', { text: 'About', href: '/about' })
    const r = rules(p)
    expect(r).toContain('unsafe')
    expect(r).toContain('placeholder')
    expect(r).toContain('dead')
  })

  it('wants one main heading and no skipped levels', () => {
    const { p, add } = site()
    for (const n of Object.values(p.nodes)) if (n.props.tag === 'h1') n.props.tag = 'p'
    expect(rules(p)).toContain('h1')
    add('text', { text: 'Title', tag: 'h1' })
    add('text', { text: 'Deep', tag: 'h3' })
    const r = rules(p)
    expect(r).not.toContain('h1')
    expect(r).toContain('skip')
  })

  it('fixes site settings in one undoable step and scores higher after', () => {
    const { p } = site()
    p.settings.lang = ''
    p.pages[0].title = ''
    const before = auditProject(p)
    const fixes = before.issues.filter((i) => i.fix)
    const after = auditProject(produce(p, (d) => fixes.forEach((i) => applyFix(d, i.fix!))))
    expect(after.issues.filter((i) => i.rule === 'lang' || i.rule === 'title')).toHaveLength(0)
    expect(after.score).toBeGreaterThan(before.score)
  })

  it('weighs heavy media', () => {
    const { p, add } = site()
    p.assets.big = { id: 'big', name: 'hero.png', kind: 'image', mime: 'image/png', data: '', size: 3 * 1024 * 1024 }
    add('image', { src: 'asset:big', alt: 'Hero' })
    const i = auditProject(p).issues.find((x) => x.rule === 'heavy')!
    expect(i.severity).toBe('blocker')
    expect(i.title).toContain('3.0 MB')
  })

  it('keeps issue ids stable across runs', () => {
    const { p, add } = site()
    add('image', { src: 'x.jpg' })
    expect(auditProject(p).issues.map((i) => i.id)).toEqual(auditProject(p).issues.map((i) => i.id))
  })
})
