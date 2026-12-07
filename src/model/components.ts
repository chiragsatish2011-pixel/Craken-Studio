import { produce, type Draft } from 'immer'
import { uid } from '../lib/id'
import { cloneSubtree, descendants, removeNode } from './tree'
import type { CrakenNode, Project } from './types'

/**
 * Components, instances and variants.
 *
 * A main component is an ordinary node on the canvas with `props.component`.
 * Mains that share `component.set` are the variants of one component; each
 * variant names its values (`{ State: 'Hover', Size: 'Large' }`).
 *
 * An instance is a copy whose root has `props.instanceOf` (the main it copies)
 * and whose every node has `props.master` (the main node it mirrors).
 *
 * Overrides need no bookkeeping. When a main changes, each mirrored field of
 * an instance follows it only if the instance still had the main's previous
 * value; a field the instance changed is its own and is kept. That is the
 * behaviour designers know from Figma, read straight from the undo snapshots.
 *
 * Everything here is pure: (old project, new project) -> synced project.
 */

export interface ComponentInfo {
  /** id shared by every variant of one component */
  set: string
  /** the component's name (the same on every variant) */
  name: string
  /** this variant's value for each property, e.g. { State: 'Hover' } */
  values: Record<string, string>
}

/** props that describe component identity and are never mirrored onto instances */
const IDENTITY = new Set(['component', 'instanceOf', 'master'])
/** an instance keeps its own place on the page */
const OWN_ROOT_STYLE = new Set(['x', 'y'])

export const isMain = (n: CrakenNode | undefined) => !!n?.props.component
export const isInstance = (n: CrakenNode | undefined) => !!n?.props.instanceOf

/** The main component a node belongs to (itself or an ancestor), if any. */
export function mainOf(p: Project, id: string): string | null {
  let cur: CrakenNode | undefined = p.nodes[id]
  while (cur) {
    if (cur.props.component) return cur.id
    cur = cur.parent ? p.nodes[cur.parent] : undefined
  }
  return null
}

/** The instance root a node belongs to (itself or an ancestor), if any. */
export function instanceRootOf(p: Project, id: string): string | null {
  let cur: CrakenNode | undefined = p.nodes[id]
  while (cur) {
    if (cur.props.instanceOf) return cur.id
    if (!cur.props.master) return null
    cur = cur.parent ? p.nodes[cur.parent] : undefined
  }
  return null
}

/** Every variant (main) of a component set, in a stable order. */
export function variantsOf(p: Project, set: string): CrakenNode[] {
  return Object.values(p.nodes)
    .filter((n) => n.props.component?.set === set)
    .sort(byPlace)
}

/** Variants read like a Figma component set: top to bottom, then left to right; the first is the default. */
const byPlace = (a: CrakenNode, b: CrakenNode) => a.style.y - b.style.y || a.style.x - b.style.x || a.id.localeCompare(b.id)

export interface ComponentSet {
  set: string
  name: string
  variants: CrakenNode[]
  /** property name -> its values, in first-seen order */
  properties: Record<string, string[]>
}

