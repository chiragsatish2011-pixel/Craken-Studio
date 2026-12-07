import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowRight,
  Italic,
  RotateCw,
  Underline,
  Undo2,
} from 'lucide-react'
import { useLayoutEffect, useState } from 'react'
import { FONT_LIBRARY, ensureFont } from '../../lib/fonts'
import { resolveStyle } from '../../model/factory'
import { isRoot } from '../../model/tree'
import { BREAKPOINTS, type Style } from '../../model/types'
import { resetOverride, setProps } from '../../store/ops'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { ColorField, NumberField, Row, Section, Segmented, Select, Toggle } from '../controls/controls'
import { useBind } from './bind'
import { ContentSection } from './ContentSection'
import { SceneSection } from './SceneSection'
import { EffectsSection } from './EffectsSection'
import { InteractionsSection } from './InteractionsSection'
import { ComponentSection } from './ComponentSection'
import { ShapeSection } from './ShapeSection'
import './components.css'

const SHADOWS = [
  { value: '', label: 'None' },
  { value: '0 1px 2px rgba(0,0,0,.08), 0 4px 12px rgba(0,0,0,.06)', label: 'Soft' },
  { value: '0 12px 32px rgba(0,0,0,.14), 0 2px 6px rgba(0,0,0,.08)', label: 'Raised' },
  { value: '0 32px 80px rgba(0,0,0,.28)', label: 'Floating' },
  { value: 'inset 0 0 0 1px rgba(255,255,255,.12)', label: 'Inner line' },
]

const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'difference', 'exclusion', 'soft-light', 'hard-light', 'color-dodge', 'luminosity']

