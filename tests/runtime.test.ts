import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/store/idb', () => ({ saveProject: vi.fn(async () => undefined) }))

import { CrakenRuntime, splitText } from '../src/runtime/runtime'
import { animationFromPreset, presetById } from '../src/motion/presets'
import { useProject } from '../src/store/project'
import { createProject } from '../src/model/factory'

describe('runtime (controlled mode)', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div data-ck="a" style="opacity:1"></div>'
  })
  it('seeks deterministically and cleans up on destroy', () => {
    const a = animationFromPreset(presetById('fade-slide')!)
    a.timing.ease = { type: 'linear' }
    const rt = new CrakenRuntime(document, [{ id: 'a', anims: [a] }], { mode: 'controlled' })
    const el = document.querySelector<HTMLElement>('[data-ck="a"]')!
    rt.seek(0)
    expect(el.style.opacity).toBe('0')
    expect(el.style.translate).toBe('0px 40px')
    rt.seek(a.timing.duration)
    expect(el.style.opacity).toBe('1')
    rt.destroy()
    expect(el.style.opacity).toBe('')
    expect(el.style.translate).toBe('')
  })
  it('reports the sequence duration including stagger', () => {
    document.body.innerHTML = '<p data-ck="t">ab cd</p>'
    const a = animationFromPreset(presetById('text-chars-fade')!)
    const rt = new CrakenRuntime(document, [{ id: 't', anims: [a] }], { mode: 'controlled' })
    expect(rt.duration).toBeCloseTo(a.timing.duration + 3 * a.stagger)
    rt.destroy()
    expect(document.querySelector('p')!.innerHTML).toBe('ab cd')
  })
})

describe('split text', () => {
  it('splits words and chars, keeps an accessible copy', () => {
    document.body.innerHTML = '<p>Hello big world</p>'
    const p = document.querySelector('p')!
    const words = splitText(p, 'words')
    expect(words.map((w) => w.textContent)).toEqual(['Hello', 'big', 'world'])
    expect(p.querySelector('.ck-sr')!.textContent).toBe('Hello big world')
    document.body.innerHTML = '<p>Hi yo</p>'
    expect(splitText(document.querySelector('p')!, 'chars')).toHaveLength(4)
  })
})

describe('project store transactions', () => {
  it('a gesture produces exactly one undo step; undo/redo restore', () => {
    const s = useProject.getState()
    s.load(createProject('T'))
    const id = Object.keys(useProject.getState().doc!.nodes)[1]
    s.begin('Drag')
    for (let i = 1; i <= 10; i++) s.preview((d) => void (d.nodes[id].style.x = i * 10))
    s.end()
    expect(useProject.getState().past).toHaveLength(1)
    expect(useProject.getState().doc!.nodes[id].style.x).toBe(100)
    s.undo()
    expect(useProject.getState().doc!.nodes[id].style.x).toBe(0)
    s.redo()
    expect(useProject.getState().doc!.nodes[id].style.x).toBe(100)
  })
  it('cancel restores the pre-gesture document', () => {
    const s = useProject.getState()
    s.load(createProject('T'))
    const before = useProject.getState().doc
    s.begin('Drag')
    s.preview((d) => void (d.name = 'changed'))
    s.cancel()
    expect(useProject.getState().doc).toBe(before)
  })
})