export function componentSets(p: Project): ComponentSet[] {
  const by = new Map<string, CrakenNode[]>()
  for (const n of Object.values(p.nodes)) if (n.props.component) by.set(n.props.component.set, [...(by.get(n.props.component.set) ?? []), n])
  return [...by.entries()]
    .map(([set, vs]) => {
      vs.sort(byPlace)
      const properties: Record<string, string[]> = {}
      for (const v of vs)
        for (const [k, val] of Object.entries(v.props.component!.values)) {
          const list = (properties[k] ??= [])
          if (!list.includes(val)) list.push(val)
        }
      return { set, name: vs[0].props.component!.name, variants: vs, properties }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** The variant of `set` whose values best match `want` (exact first, then most matches). */
export function findVariant(p: Project, set: string, want: Record<string, string>): CrakenNode | null {
  let best: CrakenNode | null = null
  let score = -1
  for (const v of variantsOf(p, set)) {
    const vals = v.props.component!.values
    const s = Object.entries(want).filter(([k, x]) => vals[k] === x).length
    if (s > score) (best = v), (score = s)
  }
  return best
}

// ---------------------------------------------------------------- creating

/** Turn a node into a main component (in a draft). */
export function makeMain(d: Draft<Project>, id: string, name?: string) {
  const n = d.nodes[id]
  if (!n || n.props.component || n.props.master) return
  n.props.component = { set: uid('cs'), name: name ?? n.name, values: {} }
}

/**
 * Copy a main into a new instance (not yet inserted). The copy mirrors the
 * main node for node, and nested instances inside the main stay linked to
 * their own components.
 */
export function instantiate(p: Project, mainId: string): { rootId: string; nodes: CrakenNode[] } {
  const ids = [mainId, ...descendants(p, mainId)]
  const out = cloneSubtree(p, mainId)
  out.nodes.forEach((n, i) => {
    n.props.master = ids[i]
    if (n.props.component) delete n.props.component
  })
  const root = out.nodes[0]
  root.props.instanceOf = mainId
  return out
}

/** Cut every link from an instance to its main. It becomes plain layers. */
export function detach(d: Draft<Project>, rootId: string) {
  for (const id of [rootId, ...descendants(d as Project, rootId)]) {
    const n = d.nodes[id]
    if (!n) continue
    // a nested instance inside the detached one keeps its own link
    if (id !== rootId && n.props.instanceOf) continue
    delete n.props.master
    if (id === rootId) delete n.props.instanceOf
  }
}

/**
 * After a subtree was cloned (duplicate, paste): a copied main becomes an
 * instance of its original, as in Figma, so there is still one source of truth.
 * Without the original (pasted from another project) it stays a main in a new set.
 */
export function afterClone(d: Draft<Project>, origIds: string[], cloneIds: string[]) {
  // a copy of a layer inside an instance is the instance's own layer, not a second mirror
  const top = d.nodes[cloneIds[0]]
  if (top?.props.master) {
    const nestedInstance = !!top.props.instanceOf
    delete top.props.master
    if (!nestedInstance) for (const id of cloneIds.slice(1)) if (d.nodes[id] && !instanceRootOf(d as Project, id)) delete d.nodes[id].props.master
  }
  origIds.forEach((orig, i) => {
    const c = d.nodes[cloneIds[i]]
    if (!c?.props.component) return
    if (d.nodes[orig]?.props.component) {
      const sub = [cloneIds[i], ...descendants(d as Project, cloneIds[i])]
      const src = [orig, ...descendants(d as Project, orig)]
      if (sub.length === src.length) {
        sub.forEach((id, j) => (d.nodes[id].props.master = src[j]))
        delete c.props.component
        c.props.instanceOf = orig
        return
      }
    }
    c.props.component = { ...c.props.component, set: uid('cs') }
  })
}

// ---------------------------------------------------------------- syncing

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
// drafts are proxies (structuredClone refuses them); the document is plain JSON by design
const copy = <T,>(v: T): T => (v === undefined || v === null || typeof v !== "object" ? v : (JSON.parse(JSON.stringify(v)) as T))

/** Mains touched between two versions of the project, and mains that were deleted. */
function dirtyMains(before: Project, after: Project): { changed: Set<string>; gone: Set<string> } {
  const changed = new Set<string>()
  const gone = new Set<string>()
  if (before.nodes === after.nodes) return { changed, gone }
  const seen = new Set<string>()
  const visit = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    const inAfter = after.nodes[id]
    const m = inAfter ? mainOf(after, id) : mainOf(before, id)
    if (!m) return
    if (after.nodes[m]?.props.component) changed.add(m)
    else gone.add(m)
  }
  for (const id in after.nodes) if (after.nodes[id] !== before.nodes[id]) visit(id)
  for (const id in before.nodes) if (!after.nodes[id]) visit(id)
  return { changed, gone }
}

/**
 * Bring instances up to date after an edit. `before` is the project as it was
 * before the edit (its mains are the "old" values overrides are judged by).
 * Nested components settle within a few passes.
 */
export function syncComponents(before: Project, after: Project): Project {
  let prev = before
  let cur = after
  for (let pass = 0; pass < 6; pass++) {
    const { changed, gone } = dirtyMains(prev, cur)
    if (!changed.size && !gone.size) break
    const old = prev
    const next = produce(cur, (d) => {
      for (const n of Object.values(d.nodes)) {
        const mainId = n.props.instanceOf
        if (!mainId) continue
        // an instance inside another instance is kept up to date by its outer one
        if (n.parent && d.nodes[n.parent]?.props.master) continue
        if (gone.has(mainId) || !d.nodes[mainId]) detach(d, n.id)
        else if (changed.has(mainId)) mirror(d, old, n.id, mainId, true)
      }
    })
    prev = cur
    cur = next
  }
  return cur
}

/** Mirror one main node onto one instance node, keeping the instance's own changes. */
function mirror(d: Draft<Project>, old: Project, instId: string, mainId: string, isRootNode: boolean) {
  const inst = d.nodes[instId]
  const main = d.nodes[mainId]
  if (!inst || !main) return
  const was = old.nodes[mainId]
  const follows = (mine: unknown, before: unknown) => !was || same(mine, before)

  if (follows(inst.name, was?.name)) inst.name = main.name
  if (follows(inst.animations, was?.animations)) inst.animations = copy(main.animations) as typeof inst.animations

  const props = inst.props as Record<string, unknown>
  const mProps = main.props as Record<string, unknown>
  const wProps = (was?.props ?? {}) as Record<string, unknown>
  for (const k of new Set([...Object.keys(mProps), ...Object.keys(wProps)])) {
    if (IDENTITY.has(k)) continue
    if (!follows(props[k], wProps[k])) continue
    if (mProps[k] === undefined) delete props[k]
    else props[k] = copy(mProps[k])
  }

  const style = inst.style as unknown as Record<string, unknown>
  const mStyle = main.style as unknown as Record<string, unknown>
  const wStyle = (was?.style ?? {}) as unknown as Record<string, unknown>
  for (const k of Object.keys(mStyle)) {
    if (isRootNode && OWN_ROOT_STYLE.has(k)) continue
    if (follows(style[k], wStyle[k])) style[k] = copy(mStyle[k])
  }

  for (const bp of ['tablet', 'mobile'] as const) {
    const o = (inst.overrides[bp] ?? {}) as Record<string, unknown>
    const mo = (main.overrides[bp] ?? {}) as Record<string, unknown>
    const wo = (was?.overrides[bp] ?? {}) as Record<string, unknown>
    for (const k of new Set([...Object.keys(mo), ...Object.keys(wo)])) {
      if (isRootNode && OWN_ROOT_STYLE.has(k)) continue
      if (!follows(o[k], wo[k])) continue
      if (mo[k] === undefined) delete o[k]
      else o[k] = copy(mo[k])
    }
    if (Object.keys(o).length) inst.overrides[bp] = o
    else delete inst.overrides[bp]
  }

  // children: follow the main's structure, keep layers the instance added itself
  const byMaster = new Map<string, string>()
  for (const c of inst.children) {
    const m = d.nodes[c]?.props.master
    if (m) byMaster.set(m, c)
  }
  const kids: string[] = []
  for (const mc of main.children) {
    const existing = byMaster.get(mc)
    if (existing) {
      byMaster.delete(mc)
      mirror(d, old, existing, mc, false)
      kids.push(existing)
    } else {
      const { rootId, nodes } = instantiate(d as Project, mc)
      for (const n of nodes) d.nodes[n.id] = n
      const r = d.nodes[rootId]
      r.parent = instId
      // only a main's own nested instances are instances; plain layers just mirror
      if (!d.nodes[mc].props.instanceOf) delete r.props.instanceOf
      else r.props.instanceOf = d.nodes[mc].props.instanceOf
      kids.push(rootId)
    }
  }
  for (const leftover of byMaster.values()) removeNode(d as Project, leftover) // removed from the main
  for (const c of inst.children) if (!d.nodes[c]?.props.master && d.nodes[c]) kids.push(c) // added in the instance
  inst.children = kids
}

/** Put every field of an instance back to its main (keeps its position). */
export function resetInstance(d: Draft<Project>, rootId: string) {
  const mainId = d.nodes[rootId]?.props.instanceOf
  if (!mainId || !d.nodes[mainId]) return
  // judging against the instance itself makes every field "follow"
  const self = JSON.parse(JSON.stringify(d)) as Project
  for (const id of [rootId, ...descendants(self, rootId)]) {
    const m = self.nodes[id].props.master
    if (m) self.nodes[m] = { ...self.nodes[id], id: m, children: self.nodes[m]?.children ?? [] }
  }
  mirror(d, self, rootId, mainId, true)
}

/**
 * Switch an instance to another variant, keeping what was overridden: fields
 * the instance changed carry over to the layer with the same name path.
 */
export function swapVariant(d: Draft<Project>, rootId: string, toMainId: string) {
  const inst = d.nodes[rootId]
  const fromMain = inst?.props.instanceOf
  if (!inst || !fromMain || fromMain === toMainId || !d.nodes[toMainId]) return
  const p = d as Project
  const path = (id: string, top: string) => {
    const parts: string[] = []
    let cur = p.nodes[id]
    while (cur && cur.id !== top) {
      parts.unshift(cur.name)
      cur = p.nodes[cur.parent!]
    }
    return parts.join('/')
  }
  // collect the old instance's overrides, keyed by layer path
  const overrides = new Map<string, { props: Record<string, unknown>; style: Record<string, unknown> }>()
  for (const id of [rootId, ...descendants(p, rootId)]) {
    const n = p.nodes[id]
    const m = n.props.master ? p.nodes[n.props.master] : undefined
    if (!m) continue
    const o = { props: {} as Record<string, unknown>, style: {} as Record<string, unknown> }
    for (const [k, v] of Object.entries(n.props)) if (!IDENTITY.has(k) && !same(v, (m.props as Record<string, unknown>)[k])) o.props[k] = copy(v)
    for (const [k, v] of Object.entries(n.style)) if (!(id === rootId && OWN_ROOT_STYLE.has(k)) && !same(v, (m.style as unknown as Record<string, unknown>)[k])) o.style[k] = v
    if (Object.keys(o.props).length || Object.keys(o.style).length) overrides.set(path(id, rootId), o)
  }
  const { x, y } = inst.style
  const parent = inst.parent!
  const index = p.nodes[parent].children.indexOf(rootId)
  const name = inst.name
  const renamed = name !== p.nodes[fromMain].name
  removeNode(p, rootId)
  const { rootId: fresh, nodes } = instantiate(p, toMainId)
  // keep the id so selection, links and interactions that point at it survive
  const idMap = new Map([[fresh, rootId]])
  for (const n of nodes) {
    const id = idMap.get(n.id) ?? n.id
    n.id = id
    n.parent = n.parent && idMap.has(n.parent) ? idMap.get(n.parent)! : n.parent
    n.children = n.children.map((c) => idMap.get(c) ?? c)
    d.nodes[id] = n
  }
  const root = d.nodes[rootId]
  root.parent = parent
  root.style.x = x
  root.style.y = y
  if (renamed) root.name = name
  d.nodes[parent].children.splice(index, 0, rootId)
  for (const id of [rootId, ...descendants(p, rootId)]) {
    const o = overrides.get(path(id, rootId))
    if (!o) continue
    Object.assign(d.nodes[id].props, o.props)
    Object.assign(d.nodes[id].style, o.style)
  }
}

/** Is this node a mirrored layer inside an instance (not the instance itself)? Such layers can be hidden or restyled, not removed. */
export const isLockedInInstance = (n: CrakenNode | undefined) => !!n?.props.master && !n.props.instanceOf
