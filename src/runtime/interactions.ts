import { lerpFactor, type Interaction, type InteractionKind } from '../model/interactions'

/**
 * Pointer and scroll interactions for previews and published sites.
 *
 * Every interaction keeps its own smoothed state and they are summed each frame
 * into one CSS custom property, --ck-ix, which the stylesheet below turns into
 * the element's `transform`. The keyframe runtime writes `translate`, `rotate`
 * and `scale` (separate properties that compose with `transform`), and when it
 * does need `transform` it prefixes var(--ck-ix), so the two never overwrite
 * each other. Nothing here touches layout: only transforms, opacity and an
 * overlay layer for lights and ripples.
 */

export interface InteractionEntry {
  id: string
  ix: Interaction[]
}

export interface InteractionOptions {
  reducedMotion?: boolean
}

/** Kinds the visitor drives directly; they stay on under reduced motion. */
const DIRECT: InteractionKind[] = ['press', 'drag', 'ripple']

const STYLE_ID = 'ck-ix-style'
const BASE_CSS = `[data-ck-ix]{transform:var(--ck-ix,);will-change:transform}
.ck-ix-fx{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none;z-index:1}
.ck-ix-light{position:absolute;inset:0;opacity:0;background:radial-gradient(circle at var(--ck-lx,50%) var(--ck-ly,50%),var(--ck-lc,#fff),transparent 55%);mix-blend-mode:soft-light}
.ck-ix-ripple{position:absolute;border-radius:50%;background:var(--ck-rc,#fff);pointer-events:none}`

interface Vec {
  x: number
  y: number
  rx: number
  ry: number
  rot: number
  skew: number
  s: number
}

const ZERO = (): Vec => ({ x: 0, y: 0, rx: 0, ry: 0, rot: 0, skew: 0, s: 0 })

interface Item {
  ix: Interaction
  cur: Vec
  /** look-at: the last angle, so turning goes the short way round */
  angle: number
}

interface ElState {
  el: HTMLElement
  items: Item[]
  hover: boolean
  pressed: boolean
  drag: { active: boolean; sx: number; sy: number; dx: number; dy: number; moved: boolean }
  fx: HTMLElement | null
  light: HTMLElement | null
  light2: { x: number; y: number; o: number }
  restorePosition: string | null
  cleanups: (() => void)[]
}

