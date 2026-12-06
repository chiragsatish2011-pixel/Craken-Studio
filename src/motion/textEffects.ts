import type { TextEffect } from '../model/types'

/**
 * Text effects as pure functions of progress `v` (the animation's textReveal
 * value). No DOM here: the runtime asks "what should this read at v?", and the
 * same answer is used by the canvas, the preview tiles, the published site and
 * the tests.
 */

const CHARSETS: Record<Extract<TextEffect, { kind: 'scramble' }>['charset'], string> = {
  letters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  symbols: '!<>-_\\/[]{}=+*^?#%&@',
  binary: '01',
}

/** Small integer hash, so a frame always scrambles the same way (stable scrubbing, testable). */
function hash(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return (n ^ (n >>> 16)) >>> 0
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/**
 * One piece of a scrambled sentence. `offset` is where `text` starts within the
 * whole sentence and `total` the sentence length, so a sentence spread across
 * several text nodes settles as one line, left to right.
 */
export function scrambleText(text: string, v: number, charset: keyof typeof CHARSETS, offset = 0, total = text.length): string {
  v = clamp01(v)
  if (v >= 1) return text
  const pool = CHARSETS[charset] ?? CHARSETS.letters
  const step = Math.floor(v * 24) // characters change ~24 times over the effect, not every frame
  let out = ''
  const chars = Array.from(text)
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[k]
    const i = offset + k
    // first 15% is pure noise, then letters settle in reading order
    const settle = 0.15 + 0.85 * ((i + 1) / Math.max(1, total))
    if (/\s/.test(ch) || v >= settle) out += ch
    else {
      const r = pool[hash(i * 7919 + step * 104729) % pool.length]
      out += ch === ch.toLowerCase() && ch !== ch.toUpperCase() ? r.toLowerCase() : r
    }
  }
  return out
}

const NUMBER = /-?\d[\d,]*(?:\.\d+)?/

/** Where the number is in `text`, or null if there is none to count. */
export function findNumber(text: string): { index: number; raw: string } | null {
  const m = NUMBER.exec(text)
  return m ? { index: m.index, raw: m[0] } : null
}

/** The number `raw` (as written, e.g. "12,400" or "4.5") counted from `from` at progress v, formatted the same way. */
export function countValue(raw: string, from: number, v: number): string {
  const target = parseFloat(raw.replace(/,/g, ''))
  if (!Number.isFinite(target)) return raw
  v = clamp01(v)
  if (v >= 1) return raw
  const decimals = raw.includes('.') ? raw.split('.')[1].length : 0
  const n = from + (target - from) * v
  const fixed = Math.abs(n).toFixed(decimals)
  const [int, dec] = fixed.split('.')
  const grouped = raw.includes(',') ? int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : int
  return (n < 0 ? '-' : '') + grouped + (dec ? `.${dec}` : '')
}

/** Words a rotate effect cycles through: the real last word first, then the user's list. */
export function rotateList(original: string, words: string): string[] {
  const extra = words
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean)
    .slice(0, 12)
  return [original, ...extra]
}

/**
 * Which word shows at progress v (one cycle = 0..1) and how far it has moved:
 * `y` in em (positive = below its line) and `opacity`. Each word slides up in,
 * holds, and slides up out.
 */
export function rotateFrame(list: string[], v: number): { word: string; y: number; opacity: number } {
  const n = list.length
  if (n <= 1) return { word: list[0] ?? '', y: 0, opacity: 1 }
  let pos = (((v % 1) + 1) % 1) * n
  if (v >= 1) pos = 0 // a finished cycle rests on the real word
  const idx = Math.min(n - 1, Math.floor(pos))
  const local = pos - idx
  const EDGE = 0.12
  let y = 0
  let opacity = 1
  if (local < EDGE && v > 0) {
    const u = easeOut(local / EDGE)
    y = 0.6 * (1 - u)
    opacity = u
  } else if (local > 1 - EDGE) {
    const u = easeIn((local - (1 - EDGE)) / EDGE)
    y = -0.6 * u
    opacity = 1 - u
  }
  return { word: list[idx], y, opacity }
}

const easeOut = (t: number) => 1 - (1 - t) ** 3
const easeIn = (t: number) => t ** 3

/**
 * Colours come from project files, which can be hostile. They end up in a
 * style property (not HTML), but still: only plain colour syntax gets through.
 */
export function safeColor(c: string | undefined): string {
  const s = (c ?? '').trim()
  return /^(currentColor|#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/a-z-]*\))$/i.test(s) && !/url|expression|script/i.test(s) ? s : 'currentColor'
}

/** Background that draws a mark across the text. Inline backgrounds wrap line by line, so long text draws line after line. */
export function markCSS(style: Extract<TextEffect, { kind: 'mark' }>['style'], color: string, v: number) {
  const c = safeColor(color)
  const w = `${Math.round(clamp01(v) * 1000) / 10}%`
  const shape = style === 'highlight' ? { size: '45%', pos: '0 88%' } : style === 'strike' ? { size: '0.08em', pos: '0 56%' } : { size: '0.08em', pos: '0 96%' }
  return { backgroundImage: `linear-gradient(${c}, ${c})`, backgroundSize: `${w} ${shape.size}`, backgroundPosition: shape.pos }
}
