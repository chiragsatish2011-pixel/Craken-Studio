import { ArrowUpRight, Component, Diamond, Plus, RotateCcw, Unlink, X } from 'lucide-react'
import { useState } from 'react'
import { componentSets, instanceRootOf, variantsOf } from '../../model/components'
import type { CrakenNode } from '../../model/types'
import {
  addProperty,
  addVariant,
  detachSelection,
  goToMain,
  removeProperty,
  renameComponent,
  renameProperty,
  resetInstances,
  setInstanceVariant,
  setVariantValue,
} from '../../store/componentOps'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { Row, Section, Select } from '../controls/controls'

/**
 * The top of the Design tab for anything component-related:
 * - a main component: its name, its variants and their properties
 * - an instance: which variant it shows, reset and detach
 * - a layer inside an instance: where it comes from
 */
export function ComponentSection({ nodes }: { nodes: CrakenNode[] }) {
  const doc = useProject((s) => s.doc)!
  const node = nodes[0]
  if (nodes.length === 1 && node.props.component) return <MainPanel node={node} />
  const instances = nodes.filter((n) => n.props.instanceOf && doc.nodes[n.props.instanceOf])
  if (instances.length === nodes.length && instances.length) return <InstancePanel nodes={instances} />
  const root = nodes.length === 1 ? instanceRootOf(doc, node.id) : null
  if (root && root !== node.id) {
    const main = doc.nodes[doc.nodes[root].props.instanceOf!]
    return (
      <div className="cmp-strip">
        <Diamond size={13} className="cmp-ico" />
        <span>
          Part of <b>{main?.props.component?.name ?? 'an instance'}</b>. Changes here stay on this copy.
        </span>
        <button className="btn sm" onClick={() => useUI.getState().select([root])}>
          Select instance
        </button>
      </div>
    )
  }
  return null
}

function MainPanel({ node }: { node: CrakenNode }) {
  const doc = useProject((s) => s.doc)!
  const info = node.props.component!
  const set = componentSets(doc).find((s) => s.set === info.set)
  const instances = Object.values(doc.nodes).filter((n) => set?.variants.some((v) => v.id === n.props.instanceOf)).length
  const [adding, setAdding] = useState(false)
  if (!set) return null
  const props = Object.keys(set.properties)
  return (
    <Section title="Component" id="component" actions={<span className="cmp-badge">{set.variants.length > 1 ? `${set.variants.length} variants` : 'Main'}</span>}>
      <div className="cmp-head">
        <span className="cmp-glyph">
          <Component size={15} />
        </span>
        <input
          className="input cmp-name"
          key={info.name}
          defaultValue={info.name}
          aria-label="Component name"
          onKeyDown={(e) => (e.stopPropagation(), e.key === 'Enter' && (e.target as HTMLInputElement).blur())}
          onBlur={(e) => e.target.value !== info.name && renameComponent(info.set, e.target.value)}
        />
      </div>
      <p className="hint">
        {instances ? `${instances} ${instances === 1 ? 'copy follows' : 'copies follow'} this main. ` : 'Place copies from Insert → Components. '}
        Edit it here and every copy updates; what a copy changed itself is kept.
      </p>

      {props.map((p) => (
        <Row key={p} label={<PropName set={info.set} name={p} />}>
          <div className="cmp-prop">
            <input
              className="input"
              key={`${node.id}-${info.values[p]}`}
              defaultValue={info.values[p] ?? ''}
              aria-label={`${p} value for this variant`}
              onKeyDown={(e) => (e.stopPropagation(), e.key === 'Enter' && (e.target as HTMLInputElement).blur())}
              onBlur={(e) => e.target.value !== info.values[p] && setVariantValue(node.id, p, e.target.value)}
            />
            <button className="icon-btn sm" title={`Remove property “${p}”`} aria-label={`Remove property ${p}`} onClick={() => removeProperty(info.set, p)}>
              <X size={12} />
            </button>
          </div>
        </Row>
      ))}

      {adding ? (
        <input
          className="input"
          autoFocus
          placeholder="Property name, e.g. State"
          aria-label="New property name"
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') setAdding(false)
          }}
          onBlur={(e) => {
            if (e.target.value.trim()) addProperty(info.set, e.target.value)
            setAdding(false)
          }}
        />
      ) : null}

      <div className="cmp-actions">
        <button className="btn sm" onClick={() => addVariant(node.id)}>
          <Plus size={12} /> Add variant
        </button>
        <button className="btn sm" onClick={() => setAdding(true)}>
          <Plus size={12} /> Property
        </button>
      </div>

      {set.variants.length > 1 && (
        <div className="cmp-variants" role="list" aria-label="Variants">
          {set.variants.map((v) => (
            <button key={v.id} role="listitem" className={`cmp-variant${v.id === node.id ? ' is-on' : ''}`} onClick={() => useUI.getState().select([v.id])}>
              <Diamond size={11} />
              <span>{Object.values(v.props.component!.values).join(', ') || v.name}</span>
            </button>
          ))}
        </div>
      )}
    </Section>
  )
}

