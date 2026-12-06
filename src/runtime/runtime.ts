import type { Animation } from '../model/types'
import { compose, iterationProgress, sampleAnimation, toCSS, totalDuration, type Values } from '../motion/evaluate'

/**
 * Craken motion runtime. Applies Animation documents to DOM elements.
 *
 * Two modes:
 *  - live:       triggers (load / inView / hover / click / scroll) drive playback — used by exported sites.
 *  - controlled: the caller seeks to a time — used by the editor timeline and canvas preview.
 *
 * Elements are located with [data-ck="<node id>"]. Only transform-family
 * properties, opacity, filter, clip-path and letter-spacing are written,
 * so playback never triggers layout.
 */

export interface RuntimeEntry {
  id: string
  anims: Animation[]
}

export interface RuntimeOptions {
  mode: 'live' | 'controlled'
  reducedMotion?: boolean
}

interface Target {
  el: HTMLElement
  base: { rotate: number; opacity: number; letterSpacing: number }
}

interface Player {
  anim: Animation
  /** pieces for split text, or the element itself */
  targets: Target[]
  elapsed: number
  dir: 1 | -1
  active: boolean
  scrollP: number
  visible: boolean
}

interface ElementState {
  el: HTMLElement
  self: Target
  pieces: Target[]
  split: 'none' | 'chars' | 'words'
  originalHTML: string | null
  players: Player[]
  cleanups: (() => void)[]
}

const ANIM_PROPS = ['translate', 'rotate', 'scale', 'transform', 'opacity', 'filter', 'clipPath', 'letterSpacing'] as const

export class CrakenRuntime {
  private states: ElementState[] = []
  private raf = 0
  private last = 0
  private observer: IntersectionObserver | null = null
  private visObserver: IntersectionObserver | null = null
  private onScroll = () => this.kick()
  private onResize = () => this.refreshBases()
  private destroyed = false
  private root: ParentNode
  private entries: RuntimeEntry[]
  private opts: RuntimeOptions

  constructor(root: ParentNode, entries: RuntimeEntry[], opts: RuntimeOptions) {
    this.root = root
    this.entries = entries
    this.opts = opts
    this.init()
  }

