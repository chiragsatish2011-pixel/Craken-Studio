import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode, createProject } from '../src/model/factory'
import { insertNode } from '../src/model/tree'
import { exportSite } from '../src/export/exportSite'
import { INTERACTIONS, lerpFactor, newInteraction } from '../src/model/interactions'
import { mountInteractions } from '../src/runtime/interactions'
import { CrakenRuntime } from '../src/runtime/runtime'
import { animationFromPreset, presetById } from '../src/motion/presets'

const ASSETS = { runtimeJS: '/*rt*/', sceneJS: '/*scene*/', threeFiles: { 'three.module.js': '/*three*/' }, threeLicense: 'MIT' }

// a hand-cranked animation frame clock
let queue: FrameRequestCallback[] = []
let now = 0
function frames(n: number) {
  for (let i = 0; i < n; i++) {
    now += 16
    const q = queue
    queue = []
    for (const f of q) f(now)
  }
}

function card(id = 'a') {
  document.body.innerHTML = `<div data-ck="${id}"></div>`
  const el = document.querySelector<HTMLElement>(`[data-ck="${id}"]`)!
  el.getBoundingClientRect = () => ({ left: 100, top: 100, width: 200, height: 100, right: 300, bottom: 200, x: 100, y: 100, toJSON() {} }) as DOMRect
  return el
}

const move = (x: number, y: number) => window.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: x, clientY: y }))

beforeEach(() => {
  queue = []
  now = 0
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => (queue.push(f), queue.length))
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('interaction catalogue', () => {
  it('has unique kinds with sensible defaults', () => {
    const kinds = INTERACTIONS.map((d) => d.kind)
    expect(new Set(kinds).size).toBe(kinds.length)
    for (const d of INTERACTIONS) {
      expect(d.defaults.strength).toBeGreaterThan(0)
      expect(d.defaults.strength).toBeLessThanOrEqual(1)
      expect(d.types.length).toBeGreaterThan(0)
    }
  })
  it('maps smoothness to a catch-up factor', () => {
    expect(lerpFactor(0)).toBe(1)
    expect(lerpFactor(1)).toBeCloseTo(0.04)
    expect(lerpFactor(5)).toBeCloseTo(0.04)
  })
})

describe('interaction runtime', () => {
  it('tilts toward the pointer while hovered and settles back after', () => {
    const el = card()
    const stop = mountInteractions(document, [{ id: 'a', ix: [{ ...newInteraction('tilt'), smooth: 0 }] }])
    expect(el.hasAttribute('data-ck-ix')).toBe(true)
    el.dispatchEvent(new Event('pointerenter'))
    move(300, 150) // right edge, vertical centre
    frames(2)
    expect(el.style.getPropertyValue('--ck-ix')).toMatch(/rotateY\(12\.5deg\)/)
    el.dispatchEvent(new Event('pointerleave'))
    frames(2)
    expect(el.style.getPropertyValue('--ck-ix')).toBe('')
    stop()
    expect(el.hasAttribute('data-ck-ix')).toBe(false)
  })

  it('pulls toward a nearby pointer and ignores a far one', () => {
    const el = card()
    mountInteractions(document, [{ id: 'a', ix: [{ ...newInteraction('magnetic'), smooth: 0 }] }])
    move(900, 900)
    frames(2)
    expect(el.style.getPropertyValue('--ck-ix')).toBe('')
    move(230, 150)
    frames(2)
    expect(el.style.getPropertyValue('--ck-ix')).toMatch(/translate3d\(\d/)
  })

  it('keeps only visitor-driven kinds under reduced motion', () => {
    const el = card()
    mountInteractions(document, [{ id: 'a', ix: [newInteraction('parallax')] }], { reducedMotion: true })
    expect(el.hasAttribute('data-ck-ix')).toBe(false)
    mountInteractions(document, [{ id: 'a', ix: [newInteraction('press')] }], { reducedMotion: true })
    expect(el.hasAttribute('data-ck-ix')).toBe(true)
  })

  it('adds a light layer for spotlight and removes it on unmount', () => {
    const el = card()
    const stop = mountInteractions(document, [{ id: 'a', ix: [newInteraction('spotlight')] }])
    expect(el.querySelector('.ck-ix-light')).not.toBeNull()
    expect(el.style.position).toBe('relative')
    stop()
    expect(el.querySelector('.ck-ix-fx')).toBeNull()
    expect(el.style.position).toBe('')
  })

  it('lets keyframe motion and interactions share the transform', () => {
    const el = card()
    mountInteractions(document, [{ id: 'a', ix: [newInteraction('tilt')] }])
    const a = animationFromPreset(presetById('fade-slide')!)
    a.tracks.push({ id: 't', property: 'rotateY', keyframes: [{ id: 'k1', time: 0, value: 20 }, { id: 'k2', time: 1, value: 0 }] } as never)
    const rt = new CrakenRuntime(document, [{ id: 'a', anims: [a] }], { mode: 'controlled' })
    rt.seek(0)
    expect(el.style.transform).toMatch(/^var\(--ck-ix,\) /)
    rt.destroy()
  })
})

describe('export', () => {
  it('ships interactions with the runtime even without keyframes', () => {
    const p = createProject('Ix')
    const page = p.pages[0]
    const section = p.nodes[p.nodes[page.rootId].children[0]]
    const n = createNode('frame', { x: 0, y: 0, w: 200, h: 100 }, { interactions: [newInteraction('tilt')] })
    insertNode(p, n, section.id)
    const html = exportSite(p, ASSETS).get('index.html') as string
    expect(html).toContain(`data-ck="${n.id}"`)
    expect(html).toContain('id="ck-ix"')
    expect(html).toContain('"kind":"tilt"')
    expect(html).toContain('assets/craken.js')
  })
})
