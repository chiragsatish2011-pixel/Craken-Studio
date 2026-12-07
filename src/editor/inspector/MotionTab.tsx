import { ArrowDown, ArrowUp, Bookmark, Check, Copy, Eye, EyeOff, KeyRound, Play, Plus, RotateCcw, Search, Star, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { EASE_PRESETS, easeLabel } from '../../motion/easing'
import { animationFromPreset, blankAnimation, buildTracks, CATEGORIES, defaultParams, presetById, PRESETS, TEXT_CATEGORIES, type MotionPreset } from '../../motion/presets'
import type { Animation, CrakenNode, Ease, Trigger } from '../../model/types'
import { addAnimation, duplicateAnimation, moveAnimation, removeAnimation, replaceAnimation, savePreset, updateAnimation } from '../../store/ops'
import { resolveStyle } from '../../model/factory'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { NumberField, Row, Section, Segmented, Select, Slider, Toggle } from '../controls/controls'
import { CurveEditor } from './CurveEditor'
import { PresetPreview, type PreviewLook } from './PresetPreview'
import { uid } from '../../lib/id'
import { askText } from '../../lib/ask'

const TRIGGERS: { value: Trigger; label: string; hint: string }[] = [
  { value: 'inView', label: 'Scrolls into view', hint: 'Plays when the element enters the screen.' },
  { value: 'load', label: 'Page loads', hint: 'Plays as soon as the page opens. Good for intros and loops.' },
  { value: 'hover', label: 'Hover', hint: 'Plays forward on hover and reverses when the pointer leaves.' },
  { value: 'click', label: 'Click / tap', hint: 'Replays every time it is clicked.' },
  { value: 'scroll', label: 'Scroll position', hint: 'Progress follows the scroll position (scrubbed).' },
]

let consumedBrowse = 0

export function MotionTab({ node }: { node: CrakenNode }) {
  const [browsing, setBrowsing] = useState(node.animations.length === 0)
  // right-click → Animate… asks for the library, even when animations already exist
  const browseToken = useUI((s) => s.motionBrowse)
  useEffect(() => {
    if (browseToken > consumedBrowse) {
      consumedBrowse = browseToken
      setBrowsing(true)
    }
  }, [browseToken])
  const selectedAnim = useUI((s) => s.selectedAnim)
  const current = node.animations.find((a) => a.id === selectedAnim) ?? node.animations[0] ?? null

  return (
    <div className="motion">
      <div className="motion-head">
        <span className="motion-title">Animations</span>
        <button className={`btn ${browsing ? '' : 'btn-primary'}`} onClick={() => setBrowsing(!browsing)}>
          {browsing ? 'Done' : (
            <>
              <Plus size={13} /> Add
            </>
          )}
        </button>
      </div>

      {browsing ? (
        <MotionLibrary node={node} onDone={() => setBrowsing(false)} />
      ) : node.animations.length === 0 ? (
        <div className="empty">
          <p>No animations on this {node.type === 'scene3d' ? 'scene' : 'element'} yet.</p>
          <button className="btn" onClick={() => setBrowsing(true)}>
            Browse the Motion Library
          </button>
        </div>
      ) : (
        <>
          <ul className="anim-list" aria-label="Applied animations">
            {node.animations.map((a, i) => (
              <AnimRow key={a.id} node={node} anim={a} index={i} selected={a.id === current?.id} />
            ))}
          </ul>
          {current && <AnimEditor key={current.id} node={node} anim={current} />}
        </>
      )}
    </div>
  )
}

function AnimRow({ node, anim, index, selected }: { node: CrakenNode; anim: Animation; index: number; selected: boolean }) {
  const set = useUI((s) => s.set)
  return (
    <li className={`anim-row${selected ? ' is-sel' : ''}${anim.enabled ? '' : ' is-off'}`}>
      <button className="anim-main" onClick={() => set({ selectedAnim: anim.id })} aria-pressed={selected}>
        <span className="anim-dot" />
        <span className="anim-name">{anim.name}</span>
        <span className="anim-trigger">{TRIGGERS.find((t) => t.value === anim.trigger)?.label}</span>
      </button>
      <div className="anim-actions">
        <button className="icon-btn sm" title="Preview" aria-label="Preview animation" onClick={() => set({ selectedAnim: anim.id, previewToken: Date.now() })}>
          <Play size={12} />
        </button>
        <button
          className="icon-btn sm"
          title={anim.enabled ? 'Disable' : 'Enable'}
          aria-label={anim.enabled ? 'Disable animation' : 'Enable animation'}
          onClick={() => updateAnimation(node.id, anim.id, (a) => void (a.enabled = !a.enabled), anim.enabled ? 'Disable animation' : 'Enable animation')}
        >
          {anim.enabled ? <Eye size={12} /> : <EyeOff size={12} />}
        </button>
        <button className="icon-btn sm" title="Move up" aria-label="Move up" disabled={index === 0} onClick={() => moveAnimation(node.id, anim.id, -1)}>
          <ArrowUp size={12} />
        </button>
        <button className="icon-btn sm" title="Move down" aria-label="Move down" disabled={index === node.animations.length - 1} onClick={() => moveAnimation(node.id, anim.id, 1)}>
          <ArrowDown size={12} />
        </button>
      </div>
    </li>
  )
}

function AnimEditor({ node, anim }: { node: CrakenNode; anim: Animation }) {
  const preset = presetById(anim.presetId)
  const upd = (fn: (a: Animation) => void, label?: string) => updateAnimation(node.id, anim.id, fn, label)
  const scrubTiming = (key: keyof Animation['timing'], label: string) => ({
    onScrubStart: () => useProject.getState().begin(label),
    onScrub: (v: number) =>
      useProject.getState().preview((d) => {
        const a = d.nodes[node.id]?.animations.find((x) => x.id === anim.id)
        if (a) (a.timing as unknown as Record<string, number>)[key] = v
      }),
    onScrubEnd: () => {
      useProject.getState().end()
      useUI.getState().set({ previewToken: Date.now() })
    },
  })
  const timingField = (key: 'duration' | 'delay', label: string) => (
    <NumberField
      label={label}
      value={anim.timing[key]}
      step={0.05}
      min={key === 'duration' ? 0.01 : 0}
      max={60}
      unit="s"
      onCommit={(v) => upd((a) => void (a.timing[key] = v), `Change ${label.toLowerCase()}`)}
      {...scrubTiming(key, `Change ${label.toLowerCase()}`)}
    />
  )
  const isText = node.type === 'text' || node.type === 'button'
  const easeId = EASE_PRESETS.find((e) => JSON.stringify(e.ease) === JSON.stringify(anim.timing.ease))?.id ?? 'custom'

  return (
    <div className="anim-editor">
      <Section title="Trigger" id="m-trigger">
        <Select aria-label="Trigger" value={anim.trigger} onChange={(v) => upd((a) => void (a.trigger = v), 'Change trigger')} options={TRIGGERS} />
        <p className="hint">{TRIGGERS.find((t) => t.value === anim.trigger)?.hint}</p>
        {anim.trigger === 'inView' && <Toggle checked={anim.once} onChange={(v) => upd((a) => void (a.once = v))} label="Play only the first time" />}
        {anim.trigger === 'scroll' && (
          <>
            <Row label="Starts at">
              <Slider aria-label="Scroll start" value={anim.scroll.start} min={0} max={1} onScrub={(v) => upd((a) => void (a.scroll.start = v), 'Scroll start')} />
            </Row>
            <Row label="Ends at">
              <Slider aria-label="Scroll end" value={anim.scroll.end} min={0} max={1} onScrub={(v) => upd((a) => void (a.scroll.end = v), 'Scroll end')} />
            </Row>
            <p className="hint">
              Starts when the element's top reaches {Math.round(anim.scroll.start * 100)}% down the screen, ends when its bottom reaches {Math.round(anim.scroll.end * 100)}%.
            </p>
          </>
        )}
      </Section>

      {preset && anim.params && preset.params.length > 0 && (
        <Section title={`${preset.name} settings`} id="m-params">
          {preset.params.map((p) =>
            p.kind === 'number' ? (
              <Row key={p.key} label={p.label}>
                <NumberField
                  value={Number(anim.params![p.key] ?? p.default)}
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  unit={p.unit}
                  onCommit={(v) => upd((a) => applyParam(a, preset, p.key, v), `Change ${p.label.toLowerCase()}`)}
                />
              </Row>
            ) : p.kind === 'text' ? (
              <Row key={p.key} label={p.label}>
                <TextParam label={p.label} value={String(anim.params![p.key] ?? p.default)} onCommit={(v) => upd((a) => applyParam(a, preset, p.key, v), `Change ${p.label.toLowerCase()}`)} />
                {p.hint && <p className="hint">{p.hint}</p>}
              </Row>
            ) : (
              <Row key={p.key} label={p.label}>
                <Segmented aria-label={p.label} value={String(anim.params![p.key] ?? p.default)} onChange={(v) => upd((a) => applyParam(a, preset, p.key, v), `Change ${p.label.toLowerCase()}`)} options={p.options} />
              </Row>
            ),
          )}
        </Section>
      )}
      {preset && !anim.params && (
        <p className="hint pad">Keyframes were edited by hand, so preset settings no longer apply. Reset to rebuild from the {preset.name} recipe.</p>
      )}

      <Section title="Timing" id="m-timing">
        <Row cols={2}>
          {timingField('duration', 'Duration')}
          {timingField('delay', 'Delay')}
        </Row>
        <Row label="Speed">
          <div className="speed-row">
            <Slider aria-label="Playback speed" value={anim.timing.speed} min={0.1} max={4} step={0.05} {...scrubTiming('speed', 'Change speed')} />
            <NumberField value={anim.timing.speed} min={0.1} max={10} step={0.05} unit="×" onCommit={(v) => upd((a) => void (a.timing.speed = v), 'Change speed')} width={74} />
          </div>
        </Row>
        <p className="hint">Duration is how long one play lasts. Speed changes the playback rate of the whole animation, delay included.</p>
        <Row label="Repeat" cols={2}>
          <NumberField
            value={anim.timing.repeat < 0 ? null : anim.timing.repeat}
            min={0}
            max={999}
            onCommit={(v) => upd((a) => void (a.timing.repeat = Math.round(v)), 'Change repeat')}
            title="Extra plays after the first"
          />
          <Toggle checked={anim.timing.repeat < 0} onChange={(v) => upd((a) => void (a.timing.repeat = v ? -1 : 0), 'Loop forever')} label="Forever" />
        </Row>
        <Row label="Direction">
          <Segmented
            aria-label="Direction"
            value={anim.timing.direction}
            onChange={(v) => upd((a) => void (a.timing.direction = v), 'Change direction')}
            options={[
              { value: 'normal', label: 'Forward' },
              { value: 'reverse', label: 'Reverse' },
              { value: 'alternate', label: 'Ping-pong' },
            ]}
          />
        </Row>
        <Row label="Easing">
          <Select
            aria-label="Easing"
            value={easeId}
            onChange={(v) => {
              if (v === 'custom') upd((a) => void (a.timing.ease = { type: 'cubic', p: [0.3, 0, 0.2, 1] }), 'Custom easing')
              else upd((a) => void (a.timing.ease = EASE_PRESETS.find((e) => e.id === v)!.ease), 'Change easing')
            }}
            options={[...EASE_PRESETS.map((e) => ({ value: e.id, label: e.label })), { value: 'custom', label: 'Custom curve…' }]}
          />
        </Row>
        <EaseDetails anim={anim} nodeId={node.id} />
      </Section>

      {isText && (
        <Section title="Text splitting" id="m-split">
          <Segmented
            aria-label="Split text"
            value={anim.split}
            onChange={(v) => upd((a) => void ((a.split = v), v !== 'none' && !a.stagger && (a.stagger = v === 'chars' ? 0.03 : 0.07)), 'Split text')}
            options={[
              { value: 'none', label: 'Whole' },
              { value: 'words', label: 'Words' },
              { value: 'chars', label: 'Letters' },
            ]}
          />
          {anim.split !== 'none' && (
            <Row label="Stagger">
              <NumberField value={anim.stagger} min={0} max={2} step={0.005} precision={3} unit="s" onCommit={(v) => upd((a) => void (a.stagger = v), 'Change stagger')} />
            </Row>
          )}
        </Section>
      )}

      <div className="anim-tools">
        <button
          className="btn"
          onClick={() => useUI.getState().set({ timelineOpen: true, selectedAnim: anim.id })}
          title="Open this animation's keyframes in the timeline"
        >
          <KeyRound size={13} /> Edit keyframes
        </button>
        <button
          className="icon-btn"
          title="Save as preset"
          aria-label="Save as preset"
          onClick={async () => {
            const name = await askText({ title: 'Save as preset', body: 'It appears under Saved in the Motion library, ready for any layer.', label: 'Preset name', value: anim.name, confirm: 'Save preset' })
            if (name) savePreset(node.id, anim.id, name)
          }}
        >
          <Bookmark size={14} />
        </button>
        <button className="icon-btn" title="Duplicate" aria-label="Duplicate animation" onClick={() => duplicateAnimation(node.id, anim.id)}>
          <Copy size={14} />
        </button>
        {preset && (
          <button
            className="icon-btn"
            title="Reset to preset"
            aria-label="Reset to preset"
            onClick={() =>
              upd((a) => {
                const fresh = animationFromPreset(preset)
                a.params = fresh.params
                a.tracks = fresh.tracks
                a.timing = fresh.timing
                a.split = fresh.split
                a.stagger = fresh.stagger
                a.text = fresh.text
              }, 'Reset animation')
            }
          >
            <RotateCcw size={14} />
          </button>
        )}
        <button className="icon-btn btn-danger" title="Remove" aria-label="Remove animation" onClick={() => removeAnimation(node.id, anim.id)}>
          <Trash2 size={14} />
        </button>
      </div>
      {anim.provenance && (
        <p className="provenance">
          {anim.provenance.source}, {anim.provenance.license}
          {anim.provenance.redistribute ? ', free to modify and share' : ''}
        </p>
      )}
    </div>
  )
}

function EaseDetails({ anim, nodeId }: { anim: Animation; nodeId: string }) {
  const e = anim.timing.ease
  const set = (ease: Ease) =>
    useProject.getState().preview((d) => {
      const a = d.nodes[nodeId]?.animations.find((x) => x.id === anim.id)
      if (a) a.timing.ease = ease
    })
  return (
    <div className="ease-box">
      <CurveEditor ease={e} onChange={set} onStart={() => useProject.getState().begin('Edit curve')} onEnd={() => useProject.getState().end()} />
      <div className="ease-meta">
        <span className="label">{easeLabel(e)}</span>
        {e.type === 'cubic' && <code>cubic-bezier({e.p.join(', ')})</code>}
        {e.type === 'spring' && (
          <>
            <NumberField label="Stiff" value={e.stiffness} min={10} max={1000} onCommit={(v) => updateAnimation(nodeId, anim.id, (a) => void (a.timing.ease = { ...e, stiffness: v }))} />
            <NumberField label="Damp" value={e.damping} min={1} max={100} onCommit={(v) => updateAnimation(nodeId, anim.id, (a) => void (a.timing.ease = { ...e, damping: v }))} />
          </>
        )}
      </div>
    </div>
  )
}

function applyParam(a: Animation, preset: MotionPreset, key: string, v: number | string) {
  a.params = { ...(a.params ?? defaultParams(preset)), [key]: v }
  a.tracks = buildTracks(preset, a.params)
  if (preset.text) a.text = preset.text(a.params)
  if (preset.duration_) a.timing.duration = preset.duration_(a.params)
}

/** A short text setting (e.g. rotating words). Saves on Enter or when focus leaves, so typing is one undo step. */
function TextParam({ value, label, onCommit }: { value: string; label: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = () => draft !== value && onCommit(draft)
  return (
    <input
      className="input"
      aria-label={label}
      value={draft}
      maxLength={200}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation() // typing must not trigger editor shortcuts (Delete, arrows…)
        if (e.key === 'Enter') commit()
        if (e.key === 'Escape') setDraft(value)
      }}
    />
  )
}