  private init() {
    const live = this.opts.mode === 'live'
    if (live && typeof IntersectionObserver !== 'undefined') {
      this.observer = new IntersectionObserver((entries) => this.onIntersect(entries), { threshold: 0.15 })
      this.visObserver = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            for (const st of this.states) if (st.el === e.target) for (const p of st.players) p.visible = e.isIntersecting
          }
          this.kick()
        },
        { rootMargin: '100px' },
      )
    }
    for (const entry of this.entries) {
      const el = this.root.querySelector<HTMLElement>(`[data-ck="${cssEscape(entry.id)}"]`)
      if (!el) continue
      const anims = entry.anims.filter((a) => a.enabled && a.tracks.length > 0)
      if (!anims.length) continue
      const split = anims.find((a) => a.split !== 'none')?.split ?? 'none'
      const st: ElementState = {
        el,
        self: { el, base: readBase(el) },
        pieces: [],
        split,
        originalHTML: null,
        players: [],
        cleanups: [],
      }
      if (split !== 'none') {
        const host = el.querySelector<HTMLElement>('[data-ck-text]') ?? el
        st.originalHTML = host.innerHTML
        st.pieces = splitText(host, split).map((p) => ({ el: p, base: readBase(p) }))
      }
      for (const anim of anims) {
        const targets = anim.split !== 'none' && st.pieces.length ? st.pieces : [st.self]
        st.players.push({ anim, targets, elapsed: 0, dir: 1, active: false, scrollP: 0, visible: true })
      }
      this.states.push(st)
      if (live) this.bindTriggers(st)
    }
    if (live) {
      window.addEventListener('scroll', this.onScroll, { passive: true })
      window.addEventListener('resize', this.onResize)
    }
    this.applyAll()
    if (live) this.kick()
  }

  // --------------------------------------------------------------- live triggers

  private bindTriggers(st: ElementState) {
    const reduced = !!this.opts.reducedMotion
    for (const p of st.players) {
      const t = p.anim.trigger
      if (reduced) {
        // Reduced motion: show the resting end state of entrances; skip everything decorative.
        if (t === 'load' || t === 'inView') {
          const total = totalDuration(p.anim.timing, stagger(p))
          p.elapsed = Number.isFinite(total) ? total : 0
        }
        continue
      }
      if (t === 'load') p.active = true
      if (t === 'scroll') p.active = true
    }
    if (reduced) return
    const kinds = new Set(st.players.map((p) => p.anim.trigger))
    if (kinds.has('inView')) this.observer?.observe(st.el)
    this.visObserver?.observe(st.el)
    if (kinds.has('hover')) {
      const enter = () => this.hover(st, 1)
      const leave = () => this.hover(st, -1)
      st.el.addEventListener('pointerenter', enter)
      st.el.addEventListener('pointerleave', leave)
      st.el.addEventListener('focusin', enter)
      st.el.addEventListener('focusout', leave)
      st.cleanups.push(() => {
        st.el.removeEventListener('pointerenter', enter)
        st.el.removeEventListener('pointerleave', leave)
        st.el.removeEventListener('focusin', enter)
        st.el.removeEventListener('focusout', leave)
      })
    }
    if (kinds.has('click')) {
      const click = () => {
        for (const p of st.players)
          if (p.anim.trigger === 'click') {
            p.elapsed = 0
            p.dir = 1
            p.active = true
          }
        this.kick()
      }
      st.el.addEventListener('click', click)
      st.cleanups.push(() => st.el.removeEventListener('click', click))
    }
  }

  private hover(st: ElementState, dir: 1 | -1) {
    for (const p of st.players)
      if (p.anim.trigger === 'hover') {
        p.dir = dir
        p.active = true
      }
    this.kick()
  }

  private onIntersect(entries: IntersectionObserverEntry[]) {
    for (const e of entries) {
      const st = this.states.find((s) => s.el === e.target)
      if (!st) continue
      for (const p of st.players) {
        if (p.anim.trigger !== 'inView') continue
        if (e.isIntersecting) {
          if (!p.active && (p.elapsed === 0 || !p.anim.once)) {
            p.elapsed = 0
            p.active = true
          }
        } else if (!p.anim.once) {
          p.active = false
          p.elapsed = 0
        }
      }
      if (e.isIntersecting && st.players.every((p) => p.anim.trigger !== 'inView' || p.anim.once)) this.observer?.unobserve(st.el)
    }
    this.applyAll()
    this.kick()
  }

  private kick() {
    if (this.destroyed || this.raf) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    this.raf = 0
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    let busy = false
    const vh = window.innerHeight
    for (const st of this.states) {
      for (const p of st.players) {
        const t = p.anim.trigger
        if (t === 'scroll') {
          if (this.opts.reducedMotion) continue
          const r = st.el.getBoundingClientRect()
          const top0 = p.anim.scroll.start * vh
          const top1 = p.anim.scroll.end * vh - r.height
          const span = top0 - top1
          p.scrollP = span === 0 ? 0 : clamp01((top0 - r.top) / span)
          continue
        }
        if (!p.active) continue
        const total = totalDuration(p.anim.timing, stagger(p))
        p.elapsed += dt * p.dir
        if (t === 'hover') {
          const cap = Number.isFinite(total) ? total : p.elapsed
          if (p.elapsed >= cap && p.dir === 1) {
            p.elapsed = cap
            p.active = !Number.isFinite(total)
          } else if (p.elapsed <= 0 && p.dir === -1) {
            p.elapsed = 0
            p.active = false
          }
        } else if (p.elapsed >= total) {
          p.elapsed = total
          p.active = false
        }
        if (p.active && (p.visible || t === 'hover' || t === 'click')) busy = true
      }
    }
    this.applyAll()
    if (busy) {
      this.last = now
      this.raf = requestAnimationFrame(this.tick)
    }
  }

  // --------------------------------------------------------------- controlled mode

  /** Seek every animation (or only those listed) to `time` seconds. Scroll animations map time→progress over their duration. */
  seek(time: number, only?: Set<string>) {
    for (const st of this.states)
      for (const p of st.players) {
        if (only && !only.has(p.anim.id)) continue
        if (p.anim.trigger === 'scroll') p.scrollP = clamp01((time - p.anim.timing.delay) / Math.max(0.001, p.anim.timing.duration))
        else p.elapsed = time
      }
    this.applyAll()
  }

  /** Longest finite duration across animations (for the timeline length). */
  get duration(): number {
    let d = 0
    for (const st of this.states)
      for (const p of st.players) {
        const t = totalDuration(p.anim.timing, stagger(p))
        d = Math.max(d, Number.isFinite(t) ? t : p.anim.timing.delay + p.anim.timing.duration * 2)
      }
    return d
  }

  // --------------------------------------------------------------- application

  private applyAll() {
    for (const st of this.states) {
      const byTarget = new Map<Target, Values[]>()
      for (const p of st.players) {
        p.targets.forEach((tg, i) => {
          let v: Values
          if (p.anim.trigger === 'scroll') v = sampleAnimation(p.anim, p.scrollP)
          else {
            const { p: prog } = iterationProgress(p.anim.timing, p.elapsed, i * p.anim.stagger)
            v = sampleAnimation(p.anim, prog)
          }
          const list = byTarget.get(tg)
          if (list) list.push(v)
          else byTarget.set(tg, [v])
        })
      }
      for (const [tg, list] of byTarget) applyCSS(tg, compose(list))
    }
  }

  private refreshBases() {
    for (const st of this.states) {
      for (const tg of [st.self, ...st.pieces]) {
        clearCSS(tg.el)
        tg.base = readBase(tg.el)
      }
    }
    this.applyAll()
    this.kick()
  }

  destroy() {
    this.destroyed = true
    cancelAnimationFrame(this.raf)
    this.observer?.disconnect()
    this.visObserver?.disconnect()
    window.removeEventListener('scroll', this.onScroll)
    window.removeEventListener('resize', this.onResize)
    for (const st of this.states) {
      st.cleanups.forEach((c) => c())
      clearCSS(st.el)
      if (st.originalHTML !== null) {
        const host = st.el.querySelector<HTMLElement>('[data-ck-text]') ?? st.el
        // Only undo our own split: if a framework re-rendered the text meanwhile, leave its content alone.
        if (host.querySelector('.ck-sr')) host.innerHTML = st.originalHTML
      }
    }
    this.states = []
  }
}