export function DesignTab({ ids }: { ids: string[] }) {
  const b = useBind(ids)
  const doc = useProject((s) => s.doc)!
  const node = b.nodes[0]
  const measured = useMeasured(b.nodes.length === 1 ? node?.id : undefined)
  if (!node) return null
  const types = new Set(b.nodes.map((n) => n.type))
  const single = b.nodes.length === 1
  const isFrame = types.size === 1 && types.has('frame')
  const isText = [...types].every((t) => t === 'text' || t === 'button')
  const parent = node.parent ? doc.nodes[node.parent] : null
  const parentStack = !!parent && resolveStyle(parent, b.bp).layout === 'stack'
  const rootChild = !!parent && isRoot(doc, parent.id)
  const ovBp = b.bp === 'desktop' ? null : b.bp
  const anyOverride = !!ovBp && b.nodes.some((n) => Object.keys(n.overrides[ovBp] ?? {}).length > 0)
  // a hugging side shows its real, measured size; typing a number pins it to that size
  const hug = (axis: 'w' | 'h') => {
    const mode = axis === 'w' ? 'wMode' : 'hMode'
    if (!single || b.get(mode) !== 'hug') return {}
    const v = axis === 'w' ? measured.w : measured.h
    return { value: v ?? null, title: 'Hugs its content. Type a size to fix it.', onCommit: (n: number) => b.set({ [axis]: n, [mode]: 'fixed' }, axis === 'w' ? 'Width' : 'Height') }
  }

  return (
    <div>
      <ComponentSection nodes={b.nodes} />
      {b.bp !== 'desktop' && (
        <div className="bp-note">
          <span>
            Editing <b>{BREAKPOINTS[b.bp].label}</b>. Changes apply at {BREAKPOINTS[b.bp].max}px and below.
          </span>
          {anyOverride && (
            <button className="btn btn-ghost" onClick={() => resetOverride(ids, Object.keys((ovBp && node.overrides[ovBp]) || {}) as (keyof Style)[])} title="Remove this breakpoint's changes">
              <Undo2 size={13} /> Reset
            </button>
          )}
        </div>
      )}

      {!rootChild && !parentStack && (
        <div className="align-bar" role="toolbar" aria-label="Align in parent">
          <AlignBtn ids={ids} title="Align left" icon={<AlignStartVertical size={15} />} axis="x" to="start" />
          <AlignBtn ids={ids} title="Align centre" icon={<AlignCenterVertical size={15} />} axis="x" to="center" />
          <AlignBtn ids={ids} title="Align right" icon={<AlignEndVertical size={15} />} axis="x" to="end" />
          <AlignBtn ids={ids} title="Align top" icon={<AlignStartHorizontal size={15} />} axis="y" to="start" />
          <AlignBtn ids={ids} title="Align middle" icon={<AlignCenterHorizontal size={15} />} axis="y" to="center" />
          <AlignBtn ids={ids} title="Align bottom" icon={<AlignEndHorizontal size={15} />} axis="y" to="end" />
        </div>
      )}

      <Section title="Layout" id="layout">
        {!rootChild && !parentStack && (
          <Row cols={2}>
            <NumberField label="X" {...b.num('x', 'X')} />
            <NumberField label="Y" {...b.num('y', 'Y')} />
          </Row>
        )}
        <Row cols={2}>
          <NumberField label="W" {...b.num('w', 'Width', { min: 1 })} {...hug('w')} />
          <NumberField label="H" {...b.num('h', 'Height', { min: 1 })} {...hug('h')} />
        </Row>
        <Row cols={2}>
          <Select
            aria-label="Width sizing"
            title="Width sizing"
            value={b.get('wMode') ?? 'fixed'}
            onChange={(v) => b.set({ wMode: v }, 'Width sizing')}
            options={[
              { value: 'fixed', label: 'Fixed width' },
              { value: 'fill', label: 'Fill width' },
              { value: 'hug', label: 'Hug width' },
            ]}
          />
          <Select
            aria-label="Height sizing"
            title="Height sizing"
            value={b.get('hMode') ?? 'fixed'}
            onChange={(v) => b.set({ hMode: v }, 'Height sizing')}
            options={[
              { value: 'fixed', label: 'Fixed height' },
              { value: 'fill', label: 'Fill height' },
              { value: 'hug', label: 'Hug height' },
            ]}
          />
        </Row>
        {!rootChild && (
          <Row cols={2}>
            <NumberField label={<RotateCw size={11} />} title="Rotation" {...b.num('rotation', 'Rotation', { unit: '°', min: -360, max: 360 })} />
            <span />
          </Row>
        )}
      </Section>

      {isFrame && (
        <Section title="Auto layout" id="autolayout">
          <Segmented
            aria-label="Layout mode"
            value={b.get('layout') ?? 'free'}
            onChange={(v) => b.set({ layout: v }, 'Layout mode')}
            options={[
              { value: 'free', label: 'Freeform' },
              { value: 'stack', label: 'Stack' },
            ]}
          />
          {b.get('layout') === 'stack' && (
            <>
              <Row cols={2}>
                <Segmented
                  aria-label="Direction"
                  value={b.get('direction') ?? 'column'}
                  onChange={(v) => b.set({ direction: v }, 'Stack direction')}
                  options={[
                    { value: 'column', label: <ArrowDown size={13} />, title: 'Vertical' },
                    { value: 'row', label: <ArrowRight size={13} />, title: 'Horizontal' },
                  ]}
                />
                <Toggle checked={!!b.get('wrap')} onChange={(v) => b.set({ wrap: v }, 'Wrap')} label="Wrap" />
              </Row>
              <Row cols={2}>
                <NumberField label="Gap" {...b.num('gap', 'Gap', { min: 0 })} />
                <NumberField label="Pad" {...b.num('padding', 'Padding', { min: 0 })} />
              </Row>
              <Row cols={2}>
                <Select
                  aria-label="Align items"
                  value={b.get('align') ?? 'start'}
                  onChange={(v) => b.set({ align: v }, 'Align items')}
                  options={[
                    { value: 'start', label: 'Align start' },
                    { value: 'center', label: 'Align centre' },
                    { value: 'end', label: 'Align end' },
                    { value: 'stretch', label: 'Stretch' },
                  ]}
                />
                <Select
                  aria-label="Distribute"
                  value={b.get('justify') ?? 'start'}
                  onChange={(v) => b.set({ justify: v }, 'Distribute')}
                  options={[
                    { value: 'start', label: 'Pack start' },
                    { value: 'center', label: 'Pack centre' },
                    { value: 'end', label: 'Pack end' },
                    { value: 'between', label: 'Space between' },
                  ]}
                />
              </Row>
            </>
          )}
        </Section>
      )}

      {single && <ContentSection node={node} />}

      {isText && (
        <Section title="Typography" id="type">
          <Select
            aria-label="Font"
            value={b.get('fontFamily') ?? ''}
            onChange={(v) => {
              ensureFont(v)
              b.set({ fontFamily: v }, 'Change font')
            }}
            options={[
              ...(b.get('fontFamily') === null ? [{ value: '', label: 'Mixed fonts' }] : []),
              ...(['sans', 'display', 'serif', 'mono'] as const).flatMap((c) =>
                FONT_LIBRARY.filter((f) => f.category === c).map((f) => ({ value: f.family, label: `${f.family}` })),
              ),
              { value: 'system-ui', label: 'System UI' },
              { value: 'Georgia', label: 'Georgia' },
            ]}
          />
          <Row cols={2}>
            <NumberField label="Size" {...b.num('fontSize', 'Font size', { min: 1, unit: 'px' })} />
            <Select
              aria-label="Weight"
              value={String(b.get('fontWeight') ?? 400)}
              onChange={(v) => b.set({ fontWeight: Number(v) }, 'Font weight')}
              options={[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: String(w), label: WEIGHTS[w] }))}
            />
          </Row>
          <Row cols={2}>
            <NumberField label="Line" title="Line height" {...b.num('lineHeight', 'Line height', { step: 0.05, min: 0.5, max: 4 })} />
            <NumberField label="Track" title="Letter spacing (em)" {...b.num('letterSpacing', 'Letter spacing', { step: 0.005, min: -0.2, max: 1, precision: 3 })} />
          </Row>
          <Row cols={2}>
            <Segmented
              aria-label="Text align"
              value={b.get('textAlign') ?? 'left'}
              onChange={(v) => b.set({ textAlign: v }, 'Text align')}
              options={[
                { value: 'left', label: <AlignLeft size={13} />, title: 'Left' },
                { value: 'center', label: <AlignCenter size={13} />, title: 'Centre' },
                { value: 'right', label: <AlignRight size={13} />, title: 'Right' },
              ]}
            />
            <div className="seg" role="group" aria-label="Text style">
              <button className="seg-btn" aria-checked={b.get('fontStyle') === 'italic'} role="switch" title="Italic" onClick={() => b.set({ fontStyle: b.get('fontStyle') === 'italic' ? 'normal' : 'italic' })}>
                <Italic size={13} />
              </button>
              <button
                className="seg-btn"
                aria-checked={b.get('textDecoration') === 'underline'}
                role="switch"
                title="Underline"
                onClick={() => b.set({ textDecoration: b.get('textDecoration') === 'underline' ? 'none' : 'underline' })}
              >
                <Underline size={13} />
              </button>
              <button
                className="seg-btn"
                aria-checked={b.get('textTransform') === 'uppercase'}
                role="switch"
                title="Uppercase"
                onClick={() => b.set({ textTransform: b.get('textTransform') === 'uppercase' ? 'none' : 'uppercase' })}
              >
                Aa
              </button>
            </div>
          </Row>
          <ColorField label="Text colour" {...b.color('color', 'text colour')} />
        </Section>
      )}

      {single && node.type === 'scene3d' && <SceneSection node={node} />}
      {types.size === 1 && types.has('shape') && <ShapeSection nodes={b.nodes} />}

      {!isRoot(doc, node.id) && (
        <Section title="Appearance" id="appearance">
          <Row label="Fill">
            <ColorField allowNone label="Fill colour" {...b.color('fill', 'fill')} />
          </Row>
          <Row label="Gradient">
            <Select
              aria-label="Gradient preset"
              value=""
              onChange={(v) => v && b.set({ fill: v }, 'Gradient fill')}
              options={[{ value: '', label: 'Apply a gradient…' }, ...GRADIENTS]}
            />
          </Row>
          <Row cols={2}>
            <NumberField label="Opacity" {...b.num('opacity', 'Opacity', { min: 0, max: 1, step: 0.01 })} />
            <NumberField label="Radius" {...b.num('radius', 'Radius', { min: 0 })} />
          </Row>
          <Row label="Border" cols={2}>
            <NumberField label="W" {...b.num('borderWidth', 'Border width', { min: 0 })} />
            <Select
              aria-label="Border style"
              value={b.get('borderStyle') ?? 'solid'}
              onChange={(v) => b.set({ borderStyle: v })}
              options={[
                { value: 'solid', label: 'Solid' },
                { value: 'dashed', label: 'Dashed' },
                { value: 'dotted', label: 'Dotted' },
              ]}
            />
          </Row>
          {(b.get('borderWidth') ?? 0) > 0 && <ColorField label="Border colour" {...b.color('borderColor', 'border colour')} />}
          <Row label="Shadow">
            <Select aria-label="Shadow" value={SHADOWS.some((s) => s.value === b.get('shadow')) ? (b.get('shadow') as string) : ''} onChange={(v) => b.set({ shadow: v }, 'Shadow')} options={SHADOWS} />
          </Row>
          <Row cols={2}>
            <NumberField label="Blur" title="Layer blur" {...b.num('blur', 'Blur', { min: 0, unit: 'px' })} />
            <NumberField label="BG blur" title="Background blur (frosted glass)" {...b.num('backdropBlur', 'Background blur', { min: 0, unit: 'px' })} />
          </Row>
          <Row label="Blend">
            <Select aria-label="Blend mode" value={b.get('blendMode') ?? 'normal'} onChange={(v) => b.set({ blendMode: v }, 'Blend mode')} options={BLENDS.map((m) => ({ value: m, label: m[0].toUpperCase() + m.slice(1).replace('-', ' ') }))} />
          </Row>
          {isFrame && <Toggle checked={b.get('overflow') === 'hidden'} onChange={(v) => b.set({ overflow: v ? 'hidden' : 'visible' }, 'Clip content')} label="Clip content" />}
          {!isFrame && node.type !== 'text' && (
            <Toggle checked={b.get('cursor') === 'pointer'} onChange={(v) => b.set({ cursor: v ? 'pointer' : 'auto' })} label="Pointer cursor" />
          )}
        </Section>
      )}

      {!isRoot(doc, node.id) && <EffectsSection nodes={b.nodes} />}
      {!isRoot(doc, node.id) && <InteractionsSection nodes={b.nodes} />}

      {single && (node.type === 'frame' || node.type === 'text') && !isRoot(doc, node.id) && (
        <Section title="Semantics" id="semantics" defaultOpen={false}>
          <Row label="HTML tag">
            <Select
              aria-label="HTML tag"
              value={node.props.tag ?? (node.type === 'text' ? 'p' : 'div')}
              onChange={(v) => setProps([node.id], { tag: v }, 'Change tag')}
              options={(node.type === 'text' ? ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'blockquote'] : ['div', 'section', 'header', 'nav', 'footer', 'article', 'aside', 'figure']).map((t) => ({
                value: t,
                label: TAG_LABELS[t] ?? t,
              }))}
            />
          </Row>
          <p className="hint">Tags tell search engines and screen readers what each part is. Use one Heading 1 per page.</p>
        </Section>
      )}
    </div>
  )
}

