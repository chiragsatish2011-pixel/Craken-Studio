import { afterEach, describe, expect, it } from 'vitest'
import { animationFromPreset, presetById } from '../src/motion/presets'
import { countValue, findNumber, markCSS, rotateFrame, rotateList, safeColor, scrambleText } from '../src/motion/textEffects'
import { CrakenRuntime } from '../src/runtime/runtime'

describe('text effect maths', () => {
  it('scramble starts as noise, keeps spaces, and ends on the real text', () => {
    const s = 'Work that feels'
    const start = scrambleText(s, 0, 'letters')
    expect(start).not.toBe(s)
    expect(start.length).toBe(s.length)
    expect([...start].map((c, i) => (c === ' ') === (s[i] === ' ')).every(Boolean)).toBe(true)
    expect(scrambleText(s, 1, 'letters')).toBe(s)
    // the same frame always looks the same, so scrubbing the timeline is stable
    expect(scrambleText(s, 0.4, 'symbols')).toBe(scrambleText(s, 0.4, 'symbols'))
  })

  it('scramble settles left to right', () => {
    const s = 'abcdefghij'
    const mid = scrambleText(s, 0.6, 'binary')
    expect(mid.slice(0, 4)).toBe('abcd')
    expect(mid.slice(-2)).not.toBe('ij')
  })

  it('count-up keeps the way the number is written', () => {
    expect(findNumber('Trusted by 12,400+ teams')).toEqual({ index: 11, raw: '12,400' })
    expect(findNumber('No numbers here')).toBeNull()
    expect(countValue('12,400', 0, 0)).toBe('0')
    expect(countValue('12,400', 0, 0.5)).toBe('6,200')
    expect(countValue('12,400', 0, 1)).toBe('12,400')
    expect(countValue('4.9', 0, 0.5)).toBe('2.5')
    expect(countValue('1000', 0, 0.5)).toBe('500') // no commas if the author wrote none
    expect(countValue('100', 0, 1.2)).toBe('100') // springs overshoot; the number never passes its target
  })

  it('rotating words begin and rest on the real word', () => {
    const list = rotateList('fast', 'alive, , bold ')
    expect(list).toEqual(['fast', 'alive', 'bold'])
    expect(rotateFrame(list, 0)).toEqual({ word: 'fast', y: 0, opacity: 1 })
    expect(rotateFrame(list, 0.5).word).toBe('alive')
    expect(rotateFrame(list, 0.9).word).toBe('bold')
    expect(rotateFrame(list, 1).word).toBe('fast')
    expect(rotateFrame(['only'], 0.5)).toEqual({ word: 'only', y: 0, opacity: 1 })
  })

  it('mark colours from a project file cannot carry anything but a colour', () => {
    expect(safeColor('#ffcc00')).toBe('#ffcc00')
    expect(safeColor('rgb(255 205 40 / 0.55)')).toBe('rgb(255 205 40 / 0.55)')
    expect(safeColor('red;background:url(javascript:alert(1))')).toBe('currentColor')
    expect(safeColor('url(x)')).toBe('currentColor')
    expect(markCSS('underline', 'currentColor', 0.5).backgroundSize).toBe('50% 0.08em')
  })
})

describe('text effects on the page', () => {
  let rt: CrakenRuntime | null = null
  afterEach(() => {
    rt?.destroy()
    rt = null
    document.body.innerHTML = ''
  })

  function mount(text: string, presetId: string, params?: Record<string, string | number>) {
    document.body.innerHTML = `<h1 data-ck="n1">${text}</h1>`
    const preset = presetById(presetId)!
    const anim = animationFromPreset(preset, params ? { ...Object.fromEntries(preset.params.map((p) => [p.key, p.default])), ...params } : undefined)
    rt = new CrakenRuntime(document.body, [{ id: 'n1', anims: [anim] }], { mode: 'controlled' })
    return { el: document.querySelector<HTMLElement>('[data-ck="n1"]')!, anim }
  }
  const visible = (el: HTMLElement) => el.querySelector('.ck-tx')?.textContent ?? el.textContent
  const spoken = (el: HTMLElement) => el.querySelector('.ck-sr')?.textContent

  it('scramble: screen readers always hear the real words', () => {
    const { el } = mount('Work that feels', 'text-scramble')
    rt!.seek(0)
    expect(visible(el)).not.toBe('Work that feels')
    expect(spoken(el)).toBe('Work that feels')
    expect(el.querySelector('.ck-tx')!.getAttribute('aria-hidden')).toBe('true')
    rt!.seek(5)
    expect(visible(el)).toBe('Work that feels')
  })

  it('count-up changes only the number', () => {
    const { el } = mount('Trusted by 12,400 teams', 'text-count-up')
    rt!.seek(0)
    expect(visible(el)).toBe('Trusted by 0 teams')
    rt!.seek(10)
    expect(visible(el)).toBe('Trusted by 12,400 teams')
  })

  it('rotating word swaps the last word and the setting changes the list', () => {
    const { el } = mount('Websites that feel fast', 'text-rotate-words', { words: 'alive, yours' })
    rt!.seek(0)
    expect(visible(el)).toBe('Websites that feel fast')
    rt!.seek(3) // 2 s per word: second slot
    expect(el.querySelector('.ck-rw')!.textContent).toBe('alive')
    expect(spoken(el)).toBe('Websites that feel fast')
  })

  it('underline draws from nothing to full width', () => {
    const { el } = mount('Read the story', 'text-underline')
    const ul = el.querySelector<HTMLElement>('.ck-ul')!
    rt!.seek(0)
    expect(ul.style.backgroundSize.startsWith('0%')).toBe(true)
    rt!.seek(5)
    expect(ul.style.backgroundSize.startsWith('100%')).toBe(true)
  })

  it('reduced motion never shows scrambled words', () => {
    document.body.innerHTML = '<h1 data-ck="n1">Hello world</h1>'
    const anim = animationFromPreset(presetById('text-scramble')!)
    rt = new CrakenRuntime(document.body, [{ id: 'n1', anims: [anim] }], { mode: 'controlled', reducedMotion: true })
    rt.seek(0)
    expect(document.querySelector('.ck-tx')!.textContent).toBe('Hello world')
  })

  it('destroy puts the original markup back', () => {
    const { el } = mount('Line one<br>Line two', 'text-scramble')
    rt!.seek(0.3)
    rt!.destroy()
    rt = null
    expect(el.innerHTML).toBe('Line one<br>Line two')
  })
})
