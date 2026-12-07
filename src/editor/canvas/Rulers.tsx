import { useEffect, useRef, useState } from 'react'
import { useTheme } from '../../lib/theme'
import type { Breakpoint, Page } from '../../model/types'
import { useProject } from '../../store/project'

export const RULER = 20 // px thickness

/** A ruler step that keeps labels ≥ ~56px apart on screen at any zoom. */
function stepFor(zoom: number) {
  for (const s of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000]) if (s * zoom >= 56) return s
  return 10000
}

/** User guides for this page + breakpoint, in artboard px. */
export function pageGuides(page: Page, bp: Breakpoint) {
  return page.guides?.[bp] ?? { x: [], y: [] }
}

function writeGuides(pageId: string, bp: Breakpoint, label: string, fn: (g: { x: number[]; y: number[] }) => void) {
  useProject.getState().commit(label, (d) => {
    const p = d.pages.find((pp) => pp.id === pageId)
    if (!p) return
    p.guides ??= {}
    const g = (p.guides[bp] ??= { x: [], y: [] })
    fn(g)
  })
}

interface Props {
  viewport: React.RefObject<HTMLDivElement | null>
  zoom: number
  pan: { x: number; y: number }
  page: Page
  bp: Breakpoint
  /** selection span in artboard px, highlighted on the rulers like Figma */
  span: { x0: number; x1: number; y0: number; y1: number } | null
}

type Drag = { axis: 'x' | 'y'; index: number | null; value: number; overRuler: boolean }

