import { detach, findVariant, instanceRootOf, instantiate, makeMain, resetInstance, swapVariant, variantsOf } from '../model/components'
import { resolveStyle } from '../model/factory'
import { cloneSubtree, isRoot, pageOf } from '../model/tree'
import type { Project } from '../model/types'
import { toast } from '../editor/toast'
import { insertionParent } from './ops'
import { useProject } from './project'
import { useUI } from './ui'

const doc = () => useProject.getState().doc!
const commit = (label: string, fn: Parameters<ReturnType<typeof useProject.getState>['commit']>[1]) => useProject.getState().commit(label, fn)

/** Ctrl+Alt+K: make each selected layer a main component. */
export function createComponents() {
  const d0 = doc()
  const ids = useUI.getState().selection.filter((id) => d0.nodes[id] && !isRoot(d0, id) && !d0.nodes[id].props.component && !d0.nodes[id].props.master)
  if (!ids.length) return toast('Select a layer that is not already a component', 'error')
  commit(ids.length > 1 ? `Create ${ids.length} components` : 'Create component', (d) => ids.forEach((id) => makeMain(d, id)))
  toast(ids.length > 1 ? `${ids.length} components created` : 'Component created. Copies you place stay in sync.', 'ok')
}

/** Place an instance of a main on the current page (below the selection, or in the first section). */
export function insertInstance(mainId: string) {
  const d0 = doc()
  const { pageId } = useUI.getState()
  const page = d0.pages.find((p) => p.id === pageId)
  if (!page || !d0.nodes[mainId]) return
  const parent = insertionParent(d0, page.rootId)
  let created = ''
  commit(`Insert ${d0.nodes[mainId].props.component?.name ?? 'component'}`, (d) => {
    const { rootId, nodes } = instantiate(d as Project, mainId)
    for (const n of nodes) d.nodes[n.id] = n
    const r = d.nodes[rootId]
    r.parent = parent
    d.nodes[parent].children.push(rootId)
    // place it beside the main when they share a parent, otherwise at the top left of the target
    if (d.nodes[mainId].parent === parent) r.style.x = d.nodes[mainId].style.x + d.nodes[mainId].style.w + 40
    else (r.style.x = 40), (r.style.y = 40)
    created = rootId
  })
  useUI.getState().select([created])
}

export function detachSelection() {
  const d0 = doc()
  const roots = [...new Set(useUI.getState().selection.map((id) => instanceRootOf(d0, id)).filter(Boolean))] as string[]
  if (!roots.length) return
  commit('Detach instance', (d) => roots.forEach((id) => detach(d, id)))
}

export function resetInstances(ids: string[]) {
  commit('Reset overrides', (d) => ids.forEach((id) => resetInstance(d, id)))
}

export function goToMain(instanceId: string) {
  const d0 = doc()
  const mainId = d0.nodes[instanceId]?.props.instanceOf
  if (!mainId || !d0.nodes[mainId]) return
  const page = pageOf(d0, mainId)
  if (page) useUI.getState().set({ pageId: page.id })
  useUI.getState().select([mainId])
  requestAnimationFrame(() => document.querySelector(`[data-node="${mainId}"]`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }))
}

/** Switch instances to the variant matching one changed property. */
export function setInstanceVariant(ids: string[], prop: string, value: string) {
  const d0 = doc()
  commit(`${prop}: ${value}`, (d) => {
    for (const id of ids) {
      const inst = d.nodes[id]
      const main = inst?.props.instanceOf ? d.nodes[inst.props.instanceOf] : undefined
      if (!main?.props.component) continue
      const want = { ...main.props.component.values, [prop]: value }
      const to = findVariant(d0, main.props.component.set, want)
      if (to) swapVariant(d, id, to.id)
    }
  })
}

// ---------------------------------------------------------------- variants

/** Add a variant beside the last one: a copy of this main with the first property set to a new value. */
export function addVariant(mainId: string) {
  const d0 = doc()
  const main = d0.nodes[mainId]
  const info = main?.props.component
  if (!main || !info) return
  const vs = variantsOf(d0, info.set)
  let created = ''
  commit('Add variant', (d) => {
    // a component with no properties gets one, so variants can be told apart
    if (!Object.keys(info.values).length) for (const v of vs) d.nodes[v.id].props.component!.values = { Variant: v.id === mainId ? 'Default' : `Variant ${vs.indexOf(v) + 1}` }
    const values = { ...d.nodes[mainId].props.component!.values }
    const key = Object.keys(values)[0]
    const taken = new Set(vs.map((v) => d.nodes[v.id].props.component!.values[key]))
    let n = vs.length + 1
    while (taken.has(`Variant ${n}`)) n++
    values[key] = `Variant ${n}`
    const { rootId, nodes } = cloneSubtree(d as Project, mainId)
    for (const x of nodes) d.nodes[x.id] = x
    const r = d.nodes[rootId]
    r.parent = main.parent
    const sib = d.nodes[main.parent!].children
    const last = vs[vs.length - 1]
    sib.splice(sib.indexOf(last.id) + 1, 0, rootId)
    r.props.component = { ...info, values }
    r.name = `${info.name} / ${values[key]}`
    // under the last variant, so the set reads as a column like a Figma component set
    const ls = resolveStyle(d.nodes[last.id], 'desktop')
    r.style.x = ls.x
    r.style.y = ls.y + ls.h + 32
    created = rootId
  })
  useUI.getState().select([created])
}

export function renameComponent(set: string, name: string) {
  const clean = name.trim()
  if (!clean) return
  commit('Rename component', (d) => {
    for (const v of variantsOf(d as Project, set)) d.nodes[v.id].props.component!.name = clean
  })
}

export function setVariantValue(mainId: string, prop: string, value: string) {
  const clean = value.trim()
  if (!clean) return
  commit(`${prop}: ${clean}`, (d) => {
    const c = d.nodes[mainId]?.props.component
    if (c) c.values = { ...c.values, [prop]: clean }
  })
}

/** Add a property to every variant of a set, each starting at `value`. */
export function addProperty(set: string, prop: string, value = 'Default') {
  const name = prop.trim()
  if (!name) return
  commit('Add property', (d) => {
    for (const v of variantsOf(d as Project, set)) {
      const c = d.nodes[v.id].props.component!
      if (!(name in c.values)) c.values = { ...c.values, [name]: value }
    }
  })
}

export function renameProperty(set: string, from: string, to: string) {
  const name = to.trim()
  if (!name || name === from) return
  commit('Rename property', (d) => {
    for (const v of variantsOf(d as Project, set)) {
      const c = d.nodes[v.id].props.component!
      const next: Record<string, string> = {}
      for (const [k, val] of Object.entries(c.values)) next[k === from ? name : k] = val
      c.values = next
    }
  })
}

export function removeProperty(set: string, prop: string) {
  commit('Remove property', (d) => {
    for (const v of variantsOf(d as Project, set)) {
      const c = d.nodes[v.id].props.component!
      const next = { ...c.values }
      delete next[prop]
      c.values = next
    }
  })
}
