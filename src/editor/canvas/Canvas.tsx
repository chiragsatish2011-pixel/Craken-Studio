import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { compileBreakpointCSS } from '../../export/css'
import { resolveStyle } from '../../model/factory'
import { descendants, isRoot } from '../../model/tree'
import { BREAKPOINTS, type NodeType, type Style } from '../../model/types'
import { addNode, previewStyle, writeStyle } from '../../store/ops'
import { useProject } from '../../store/project'
import { useUI, type Tool } from '../../store/ui'
import { NodeView } from './NodeView'
import { snapBox, snapValue, boxEdges, hitByMarquee, neighbourGaps, redlines, rhythmLines, type Box, type Measure } from './snapping'
import { pageGuides, Rulers } from './Rulers'
import { useWorkspace } from '../../lib/workspace'
import { useMotionPreview } from './useMotionPreview'
import './canvas.css'

const TOOL_TYPE: Partial<Record<Tool, { type: NodeType; shape?: 'rect' | 'ellipse' }>> = {
  frame: { type: 'frame' },
  text: { type: 'text' },
  rect: { type: 'shape', shape: 'rect' },
  ellipse: { type: 'shape', shape: 'ellipse' },
  button: { type: 'button' },
  scene3d: { type: 'scene3d' },
}

type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

interface OverlayBox {
  id: string
  cx: number
  cy: number
  w: number
  h: number
  rot: number
}

