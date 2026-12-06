import { uid } from '../lib/id'
import type { CrakenNode, Project } from './types'

/** Pure helpers that operate on an (immer draft of a) Project. */

export function descendants(p: Project, id: string, out: string[] = []): string[] {
  const n = p.nodes[id]
  if (!n) return out
  for (const c of n.children) {
    out.push(c)
    descendants(p, c, out)
  }
  return out
}

export function ancestors(p: Project, id: string): string[] {
  const out: string[] = []
  let cur = p.nodes[id]?.parent
  while (cur) {
    out.push(cur)
    cur = p.nodes[cur]?.parent ?? null
  }
  return out
}

export function pageOf(p: Project, id: string) {
  const chain = [id, ...ancestors(p, id)]
  return p.pages.find((pg) => chain.includes(pg.rootId)) ?? null
}

export function isRoot(p: Project, id: string) {
  return p.pages.some((pg) => pg.rootId === id)
}

export function insertNode(p: Project, node: CrakenNode, parentId: string, index?: number) {
  const parent = p.nodes[parentId]
  if (!parent) throw new Error(`parent ${parentId} missing`)
  node.parent = parentId
  p.nodes[node.id] = node
  if (index === undefined || index < 0 || index > parent.children.length) parent.children.push(node.id)
  else parent.children.splice(index, 0, node.id)
}

export function removeNode(p: Project, id: string) {
  const n = p.nodes[id]
  if (!n || isRoot(p, id)) return
  for (const d of descendants(p, id)) delete p.nodes[d]
  if (n.parent) {
    const parent = p.nodes[n.parent]
    if (parent) parent.children = parent.children.filter((c) => c !== id)
  }
  delete p.nodes[id]
}

export function moveNode(p: Project, id: string, newParent: string, index: number) {
  const n = p.nodes[id]
  if (!n || !n.parent || id === newParent || descendants(p, id).includes(newParent)) return
  const old = p.nodes[n.parent]
  const oldIdx = old.children.indexOf(id)
  old.children.splice(oldIdx, 1)
  const target = p.nodes[newParent]
  let i = index
  if (old === target && oldIdx < index) i -= 1
  i = Math.max(0, Math.min(target.children.length, i))
  target.children.splice(i, 0, id)
  n.parent = newParent
}

/** Deep clone a subtree with fresh ids (node, animation, track and keyframe ids). */
export function cloneSubtree(p: Project, id: string): { rootId: string; nodes: CrakenNode[] } {
  const map = new Map<string, string>()
  const ids = [id, ...descendants(p, id)]
  for (const i of ids) map.set(i, uid())
  const nodes = ids.map((i) => {
    const src = JSON.parse(JSON.stringify(p.nodes[i])) as CrakenNode
    src.id = map.get(i)!
    src.parent = src.parent && map.has(src.parent) ? map.get(src.parent)! : src.parent
    src.children = src.children.map((c) => map.get(c)!)
    src.animations = src.animations.map((a) => ({
      ...a,
      id: uid('an'),
      tracks: a.tracks.map((t) => ({ ...t, id: uid('tr'), keyframes: t.keyframes.map((k) => ({ ...k, id: uid('kf') })) })),
    }))
    return src
  })
  return { rootId: map.get(id)!, nodes }
}

/** Absolute position of a node inside its page root, at a resolved style lookup. */
export function absolutePosition(
  p: Project,
  id: string,
  styleOf: (n: CrakenNode) => { x: number; y: number },
): { x: number; y: number } {
  let x = 0
  let y = 0
  let cur: CrakenNode | undefined = p.nodes[id]
  while (cur && cur.parent) {
    const s = styleOf(cur)
    x += s.x
    y += s.y
    cur = p.nodes[cur.parent]
  }
  return { x, y }
}
