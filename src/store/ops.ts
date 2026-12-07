import type { Draft } from 'immer'
import { createNode, createPage, createSection, resolveStyle } from '../model/factory'
import { cloneSubtree, descendants, insertNode, isRoot, moveNode, removeNode } from '../model/tree'
import type { Animation, Breakpoint, CrakenNode, NodeProps, NodeType, Project, Style } from '../model/types'
import { uid, slugify } from '../lib/id'
import { getDoc, useProject } from './project'
import { useUI } from './ui'
import { afterClone, isLockedInInstance } from '../model/components'
import { toast } from '../editor/toast'

/** Editor commands. Each is one undoable step unless called inside a gesture transaction. */

const commit = (label: string, fn: (d: Draft<Project>) => void) => useProject.getState().commit(label, fn)

/** Write style keys to the right layer: desktop base, or the active breakpoint's overrides. */
export function writeStyle(n: Draft<CrakenNode>, patch: Partial<Style>, bp: Breakpoint) {
  if (bp === 'desktop') Object.assign(n.style, patch)
  else {
    n.overrides[bp] ??= {}
    Object.assign(n.overrides[bp]!, patch)
  }
}

export function setStyle(ids: string[], patch: Partial<Style>, label = 'Edit style') {
  const bp = useUI.getState().breakpoint
  commit(label, (d) => {
    for (const id of ids) {
      const n = d.nodes[id]
      if (n) writeStyle(n, patch, bp)
    }
  })
}

/** Gesture-friendly variant: no history entry until the transaction ends. */
export function previewStyle(ids: string[], patch: Partial<Style> | ((n: CrakenNode) => Partial<Style>)) {
  const bp = useUI.getState().breakpoint
  useProject.getState().preview((d) => {
    for (const id of ids) {
      const n = d.nodes[id]
      if (n) writeStyle(n, typeof patch === 'function' ? patch(n as CrakenNode) : patch, bp)
    }
  })
}

export function resetOverride(ids: string[], keys: (keyof Style)[]) {
  const bp = useUI.getState().breakpoint
  if (bp === 'desktop') return
  commit('Reset to inherited', (d) => {
    for (const id of ids) {
      const o = d.nodes[id]?.overrides[bp]
      if (o) for (const k of keys) delete o[k]
    }
  })
}

export function setProps(ids: string[], patch: Partial<NodeProps>, label = 'Edit content') {
  commit(label, (d) => {
    for (const id of ids) if (d.nodes[id]) Object.assign(d.nodes[id].props, patch)
  })
}

export function rename(id: string, name: string) {
  commit('Rename layer', (d) => {
    if (d.nodes[id]) d.nodes[id].name = name.trim() || d.nodes[id].name
  })
}

export function setLocked(id: string, locked: boolean) {
  commit(locked ? 'Lock layer' : 'Unlock layer', (d) => {
    if (d.nodes[id]) d.nodes[id].locked = locked
  })
}

export function toggleHidden(id: string) {
  const doc = getDoc()
  const bp = useUI.getState().breakpoint
  const n = doc.nodes[id]
  if (!n) return
  setStyle([id], { hidden: !resolveStyle(n, bp).hidden }, 'Toggle visibility')
}

/** Pick the container a new node should go into: selected frame, the selection's parent, or the first section. */
export function insertionParent(doc: Project, pageRoot: string): string {
  const sel = useUI.getState().selection
  const first = sel[0] ? doc.nodes[sel[0]] : null
  if (first) {
    if (first.type === 'frame' && !isRoot(doc, first.id)) return first.id
    if (first.parent && !isRoot(doc, first.parent)) return first.parent
    if (first.parent && isRoot(doc, first.parent) && first.type === 'frame') return first.id
  }
  const root = doc.nodes[pageRoot]
  const section = root.children.find((c) => doc.nodes[c]?.type === 'frame')
  return section ?? pageRoot
}