export function Rulers({ viewport, zoom, pan, page, bp, span }: Props) {
  const top = useRef<HTMLCanvasElement>(null)
  const left = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [drag, setDrag] = useState<Drag | null>(null)
  const guides = pageGuides(page, bp)
  const theme = useTheme((s) => s.theme)

  // A passive effect, not a layout effect: the viewport is our parent, and React attaches a
  // parent's ref only after its children's layout effects have run, so it would still be null.
  useEffect(() => {
    const vp = viewport.current
    if (!vp) return
    const measure = () => setSize({ w: vp.clientWidth, h: vp.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(vp)
    return () => ro.disconnect()
  }, [viewport])

  // draw both rulers
  useEffect(() => {
    const cs = getComputedStyle(document.documentElement)
    const bg = cs.getPropertyValue('--ink-1').trim()
    const tick = cs.getPropertyValue('--text-3').trim()
    const sel = cs.getPropertyValue('--sel-soft').trim()
    const guide = '#00b3ff' // the same cyan as the guides themselves (.ug in canvas.css)
    const dpr = devicePixelRatio || 1
    const step = stepFor(zoom)
    const minor = step / (step % 5 === 0 ? 5 : 2)

    const draw = (c: HTMLCanvasElement | null, horizontal: boolean) => {
      if (!c) return
      const len = horizontal ? size.w : size.h
      c.width = (horizontal ? Math.max(1, len) : RULER) * dpr
      c.height = (horizontal ? RULER : Math.max(1, len)) * dpr
      const g = c.getContext('2d')!
      // draw everything as if horizontal; for the left ruler, map (along, across) → (across, along)
      // with the tick base on the canvas side (x = RULER) by mirroring the across axis.
      if (horizontal) g.setTransform(dpr, 0, 0, dpr, 0, 0)
      else g.setTransform(0, dpr, dpr, 0, 0, 0)
      g.fillStyle = bg
      g.fillRect(0, 0, len, RULER)
      const off = horizontal ? pan.x : pan.y
      if (span) {
        const a = (horizontal ? span.x0 : span.y0) * zoom + off
        const b = (horizontal ? span.x1 : span.y1) * zoom + off
        g.fillStyle = sel
        g.fillRect(a, 0, b - a, RULER)
      }
      g.strokeStyle = tick
      g.fillStyle = tick
      g.font = '500 9px Inter Variable, Inter, system-ui, sans-serif'
      g.lineWidth = 1
      const start = Math.floor(-off / zoom / minor) * minor
      const end = (len - off) / zoom
      g.beginPath()
      for (let v = start; v <= end; v += minor) {
        const p = Math.round(v * zoom + off) + 0.5
        const major = Math.abs(v / step - Math.round(v / step)) < 1e-6
        g.moveTo(p, RULER)
        g.lineTo(p, major ? RULER - 8 : RULER - 4)
        if (major) {
          // the vertical ruler's labels run rotated, like every pro tool
          if (horizontal) g.fillText(String(Math.round(v)), p + 3, 10)
          else {
            // undo the axis swap for text so labels read bottom-to-top
            g.save()
            g.setTransform(1, 0, 0, 1, 0, 0)
            g.scale(dpr, dpr)
            g.translate(10, p - 3)
            g.rotate(-Math.PI / 2)
            g.fillText(String(Math.round(v)), 0, 0)
            g.restore()
          }
        }
      }
      g.stroke()
      // existing guides as accent ticks
      g.fillStyle = guide
      for (const gv of horizontal ? guides.x : guides.y) g.fillRect(Math.round(gv * zoom + off), 0, 1, RULER)
    }
    draw(top.current, true)
    draw(left.current, false)
    // theme: the rulers are painted, so a theme switch must repaint them with the new tokens
  }, [size, zoom, pan, span, guides, theme])

  // ---------------------------------------------------------------- guide dragging
  const startGuide = (e: React.PointerEvent, axis: 'x' | 'y', index: number | null) => {
    e.preventDefault()
    e.stopPropagation()
    const vp = viewport.current!
    const r = vp.getBoundingClientRect()
    // Listen on window, not the pressed element: a dragged guide is swapped for its live
    // preview, which unmounts the element and would drop its pointer capture mid-drag.
    const calc = (ev: PointerEvent | React.PointerEvent): Drag => {
      const sx = ev.clientX - r.left
      const sy = ev.clientY - r.top
      const raw = axis === 'x' ? (sx - pan.x) / zoom : (sy - pan.y) / zoom
      return { axis, index, value: Math.round(raw), overRuler: axis === 'y' ? sy < RULER : sx < RULER }
    }
    let cur = calc(e)
    setDrag(cur)
    const move = (ev: PointerEvent) => setDrag((cur = calc(ev)))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      setDrag(null)
      const pid = page.id
      if (index === null) {
        if (!cur.overRuler) writeGuides(pid, bp, 'Add guide', (g) => void g[axis].push(cur.value))
      } else if (cur.overRuler) writeGuides(pid, bp, 'Remove guide', (g) => void g[axis].splice(index, 1))
      else if (cur.value !== guides[axis][index]) writeGuides(pid, bp, 'Move guide', (g) => void (g[axis][index] = cur.value))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const lineAt = (axis: 'x' | 'y', v: number) => (axis === 'x' ? { left: Math.round(v * zoom + pan.x) } : { top: Math.round(v * zoom + pan.y) })

  return (
    <>
      {(['x', 'y'] as const).map((axis) =>
        guides[axis].map((v, i) =>
          drag?.index === i && drag.axis === axis ? null : (
            <div
              key={axis + i}
              className={`ug ug-${axis}`}
              style={lineAt(axis, v)}
              title="Drag to move · drag onto the ruler to remove"
              onPointerDown={(e) => startGuide(e, axis, i)}
            />
          ),
        ),
      )}
      {drag && (
        <div className={`ug ug-${drag.axis} ug-live${drag.overRuler ? ' ug-remove' : ''}`} style={lineAt(drag.axis, drag.value)}>
          <span className="ug-val">{drag.overRuler ? 'Remove' : drag.value}</span>
        </div>
      )}
      <canvas ref={top} className="ruler ruler-top" style={{ width: size.w, height: RULER }} onPointerDown={(e) => startGuide(e, 'y', null)} title="Drag down to add a guide" />
      <canvas ref={left} className="ruler ruler-left" style={{ width: RULER, height: size.h }} onPointerDown={(e) => startGuide(e, 'x', null)} title="Drag right to add a guide" />
      <div className="ruler-corner" />
    </>
  )
}