function AlignBtn({ ids, title, icon, axis, to }: { ids: string[]; title: string; icon: React.ReactNode; axis: 'x' | 'y'; to: 'start' | 'center' | 'end' }) {
  const onClick = () => {
    const doc = useProject.getState().doc!
    const bp = useUI.getState().breakpoint
    useProject.getState().commit(title, (d) => {
      for (const id of ids) {
        const n = d.nodes[id]
        if (!n?.parent) continue
        const parent = doc.nodes[n.parent]
        const ps = resolveStyle(parent, bp)
        const s = resolveStyle(doc.nodes[id], bp)
        const pw = isRoot(doc, parent.id) || ps.wMode === 'fill' ? BREAKPOINTS[bp].width : ps.w
        const size = axis === 'x' ? s.w : s.h
        const space = axis === 'x' ? pw : ps.h
        const v = to === 'start' ? 0 : to === 'center' ? Math.round((space - size) / 2) : Math.round(space - size)
        if (bp === 'desktop') n.style[axis] = v
        else {
          n.overrides[bp] ??= {}
          n.overrides[bp]![axis] = v
        }
      }
    })
  }
  return (
    <button className="icon-btn" title={title} aria-label={title} onClick={onClick}>
      {icon}
    </button>
  )
}

const WEIGHTS: Record<number, string> = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' }
const TAG_LABELS: Record<string, string> = { h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', h4: 'Heading 4', h5: 'Heading 5', h6: 'Heading 6', p: 'Paragraph', span: 'Inline text', blockquote: 'Quote', div: 'Group', section: 'Section', header: 'Header', nav: 'Navigation', footer: 'Footer', article: 'Article', aside: 'Aside', figure: 'Figure' }

const GRADIENTS = [
  { value: 'linear-gradient(160deg, #1d2b4a 0%, #0b0f1a 100%)', label: 'Midnight' },
  { value: 'linear-gradient(135deg, #f6d5c4 0%, #c9d4f2 100%)', label: 'Dawn haze' },
  { value: 'radial-gradient(120% 90% at 20% 10%, #2f5d50 0%, #0f1f1a 70%)', label: 'Deep forest' },
  { value: 'linear-gradient(180deg, #ffffff 0%, #eef0f4 100%)', label: 'Paper' },
  { value: 'conic-gradient(from 210deg at 50% 50%, #ff8a5b, #ffd36e, #7ad3c0, #8aa2ff, #ff8a5b)', label: 'Spectrum' },
  { value: 'linear-gradient(90deg, #111 0%, #3a3a3a 100%)', label: 'Graphite' },
]

/** The rendered size of a layer on the canvas, in design pixels (offset sizes ignore the canvas zoom). */
function useMeasured(id: string | undefined): { w?: number; h?: number } {
  const [size, setSize] = useState<{ w?: number; h?: number }>({})
  useLayoutEffect(() => {
    const el = id ? (document.querySelector(`.cv [data-node="${id}"]`) as HTMLElement | null) : null
    if (!el) return setSize({})
    const read = () => setSize({ w: el.offsetWidth, h: el.offsetHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [id])
  return size
}