export function addNode(type: NodeType, opts: { parent?: string; style?: Partial<Style>; props?: NodeProps; name?: string } = {}): string | null {
  const doc = useProject.getState().doc
  const { pageId, breakpoint } = useUI.getState()
  const page = doc?.pages.find((p) => p.id === pageId)
  if (!doc || !page) return null
  const parentId = opts.parent ?? insertionParent(doc, page.rootId)
  const parent = doc.nodes[parentId]
  const ps = resolveStyle(parent, breakpoint)
  const node = createNode(type, {}, opts.props)
  if (opts.name) node.name = opts.name
  Object.assign(node.style, opts.style)
  // centre in the parent by default, using the final size so a sized layer lands in the middle
  const pw = parent.id === page.rootId ? 1440 : ps.wMode === 'fill' ? (breakpoint === 'desktop' ? 1440 : breakpoint === 'tablet' ? 834 : 390) : ps.w
  if (opts.style?.x === undefined) node.style.x = Math.max(0, Math.round((pw - node.style.w) / 2))
  if (opts.style?.y === undefined) node.style.y = Math.max(0, Math.round((ps.h - node.style.h) / 2))
  if (breakpoint !== 'desktop') {
    // placed for the viewport being edited; larger breakpoints keep the centred default
    node.overrides[breakpoint] = { x: node.style.x, y: node.style.y }
  }
  commit(`Add ${node.name}`, (d) => insertNode(d, node, parentId))
  useUI.getState().select([node.id])
  return node.id
}

export function addSection(name = 'Section', h = 800) {
  const doc = useProject.getState().doc
  const { pageId } = useUI.getState()
  const page = doc?.pages.find((p) => p.id === pageId)
  if (!doc || !page) return
  const s = createSection(name, h)
  const sel = useUI.getState().selection[0]
  const root = doc.nodes[page.rootId]
  const idx = sel ? root.children.indexOf(sel) : -1
  commit('Add section', (d) => insertNode(d, s, page.rootId, idx >= 0 ? idx + 1 : undefined))
  useUI.getState().select([s.id])
}

export function deleteSelection() {
  const doc = useProject.getState().doc
  const all = useUI.getState().selection.filter((id) => doc?.nodes[id] && !isRoot(doc, id) && !doc.nodes[id].locked)
  // a layer inside an instance mirrors its main: hide it, or remove it from the main
  const sel = all.filter((id) => !isLockedInInstance(doc?.nodes[id]))
  if (all.length > sel.length) toast('Layers inside an instance can be hidden, not deleted. Remove them from the main component.', 'info')
  if (!doc || !sel.length) return
  commit(sel.length > 1 ? `Delete ${sel.length} layers` : 'Delete layer', (d) => sel.forEach((id) => removeNode(d, id)))
  useUI.getState().select([])
}

export function duplicateSelection(offset = 24) {
  const doc = useProject.getState().doc
  const sel = useUI.getState().selection.filter((id) => doc && !isRoot(doc, id))
  if (!doc || !sel.length) return
  const created: string[] = []
  commit('Duplicate', (d) => {
    for (const id of sel) {
      const src = d.nodes[id]
      if (!src?.parent) continue
      const { rootId, nodes } = cloneSubtree(d as Project, id)
      for (const n of nodes) d.nodes[n.id] = n
      afterClone(d, [id, ...descendants(d as Project, id)], nodes.map((n) => n.id))
      const parent = d.nodes[src.parent]
      parent.children.splice(parent.children.indexOf(id) + 1, 0, rootId)
      d.nodes[rootId].parent = src.parent
      d.nodes[rootId].name = src.name
      const parentStack = parent.style.layout === 'stack'
      if (!parentStack && !isRoot(d as Project, src.parent)) {
        d.nodes[rootId].style.x += offset
        d.nodes[rootId].style.y += offset
      }
      created.push(rootId)
    }
  })
  useUI.getState().select(created)
}

// ---------------------------------------------------------------- clipboard

const CLIP_KEY = 'craken-clipboard'
export function copySelection() {
  const doc = useProject.getState().doc
  const sel = useUI.getState().selection.filter((id) => doc && !isRoot(doc, id))
  if (!doc || !sel.length) return
  const payload = sel.map((id) => {
    const ids = [id, ...descendants(doc, id)]
    return { rootId: id, nodes: ids.map((i) => doc.nodes[i]) }
  })
  const assets = Object.fromEntries(
    payload.flatMap((p) => p.nodes.map((n) => n.props.src?.startsWith('asset:') ? n.props.src.slice(6) : null)).filter(Boolean).map((a) => [a!, doc.assets[a!]]),
  )
  try {
    sessionStorage.setItem(CLIP_KEY, JSON.stringify({ payload, assets }))
  } catch {
    /* quota */
  }
}

