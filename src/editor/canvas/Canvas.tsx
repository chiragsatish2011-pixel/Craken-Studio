import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { compileBreakpointCSS } from '../../export/css'
import { resolveStyle } from '../../model/factory'
import { descendants, isRoot } from '../../model/tree'
import { BREAKPOINTS, type NodeType, type Style } from '../../model/types'
import { addNode, previewStyle, writeStyle } from '../../store/ops'
import { useProject } from '../../store/project'
import { useUI, type Tool } from '../../store/ui'
import { NodeView } from './NodeView'
import { snapBox, snapValue, boxEdges, type Box } from './snapping'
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
  const [space, setSpace] = useState(false)
  const [draft, setDraft] = useState<Box | null>(null)
  const [tick, setTick] = useState(0)
  const bump = useCallback(() => setTick((t) => t + 1), [])

  const css = useMemo(() => compileBreakpointCSS(doc, page, breakpoint), [doc.nodes, page, breakpoint]) // eslint-disable-line react-hooks/exhaustive-deps

  useMotionPreview(artboard, page.id)

  // ---------------------------------------------------------------- view fitting
  const fit = useCallback(() => {
    const vp = viewport.current
    if (!vp) return
    const z = Math.min(1, (vp.clientWidth - 96) / bpWidth)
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
    if (!id) {
      st.select([])
      return
    }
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
    sibTargets.push({ x: 0, y: 0, w: origin.w, h: origin.h })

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
        const snap = snapBox({ ...primBox, x: primBox.x + dx, y: primBox.y + dy }, sibTargets, 6 / z)
        dx += snap.dx
        dy += snap.dy
        guidesX = snap.guidesX.map((g) => g + origin.x)
        guidesY = snap.guidesY.map((g) => g + origin.y)
      }
      useUI.getState().set({ guides: { x: guidesX, y: guidesY } })
      previewStyle(movable, (n) => {
        const s0 = starts.get(n.id)!
        return { x: Math.round(s0.x + dx), y: Math.round(s0.y + dy) }
      })
    }
    const up = (ev: PointerEvent) => {
      vp.removeEventListener('pointermove', move)
      vp.removeEventListener('pointerup', up)
      useUI.getState().set({ guides: { x: [], y: [] } })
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
    const id = nodeAt(e.target, e.metaKey || e.ctrlKey)
    if (id !== useUI.getState().hovered) useUI.getState().set({ hovered: id })
  }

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
          {page.name} <span>{BREAKPOINTS[breakpoint].label} {bpWidth}</span>
        </div>
        <div ref={artboard} className="cv-artboard ck-artboard" style={{ width: bpWidth, background: doc.settings.background, minHeight: rootStyle.layout === 'stack' ? 200 : rootStyle.h }}>
          <style>{css}</style>
          <NodeView id={page.rootId} />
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
        {draft && <div className="ov-draft" style={{ left: pan.x + draft.x * zoom, top: pan.y + draft.y * zoom, width: draft.w * zoom, height: draft.h * zoom }} />}
      </div>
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

