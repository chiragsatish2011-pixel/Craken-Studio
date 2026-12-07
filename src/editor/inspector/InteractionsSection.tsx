import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { interactionDef, INTERACTIONS, newInteraction, type Interaction, type InteractionKind } from '../../model/interactions'
import type { CrakenNode } from '../../model/types'
import { mountInteractions } from '../../runtime/interactions'
import { useProject } from '../../store/project'
import { ColorField, Row, Section, Slider } from '../controls/controls'

/**
 * Interactions picker. Each tile is a small card driven by the very runtime the
 * published site loads, so hovering a tile shows exactly what visitors get.
 * Scroll interactions cannot be felt inside a panel, so their tiles loop a
 * short drawing of the movement instead.
 */
export function InteractionsSection({ nodes }: { nodes: CrakenNode[] }) {
  const types = new Set(nodes.map((n) => n.type))
  const options = INTERACTIONS.filter((d) => [...types].every((t) => d.types.includes(t)))
  const ids = nodes.map((n) => n.id)
  const list = nodes[0].props.interactions ?? []
  const has = (k: InteractionKind) => nodes.every((n) => n.props.interactions?.some((i) => i.kind === k))
  const demoRoot = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = demoRoot.current
    if (!root) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    // demos run a little stronger than the defaults so they read at tile size
    const entries = options
      .filter((o) => o.group !== 'Scroll')
      .map((o) => ({ id: `ixdemo-${o.kind}`, ix: [{ ...newInteraction(o.kind), strength: Math.min(1, o.defaults.strength * 1.4) }] }))
    return mountInteractions(root.ownerDocument, entries, { reducedMotion: reduced })
  }, [options.map((o) => o.kind).join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const write = (label: string, fn: (list: Interaction[]) => Interaction[]) =>
    useProject.getState().commit(label, (d) => {
      for (const id of ids) {
        const n = d.nodes[id]
        const next = fn((n.props.interactions ?? []).map((i) => ({ ...i })))
        if (next.length) n.props.interactions = next
        else delete n.props.interactions
      }
    })

  const toggle = (k: InteractionKind) => {
    const def = interactionDef(k)
    if (has(k)) write(`Remove ${def.name.toLowerCase()}`, (l) => l.filter((i) => i.kind !== k))
    else write(`Add ${def.name.toLowerCase()}`, (l) => [...l.filter((i) => i.kind !== k), newInteraction(k)])
  }

  const scrub = (k: InteractionKind, key: 'strength' | 'smooth', label: string) => ({
    onScrubStart: () => useProject.getState().begin(label),
    onScrub: (v: number) =>
      useProject.getState().preview((d) => {
        for (const id of ids) {
          const it = d.nodes[id]?.props.interactions?.find((i) => i.kind === k)
          if (it) it[key] = v
        }
      }),
    onScrubEnd: () => useProject.getState().end(),
  })

  if (!options.length) return null
  const groups = [...new Set(options.map((o) => o.group))]

  return (
    <Section
      title="Interactions"
      id="interactions"
      actions={
        list.length > 0 && (
          <button className="icon-btn sm" aria-label="Remove all interactions" title="Remove all interactions" onClick={() => write('Remove interactions', () => [])}>
            <X size={13} />
          </button>
        )
      }
    >
      <div ref={demoRoot} className="ix-picker">
        {groups.map((g) => (
          <div key={g} className="fx-group">
            <span className="fx-group-h">{g}</span>
            <div className="fx-grid" role="group" aria-label={`${g} interactions`}>
              {options
                .filter((o) => o.group === g)
                .map((o) => (
                  <button key={o.kind} aria-pressed={has(o.kind)} className={`fx-tile ix-tile${has(o.kind) ? ' is-on' : ''}`} title={o.description} onClick={() => toggle(o.kind)}>
                    <span className="fx-demo ix-demo" aria-hidden="true">
                      <span className={`ix-card ix-card-${o.kind}`} data-ck={`ixdemo-${o.kind}`}>
                        {o.kind === 'look-at' ? <span className="ix-arrow" /> : null}
                      </span>
                    </span>
                    <span className="fx-name">{o.name}</span>
                  </button>
                ))}
            </div>
          </div>
        ))}
      </div>
      {list.length > 0 && (
        <div className="ix-list">
          {list.map((it) => {
            const def = interactionDef(it.kind)
            return (
              <div key={it.kind} className="ix-item">
                <div className="ix-item-h">
                  <b>{def.name}</b>
                  <button className="icon-btn sm" aria-label={`Remove ${def.name}`} title={`Remove ${def.name}`} onClick={() => toggle(it.kind)}>
                    <X size={12} />
                  </button>
                </div>
                <p className="hint">{def.description}</p>
                <Row label={def.strengthLabel}>
                  <Slider aria-label={`${def.name} ${def.strengthLabel.toLowerCase()}`} value={it.strength} min={0} max={1} {...scrub(it.kind, 'strength', `${def.name} ${def.strengthLabel.toLowerCase()}`)} />
                </Row>
                <Row label="Smooth">
                  <Slider aria-label={`${def.name} smoothing`} value={it.smooth} min={0} max={1} {...scrub(it.kind, 'smooth', `${def.name} smoothing`)} />
                </Row>
                {def.usesColor && (
                  <Row label="Colour">
                    <ColorField
                      label={`${def.name} colour`}
                      value={it.color ?? '#ffffff'}
                      onCommit={(v) => write(`${def.name} colour`, (l) => l.map((i) => (i.kind === it.kind ? { ...i, color: v } : i)))}
                    />
                  </Row>
                )}
              </div>
            )
          })}
          <p className="hint">Interactions play in Preview and on the published site; the canvas stays still while you edit. Visitors who ask for reduced motion only get press, drag and ripple.</p>
        </div>
      )}
    </Section>
  )
}