function PropName({ set, name }: { set: string; name: string }) {
  return (
    <input
      className="cmp-propname"
      key={name}
      defaultValue={name}
      aria-label={`Rename property ${name}`}
      onKeyDown={(e) => (e.stopPropagation(), e.key === 'Enter' && (e.target as HTMLInputElement).blur())}
      onBlur={(e) => renameProperty(set, name, e.target.value)}
    />
  )
}

function InstancePanel({ nodes }: { nodes: CrakenNode[] }) {
  const doc = useProject((s) => s.doc)!
  const main = doc.nodes[nodes[0].props.instanceOf!]
  const info = main.props.component!
  const sameSet = nodes.every((n) => doc.nodes[n.props.instanceOf!]?.props.component?.set === info.set)
  const set = componentSets(doc).find((s) => s.set === info.set)
  const ids = nodes.map((n) => n.id)
  const overridden = nodes.some((n) => hasOverrides(doc, n.id))
  return (
    <Section title="Instance" id="instance" actions={<span className="cmp-badge is-inst">{info.name}</span>}>
      {sameSet &&
        set &&
        Object.entries(set.properties).map(([p, values]) => (
          <Row key={p} label={p}>
            <Select aria-label={p} value={info.values[p] ?? values[0]} options={values.map((v) => ({ value: v, label: v }))} onChange={(v) => setInstanceVariant(ids, p, v)} />
          </Row>
        ))}
      {sameSet && set && !Object.keys(set.properties).length && variantsOf(doc, info.set).length === 1 && (
        <p className="hint">Add variants on the main component to switch between states, sizes or themes here.</p>
      )}
      <div className="cmp-actions">
        {nodes.length === 1 && (
          <button className="btn sm" onClick={() => goToMain(nodes[0].id)}>
            Main component <ArrowUpRight size={12} />
          </button>
        )}
        <button className="btn sm" aria-label="Reset overrides" disabled={!overridden} title={overridden ? 'Put every change back to the main' : 'Nothing changed on this copy'} onClick={() => resetInstances(ids)}>
          <RotateCcw size={12} /> Reset
        </button>
        <button className="btn sm" aria-label="Detach instance" title="Detach (Ctrl+Alt+B)" onClick={detachSelection}>
          <Unlink size={12} /> Detach
        </button>
      </div>
    </Section>
  )
}

/** Does any mirrored layer of this instance differ from its main? (positions of the instance itself do not count) */
function hasOverrides(doc: ReturnType<typeof useProject.getState>['doc'] & object, rootId: string): boolean {
  const stack = [rootId]
  while (stack.length) {
    const id = stack.pop()!
    const n = doc.nodes[id]
    const m = n?.props.master ? doc.nodes[n.props.master] : undefined
    if (n && m) {
      const { x: _x, y: _y, ...a } = n.style
      const { x: _mx, y: _my, ...b } = m.style
      const pa = { ...n.props, master: 0, instanceOf: 0, component: 0 }
      const pb = { ...m.props, master: 0, instanceOf: 0, component: 0 }
      if (canon(id === rootId ? a : n.style) !== canon(id === rootId ? b : m.style)) return true
      if (canon(pa) !== canon(pb)) return true
    }
    if (n) stack.push(...n.children)
  }
  return false
}

/** JSON with sorted keys, so two equal objects built in a different order compare equal */
function canon(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'u'
  if (Array.isArray(v)) return `[${v.map(canon).join()}]`
  return `{${Object.keys(v).sort().map((k) => `${k}:${canon((v as Record<string, unknown>)[k])}`).join()}}`
}
