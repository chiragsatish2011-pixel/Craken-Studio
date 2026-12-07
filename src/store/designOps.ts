import { currentTheme, type Theme } from '../model/blocks'
import { restyleProject } from '../model/restyle'
import { SHAPE_INFO, isVectorNode, type VectorShape } from '../model/shapes'
import type { Project } from '../model/types'
import { addNode } from './ops'
import { useProject } from './project'

/**
 * Design actions shared by the panels and the command palette, so a shape or a
 * style kit behaves the same wherever the designer reaches for it.
 */

export const newSeed = () => 1 + Math.floor(Math.random() * 99999)

/** Drop a decorative shape on the page, in the site's accent unless a colour is given. */
export function insertShape(kind: VectorShape, fill?: string) {
  const doc = useProject.getState().doc
  if (!doc) return
  const square = kind !== 'squiggle' && kind !== 'arch'
  addNode('shape', {
    name: SHAPE_INFO[kind].label,
    props: { shape: kind, ...(kind === 'blob' ? { seed: newSeed() } : {}) },
    style: { fill: fill ?? currentTheme(doc).accent, w: kind === 'squiggle' ? 320 : 240, h: square ? 240 : kind === 'arch' ? 300 : 72, radius: 0 },
  })
}

/** Give every seeded shape in `ids` a new outline, as one undo step. */
export function shuffleShapes(ids: string[]) {
  useProject.getState().commit('Shuffle shape', (d) => {
    for (const id of ids) {
      const n = d.nodes[id]
      if (n && isVectorNode(n) && SHAPE_INFO[n.props.shape as VectorShape].seeded) n.props.seed = newSeed()
    }
  })
}

/** Restyle the whole site to another kit. Returns the number of layers that changed. */
export function applyStyleKit(to: Theme): number {
  const doc = useProject.getState().doc
  if (!doc) return 0
  const from = currentTheme(doc)
  if (from.name === to.name) return 0
  let changed = 0
  useProject.getState().commit(`Style kit: ${to.name}`, (d) => void (changed = restyleProject(d as Project, from, to)))
  return changed
}