// ------------------------------------------------------------------ library

const FAV_KEY = 'craken-fav-presets'
const RECENT_KEY = 'craken-recent-presets'
const readList = (k: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(k) || '[]')
  } catch {
    return []
  }
}

const CAT_LABEL: Record<string, string> = { 'Text reveal': 'Reveal', 'Text effect': 'Effects', 'Text mark': 'Marks', Entrance: 'Enter', Loop: 'Loop', Hover: 'Hover', Scroll: 'Scroll', Click: 'Click', Exit: 'Exit' }

/** The first few words of an element, short enough to read inside a preview tile. */
function sampleWords(text: string | undefined, max = 18) {
  const words = (text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  let out = ''
  for (const w of words) {
    const next = out ? `${out} ${w}` : w
    if (next.length > max) break
    out = next
  }
  return out || words[0]?.slice(0, max) || ''
}

/**
 * The Motion Library, Canva-style: every tile plays the selected element's own
 * words in its own font on its own page. Clicking a tile tries it on: a style
 * from the same group replaces the previous one, clicking the applied tile takes
 * it off, and the panel stays open so styles can be compared one after another.
 */
function MotionLibrary({ node, onDone }: { node: CrakenNode; onDone: () => void }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string>('All')
  const [favs, setFavs] = useState(() => readList(FAV_KEY))
  const [hover, setHover] = useState<string | null>(null)
  const recents = readList(RECENT_KEY)
  const saved = useProject((s) => s.doc!.presets)
  const background = useProject((s) => s.doc!.settings.background)
  const bp = useUI((s) => s.breakpoint)
  const isText = node.type === 'text' || node.type === 'button'

  // text elements see text animations first; everything else in the usual order
  const usable = useMemo(() => PRESETS.filter((p) => !p.appliesTo || p.appliesTo.includes(node.type)), [node.type])
  // only groups this element can use get a chip
  const cats = useMemo(() => {
    const order = isText ? [...TEXT_CATEGORIES, ...CATEGORIES.filter((c) => !TEXT_CATEGORIES.includes(c))] : [...CATEGORIES]
    return order.filter((c) => usable.some((p) => p.category === c))
  }, [isText, usable])
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase()
    return usable
      .filter((p) => cat === 'All' || (cat === 'Favourites' ? favs.includes(p.id) : cat === 'Recent' ? recents.includes(p.id) : p.category === cat))
      .filter((p) => !ql || `${p.name} ${p.description} ${p.category} ${CAT_LABEL[p.category]}`.toLowerCase().includes(ql))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, cat, favs, usable])
  const previews = useMemo(() => Object.fromEntries(PRESETS.map((p) => [p.id, animationFromPreset(p)])), [])

  const look = useMemo<PreviewLook>(() => {
    const st = resolveStyle(node, bp)
    return { text: isText ? sampleWords(node.props.text) : undefined, font: st.fontFamily, color: isText ? st.color : undefined, background }
  }, [node, bp, isText, background])

  const applied = new Map(node.animations.filter((a) => a.presetId).map((a) => [a.presetId!, a]))

  const apply = (p: MotionPreset) => {
    const on = applied.get(p.id)
    if (on) return removeAnimation(node.id, on.id)
    const fresh = animationFromPreset(p)
    const sameGroup = node.animations.find((a) => presetById(a.presetId)?.category === p.category)
    if (sameGroup) replaceAnimation(node.id, sameGroup.id, fresh)
    else addAnimation(node.id, fresh)
    localStorage.setItem(RECENT_KEY, JSON.stringify([p.id, ...recents.filter((r) => r !== p.id)].slice(0, 8)))
  }
  const toggleFav = (id: string) => {
    const next = favs.includes(id) ? favs.filter((f) => f !== id) : [...favs, id]
    setFavs(next)
    localStorage.setItem(FAV_KEY, JSON.stringify(next))
  }

  const tile = (p: MotionPreset) => {
    const on = applied.has(p.id)
    return (
      <div
        key={p.id}
        className={`lib-card${on ? ' is-on' : ''}`}
        onPointerEnter={() => setHover(p.id)}
        onPointerLeave={() => setHover((h) => (h === p.id ? null : h))}
        onFocus={() => setHover(p.id)}
        onBlur={() => setHover((h) => (h === p.id ? null : h))}
      >
        <button className="lib-apply" onClick={() => apply(p)} title={on ? `Remove ${p.name}` : p.description} aria-pressed={on}>
          <PresetPreview anim={previews[p.id]} sample={isText ? 'text' : 'box'} active={hover === p.id} look={look} />
          <span className="lib-name">{p.name}</span>
          <span className="lib-cat">{on ? 'Applied · click to remove' : p.description}</span>
        </button>
        {on && (
          <span className="lib-on" aria-hidden="true">
            <Check size={11} />
          </span>
        )}
        <button className={`lib-fav${favs.includes(p.id) ? ' on' : ''}`} aria-label={favs.includes(p.id) ? 'Remove favourite' : 'Add favourite'} onClick={() => toggleFav(p.id)}>
          <Star size={12} />
        </button>
      </div>
    )
  }

  const grouped = cat === 'All' && !q.trim()

  return (
    <div className="lib">
      <label className="lib-search">
        <Search size={13} />
        <input className="input" placeholder="Search animations" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="Search animations" />
      </label>
      <div className="lib-cats" role="tablist" aria-label="Categories">
        {['All', ...cats, 'Favourites', 'Recent'].map((c) => (
          <button key={c} role="tab" aria-selected={cat === c} className="chip" onClick={() => setCat(c)}>
            {CAT_LABEL[c] ?? c}
          </button>
        ))}
      </div>
      {saved.length > 0 && grouped && (
        <div className="lib-saved">
          <span className="label">My presets</span>
          {saved.map((s) => (
            <button
              key={s.id}
              className="chip"
              onClick={() => {
                const a: Animation = JSON.parse(JSON.stringify(s.animation))
                a.id = uid('an')
                addAnimation(node.id, a)
              }}
            >
              <Bookmark size={11} /> {s.name}
            </button>
          ))}
        </div>
      )}
      {grouped ? (
        cats.map((c) => {
          const items = list.filter((p) => p.category === c)
          if (!items.length) return null
          return (
            <section key={c} className="lib-group" aria-label={`${CAT_LABEL[c]} animations`}>
              <h4 className="lib-group-h">
                {CAT_LABEL[c]} <span>{items.length}</span>
              </h4>
              <div className="lib-grid">{items.map(tile)}</div>
            </section>
          )
        })
      ) : (
        <div className="lib-grid">
          {list.map(tile)}
          {list.length === 0 && <p className="hint">No animations match. Try another word or category.</p>}
        </div>
      )}
      <button
        className="btn btn-ghost lib-blank"
        onClick={() => {
          addAnimation(node.id, blankAnimation())
          useUI.getState().set({ timelineOpen: true })
          onDone()
        }}
      >
        <Plus size={13} /> Start from blank keyframes
      </button>
      {node.animations.length > 0 && (
        <div className="lib-foot">
          <span>
            {node.animations.length} animation{node.animations.length === 1 ? '' : 's'} on this element
          </span>
          <button className="btn btn-primary" onClick={onDone}>
            Edit timing
          </button>
        </div>
      )}
    </div>
  )
}
