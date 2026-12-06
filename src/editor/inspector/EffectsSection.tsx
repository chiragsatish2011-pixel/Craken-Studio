import { X } from 'lucide-react'
import { useMemo } from 'react'
import { EFFECT_KEYFRAMES, effectCSS, effectDef, EFFECTS, newEffect, type Effect, type EffectKind } from '../../model/effects'
import { createNode, resolveStyle } from '../../model/factory'
import type { CrakenNode } from '../../model/types'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { ColorField, NumberField, Row, Section } from '../controls/controls'

/**
 * Effects picker. Every tile is a live miniature rendered by the very same
 * effectCSS() the canvas and the exporter use, so the picker cannot promise
 * something the published site does not do.
 */
export function EffectsSection({ nodes }: { nodes: CrakenNode[] }) {
  const types = new Set(nodes.map((n) => n.type))
  const options = EFFECTS.filter((e) => [...types].every((t) => e.types.includes(t)))
  const current = nodes[0].props.effect
  const same = nodes.every((n) => n.props.effect?.kind === current?.kind)
  const active = same ? current : undefined
  const ids = nodes.map((n) => n.id)

  const write = (label: string, fn: (fx: Effect | undefined, n: CrakenNode) => Effect | undefined) =>
    useProject.getState().commit(label, (d) => {
      for (const id of ids) {
        const n = d.nodes[id]
        const next = fn(n.props.effect ? { ...n.props.effect, colors: [...n.props.effect.colors] } : undefined, n)
        if (next) n.props.effect = next
        else delete n.props.effect
      }
    })

  const demos = useDemoCSS(options.map((o) => o.kind))
  if (!options.length) return null
  const groups = [...new Set(options.map((o) => o.group))]

  return (
    <Section
      title="Effects"
      id="effects"
      actions={
        active && (
          <button className="icon-btn sm" aria-label="Remove effect" title="Remove effect" onClick={() => write('Remove effect', () => undefined)}>
            <X size={13} />
          </button>
        )
      }
    >
      <style>{demos}</style>
      {groups.map((g) => (
        <div key={g} className="fx-group">
          <span className="fx-group-h">{g}</span>
          <div className="fx-grid" role="radiogroup" aria-label={`${g} effects`}>
            {options
              .filter((o) => o.group === g)
              .map((o) => (
                <button
                  key={o.kind}
                  role="radio"
                  aria-checked={active?.kind === o.kind}
                  className={`fx-tile${active?.kind === o.kind ? ' is-on' : ''}`}
                  title={o.description}
                  onClick={() => write(active?.kind === o.kind ? 'Remove effect' : `${o.name} effect`, (fx, n) => (fx?.kind === o.kind ? undefined : newEffect(o.kind, resolveStyle(n, useUI.getState().breakpoint).color)))}
                >
                  <span className="fx-demo" aria-hidden="true">
                    <span className={`${o.group === 'Text' ? 'fx-sample-text' : 'fx-sample-surface'} fx-demo-${o.kind}`}>{o.group === 'Text' ? 'Aa' : ''}</span>
                  </span>
                  <span className="fx-name">{o.name}</span>
                </button>
              ))}
          </div>
        </div>
      ))}
      {active && <EffectControls fx={active} write={write} />}
      {!same && <p className="hint">The selection uses different effects. Pick one to apply it to all.</p>}
    </Section>
  )
}

function EffectControls({ fx, write }: { fx: Effect; write: (label: string, fn: (fx: Effect | undefined) => Effect | undefined) => void }) {
  const def = effectDef(fx.kind)
  const patch = (label: string, p: Partial<Effect>) => write(label, (cur) => (cur ? { ...cur, ...p } : cur))
  return (
    <div className="fx-controls">
      <p className="hint">{def.description}</p>
      {def.colorLabels.map((label, i) => (
        <Row key={label} label={label}>
          <ColorField
            label={`${def.name} ${label.toLowerCase()} colour`}
            value={fx.colors[i] ?? def.defaults.colors[i]}
            onCommit={(v) =>
              write('Effect colour', (cur) => {
                if (!cur) return cur
                const colors = [...cur.colors]
                colors[i] = v
                return { ...cur, colors }
              })
            }
          />
        </Row>
      ))}
      <Row cols={def.animated ? 2 : 1}>
        {def.animated && (
          <NumberField label="Speed" title="Seconds per cycle; 0 holds it still" value={fx.speed} min={0} max={60} step={0.5} unit="s" onCommit={(v) => patch('Effect speed', { speed: v })} />
        )}
        <NumberField label="Amount" title="Strength, 0 to 1" value={fx.intensity} min={0} max={1} step={0.05} onCommit={(v) => patch('Effect amount', { intensity: v })} />
      </Row>
    </div>
  )
}

/** CSS for the picker's miniatures, built with the real effect compiler. */
function useDemoCSS(kinds: EffectKind[]) {
  return useMemo(() => {
    const rules = kinds.map((k) => {
      const def = effectDef(k)
      const n = createNode(def.group === 'Text' ? 'text' : 'frame', {}, { effect: newEffect(k) })
      // demos animate a little faster so the motion reads at thumbnail size
      if (n.props.effect!.speed) n.props.effect!.speed = Math.max(1.5, n.props.effect!.speed / 2)
      // faint, section-sized patterns vanish in a 58px tile: strengthen them a little
      if (k === 'grid' || k === 'dots') n.props.effect!.intensity = 0.45
      // and shrink section-sized lengths (blur radius, pattern cells) to tile size
      return effectCSS(n, `.fx-demo-${k}`, '#c9cfdb')
        .replace(/blur\(60px\)/g, 'blur(9px)')
        .replace(/background-size:48px 48px/g, 'background-size:9px 9px')
        .replace(/background-size:22px 22px/g, 'background-size:6px 6px')
        .replace(/background-size:200px/g, 'background-size:60px')
    })
    return [EFFECT_KEYFRAMES, ...rules].join('\n')
  }, [kinds.join()]) // eslint-disable-line react-hooks/exhaustive-deps
}