export function Canvas() {
  const viewport = useRef<HTMLDivElement>(null)
  const artboard = useRef<HTMLDivElement>(null)
  const doc = useProject((s) => s.doc)!
  const { pageId, breakpoint, zoom, pan, tool, selection, hovered } = useUI()
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0]
  const bpWidth = BREAKPOINTS[breakpoint].width
  // the frame can be dragged wider or narrower to preview the page at any width in this breakpoint's range
  const frameW = useUI((s) => s.frameW)
  const shownW = frameW ?? bpWidth
  useEffect(() => useUI.getState().set({ frameW: null }), [breakpoint, page.id])
  const [space, setSpace] = useState(false)
  const [draft, setDraft] = useState<Box | null>(null)
  const [marquee, setMarquee] = useState<Box | null>(null)
  const showRulers = useWorkspace((s) => s.rulers)
  const measures = useUI((s) => s.measures)
  const [tick, setTick] = useState(0)
  const bump = useCallback(() => setTick((t) => t + 1), [])

  const css = useMemo(() => compileBreakpointCSS(doc, page, breakpoint), [doc.nodes, page, breakpoint]) // eslint-disable-line react-hooks/exhaustive-deps

  useMotionPreview(artboard, page.id)

  // ---------------------------------------------------------------- view fitting
  const fit = useCallback(() => {
    const vp = viewport.current
    // a hidden or not-yet-laid-out viewport has no width to fit into; keep the current view
    if (!vp || vp.clientWidth < 120) return
    // clamp to the same range as manual zoom so a narrow pane can never give zero or negative zoom
    const z = Math.min(1, Math.max(0.05, (vp.clientWidth - 96) / bpWidth))
    useUI.getState().set({ zoom: z, pan: { x: Math.round((vp.clientWidth - bpWidth * z) / 2), y: 56 } })
  }, [bpWidth])
  useLayoutEffect(fit, [fit, page.id])
  useEffect(() => {
    const onFit = () => fit()
    window.addEventListener('craken:fit', onFit)
    return () => window.removeEventListener('craken:fit', onFit)
  }, [fit])

  // ---------------------------------------------------------------- space-to-pan
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTyping(e)) {
        e.preventDefault()
        setSpace(true)
      }
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // ---------------------------------------------------------------- wheel zoom / pan
  useEffect(() => {
    const vp = viewport.current
    if (!vp) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const { zoom: z, pan: p } = useUI.getState()
      if (e.ctrlKey || e.metaKey) {
        const r = vp.getBoundingClientRect()
        const cx = e.clientX - r.left
        const cy = e.clientY - r.top
        const nz = clamp(z * Math.exp(-e.deltaY * 0.0045), 0.05, 8)
        useUI.getState().set({ zoom: nz, pan: { x: cx - ((cx - p.x) / z) * nz, y: cy - ((cy - p.y) / z) * nz } })
      } else {
        const dx = e.shiftKey ? e.deltaY : e.deltaX
        const dy = e.shiftKey ? 0 : e.deltaY
        useUI.getState().set({ pan: { x: p.x - dx, y: p.y - dy } })
      }
    }
    vp.addEventListener('wheel', wheel, { passive: false })
    return () => vp.removeEventListener('wheel', wheel)
  }, [])

  // ---------------------------------------------------------------- geometry helpers
  const elOf = (id: string) => artboard.current?.querySelector<HTMLElement>(`[data-node="${id}"]`) ?? null
  const contentElOf = (id: string) => {
    const el = elOf(id)
    return (el?.querySelector<HTMLElement>(':scope > .ck-inner') ?? el) as HTMLElement | null
  }
  /** Rect of an element in design px relative to the artboard. */
  const designRect = (el: Element): Box => {
    const a = artboard.current!.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const z = useUI.getState().zoom
    return { x: (r.left - a.left) / z, y: (r.top - a.top) / z, w: r.width / z, h: r.height / z }
  }
  const toDesign = (clientX: number, clientY: number) => {
    const a = artboard.current!.getBoundingClientRect()
    const z = useUI.getState().zoom
    return { x: (clientX - a.left) / z, y: (clientY - a.top) / z }
  }

  const nodeAt = (target: EventTarget | null, deep: boolean): string | null => {
    const d = useProject.getState().doc!
    let el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-node]')
    const chain: string[] = []
    while (el && artboard.current?.contains(el)) {
      chain.push(el.dataset.node!)
      el = el.parentElement?.closest<HTMLElement>('[data-node]') ?? null
    }
    const pickable = chain.filter((id) => d.nodes[id] && !isRoot(d, id) && !d.nodes[id].locked)
    if (!pickable.length) return null
    if (deep) return pickable[0]
    // Context selection: if something is selected, clicks inside its parent pick siblings at that depth.
    const sel = useUI.getState().selection[0]
    if (sel && d.nodes[sel]) {
      const ctx = d.nodes[sel].parent
      const hit = pickable.find((id) => d.nodes[id].parent === ctx)
      if (hit) return hit
      if (pickable.includes(sel)) return sel
    }
    // otherwise pick the deepest element inside a section (sections themselves are picked on their background)
    return pickable[0]
  }

  // right-click: select what's under the pointer (keeping a multi-selection that contains it), then open the menu
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    const st = useUI.getState()
    if (st.editingText) return
    const id = nodeAt(e.target, e.metaKey || e.ctrlKey)
    if (!id) st.select([])
    else if (!st.selection.includes(id)) st.select([id])
    st.set({ contextMenu: { x: e.clientX, y: e.clientY } })
  }

  // ---------------------------------------------------------------- pointer interactions
  const onPointerDown = (e: React.PointerEvent) => {
    if (useUI.getState().editingText) return
    const vp = viewport.current!
    const st = useUI.getState()
    // pan
    if (e.button === 1 || space || st.tool === 'hand') {
      e.preventDefault()
      const sx = e.clientX
      const sy = e.clientY
      const p0 = st.pan
      vp.setPointerCapture(e.pointerId)
      vp.style.cursor = 'grabbing'
      const move = (ev: PointerEvent) => useUI.getState().set({ pan: { x: p0.x + ev.clientX - sx, y: p0.y + ev.clientY - sy } })
      const up = () => {
        vp.removeEventListener('pointermove', move)
        vp.removeEventListener('pointerup', up)
        vp.style.cursor = ''
      }
      vp.addEventListener('pointermove', move)
      vp.addEventListener('pointerup', up)
      return
    }
    if (e.button !== 0) return
    const create = TOOL_TYPE[st.tool]
    if (create) return startDraw(e, create)

    const id = nodeAt(e.target, e.metaKey || e.ctrlKey)
    const d0 = useProject.getState().doc!
    const onSection = !!id && !!d0.nodes[id].parent && isRoot(d0, d0.nodes[id].parent!)
    // empty canvas or a section's background: a click selects, a drag draws a marquee
    if (!id || onSection) return startMarquee(e, id)
    let sel = st.selection
    if (e.shiftKey) {
      sel = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]
      st.select(sel)
      return
    }
    if (!sel.includes(id)) {
      sel = [id]
      st.select(sel)
    }
    startMove(e, sel, id)
  }

  /**
   * Marquee selection. Started on a section's background it picks that section's
   * children; started outside the artboard it picks whole sections. Anything the
   * box touches is selected; Shift adds to the current selection.
   */
  const startMarquee = (e: React.PointerEvent, pressed: string | null) => {
    const st = useUI.getState()
    const d = useProject.getState().doc!
    const scope = pressed ?? page.rootId
    const base = e.shiftKey ? st.selection : []
    const candidates = d.nodes[scope].children
      .filter((c) => d.nodes[c] && !d.nodes[c].locked)
      .map((c) => ({ id: c, el: elOf(c) }))
      .filter((x): x is { id: string; el: HTMLElement } => !!x.el && x.el.offsetParent !== null)
      .map(({ id, el }) => ({ id, box: designRect(el) }))
    const start = toDesign(e.clientX, e.clientY)
    const vp = viewport.current!
    vp.setPointerCapture(e.pointerId)
    let dragging = false
    const move = (ev: PointerEvent) => {
      const p = toDesign(ev.clientX, ev.clientY)
      const z = useUI.getState().zoom
      if (!dragging && Math.hypot(p.x - start.x, p.y - start.y) < 4 / z) return
      dragging = true
      const box = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) }
      setMarquee(box)
      const hit = hitByMarquee(box, candidates)
      useUI.getState().select([...new Set([...base, ...hit])])
    }
    const up = () => {
      vp.removeEventListener('pointermove', move)
      vp.removeEventListener('pointerup', up)
      setMarquee(null)
      if (!dragging) useUI.getState().select(pressed ? (e.shiftKey ? [...new Set([...base, pressed])] : [pressed]) : base)
    }
    vp.addEventListener('pointermove', move)
    vp.addEventListener('pointerup', up)
  }

  const startDraw = (e: React.PointerEvent, create: { type: NodeType; shape?: 'rect' | 'ellipse' }) => {
    const d = useProject.getState().doc!
    // container: deepest unlocked frame under the pointer, else first section
    let parentId: string | null = null
    let el = (e.target as HTMLElement).closest<HTMLElement>('[data-node]')
    while (el) {
      const n = d.nodes[el.dataset.node!]
      if (n && n.type === 'frame' && !n.locked && !isRoot(d, n.id)) {
        parentId = n.id
        break
      }
      el = el.parentElement?.closest<HTMLElement>('[data-node]') ?? null
    }
    if (!parentId) {
      const root = d.nodes[page.rootId]
      parentId = root.children.find((c) => d.nodes[c]?.type === 'frame') ?? page.rootId
    }
    const pEl = contentElOf(parentId)
    if (!pEl) return
    const origin = designRect(pEl)
    const start = toDesign(e.clientX, e.clientY)
    const vp = viewport.current!
    vp.setPointerCapture(e.pointerId)
    let box: Box = { x: start.x, y: start.y, w: 0, h: 0 }
    const move = (ev: PointerEvent) => {
      const p = toDesign(ev.clientX, ev.clientY)
      let w = p.x - start.x
      let h = p.y - start.y
      if (ev.shiftKey) {
        const m = Math.max(Math.abs(w), Math.abs(h))
        w = Math.sign(w || 1) * m
        h = Math.sign(h || 1) * m
      }
      box = { x: Math.min(start.x, start.x + w), y: Math.min(start.y, start.y + h), w: Math.abs(w), h: Math.abs(h) }
      setDraft(box)
    }
    const up = () => {
      vp.removeEventListener('pointermove', move)
      vp.removeEventListener('pointerup', up)
      setDraft(null)
      const style: Partial<Style> = {}
      const tiny = box.w < 4 || box.h < 4
      if (!tiny) Object.assign(style, { x: Math.round(box.x - origin.x), y: Math.round(box.y - origin.y), w: Math.round(box.w), h: Math.round(box.h) })
      else Object.assign(style, { x: Math.round(start.x - origin.x), y: Math.round(start.y - origin.y) })
      if (create.type === 'text' && !tiny) style.hMode = 'fixed'
      const id = addNode(create.type, { parent: parentId!, style, props: create.shape ? { shape: create.shape } : undefined })
      useUI.getState().set({ tool: 'move' })
      if (id && create.type === 'text') useUI.getState().set({ editingText: id })
    }
    vp.addEventListener('pointermove', move)
    vp.addEventListener('pointerup', up)
  }

  const startMove = (e: React.PointerEvent, sel: string[], primary: string) => {
    const d = useProject.getState().doc!
    const bp = useUI.getState().breakpoint
    const movable = sel.filter((id) => {
      const n = d.nodes[id]
      return n && !n.locked && n.parent && !isRoot(d, n.parent)
    })
    if (!movable.length) return
    const startPt = { x: e.clientX, y: e.clientY }
    const starts = new Map(movable.map((id) => [id, { x: resolveStyle(d.nodes[id], bp).x, y: resolveStyle(d.nodes[id], bp).y }]))
    const prim = d.nodes[primary]
    const parentId = prim.parent!
    const parentStyle = resolveStyle(d.nodes[parentId], bp)
    const inStack = parentStyle.layout === 'stack'
    const primEl = elOf(primary)
    const parentContent = contentElOf(parentId)
    if (!primEl || !parentContent) return
    const origin = designRect(parentContent)
    const primBox: Box = { x: starts.get(primary)?.x ?? 0, y: starts.get(primary)?.y ?? 0, w: primEl.offsetWidth, h: primEl.offsetHeight }
    const exclude = new Set(movable.flatMap((id) => [id, ...descendants(d, id)]))
    const sibTargets: Box[] = d.nodes[parentId].children
      .filter((c) => !exclude.has(c))
      .map((c) => elOf(c))
      .filter((x): x is HTMLElement => !!x)
      .map((el) => {
        const r = designRect(el)
        return { x: r.x - origin.x, y: r.y - origin.y, w: r.w, h: r.h }
      })
    const neighbours = [...sibTargets]
    sibTargets.push({ x: 0, y: 0, w: origin.w, h: origin.h })
    const ug = pageGuides(page, bp)
    const rhythm = rhythmLines(neighbours)
    const extra = { x: [...rhythm.x, ...ug.x.map((g) => g - origin.x)], y: [...rhythm.y, ...ug.y.map((g) => g - origin.y)] }
    const toBoard = (m: Measure): Measure => ({ ...m, x1: m.x1 + origin.x, x2: m.x2 + origin.x, y1: m.y1 + origin.y, y2: m.y2 + origin.y })

    let moved = false
    const vp = viewport.current!
    vp.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const z = useUI.getState().zoom
      let dx = (ev.clientX - startPt.x) / z
      let dy = (ev.clientY - startPt.y) / z
      if (!moved && Math.hypot(dx, dy) < 3 / z) return
      if (!moved) {
        moved = true
        useProject.getState().begin(movable.length > 1 ? 'Move layers' : 'Move layer')
      }
      if (inStack) return // stack children reorder on drop
      if (ev.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0
        else dx = 0
      }
      let guidesX: number[] = []
      let guidesY: number[] = []
      if (!ev.altKey) {
        const snap = snapBox({ ...primBox, x: primBox.x + dx, y: primBox.y + dy }, sibTargets, 6 / z, extra)
        dx += snap.dx
        dy += snap.dy
        guidesX = snap.guidesX.map((g) => g + origin.x)
        guidesY = snap.guidesY.map((g) => g + origin.y)
      }
      const placed = { ...primBox, x: Math.round(primBox.x + dx), y: Math.round(primBox.y + dy) }
      useUI.getState().set({ guides: { x: guidesX, y: guidesY }, measures: neighbourGaps(placed, neighbours).map(toBoard) })
      previewStyle(movable, (n) => {
        const s0 = starts.get(n.id)!
        return { x: Math.round(s0.x + dx), y: Math.round(s0.y + dy) }
      })
    }
    const up = (ev: PointerEvent) => {
      vp.removeEventListener('pointermove', move)
      vp.removeEventListener('pointerup', up)
      useUI.getState().set({ guides: { x: [], y: [] }, measures: [] })
      if (!moved) return
      dropInto(ev, movable, parentId, inStack)
      useProject.getState().end()
      bump()
    }
    vp.addEventListener('pointermove', move)
    vp.addEventListener('pointerup', up)
  }

  /** On drop: reorder within stacks, or move into another frame under the pointer. */
  const dropInto = (ev: PointerEvent, ids: string[], fromParent: string, inStack: boolean) => {
    const d = useProject.getState().doc!
    const bp = useUI.getState().breakpoint
    const banned = new Set(ids.flatMap((id) => [id, ...descendants(d, id)]))
    let target: string | null = null
    for (const el of document.elementsFromPoint(ev.clientX, ev.clientY)) {
      const nid = (el as HTMLElement).dataset?.node
      if (!nid || banned.has(nid) || !artboard.current?.contains(el)) continue
      const n = d.nodes[nid]
      if (n?.type === 'frame' && !n.locked) {
        target = nid
        break
      }
    }
    if (!target || isRoot(d, target)) target = fromParent
    const tStyle = resolveStyle(d.nodes[target], bp)
    if (target === fromParent && !inStack) return

    const pt = toDesign(ev.clientX, ev.clientY)
    if (tStyle.layout === 'stack') {
      // insert by pointer position among the target's children
      const row = tStyle.direction === 'row'
      const kids = d.nodes[target].children.filter((c) => !ids.includes(c))
      let index = kids.length
      for (let i = 0; i < kids.length; i++) {
        const el = elOf(kids[i])
        if (!el) continue
        const r = designRect(el)
        if ((row ? pt.x : pt.y) < (row ? r.x + r.w / 2 : r.y + r.h / 2)) {
          index = i
          break
        }
      }
      useProject.getState().preview((draft) => {
        const t = draft.nodes[target!]
        for (const id of ids) {
          const n = draft.nodes[id]
          const old = draft.nodes[n.parent!]
          old.children = old.children.filter((c) => c !== id)
        }
        const rest = t.children.filter((c) => !ids.includes(c))
        rest.splice(index, 0, ...ids)
        t.children = rest
        for (const id of ids) draft.nodes[id].parent = target!
      })
      return
    }
    // free target: keep the element visually where it was dropped
    const tEl = contentElOf(target)
    if (!tEl) return
    const tOrigin = designRect(tEl)
    const rects = new Map(ids.map((id) => [id, elOf(id) ? designRect(elOf(id)!) : null]))
    useProject.getState().preview((draft) => {
      for (const id of ids) {
        const n = draft.nodes[id]
        const el = elOf(id)
        const r = rects.get(id)
        if (!r || !el) continue
        const old = draft.nodes[n.parent!]
        old.children = old.children.filter((c) => c !== id)
        draft.nodes[target!].children.push(id)
        n.parent = target!
        // bounding rect may include rotation; place by centre
        const cx = r.x + r.w / 2 - tOrigin.x
        const cy = r.y + r.h / 2 - tOrigin.y
        writeStyle(n, { x: Math.round(cx - el.offsetWidth / 2), y: Math.round(cy - el.offsetHeight / 2) }, bp)
      }
    })
  }

  // ---------------------------------------------------------------- resize / rotate
  const startResize = (e: React.PointerEvent, box: OverlayBox, handle: Handle) => {
    e.stopPropagation()
    const d = useProject.getState().doc!
    const bp = useUI.getState().breakpoint
    const node = d.nodes[box.id]
    if (!node || node.locked) return
    const s0 = resolveStyle(node, bp)
    const parentId = node.parent!
    const pContent = contentElOf(parentId)
    if (!pContent) return
    const origin = designRect(pContent)
    const z0 = useUI.getState().zoom
    const w0 = box.w / z0
    const h0 = box.h / z0
    const c0 = { x: s0.x + w0 / 2, y: s0.y + h0 / 2 }
    const theta = (s0.rotation * Math.PI) / 180
    const cos = Math.cos(theta)
    const sin = Math.sin(theta)
    const startPt = { x: e.clientX, y: e.clientY }
    const aspect = w0 / Math.max(1, h0)
    const exclude = new Set([box.id, ...descendants(d, box.id)])
    const edges = boxEdges(
      d.nodes[parentId].children
        .filter((c) => !exclude.has(c))
        .map((c) => elOf(c))
        .filter((x): x is HTMLElement => !!x)
        .map((el) => {
          const r = designRect(el)
          return { x: r.x - origin.x, y: r.y - origin.y, w: r.w, h: r.h }
        })
        .concat([{ x: 0, y: 0, w: origin.w, h: origin.h }]),
    )
    {
      const ug = pageGuides(page, bp)
      edges.x.push(...ug.x.map((g) => g - origin.x))
      edges.y.push(...ug.y.map((g) => g - origin.y))
    }
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    useProject.getState().begin('Resize layer')
    const move = (ev: PointerEvent) => {
      const z = useUI.getState().zoom
      const gx = (ev.clientX - startPt.x) / z
      const gy = (ev.clientY - startPt.y) / z
      // into local (unrotated) axes
      const lx = gx * cos + gy * sin
      const ly = -gx * sin + gy * cos
      let dl = 0,
        dr = 0,
        dt = 0,
        db = 0
      if (handle.includes('w')) dl = lx
      if (handle.includes('e')) dr = lx
      if (handle.includes('n')) dt = ly
      if (handle.includes('s')) db = ly
      if (ev.altKey) {
        // symmetric from centre
        if (dl) dr = -dl
        if (dr && !dl) dl = -dr
        if (dt) db = -dt
        if (db && !dt) dt = -db
      }
      let w = Math.max(1, w0 - dl + dr)
      let h = Math.max(1, h0 - dt + db)
      if (ev.shiftKey && handle.length === 2) {
        if (w / h > aspect) h = w / aspect
        else w = h * aspect
        if (handle.includes('w')) dl = w0 - w + dr
        else dr = w - w0 + dl
        if (handle.includes('n')) dt = h0 - h + db
        else db = h - h0 + dt
      }
      const guidesX: number[] = []
      const guidesY: number[] = []
      if (!s0.rotation && !ev.altKey && !ev.shiftKey) {
        const th = 6 / z
        if (handle.includes('e')) {
          const r = snapValue(s0.x + w, edges.x, th)
          if (r.line !== null) (w = r.v - s0.x), (dr = w - w0), guidesX.push(r.line + origin.x)
        }
        if (handle.includes('w')) {
          const r = snapValue(s0.x + dl, edges.x, th)
          if (r.line !== null) (dl = r.v - s0.x), (w = w0 - dl + dr), guidesX.push(r.line + origin.x)
        }
        if (handle.includes('s')) {
          const r = snapValue(s0.y + h, edges.y, th)
          if (r.line !== null) (h = r.v - s0.y), (db = h - h0), guidesY.push(r.line + origin.y)
        }
        if (handle.includes('n')) {
          const r = snapValue(s0.y + dt, edges.y, th)
          if (r.line !== null) (dt = r.v - s0.y), (h = h0 - dt + db), guidesY.push(r.line + origin.y)
        }
      }
      useUI.getState().set({ guides: { x: guidesX, y: guidesY } })
      const shiftLx = (dl + dr) / 2
      const shiftLy = (dt + db) / 2
      const cx = c0.x + shiftLx * cos - shiftLy * sin
      const cy = c0.y + shiftLx * sin + shiftLy * cos
      const patch: Partial<Style> = { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h) }
      if (handle.includes('e') || handle.includes('w')) patch.wMode = 'fixed'
      if (handle.includes('n') || handle.includes('s')) patch.hMode = 'fixed'
      previewStyle([box.id], patch)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      useUI.getState().set({ guides: { x: [], y: [] } })
      useProject.getState().end()
      bump()
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  const startRotate = (e: React.PointerEvent, box: OverlayBox) => {
    e.stopPropagation()
    const d = useProject.getState().doc!
    const node = d.nodes[box.id]
    if (!node || node.locked) return
    const vpRect = viewport.current!.getBoundingClientRect()
    const cx = vpRect.left + box.cx
    const cy = vpRect.top + box.cy
    const a0 = Math.atan2(e.clientY - cy, e.clientX - cx)
    const r0 = resolveStyle(node, useUI.getState().breakpoint).rotation
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    useProject.getState().begin('Rotate layer')
    const move = (ev: PointerEvent) => {
      const a = Math.atan2(ev.clientY - cy, ev.clientX - cx)
      let r = r0 + ((a - a0) * 180) / Math.PI
      if (ev.shiftKey) r = Math.round(r / 15) * 15
      r = ((((r + 180) % 360) + 360) % 360) - 180
      previewStyle([box.id], { rotation: Math.round(r * 10) / 10 })
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      useProject.getState().end()
      bump()
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  // ---------------------------------------------------------------- frame resize
  const startFrameResize = (e: React.PointerEvent, edge: FrameEdge) => {
    e.stopPropagation()
    e.preventDefault()
    const st = useUI.getState()
    const d = useProject.getState().doc!
    const rootNode = d.nodes[page.rootId]
    const bp = BREAKPOINTS[st.breakpoint]
    const minW = Math.max(320, bp.min)
    const maxW = bp.max ?? 3840
    const w0 = st.frameW ?? bp.width
    const h0 = artboard.current?.offsetHeight ?? resolveStyle(rootNode, st.breakpoint).h
    const z = st.zoom
    const pan0 = st.pan
    const sx = e.clientX
    const sy = e.clientY
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    const height = edge === 's' || edge === 'se'
    if (height) useProject.getState().begin('Resize frame')
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / z
      const dy = (ev.clientY - sy) / z
      if (edge !== 's') {
        let w = edge === 'w' ? w0 - dx : w0 + dx
        // snap to common screen widths, like Figma's device presets
        const snap = FRAME_SNAPS.find((v) => Math.abs(v - w) <= 6 / z)
        if (snap && !ev.altKey) w = snap
        w = Math.round(clamp(w, minW, maxW))
        st.set({ frameW: w === bp.width ? null : w, ...(edge === 'w' ? { pan: { x: pan0.x + (w0 - w) * z, y: pan0.y } } : {}) })
      }
      if (height) previewStyle([rootNode.id], { h: Math.round(Math.max(200, h0 + dy)), hMode: 'fixed' })
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      if (height) useProject.getState().end()
      bump()
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  // ---------------------------------------------------------------- overlay measurement
  const [boxes, setBoxes] = useState<OverlayBox[]>([])
  const [hoverBox, setHoverBox] = useState<OverlayBox | null>(null)
  const [parentBox, setParentBox] = useState<OverlayBox | null>(null)
  const measure = useCallback(
    (id: string): OverlayBox | null => {
      const el = elOf(id)
      const vp = viewport.current
      const d = useProject.getState().doc
      if (!el || !vp || !d?.nodes[id]) return null
      const r = el.getBoundingClientRect()
      const v = vp.getBoundingClientRect()
      const z = useUI.getState().zoom
      const rot = resolveStyle(d.nodes[id], useUI.getState().breakpoint).rotation
      return { id, cx: r.left - v.left + r.width / 2, cy: r.top - v.top + r.height / 2, w: el.offsetWidth * z, h: el.offsetHeight * z, rot }
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const playhead = useUI((s) => s.playhead)
  useLayoutEffect(() => {
    setBoxes(selection.map(measure).filter((b): b is OverlayBox => !!b))
    setHoverBox(hovered && !selection.includes(hovered) ? measure(hovered) : null)
    const first = selection[0] ? doc.nodes[selection[0]] : null
    setParentBox(first?.parent && !isRoot(doc, first.parent) ? measure(first.parent) : null)
  }, [doc, selection, hovered, zoom, pan, breakpoint, tick, measure, playhead])
  // re-measure when fonts or images finish loading
  useEffect(() => {
    const el = artboard.current
    if (!el) return
    const ro = new ResizeObserver(() => bump())
    ro.observe(el)
    document.fonts?.addEventListener?.('loadingdone', bump)
    return () => {
      ro.disconnect()
      document.fonts?.removeEventListener?.('loadingdone', bump)
    }
  }, [bump])

  const onMove = (e: React.PointerEvent) => {
    if (e.buttons) return
    const st = useUI.getState()
    const id = nodeAt(e.target, e.metaKey || e.ctrlKey)
    if (id !== st.hovered) st.set({ hovered: id })
    // Alt + hover: measure from the selection to whatever is under the pointer
    const selEl = st.selection.length === 1 ? elOf(st.selection[0]) : null
    const target = e.altKey && selEl ? (id && id !== st.selection[0] ? id : useProject.getState().doc!.nodes[st.selection[0]]?.parent) : null
    const tEl = target ? (isRoot(useProject.getState().doc!, target) ? artboard.current : elOf(target)) : null
    if (selEl && tEl) st.set({ measures: redlines(designRect(selEl), designRect(tEl)) })
    else if (st.measures.length) st.set({ measures: [] })
  }

  // releasing Alt clears the redlines without needing a mouse move
  useEffect(() => {
    const up = (e: KeyboardEvent) => e.key === 'Alt' && useUI.getState().measures.length && useUI.getState().set({ measures: [] })
    window.addEventListener('keyup', up)
    return () => window.removeEventListener('keyup', up)
  }, [])

  // Shift+2: zoom to the selection's bounds
  useEffect(() => {
    const onZoomSel = () => {
      const vp = viewport.current
      const ids = useUI.getState().selection
      if (!vp || !ids.length) return
      const rs = ids.map((i) => elOf(i)).filter((x): x is HTMLElement => !!x).map(designRect)
      if (!rs.length) return
      const x0 = Math.min(...rs.map((r) => r.x))
      const y0 = Math.min(...rs.map((r) => r.y))
      const x1 = Math.max(...rs.map((r) => r.x + r.w))
      const y1 = Math.max(...rs.map((r) => r.y + r.h))
      const z = clamp(Math.min((vp.clientWidth - 160) / Math.max(1, x1 - x0), (vp.clientHeight - 200) / Math.max(1, y1 - y0)), 0.05, 4)
      useUI.getState().set({ zoom: z, pan: { x: vp.clientWidth / 2 - ((x0 + x1) / 2) * z, y: vp.clientHeight / 2 - ((y0 + y1) / 2) * z } })
    }
    window.addEventListener('craken:zoom-selection', onZoomSel)
    return () => window.removeEventListener('craken:zoom-selection', onZoomSel)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const onDoubleClick = (e: React.MouseEvent) => {
    const d = useProject.getState().doc!
    const id = nodeAt(e.target, true)
    if (!id) return
    const n = d.nodes[id]
    if ((n.type === 'text' || n.type === 'button') && !n.locked) {
      useUI.getState().select([id])
      useUI.getState().set({ editingText: id })
    } else useUI.getState().select([id])
  }

  const root = doc.nodes[page.rootId]
  const rootStyle = resolveStyle(root, breakpoint)
  const guides = useUI((s) => s.guides)
  const single = boxes.length === 1 ? boxes[0] : null
  const selSpan = useMemo(() => {
    if (!boxes.length) return null
    // overlay boxes are in viewport px; convert back to artboard px for the rulers
    const x0 = Math.min(...boxes.map((b) => b.cx - b.w / 2))
    const x1 = Math.max(...boxes.map((b) => b.cx + b.w / 2))
    const y0 = Math.min(...boxes.map((b) => b.cy - b.h / 2))
    const y1 = Math.max(...boxes.map((b) => b.cy + b.h / 2))
    return { x0: (x0 - pan.x) / zoom, x1: (x1 - pan.x) / zoom, y0: (y0 - pan.y) / zoom, y1: (y1 - pan.y) / zoom }
  }, [boxes, pan, zoom])
  const singleNode = single ? doc.nodes[single.id] : null
  const canResize = !!singleNode && !singleNode.locked && !!singleNode.parent && !isRoot(doc, singleNode.parent) && !useUI.getState().editingText
  const cursor = space || tool === 'hand' ? 'grab' : TOOL_TYPE[tool] ? 'crosshair' : 'default'
  const animatedIds = useMemo(() => new Set(Object.values(doc.nodes).filter((n) => n.animations.some((a) => a.enabled)).map((n) => n.id)), [doc.nodes])

  return (
    <div
      ref={viewport}
      className="cv"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onMove}
      onPointerLeave={() => useUI.getState().set({ hovered: null })}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      role="application"
      aria-label="Design canvas"
    >
      <div className="cv-world" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <div className="cv-bp-label" style={{ fontSize: 12 / zoom }}>
          {page.name} <span>{BREAKPOINTS[breakpoint].label} {shownW}</span>
          {frameW !== null && (
            <button className="cv-bp-reset" style={{ fontSize: 11 / zoom }} onPointerDown={(e) => e.stopPropagation()} onClick={() => useUI.getState().set({ frameW: null })}>
              Reset to {bpWidth}
            </button>
          )}
        </div>
        <div ref={artboard} className="cv-artboard ck-artboard" style={{ width: shownW, background: doc.settings.background, minHeight: rootStyle.layout === 'stack' ? 200 : rootStyle.h }}>
          <style>{css}</style>
          <NodeView id={page.rootId} />
          {/* content that spills past the frame stays visible, dimmed, like Figma with clipping off */}
          <div className="cv-veil" aria-hidden="true" />
          <FrameHandles zoom={zoom} stack={rootStyle.layout === 'stack'} onStart={startFrameResize} />
        </div>
      </div>

      {/* overlay — screen space, crisp at any zoom */}
      <div className="cv-overlay" aria-hidden="true">
        {parentBox && <BoxOutline box={parentBox} className="ov-parent" />}
        {hoverBox && <BoxOutline box={hoverBox} className={animatedIds.has(hoverBox.id) ? 'ov-hover ov-anim' : 'ov-hover'} />}
        {boxes.map((b) => (
          <BoxOutline key={b.id} box={b} className={animatedIds.has(b.id) ? 'ov-sel ov-anim' : 'ov-sel'} />
        ))}
        {single && canResize && (
          <div className="ov-handles" style={boxStyle(single)}>
            {HANDLES.map((h) => (
              <span key={h} className={`ov-h ov-h-${h}`} onPointerDown={(e) => startResize(e, single, h)} />
            ))}
            <span className="ov-rot" title="Rotate (Shift snaps 15°)" onPointerDown={(e) => startRotate(e, single)} />
            <span className="ov-size">
              {Math.round(single.w / zoom)} × {Math.round(single.h / zoom)}
            </span>
          </div>
        )}
        {guides.x.map((g, i) => (
          <div key={'gx' + i} className="ov-guide-x" style={{ left: pan.x + g * zoom }} />
        ))}
        {guides.y.map((g, i) => (
          <div key={'gy' + i} className="ov-guide-y" style={{ top: pan.y + g * zoom }} />
        ))}
        {measures.map((m, i) => (
          <MeasureLine key={'m' + i} m={m} zoom={zoom} pan={pan} />
        ))}
        {marquee && <div className="ov-marquee" style={{ left: pan.x + marquee.x * zoom, top: pan.y + marquee.y * zoom, width: marquee.w * zoom, height: marquee.h * zoom }} />}
        {draft && <div className="ov-draft" style={{ left: pan.x + draft.x * zoom, top: pan.y + draft.y * zoom, width: draft.w * zoom, height: draft.h * zoom }} />}
      </div>
      {showRulers && <div className="cv-rulers"><Rulers viewport={viewport} zoom={zoom} pan={pan} page={page} bp={breakpoint} span={selSpan} /></div>}
    </div>
  )
}

type FrameEdge = 'e' | 'w' | 's' | 'se'
const FRAME_SNAPS = [375, 390, 414, 430, 600, 768, 834, 1024, 1280, 1366, 1440, 1536, 1680, 1920, 2560]

/** Edges of the frame you can drag, as in Figma. Sized in screen px whatever the zoom. */
function FrameHandles({ zoom, stack, onStart }: { zoom: number; stack: boolean; onStart: (e: React.PointerEvent, edge: FrameEdge) => void }) {
  const t = 10 / zoom
  return (
    <>
      <span className="cv-fh cv-fh-e" style={{ width: t, right: -t / 2 }} onPointerDown={(e) => onStart(e, 'e')} title="Drag to preview other widths (Alt: no snapping)" />
      <span className="cv-fh cv-fh-w" style={{ width: t, left: -t / 2 }} onPointerDown={(e) => onStart(e, 'w')} title="Drag to preview other widths (Alt: no snapping)" />
      {!stack && (
        <>
          <span className="cv-fh cv-fh-s" style={{ height: t, bottom: -t / 2 }} onPointerDown={(e) => onStart(e, 's')} title="Drag to change the page height" />
          <span className="cv-fh cv-fh-se" style={{ width: t * 1.6, height: t * 1.6, right: -t * 0.8, bottom: -t * 0.8 }} onPointerDown={(e) => onStart(e, 'se')} />
        </>
      )}
    </>
  )
}

/** A red distance line with its value, Figma-style. Input in artboard px. */
function MeasureLine({ m, zoom, pan }: { m: Measure; zoom: number; pan: { x: number; y: number } }) {
  const x1 = pan.x + Math.min(m.x1, m.x2) * zoom
  const y1 = pan.y + Math.min(m.y1, m.y2) * zoom
  const horiz = m.y1 === m.y2
  const len = Math.abs(horiz ? m.x2 - m.x1 : m.y2 - m.y1) * zoom
  return (
    <div className={horiz ? 'ov-measure h' : 'ov-measure v'} style={horiz ? { left: x1, top: y1, width: len } : { left: x1, top: y1, height: len }}>
      <span>{Math.round(m.value * 10) / 10}</span>
    </div>
  )
}

function boxStyle(b: OverlayBox): React.CSSProperties {
  return { left: b.cx - b.w / 2, top: b.cy - b.h / 2, width: b.w, height: b.h, rotate: `${b.rot}deg` }
}

function BoxOutline({ box, className }: { box: OverlayBox; className: string }) {
  return <div className={`ov-box ${className}`} style={boxStyle(box)} />
}

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v))
}

export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')
}

