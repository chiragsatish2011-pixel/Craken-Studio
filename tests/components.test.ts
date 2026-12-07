import { describe, expect, it } from 'vitest'
import { produce, type Draft } from 'immer'
import { createNode, createProject } from '../src/model/factory'
import { descendants, insertNode, removeNode } from '../src/model/tree'
import { afterClone, componentSets, detach, instantiate, makeMain, resetInstance, swapVariant, syncComponents } from '../src/model/components'
import { cloneSubtree } from '../src/model/tree'
import type { Project } from '../src/model/types'

/** what the store does: apply an edit, then sync instances */
const edit = (p: Project, fn: (d: Draft<Project>) => void) => syncComponents(p, produce(p, fn))

function setup() {
  let p = createProject('C')
  const section = p.nodes[p.pages[0].rootId].children[0]
  const card = createNode('frame', { x: 0, y: 0, w: 300, h: 200, fill: '#ffffff' })
  card.name = 'Card'
  const label = createNode('text', { x: 20, y: 20, w: 200, h: 30, color: '#111111' }, { text: 'Hello' })
  label.name = 'Label'
  p = produce(p, (d) => {
    insertNode(d, card, section)
    insertNode(d, label, card.id)
    makeMain(d, card.id)
  })
  let instId = ''
  p = edit(p, (d) => {
    const { rootId, nodes } = instantiate(d as Project, card.id)
    for (const n of nodes) d.nodes[n.id] = n
    d.nodes[rootId].parent = section
    d.nodes[section].children.push(rootId)
    d.nodes[rootId].style.x = 500
    instId = rootId
  })
  const instLabel = () => p.nodes[p.nodes[instId].children[0]]
  return { get p() { return p }, set p(v) { p = v }, card: card.id, label: label.id, instId, instLabel, section }
}