export function paste() {
  const raw = sessionStorage.getItem(CLIP_KEY)
  const doc = useProject.getState().doc
  const { pageId } = useUI.getState()
  const page = doc?.pages.find((p) => p.id === pageId)
  if (!raw || !doc || !page) return
  const { payload, assets } = JSON.parse(raw) as { payload: { rootId: string; nodes: CrakenNode[] }[]; assets: Project['assets'] }
  const target = insertionParent(doc, page.rootId)
  const created: string[] = []
  commit('Paste', (d) => {
    for (const [k, v] of Object.entries(assets)) if (v && !d.assets[k]) d.assets[k] = v
    for (const item of payload) {
      const tmp: Project = { ...(d as Project), nodes: Object.fromEntries(item.nodes.map((n) => [n.id, n])) }
      const { rootId, nodes } = cloneSubtree(tmp, item.rootId)
      for (const n of nodes) d.nodes[n.id] = n
      afterClone(d, [item.rootId, ...descendants(tmp, item.rootId)], nodes.map((n) => n.id))
      d.nodes[rootId].parent = target
      d.nodes[target].children.push(rootId)
      created.push(rootId)
    }
  })
  useUI.getState().select(created)
}

// ---------------------------------------------------------------- structure

export function reorder(id: string, delta: number) {
  const doc = useProject.getState().doc
  const n = doc?.nodes[id]
  if (!doc || !n?.parent) return
  const sib = doc.nodes[n.parent].children
  const i = sib.indexOf(id)
  const j = Math.max(0, Math.min(sib.length - 1, i + delta))
  if (i === j) return
  commit(delta > 0 ? 'Bring forward' : 'Send backward', (d) => moveNode(d, id, n.parent!, j + (j > i ? 1 : 0)))
}

export function moveTo(id: string, parent: string, index: number) {
  commit('Move layer', (d) => moveNode(d, id, parent, index))
}

/** Wrap the selection in a new frame that tightly bounds it. */
export function groupSelection() {
  const doc = useProject.getState().doc
  const bp = useUI.getState().breakpoint
  const sel = useUI.getState().selection
  if (!doc || !sel.length) return
  const parentId = doc.nodes[sel[0]]?.parent
  if (!parentId || sel.some((id) => doc.nodes[id]?.parent !== parentId)) return
  const styles = sel.map((id) => resolveStyle(doc.nodes[id], bp))
  const x = Math.min(...styles.map((s) => s.x))
  const y = Math.min(...styles.map((s) => s.y))
  const r = Math.max(...styles.map((s) => s.x + s.w))
  const b = Math.max(...styles.map((s) => s.y + s.h))
  const frame = createNode('frame', { x, y, w: r - x, h: b - y, fill: 'transparent' })
  frame.name = 'Group'
  const idx = Math.min(...sel.map((id) => doc.nodes[parentId].children.indexOf(id)))
  commit('Group', (d) => {
    insertNode(d, frame, parentId, idx)
    for (const id of sel) {
      moveNode(d, id, frame.id, d.nodes[frame.id].children.length)
      writeStyle(d.nodes[id], { x: resolveStyle(d.nodes[id] as CrakenNode, bp).x - x, y: resolveStyle(d.nodes[id] as CrakenNode, bp).y - y }, bp)
    }
  })
  useUI.getState().select([frame.id])
}

export function ungroup(id: string) {
  const doc = useProject.getState().doc
  const bp = useUI.getState().breakpoint
  const g = doc?.nodes[id]
  if (!doc || !g || g.type !== 'frame' || !g.parent || isRoot(doc, id)) return
  const gs = resolveStyle(g, bp)
  const kids = [...g.children]
  commit('Ungroup', (d) => {
    const parent = d.nodes[g.parent!]
    let idx = parent.children.indexOf(id)
    for (const k of kids) {
      const ks = resolveStyle(d.nodes[k] as CrakenNode, bp)
      moveNode(d, k, g.parent!, ++idx)
      writeStyle(d.nodes[k], { x: ks.x + gs.x, y: ks.y + gs.y }, bp)
    }
    removeNode(d, id)
  })
  useUI.getState().select(kids)
}

// ---------------------------------------------------------------- pages

