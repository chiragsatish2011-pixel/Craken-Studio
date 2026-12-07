import { ChevronDown, Diamond, Pause, Play, Plus, SkipBack, Trash2, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { uid } from '../../lib/id'
import { EASE_PRESETS } from '../../motion/easing'
import { IDENTITY, sampleTrack } from '../../motion/evaluate'
import type { AnimProperty, Animation, CrakenNode, Track } from '../../model/types'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { NumberField, Segmented, Select } from '../controls/controls'
import { useSequenceDuration } from '../canvas/useMotionPreview'
import { CurveEditor } from '../inspector/CurveEditor'
import './timeline.css'

const PROPS: { value: AnimProperty; label: string }[] = [
  { value: 'x', label: 'Move X' },
  { value: 'y', label: 'Move Y' },
  { value: 'scale', label: 'Scale' },
  { value: 'scaleX', label: 'Scale X' },
  { value: 'scaleY', label: 'Scale Y' },
  { value: 'rotate', label: 'Rotate' },
  { value: 'rotateX', label: 'Tilt X (3D)' },
  { value: 'rotateY', label: 'Tilt Y (3D)' },
  { value: 'skewX', label: 'Skew' },
  { value: 'opacity', label: 'Opacity' },
  { value: 'blur', label: 'Blur' },
  { value: 'clipTop', label: 'Mask top' },
  { value: 'clipRight', label: 'Mask right' },
  { value: 'clipBottom', label: 'Mask bottom' },
  { value: 'clipLeft', label: 'Mask left' },
  { value: 'letterSpacing', label: 'Letter spacing' },
  { value: 'textReveal', label: 'Text effect' },
]
const propLabel = (p: AnimProperty) => PROPS.find((x) => x.value === p)?.label ?? p
const LABEL_W = 200

/** Edit an animation inside an immer draft; editing keyframes detaches the preset recipe. */
function editAnim(nodeId: string, animId: string, fn: (a: Animation) => void, label: string, detach = false) {
  useProject.getState().commit(label, (d) => {
    const a = d.nodes[nodeId]?.animations.find((x) => x.id === animId)
    if (!a) return
    fn(a)
    if (detach) a.params = null
  })
}
function previewAnim(nodeId: string, animId: string, fn: (a: Animation) => void) {
  useProject.getState().preview((d) => {
    const a = d.nodes[nodeId]?.animations.find((x) => x.id === animId)
    if (a) fn(a)
  })
}

export function Timeline() {
  const doc = useProject((s) => s.doc)!
  const { pageId, selection, playhead, playing, selectedAnim, selectedKeyframe, set } = useUI()
  const [scope, setScope] = useState<'selected' | 'all'>('selected')
  const [pxPerSec, setPxPerSec] = useState(160)
  const duration = useSequenceDuration(pageId)
  const lanes = useRef<HTMLDivElement>(null)

  const page = doc.pages.find((p) => p.id === pageId)
  const nodes: CrakenNode[] = useMemo(() => {
    if (!page) return []
    if (scope === 'selected') return selection.map((id) => doc.nodes[id]).filter((n): n is CrakenNode => !!n && n.animations.length > 0)
    const out: CrakenNode[] = []
    const walk = (id: string) => {
      const n = doc.nodes[id]
      if (!n) return
      if (n.animations.length) out.push(n)
      n.children.forEach(walk)
    }
    walk(page.rootId)
    return out
  }, [doc, page, scope, selection])

  const width = Math.max(600, duration * pxPerSec + 80)
  const toTime = (clientX: number) => {
    const r = lanes.current!.getBoundingClientRect()
    return Math.max(0, (clientX - r.left - LABEL_W + lanes.current!.scrollLeft) / pxPerSec)
  }

  const scrub = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    set({ playing: false, playhead: Math.min(duration, toTime(e.clientX)) })
    const move = (ev: PointerEvent) => set({ playhead: Math.min(duration, toTime(ev.clientX)) })
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  const kfSel = selectedKeyframe
  const kfNode = kfSel ? nodes.find((n) => n.animations.some((a) => a.id === kfSel.anim)) : null
  const kfAnim = kfNode?.animations.find((a) => a.id === kfSel!.anim)
  const kfTrack = kfAnim?.tracks.find((t) => t.id === kfSel!.track)
  const kf = kfTrack?.keyframes.find((k) => k.id === kfSel!.kf)

  return (
    <section className="tl" aria-label="Timeline">
      <header className="tl-bar">
        <div className="tl-transport">
          <button className="icon-btn" aria-label="Back to start" title="Back to start" onClick={() => set({ playhead: 0, playing: false })}>
            <SkipBack size={14} />
          </button>
          <button
            className="icon-btn tl-play"
            aria-label={playing ? 'Pause' : 'Play'}
            title={playing ? 'Pause (K)' : 'Play (K)'}
            onClick={() => set({ playing: !playing, playhead: !playing && playhead >= duration - 0.01 ? 0 : playhead })}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <span className="tl-time">
            {playhead.toFixed(2)}s <span className="muted">/ {duration.toFixed(1)}s</span>
          </span>
        </div>
        <Segmented
          aria-label="Timeline scope"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'selected', label: 'Selection' },
            { value: 'all', label: 'Whole page' },
          ]}
        />
        <div className="tl-zoom">
          <span className="label">Zoom</span>
          <input type="range" min={60} max={480} value={pxPerSec} onChange={(e) => setPxPerSec(Number(e.target.value))} aria-label="Timeline zoom" className="slider" style={{ ['--p' as string]: `${((pxPerSec - 60) / 420) * 100}%` }} />
        </div>
        <button className="icon-btn" aria-label="Close timeline" title="Close timeline (M)" onClick={() => set({ timelineOpen: false, playing: false, playhead: 0 })}>
          <ChevronDown size={15} />
        </button>
      </header>

      <div className="tl-main">
        <div className="tl-lanes" ref={lanes}>
          <div className="tl-inner" style={{ width: width + LABEL_W }}>
            <div className="tl-ruler" onPointerDown={scrub}>
              <div className="tl-ruler-pad" />
              {Array.from({ length: Math.ceil(duration * 4) + 1 }, (_, i) => i / 4).map((t) => (
                <span key={t} className={`tl-tick${Number.isInteger(t) ? ' major' : ''}`} style={{ left: LABEL_W + t * pxPerSec }}>
                  {Number.isInteger(t) ? `${t}s` : ''}
                </span>
              ))}
            </div>
            {nodes.length === 0 && (
              <div className="tl-empty">
                <svg viewBox="0 0 120 56" fill="none" aria-hidden="true">
                  {[10, 28, 46].map((y, i) => (
                    <g key={y}>
                      <rect x="0" y={y - 5} width="120" height="10" rx="5" fill="currentColor" fillOpacity=".06" />
                      <rect x={14 + i * 12} y={y - 1} width={40 - i * 6} height="2" rx="1" fill="var(--motion)" fillOpacity=".55" />
                      <rect x={14 + i * 12 - 4} y={y - 4} width="8" height="8" rx="1.5" transform={`rotate(45 ${14 + i * 12} ${y})`} fill="var(--motion)" />
                      <rect x={54 + i * 6 - 4} y={y - 4} width="8" height="8" rx="1.5" transform={`rotate(45 ${54 + i * 6} ${y})`} fill="var(--motion)" fillOpacity=".7" />
                    </g>
                  ))}
                  <rect x="78" y="0" width="1.5" height="56" fill="var(--sel)" />
                </svg>
                <div>
                  <b>{scope === 'selected' ? (selection.length ? 'This element has no motion yet' : 'Nothing selected') : 'Nothing on this page moves yet'}</b>
                  <p>
                    {scope === 'selected'
                      ? selection.length
                        ? 'Pick an animation from the library, then fine-tune its keyframes here.'
                        : 'Select an element on the canvas to see its keyframes, or view every animation on the page.'
                      : 'Give an element an entrance, hover or scroll effect and its keyframes appear here.'}
                  </p>
                  <span className="tl-empty-actions">
                    {selection.length > 0 && (
                      <button className="btn btn-primary" onClick={() => set({ rightTab: 'motion', motionBrowse: useUI.getState().motionBrowse + 1 })}>
                        <Plus size={13} /> Add animation
                      </button>
                    )}
                    {scope === 'selected' && (
                      <button className="btn" onClick={() => setScope('all')}>
                        Show whole page
                      </button>
                    )}
                  </span>
                </div>
              </div>
            )}
            {nodes.map((n) => (
              <div key={n.id} className="tl-node">
                <div className="tl-node-label" onClick={() => useUI.getState().select([n.id])}>
                  {n.name}
                </div>
                {n.animations.map((a) => (
                  <AnimLanes key={a.id} node={n} anim={a} pxPerSec={pxPerSec} selected={selectedAnim === a.id} toTime={toTime} />
                ))}
              </div>
            ))}
            <div className="tl-playhead" style={{ left: LABEL_W + playhead * pxPerSec }} />
          </div>
        </div>

        <aside className="tl-side">
          {kf && kfAnim && kfTrack && kfNode ? (
            <div className="tl-kf">
              <div className="tl-kf-head">
                <Diamond size={12} className="kf-icon" />
                <b>{propLabel(kfTrack.property)}</b>
                <span className="muted">{kfNode.name}</span>
              </div>
              <div className="tl-kf-grid">
                <NumberField
                  label="Value"
                  value={kf.value}
                  step={kfTrack.property === 'opacity' || kfTrack.property.startsWith('scale') ? 0.01 : 1}
                  onCommit={(v) => editAnim(kfNode.id, kfAnim.id, (a) => void (a.tracks.find((t) => t.id === kfTrack.id)!.keyframes.find((k) => k.id === kf.id)!.value = v), 'Keyframe value', true)}
                />
                <NumberField
                  label="Time"
                  unit="s"
                  step={0.01}
                  value={kfAnim.timing.delay + kf.t * kfAnim.timing.duration}
                  onCommit={(v) =>
                    editAnim(kfNode.id, kfAnim.id, (a) => {
                      const k = a.tracks.find((t) => t.id === kfTrack.id)!.keyframes.find((x) => x.id === kf.id)!
                      k.t = clamp01((v - a.timing.delay) / a.timing.duration)
                    }, 'Move keyframe', true)
                  }
                />
              </div>
              <Select
                aria-label="Keyframe easing"
                value={kf.ease ? (EASE_PRESETS.find((e) => JSON.stringify(e.ease) === JSON.stringify(kf.ease))?.id ?? 'custom') : 'inherit'}
                onChange={(v) =>
                  editAnim(kfNode.id, kfAnim.id, (a) => {
                    const k = a.tracks.find((t) => t.id === kfTrack.id)!.keyframes.find((x) => x.id === kf.id)!
                    if (v === 'inherit') delete k.ease
                    else if (v === 'custom') k.ease = { type: 'cubic', p: [0.3, 0, 0.2, 1] }
                    else k.ease = EASE_PRESETS.find((e) => e.id === v)!.ease
                  }, 'Keyframe easing', true)
                }
                options={[{ value: 'inherit', label: 'Animation easing' }, ...EASE_PRESETS.map((e) => ({ value: e.id, label: e.label })), { value: 'custom', label: 'Custom curve' }]}
              />
              <CurveEditor
                ease={kf.ease ?? kfAnim.timing.ease}
                size={110}
                onStart={() => useProject.getState().begin('Edit curve')}
                onEnd={() => useProject.getState().end()}
                onChange={
                  kf.ease?.type === 'cubic'
                    ? (ease) =>
                        previewAnim(kfNode.id, kfAnim.id, (a) => {
                          a.tracks.find((t) => t.id === kfTrack.id)!.keyframes.find((x) => x.id === kf.id)!.ease = ease
                          a.params = null
                        })
                    : undefined
                }
              />
              <p className="hint">Easing shapes the movement arriving at this keyframe.</p>
              <button
                className="btn btn-ghost btn-danger"
                onClick={() => {
                  editAnim(kfNode.id, kfAnim.id, (a) => {
                    const t = a.tracks.find((x) => x.id === kfTrack.id)!
                    t.keyframes = t.keyframes.filter((k) => k.id !== kf.id)
                    if (!t.keyframes.length) a.tracks = a.tracks.filter((x) => x.id !== t.id)
                  }, 'Delete keyframe', true)
                  set({ selectedKeyframe: null })
                }}
              >
                <Trash2 size={13} /> Delete keyframe
              </button>
            </div>
          ) : (
            <div className="tl-help">
              <p>
                <b>Drag</b> the bar to change delay, its right edge to change duration.
              </p>
              <p>
                <b>Drag</b> diamonds to retime keyframes. Click one to edit its value and easing.
              </p>
              <p>
                <b>+</b> on a track adds a keyframe at the playhead.
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}

function AnimLanes({ node, anim, pxPerSec, selected, toTime }: { node: CrakenNode; anim: Animation; pxPerSec: number; selected: boolean; toTime: (x: number) => number }) {
  const set = useUI((s) => s.set)
  const selKf = useUI((s) => s.selectedKeyframe)
  const { delay, duration, speed, repeat } = anim.timing
  const iters = repeat < 0 ? 1 : repeat + 1
  const start = delay / speed
  const iterLen = duration / speed
  const barW = Math.max(6, iterLen * iters * pxPerSec)
  const [adding, setAdding] = useState(false)
  const used = new Set(anim.tracks.map((t) => t.property))

  const dragBar = (e: React.PointerEvent, mode: 'move' | 'end') => {
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const t0 = toTime(e.clientX)
    const d0 = delay
    const dur0 = duration
    useProject.getState().begin(mode === 'move' ? 'Change delay' : 'Change duration')
    const move = (ev: PointerEvent) => {
      const dt = (toTime(ev.clientX) - t0) * speed
      previewAnim(node.id, anim.id, (a) => {
        if (mode === 'move') a.timing.delay = Math.max(0, snap(d0 + dt))
        else a.timing.duration = Math.max(0.05, snap(dur0 + dt / iters))
      })
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      useProject.getState().end()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  const dragKf = (e: React.PointerEvent, track: Track, kfId: string) => {
    e.stopPropagation()
    set({ selectedKeyframe: { anim: anim.id, track: track.id, kf: kfId }, selectedAnim: anim.id })
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    let moved = false
    const move = (ev: PointerEvent) => {
      if (!moved) {
        moved = true
        useProject.getState().begin('Move keyframe')
      }
      // keyframes live in the first iteration; offsets are normalised so duration changes rescale them
      const t = clamp01((toTime(ev.clientX) * speed - delay) / duration)
      previewAnim(node.id, anim.id, (a) => {
        const k = a.tracks.find((x) => x.id === track.id)?.keyframes.find((x) => x.id === kfId)
        if (k) k.t = Math.round(t * 1000) / 1000
        a.params = null
      })
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      if (moved) useProject.getState().end()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  const addKeyAtPlayhead = (track: Track) => {
    const ph = useUI.getState().playhead
    const t = clamp01((ph * speed - delay) / duration)
    const value = Math.round(sampleTrack(track, t, anim.timing.ease) * 1000) / 1000
    const id = uid('kf')
    editAnim(node.id, anim.id, (a) => void a.tracks.find((x) => x.id === track.id)!.keyframes.push({ id, t, value }), 'Add keyframe', true)
    set({ selectedKeyframe: { anim: anim.id, track: track.id, kf: id } })
  }

  const addTrack = (prop: AnimProperty) => {
    const id = uid('tr')
    const base = IDENTITY[prop]
    editAnim(node.id, anim.id, (a) => void a.tracks.push({ id, property: prop, keyframes: [{ id: uid('kf'), t: 0, value: base }, { id: uid('kf'), t: 1, value: base }] }), `Animate ${propLabel(prop)}`, true)
    setAdding(false)
  }

  return (
    <div className={`tl-anim${selected ? ' is-sel' : ''}${anim.enabled ? '' : ' is-off'}`}>
      <div className="tl-row tl-row-anim">
        <div className="tl-label" onClick={() => set({ selectedAnim: anim.id })}>
          <span className="tl-anim-name">{anim.name}</span>
          <button className="icon-btn sm" title="Animate another property" aria-label="Add track" onClick={(e) => (e.stopPropagation(), setAdding(!adding))}>
            {adding ? <X size={12} /> : <Plus size={12} />}
          </button>
        </div>
        <div className="tl-lane">
          <div className="tl-bar-anim" style={{ left: start * pxPerSec, width: barW }} onPointerDown={(e) => dragBar(e, 'move')} title={`${anim.trigger === 'scroll' ? 'Scroll progress' : 'Delay'} ${delay.toFixed(2)}s, duration ${duration.toFixed(2)}s`}>
            {iters > 1 && Array.from({ length: iters - 1 }, (_, i) => <span key={i} className="tl-iter" style={{ left: (i + 1) * iterLen * pxPerSec }} />)}
            <span className="tl-bar-end" onPointerDown={(e) => dragBar(e, 'end')} />
          </div>
          {repeat < 0 && <span className="tl-loop" style={{ left: start * pxPerSec + barW + 4 }}>loops</span>}
        </div>
      </div>
      {adding && (
        <div className="tl-row">
          <div className="tl-label">
            <Select aria-label="Property to animate" value={'' as AnimProperty} onChange={(v) => v && addTrack(v)} options={[{ value: '' as AnimProperty, label: 'Choose property…' }, ...PROPS.filter((p) => !used.has(p.value))]} />
          </div>
          <div className="tl-lane" />
        </div>
      )}
      {anim.tracks.map((tr) => (
        <div key={tr.id} className="tl-row">
          <div className="tl-label tl-track-label">
            <span>{propLabel(tr.property)}</span>
            <button className="icon-btn sm" title="Add keyframe at playhead" aria-label="Add keyframe at playhead" onClick={() => addKeyAtPlayhead(tr)}>
              <Diamond size={11} />
            </button>
            <button
              className="icon-btn sm"
              title="Remove track"
              aria-label="Remove track"
              onClick={() => editAnim(node.id, anim.id, (a) => void (a.tracks = a.tracks.filter((x) => x.id !== tr.id)), 'Remove track', true)}
            >
              <Trash2 size={11} />
            </button>
          </div>
          <div className="tl-lane">
            {tr.keyframes.map((k) => (
              <button
                key={k.id}
                className={`tl-kf-dot${selKf?.kf === k.id ? ' is-sel' : ''}`}
                style={{ left: (start + k.t * iterLen) * pxPerSec }}
                onPointerDown={(e) => dragKf(e, tr, k.id)}
                aria-label={`${propLabel(tr.property)} keyframe ${k.value} at ${(delay + k.t * duration).toFixed(2)} seconds`}
                title={`${k.value}`}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const snap = (v: number) => Math.round(v * 20) / 20