export function mountInteractions(doc: Document, entries: InteractionEntry[], opts: InteractionOptions = {}): () => void {
  const win = doc.defaultView
  if (!win || !entries.length) return () => {}
  const reduced = !!opts.reducedMotion

  let style = doc.getElementById(STYLE_ID)
  if (!style) {
    style = doc.createElement('style')
    style.id = STYLE_ID
    style.textContent = BASE_CSS
    doc.head.append(style)
  }

  const pointer = { x: -1, y: -1, seen: false }
  const scroll = { y: win.scrollY, v: 0 }
  const states: ElState[] = []

  for (const entry of entries) {
    const el = doc.querySelector<HTMLElement>(`[data-ck="${entry.id.replace(/"/g, '\\"')}"]`)
    if (!el) continue
    const list = entry.ix.filter((i) => !reduced || DIRECT.includes(i.kind))
    if (!list.length) continue
    el.setAttribute('data-ck-ix', '')
    const st: ElState = {
      el,
      items: list.map((ix) => ({ ix, cur: ZERO(), angle: 0 })),
      hover: false,
      pressed: false,
      drag: { active: false, sx: 0, sy: 0, dx: 0, dy: 0, moved: false },
      fx: null,
      light: null,
      light2: { x: 50, y: 50, o: 0 },
      restorePosition: null,
      cleanups: [],
    }
    const has = (k: InteractionKind) => list.some((i) => i.kind === k)
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(type, fn as EventListener)
      st.cleanups.push(() => el.removeEventListener(type, fn as EventListener))
    }

    on('pointerenter', () => {
      st.hover = true
      wake()
    })
    on('pointerleave', () => {
      st.hover = false
      st.pressed = false
      wake()
    })
    on('pointerdown', (e) => {
      st.pressed = true
      if (has('ripple')) ripple(st, e)
      if (has('drag')) {
        st.drag = { active: true, sx: e.clientX - st.drag.dx, sy: e.clientY - st.drag.dy, dx: st.drag.dx, dy: st.drag.dy, moved: false }
        el.setPointerCapture?.(e.pointerId)
        e.preventDefault()
      }
      wake()
    })
    const release = () => {
      st.pressed = false
      if (st.drag.active) st.drag = { ...st.drag, active: false, dx: 0, dy: 0 }
      wake()
    }
    on('pointerup', release)
    on('pointercancel', release)
    if (has('drag')) {
      const prevTouch = el.style.touchAction
      el.style.touchAction = 'none'
      st.cleanups.push(() => (el.style.touchAction = prevTouch))
      on('pointermove', (e) => {
        if (!st.drag.active) return
        st.drag.dx = e.clientX - st.drag.sx
        st.drag.dy = e.clientY - st.drag.sy
        if (Math.hypot(st.drag.dx, st.drag.dy) > 4) st.drag.moved = true
        wake()
      })
      // a drag that ends on a link must not also follow it
      on('click', (e) => {
        if (st.drag.moved) {
          e.preventDefault()
          e.stopPropagation()
          st.drag.moved = false
        }
      })
    }
    if (has('spotlight') || has('ripple')) ensureFx(st)
    if (has('spotlight')) {
      const light = doc.createElement('div')
      light.className = 'ck-ix-light'
      const c = list.find((i) => i.kind === 'spotlight')!.color
      if (c) light.style.setProperty('--ck-lc', c)
      st.fx!.append(light)
      st.light = light
    }
    states.push(st)
  }

  function ensureFx(st: ElState) {
    if (st.fx) return
    if (win!.getComputedStyle(st.el).position === 'static') {
      st.restorePosition = st.el.style.position
      st.el.style.position = 'relative'
    }
    const fx = doc.createElement('div')
    fx.className = 'ck-ix-fx'
    fx.setAttribute('aria-hidden', 'true')
    st.el.append(fx)
    st.fx = fx
  }

  function ripple(st: ElState, e: PointerEvent) {
    const fx = st.fx
    if (!fx) return
    const item = st.items.find((i) => i.ix.kind === 'ripple')!
    const r = st.el.getBoundingClientRect()
    const size = Math.max(r.width, r.height) * (0.6 + item.ix.strength * 1.8)
    const dot = doc.createElement('span')
    dot.className = 'ck-ix-ripple'
    if (item.ix.color) dot.style.setProperty('--ck-rc', item.ix.color)
    Object.assign(dot.style, { width: `${size}px`, height: `${size}px`, left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px` })
    fx.append(dot)
    const ms = 350 + item.ix.smooth * 700
    const anim = dot.animate?.(
      [
        { transform: 'scale(0)', opacity: 0.35 },
        { transform: 'scale(1)', opacity: 0 },
      ],
      { duration: ms, easing: 'cubic-bezier(.2,.7,.3,1)' },
    )
    if (anim) anim.onfinish = () => dot.remove()
    else setTimeout(() => dot.remove(), ms)
  }

  // ------------------------------------------------------------ targets
  function target(st: ElState, item: Item, rect: DOMRect, own: Vec): Vec {
    const t = ZERO()
    const { kind, strength: k } = item.ix
    const vw = win!.innerWidth || 1
    const vh = win!.innerHeight || 1
    // centre of the element where it would sit without our own movement
    const cx = rect.left + rect.width / 2 - own.x
    const cy = rect.top + rect.height / 2 - own.y
    const dx = pointer.x - cx
    const dy = pointer.y - cy
    switch (kind) {
      case 'tilt':
        if (st.hover && pointer.seen) {
          const px = clamp(dx / (rect.width / 2 || 1), -1, 1)
          const py = clamp(dy / (rect.height / 2 || 1), -1, 1)
          t.ry = px * 25 * k
          t.rx = -py * 25 * k
          t.s = 0.03 * k
        }
        break
      case 'magnetic': {
        if (!pointer.seen) break
        const reach = Math.max(rect.width, rect.height) / 2 + 90
        const d = Math.hypot(dx, dy)
        if (d < reach) {
          const pull = 0.55 * k * (1 - d / reach) ** 0.5
          t.x = dx * pull
          t.y = dy * pull
        }
        break
      }
      case 'parallax':
        if (pointer.seen) {
          t.x = ((pointer.x / vw) * 2 - 1) * 60 * k
          t.y = ((pointer.y / vh) * 2 - 1) * 60 * k
        }
        break
      case 'look-at':
        if (pointer.seen && Math.hypot(dx, dy) > 4) {
          const a = (Math.atan2(dy, dx) * 180) / Math.PI
          // unwrap toward the previous angle so 179° → -179° turns 2°, not 358°
          let next = a
          while (next - item.angle > 180) next -= 360
          while (next - item.angle < -180) next += 360
          item.angle = next
          t.rot = next * k
        } else t.rot = item.angle * k
        break
      case 'lift':
        if (st.hover) {
          t.y = -14 * k
          t.s = 0.04 * k
        }
        break
      case 'press':
        if (st.pressed) t.s = -0.12 * k
        break
      case 'drag':
        t.x = st.drag.dx * k
        t.y = st.drag.dy * k
        break
      case 'scroll-parallax': {
        const off = cy - vh / 2
        t.y = -off * 0.5 * k
        break
      }
      case 'scroll-skew':
        t.skew = clamp(scroll.v * 0.35 * k, -14 * k, 14 * k)
        break
      case 'spotlight':
      case 'ripple':
        break
    }
    return t
  }

  // ------------------------------------------------------------ loop
  let raf = 0
  let last = 0
  function wake() {
    if (!raf) raf = win!.requestAnimationFrame(frame)
  }

  function frame(now: number) {
    raf = 0
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60
    last = now
    // scroll velocity in px per 60fps frame, eased back to rest
    const y = win!.scrollY
    const v = (y - scroll.y) / (dt * 60)
    scroll.y = y
    scroll.v += (v - scroll.v) * 0.25
    if (Math.abs(scroll.v) < 0.01) scroll.v = 0
    let busy = Math.abs(scroll.v) > 0.01

    for (const st of states) {
      const rect = st.el.getBoundingClientRect()
      // the rect already includes last frame's movement; take it back out when centring
      const own = ZERO()
      for (const item of st.items) {
        own.x += item.cur.x
        own.y += item.cur.y
      }
      const sum = ZERO()
      for (const item of st.items) {
        const t = target(st, item, rect, own)
        const f = 1 - (1 - lerpFactor(item.ix.smooth)) ** (dt * 60)
        const c = item.cur
        let moving = false
        for (const key of ['x', 'y', 'rx', 'ry', 'rot', 'skew', 's'] as const) {
          const d = t[key] - c[key]
          if (Math.abs(d) > 0.001) {
            c[key] += d * f
            moving = true
          } else c[key] = t[key]
          sum[key] += c[key]
        }
        busy ||= moving
      }
      write(st, sum)
      if (st.light) {
        const item = st.items.find((i) => i.ix.kind === 'spotlight')!
        const f = 1 - (1 - lerpFactor(item.ix.smooth)) ** (dt * 60)
        const lx = st.hover && rect.width ? ((pointer.x - rect.left) / rect.width) * 100 : st.light2.x
        const ly = st.hover && rect.height ? ((pointer.y - rect.top) / rect.height) * 100 : st.light2.y
        const lo = st.hover ? 0.25 + item.ix.strength * 0.75 : 0
        const L = st.light2
        const before = L.x + L.y + L.o
        L.x += (lx - L.x) * f
        L.y += (ly - L.y) * f
        L.o += (lo - L.o) * f
        st.light.style.setProperty('--ck-lx', `${L.x.toFixed(2)}%`)
        st.light.style.setProperty('--ck-ly', `${L.y.toFixed(2)}%`)
        st.light.style.opacity = L.o.toFixed(3)
        busy ||= Math.abs(L.x + L.y + L.o - before) > 0.01
      }
    }
    if (busy) wake()
    else last = 0
  }

  function write(st: ElState, v: Vec) {
    const parts: string[] = []
    if (v.x || v.y) parts.push(`translate3d(${r(v.x)}px,${r(v.y)}px,0)`)
    if (v.rx || v.ry) parts.push(`perspective(900px) rotateX(${r(v.rx)}deg) rotateY(${r(v.ry)}deg)`)
    if (v.rot) parts.push(`rotate(${r(v.rot)}deg)`)
    if (v.skew) parts.push(`skewY(${r(v.skew)}deg)`)
    if (v.s) parts.push(`scale(${r(1 + v.s, 4)})`)
    const next = parts.join(' ')
    if (next) st.el.style.setProperty('--ck-ix', next)
    else st.el.style.removeProperty('--ck-ix')
  }

  const onMove = (e: PointerEvent) => {
    pointer.x = e.clientX
    pointer.y = e.clientY
    pointer.seen = true
    wake()
  }
  const onScroll = () => wake()
  const needsScroll = states.some((s) => s.items.some((i) => i.ix.kind.startsWith('scroll-')))
  win.addEventListener('pointermove', onMove, { passive: true })
  win.addEventListener('scroll', onScroll, { passive: true })
  win.addEventListener('resize', onScroll)
  if (needsScroll) wake()

  return () => {
    win.cancelAnimationFrame(raf)
    win.removeEventListener('pointermove', onMove)
    win.removeEventListener('scroll', onScroll)
    win.removeEventListener('resize', onScroll)
    for (const st of states) {
      for (const c of st.cleanups) c()
      st.fx?.remove()
      if (st.restorePosition !== null) st.el.style.position = st.restorePosition
      st.el.style.removeProperty('--ck-ix')
      st.el.removeAttribute('data-ck-ix')
    }
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v))
}

function r(n: number, d = 2) {
  const m = 10 ** d
  return Math.round(n * m) / m
}