export function addPage(name: string) {
  const doc = getDoc()
  let slug = slugify(name) || 'page'
  let n = 2
  while (doc.pages.some((p) => p.slug === slug)) slug = `${slugify(name) || 'page'}-${n++}`
  const { page, root } = createPage(doc, name, slug)
  const section = createSection('Section', 900)
  commit('Add page', (d) => {
    d.pages.push(page)
    d.nodes[root.id] = root
    insertNode(d, section, root.id)
  })
  useUI.getState().set({ pageId: page.id, selection: [] })
}

export function deletePage(id: string) {
  const doc = getDoc()
  if (doc.pages.length <= 1) return
  const page = doc.pages.find((p) => p.id === id)
  if (!page) return
  commit('Delete page', (d) => {
    for (const nid of [page.rootId, ...descendants(d as Project, page.rootId)]) delete d.nodes[nid]
    d.pages = d.pages.filter((p) => p.id !== id)
  })
  const next = getDoc().pages[0]
  useUI.getState().set({ pageId: next.id, selection: [] })
}

export function updatePage(id: string, patch: Partial<Project['pages'][number]>) {
  commit('Edit page', (d) => {
    const p = d.pages.find((x) => x.id === id)
    if (!p) return
    if (patch.slug !== undefined && p.slug !== '' ) patch = { ...patch, slug: slugify(patch.slug) || p.slug }
    else if (patch.slug !== undefined) delete patch.slug // home stays at /
    Object.assign(p, patch)
  })
}

// ---------------------------------------------------------------- motion

export function addAnimation(nodeId: string, anim: Animation) {
  commit(`Add ${anim.name}`, (d) => {
    d.nodes[nodeId]?.animations.push(anim)
  })
  useUI.getState().set({ selectedAnim: anim.id, previewToken: Date.now() })
}

/** Swap one animation for another in place (keeps its order), e.g. trying styles in the library. */
export function replaceAnimation(nodeId: string, oldId: string, anim: Animation) {
  commit(`Change to ${anim.name}`, (d) => {
    const n = d.nodes[nodeId]
    if (!n) return
    const i = n.animations.findIndex((a) => a.id === oldId)
    if (i >= 0) n.animations[i] = anim
    else n.animations.push(anim)
  })
  useUI.getState().set({ selectedAnim: anim.id, previewToken: Date.now() })
}

export function updateAnimation(nodeId: string, animId: string, fn: (a: Draft<Animation>) => void, label = 'Edit animation') {
  commit(label, (d) => {
    const a = d.nodes[nodeId]?.animations.find((x) => x.id === animId)
    if (a) fn(a)
  })
}

export function removeAnimation(nodeId: string, animId: string) {
  commit('Remove animation', (d) => {
    const n = d.nodes[nodeId]
    if (n) n.animations = n.animations.filter((a) => a.id !== animId)
  })
}

export function duplicateAnimation(nodeId: string, animId: string) {
  const doc = getDoc()
  const a = doc.nodes[nodeId]?.animations.find((x) => x.id === animId)
  if (!a) return
  const copy: Animation = JSON.parse(JSON.stringify(a))
  copy.id = uid('an')
  copy.name = `${a.name} copy`
  copy.tracks.forEach((t) => {
    t.id = uid('tr')
    t.keyframes.forEach((k) => (k.id = uid('kf')))
  })
  addAnimation(nodeId, copy)
}

export function moveAnimation(nodeId: string, animId: string, delta: number) {
  commit('Reorder animations', (d) => {
    const list = d.nodes[nodeId]?.animations
    if (!list) return
    const i = list.findIndex((a) => a.id === animId)
    const j = i + delta
    if (i < 0 || j < 0 || j >= list.length) return
    const [x] = list.splice(i, 1)
    list.splice(j, 0, x)
  })
}

export function savePreset(nodeId: string, animId: string, name: string) {
  const a = getDoc().nodes[nodeId]?.animations.find((x) => x.id === animId)
  if (!a) return
  commit('Save preset', (d) => {
    d.presets.push({ id: uid('ps'), name, category: 'My presets', animation: JSON.parse(JSON.stringify(a)), createdAt: Date.now() })
  })
}

export function deletePreset(id: string) {
  commit('Delete preset', (d) => {
    d.presets = d.presets.filter((p) => p.id !== id)
  })
}