describe('components', () => {
  it('instances follow edits to the main', () => {
    const s = setup()
    s.p = edit(s.p, (d) => void (d.nodes[s.card].style.fill = '#ff0000'))
    s.p = edit(s.p, (d) => void (d.nodes[s.label].props.text = 'Hi there'))
    expect(s.p.nodes[s.instId].style.fill).toBe('#ff0000')
    expect(s.instLabel().props.text).toBe('Hi there')
    expect(s.p.nodes[s.instId].style.x).toBe(500) // keeps its own position
  })

  it('keeps what an instance changed', () => {
    const s = setup()
    const il = s.instLabel().id
    s.p = edit(s.p, (d) => void (d.nodes[il].props.text = 'Mine'))
    s.p = edit(s.p, (d) => {
      d.nodes[s.label].props.text = 'Main text'
      d.nodes[s.label].style.color = '#0000ff'
    })
    expect(s.instLabel().props.text).toBe('Mine')
    expect(s.instLabel().style.color).toBe('#0000ff')
  })

  it('adds and removes layers when the main does, and keeps layers the instance added', () => {
    const s = setup()
    const extra = createNode('shape', { x: 0, y: 0, w: 10, h: 10 })
    s.p = edit(s.p, (d) => insertNode(d, createNode('shape', { x: 0, y: 0, w: 10, h: 10 }), s.instId))
    s.p = edit(s.p, (d) => insertNode(d, extra, s.card))
    const kids = s.p.nodes[s.instId].children.map((c) => s.p.nodes[c])
    expect(kids.map((k) => k.props.master ?? 'own')).toEqual([s.label, extra.id, 'own'])
    s.p = edit(s.p, (d) => removeNode(d as Project, s.label))
    expect(s.p.nodes[s.instId].children).toHaveLength(2)
  })

  it('resets overrides', () => {
    const s = setup()
    const il = s.instLabel().id
    s.p = edit(s.p, (d) => void (d.nodes[il].props.text = 'Mine'))
    s.p = edit(s.p, (d) => resetInstance(d, s.instId))
    expect(s.instLabel().props.text).toBe('Hello')
    expect(s.p.nodes[s.instId].style.x).toBe(500)
  })

  it('detaches instances when the main is deleted', () => {
    const s = setup()
    s.p = edit(s.p, (d) => removeNode(d as Project, s.card))
    expect(s.p.nodes[s.instId].props.instanceOf).toBeUndefined()
    expect(s.instLabel().props.master).toBeUndefined()
    expect(s.instLabel().props.text).toBe('Hello')
  })

  it('detaches on request', () => {
    const s = setup()
    s.p = edit(s.p, (d) => detach(d, s.instId))
    s.p = edit(s.p, (d) => void (d.nodes[s.label].props.text = 'Changed'))
    expect(s.instLabel().props.text).toBe('Hello')
  })

  it('swaps variants and carries overrides by layer name', () => {
    const s = setup()
    let hover = ''
    s.p = edit(s.p, (d) => {
      d.nodes[s.card].props.component!.values = { State: 'Default' }
      const { rootId, nodes } = cloneSubtree(d as Project, s.card)
      for (const n of nodes) d.nodes[n.id] = n
      d.nodes[s.section].children.push(rootId)
      d.nodes[rootId].props.component = { ...d.nodes[s.card].props.component!, values: { State: 'Hover' } }
      d.nodes[rootId].style.fill = '#000000'
      d.nodes[rootId].style.y = 400
      hover = rootId
    })
    expect(componentSets(s.p)[0].properties).toEqual({ State: ['Default', 'Hover'] })
    const il = s.instLabel().id
    s.p = edit(s.p, (d) => void (d.nodes[il].props.text = 'Mine'))
    s.p = edit(s.p, (d) => swapVariant(d, s.instId, hover))
    const inst = s.p.nodes[s.instId]
    expect(inst.props.instanceOf).toBe(hover)
    expect(inst.style.fill).toBe('#000000')
    expect(inst.style.x).toBe(500)
    expect(s.instLabel().props.text).toBe('Mine')
  })

  it('turns a duplicated main into an instance', () => {
    const s = setup()
    let copyId = ''
    s.p = edit(s.p, (d) => {
      const { rootId, nodes } = cloneSubtree(d as Project, s.card)
      for (const n of nodes) d.nodes[n.id] = n
      d.nodes[s.section].children.push(rootId)
      d.nodes[rootId].parent = s.section
      afterClone(d, [s.card, ...descendants(d as Project, s.card)], [rootId, ...descendants(d as Project, rootId)])
      copyId = rootId
    })
    expect(s.p.nodes[copyId].props.instanceOf).toBe(s.card)
    expect(componentSets(s.p)[0].variants).toHaveLength(1)
  })

  it('updates instances nested in other components', () => {
    const s = setup()
    // a "Row" main containing an instance of Card, and an instance of Row
    let rowInst = ''
    s.p = edit(s.p, (d) => {
      const row = createNode('frame', { x: 0, y: 400, w: 800, h: 300 })
      insertNode(d, row, s.section)
      makeMain(d, row.id)
      const { rootId, nodes } = instantiate(d as Project, s.card)
      for (const n of nodes) d.nodes[n.id] = n
      d.nodes[rootId].parent = row.id
      d.nodes[row.id].children.push(rootId)
    })
    const rowId = Object.values(s.p.nodes).find((n) => n.props.component && n.id !== s.card)!.id
    s.p = edit(s.p, (d) => {
      const { rootId, nodes } = instantiate(d as Project, rowId)
      for (const n of nodes) d.nodes[n.id] = n
      d.nodes[rootId].parent = s.section
      d.nodes[s.section].children.push(rootId)
      rowInst = rootId
    })
    s.p = edit(s.p, (d) => void (d.nodes[s.label].props.text = 'Deep'))
    const deepLabel = descendants(s.p, rowInst).map((id) => s.p.nodes[id]).find((n) => n.type === 'text')!
    expect(deepLabel.props.text).toBe('Deep')
  })
})
