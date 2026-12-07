import { beforeEach, describe, expect, it } from 'vitest'
import { THEMES, TEMPLATES, currentTheme, projectFromTemplate } from '../src/model/blocks'
import { useProject } from '../src/store/project'
import { useUI } from '../src/store/ui'
import { applyStyleKit, insertShape, shuffleShapes } from '../src/store/designOps'
import { commandById } from '../src/editor/commands'

const load = (id: string) => {
  const p = projectFromTemplate(TEMPLATES.find((t) => t.id === id)!)
  useProject.getState().load(p)
  useUI.getState().set({ pageId: p.pages[0].id, breakpoint: 'desktop', selection: [] })
  return p
}

describe('design actions', () => {
  beforeEach(() => void load('meadow'))

  it('inserts a centred shape in the accent colour, selected', () => {
    insertShape('star')
    const id = useUI.getState().selection[0]
    const n = useProject.getState().doc!.nodes[id]
    expect(n.props.shape).toBe('star')
    expect(n.style.fill).toBe(THEMES.meadow.accent)
    const parent = useProject.getState().doc!.nodes[n.parent!]
    expect(n.style.x + n.style.w / 2).toBeCloseTo((parent.style.wMode === 'fill' ? 1440 : parent.style.w) / 2, -1)
  })

  it('shuffles only seeded shapes in one undo step', () => {
    const doc = useProject.getState().doc!
    const blob = Object.values(doc.nodes).find((n) => n.props.shape === 'blob')!
    const before = blob.props.seed
    const steps = useProject.getState().past.length
    shuffleShapes([blob.id])
    expect(useProject.getState().doc!.nodes[blob.id].props.seed).not.toBe(before)
    expect(useProject.getState().past.length).toBe(steps + 1)
  })

  it('applies a style kit and undoes it as one step', () => {
    expect(applyStyleKit(THEMES.bloom)).toBeGreaterThan(5)
    expect(currentTheme(useProject.getState().doc!).name).toBe('Bloom')
    expect(applyStyleKit(THEMES.bloom)).toBe(0)
    useProject.getState().undo()
    expect(currentTheme(useProject.getState().doc!).name).toBe('Meadow')
  })

  it('exposes shapes and kits in the command palette', () => {
    expect(commandById('shape.add.blob')).toBeTruthy()
    const kit = commandById('site.kit.meadow')!
    expect(kit.when!()).toBe(false)
    expect(commandById('site.kit.ink')!.when!()).toBe(true)
  })
})