function stagger(p: Player) {
  return Math.max(0, p.targets.length - 1) * p.anim.stagger
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function readBase(el: HTMLElement): Target['base'] {
  const cs = getComputedStyle(el)
  const rot = parseFloat(cs.rotate) || 0
  const fs = parseFloat(cs.fontSize) || 16
  const ls = cs.letterSpacing === 'normal' ? 0 : (parseFloat(cs.letterSpacing) || 0) / fs
  const op = cs.opacity === '' ? 1 : parseFloat(cs.opacity)
  return { rotate: rot, opacity: Number.isFinite(op) ? op : 1, letterSpacing: ls }
}

function applyCSS(tg: Target, v: Values) {
  const css = toCSS(v, tg.base)
  const s = tg.el.style
  for (const k of ANIM_PROPS) {
    const val = css[k]
    if (s[k] !== val) s[k] = val
  }
}

function clearCSS(el: HTMLElement) {
  for (const k of ANIM_PROPS) el.style[k] = ''
}

function cssEscape(s: string) {
  return s.replace(/["\\]/g, '\\$&')
}

/** Wrap words (and optionally characters) in inline-block spans. Returns the animated pieces in reading order. */
export function splitText(host: HTMLElement, mode: 'chars' | 'words'): HTMLElement[] {
  const pieces: HTMLElement[] = []
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? ''
      const frag = document.createDocumentFragment()
      for (const part of text.split(/(\s+)/)) {
        if (!part) continue
        if (/^\s+$/.test(part)) {
          frag.appendChild(document.createTextNode(part))
          continue
        }
        const w = document.createElement('span')
        w.className = 'ck-w'
        w.style.display = 'inline-block'
        if (mode === 'words') {
          w.textContent = part
          pieces.push(w)
        } else {
          for (const ch of Array.from(part)) {
            const c = document.createElement('span')
            c.className = 'ck-c'
            c.style.display = 'inline-block'
            c.textContent = ch
            w.appendChild(c)
            pieces.push(c)
          }
        }
        frag.appendChild(w)
      }
      node.parentNode?.replaceChild(frag, node)
    } else if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName !== 'BR') {
      Array.from(node.childNodes).forEach(walk)
    }
  }
  const original = host.textContent ?? ''
  Array.from(host.childNodes).forEach(walk)
  // Screen readers get the sentence once, not letter by letter.
  host.querySelectorAll('.ck-w').forEach((w) => w.setAttribute('aria-hidden', 'true'))
  const sr = document.createElement('span')
  sr.className = 'ck-sr'
  sr.textContent = original
  sr.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap'
  host.appendChild(sr)
  return pieces
}
