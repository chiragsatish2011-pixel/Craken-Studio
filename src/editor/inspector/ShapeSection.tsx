import { Dices } from 'lucide-react'
import { SHAPE_INFO, VECTOR_SHAPES, isVectorShape, shapePath, shapePoints, type VectorShape } from '../../model/shapes'
import type { CrakenNode, ShapeKind } from '../../model/types'
import { addNode, setProps } from '../../store/ops'
import { useProject } from '../../store/project'
import { NumberField, Row, Section } from '../controls/controls'
import './shapes.css'

/** A small outline of a shape, drawn from the same path the page will use. */
export function ShapeGlyph({ kind, points, seed, size = 22 }: { kind: ShapeKind; points?: number; seed?: number; size?: number }) {
  if (kind === 'rect') return <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><rect x="8" y="8" width="84" height="84" rx="10" fill="currentColor" /></svg>
  if (kind === 'ellipse') return <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="currentColor" /></svg>
  if (!isVectorShape(kind)) return null
  const d = shapePath(kind, points, seed)
  return (
    <svg width={size} height={size} viewBox="-6 -6 112 112" aria-hidden="true">
      {SHAPE_INFO[kind].stroke ? <path d={d} fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" /> : <path d={d} fill="currentColor" />}
    </svg>
  )
}

const newSeed = () => 1 + Math.floor(Math.random() * 99999)

/** Design tab: switch a shape between rectangle, ellipse and the decorative outlines, then tune it. */
export function ShapeSection({ nodes }: { nodes: CrakenNode[] }) {
  const ids = nodes.map((n) => n.id)
  const node = nodes[0]
  const kind = node.props.shape ?? 'rect'
  const same = nodes.every((n) => (n.props.shape ?? 'rect') === kind)
  const vector = same && isVectorShape(kind) ? (kind as VectorShape) : null
  const info = vector ? SHAPE_INFO[vector] : null
  const kinds: ShapeKind[] = ['rect', 'ellipse', ...VECTOR_SHAPES]

  return (
    <Section title="Shape" id="shape">
      <div className="shp-grid" role="radiogroup" aria-label="Shape">
        {kinds.map((k) => (
          <button
            key={k}
            role="radio"
            aria-checked={same && kind === k}
            className={`shp-pick${same && kind === k ? ' is-on' : ''}`}
            title={k === 'rect' ? 'Rectangle' : k === 'ellipse' ? 'Ellipse' : SHAPE_INFO[k as VectorShape].label}
            onClick={() => setProps(ids, { shape: k, ...(k === 'blob' && !node.props.seed ? { seed: newSeed() } : {}) }, 'Change shape')}
          >
            <ShapeGlyph kind={k} points={k === kind ? node.props.points : undefined} seed={node.props.seed} size={20} />
          </button>
        ))}
      </div>
      {vector && info?.points && (
        <Row label={info.pointsLabel}>
          <NumberField value={nodes.every((n) => n.props.points === node.props.points) ? shapePoints(vector, node.props.points) : null} min={info.points[0]} max={info.points[1]} onCommit={(v) => setProps(ids, { points: v }, `Shape ${info.pointsLabel?.toLowerCase()}`)} />
        </Row>
      )}
      {vector === 'squiggle' && (
        <Row label="Weight">
          <NumberField value={node.props.weight ?? 10} min={1} max={80} unit="px" onCommit={(v) => setProps(ids, { weight: v }, 'Line weight')} />
        </Row>
      )}
      {vector && info?.seeded && (
        <div className="shp-actions">
          <button className="btn sm" onClick={() => useProject.getState().commit('Shuffle shape', (d) => ids.forEach((id) => d.nodes[id] && (d.nodes[id].props.seed = newSeed())))}>
            <Dices size={13} /> Shuffle
          </button>
          <span className="hint">Each shuffle cuts a new outline.</span>
        </div>
      )}
      {vector && <p className="hint">The fill colour paints the outline. It exports as a crisp inline SVG, so it stays sharp at any size.</p>}
    </Section>
  )
}

/** Insert panel: drop a decorative shape onto the page in the site's accent colour. */
export function ShapeLibrary({ accent }: { accent: string }) {
  const add = (k: VectorShape) => {
    const square = k !== 'squiggle' && k !== 'arch'
    addNode('shape', {
      name: SHAPE_INFO[k].label,
      props: { shape: k, ...(k === 'blob' ? { seed: newSeed() } : {}) },
      style: { fill: accent, w: k === 'squiggle' ? 320 : 240, h: square ? 240 : k === 'arch' ? 300 : 72, radius: 0 },
    })
  }
  return (
    <div className="shp-lib" role="group" aria-label="Decorative shapes">
      {VECTOR_SHAPES.map((k) => (
        <button key={k} className="shp-lib-item" style={{ color: accent }} onClick={() => add(k)} title={`Add ${SHAPE_INFO[k].label.toLowerCase()}`}>
          <ShapeGlyph kind={k} seed={7} size={28} />
          <span>{SHAPE_INFO[k].label}</span>
        </button>
      ))}
    </div>
  )
}
