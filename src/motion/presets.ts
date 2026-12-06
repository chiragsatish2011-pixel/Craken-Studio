import { uid } from '../lib/id'
import type { AnimProperty, Animation, Ease, Keyframe, NodeType, Provenance, TextEffect, Track, Trigger } from '../model/types'
import { EASE_PRESETS } from './easing'
import { rotateList } from './textEffects'

/**
 * The Motion Library. Every preset is a *recipe*: parameters in, editable
 * keyframe tracks out. Applying a preset never inserts opaque code — the
 * result is an ordinary Animation the timeline can edit.
 *
 * All presets here are original Craken implementations of common motion
 * vocabulary (fades, slides, reveals…), released under the project licence.
 */

export const CRAKEN_ORIGINAL: Provenance = {
  source: 'Craken original',
  author: 'Craken Studio contributors',
  license: 'MIT',
  modify: true,
  redistribute: true,
}

export type PresetCategory = 'Entrance' | 'Text reveal' | 'Text effect' | 'Text mark' | 'Hover' | 'Click' | 'Scroll' | 'Loop' | 'Exit'

/** The three text groups sit together: reveals move the letters, effects change the words, marks draw on them. */
export const TEXT_CATEGORIES: PresetCategory[] = ['Text reveal', 'Text effect', 'Text mark']

export const CATEGORIES: PresetCategory[] = ['Entrance', ...TEXT_CATEGORIES, 'Hover', 'Scroll', 'Loop', 'Click', 'Exit']

export type ParamDef =
  | { key: string; label: string; kind: 'number'; min: number; max: number; step: number; unit?: string; default: number }
  | { key: string; label: string; kind: 'select'; options: { value: string; label: string }[]; default: string }
  | { key: string; label: string; kind: 'text'; default: string; hint?: string }

export interface MotionPreset {
  id: string
  name: string
  category: PresetCategory
  description: string
  trigger: Trigger
  appliesTo?: NodeType[] // undefined = any
  params: ParamDef[]
  duration: number
  ease: string // id from EASE_PRESETS
  repeat?: number
  direction?: Animation['timing']['direction']
  split?: Animation['split']
  stagger?: number
  build: (p: Record<string, number | string>) => { property: AnimProperty; frames: [number, number][] }[]
  /** effects that change the words themselves; they read the `textReveal` track */
  text?: (p: Record<string, number | string>) => TextEffect
  /** when a setting decides the length (e.g. seconds per rotating word × words) */
  duration_?: (p: Record<string, number | string>) => number
}

/** textReveal from 0 (effect start) to 1 (the real text) */
const reveal = { property: 'textReveal' as const, frames: [[0, 0], [1, 1]] as [number, number][] }

const MARK_COLORS: ParamDef = {
  key: 'color',
  label: 'Colour',
  kind: 'select',
  options: [
    { value: 'currentColor', label: 'Text' },
    { value: 'rgb(255 205 40 / 0.55)', label: 'Yellow' },
    { value: 'rgb(110 231 183 / 0.55)', label: 'Mint' },
    { value: 'rgb(249 168 212 / 0.6)', label: 'Pink' },
    { value: 'rgb(125 170 255 / 0.5)', label: 'Blue' },
  ],
  default: 'currentColor',
}
const markPreset = (id: string, name: string, style: 'underline' | 'highlight' | 'strike', description: string, color = 'currentColor'): MotionPreset => ({
  id,
  name,
  category: 'Text mark',
  description,
  trigger: 'inView',
  appliesTo: ['text', 'button'],
  params: [{ ...MARK_COLORS, default: color }],
  duration: style === 'highlight' ? 0.9 : 0.8,
  ease: 'easeInOut',
  build: () => [reveal],
  text: (p) => ({ kind: 'mark', style, color: String(p.color) }),
})

const ease = (id: string): Ease => EASE_PRESETS.find((e) => e.id === id)!.ease

const DIR: ParamDef = {
  key: 'direction',
  label: 'Direction',
  kind: 'select',
  options: [
    { value: 'up', label: 'Up' },
    { value: 'down', label: 'Down' },
    { value: 'left', label: 'Left' },
    { value: 'right', label: 'Right' },
  ],
  default: 'up',
}
const DIST = (d = 40): ParamDef => ({ key: 'distance', label: 'Distance', kind: 'number', min: 0, max: 400, step: 1, unit: 'px', default: d })

function offset(p: Record<string, number | string>): { property: AnimProperty; frames: [number, number][] } {
  const d = Number(p.distance ?? 40)
  switch (p.direction) {
    case 'down':
      return { property: 'y', frames: [[0, -d], [1, 0]] }
    case 'left':
      return { property: 'x', frames: [[0, d], [1, 0]] }
    case 'right':
      return { property: 'x', frames: [[0, -d], [1, 0]] }
    default:
      return { property: 'y', frames: [[0, d], [1, 0]] }
  }
}
const fadeIn = { property: 'opacity' as const, frames: [[0, 0], [1, 1]] as [number, number][] }

export const PRESETS: MotionPreset[] = [
  // ---------------------------------------------------------- entrance
  {
    id: 'fade-in',
    name: 'Fade in',
    category: 'Entrance',
    description: 'Opacity from 0 to full. The quietest entrance.',
    trigger: 'inView',
    params: [],
    duration: 0.7,
    ease: 'easeOut',
    build: () => [fadeIn],
  },
  {
    id: 'fade-slide',
    name: 'Fade & slide',
    category: 'Entrance',
    description: 'Rises into place while fading in.',
    trigger: 'inView',
    params: [DIR, DIST(40)],
    duration: 0.8,
    ease: 'expoOut',
    build: (p) => [fadeIn, offset(p)],
  },
  {
    id: 'scale-in',
    name: 'Scale in',
    category: 'Entrance',
    description: 'Grows from slightly smaller — never from zero.',
    trigger: 'inView',
    params: [{ key: 'from', label: 'Start scale', kind: 'number', min: 0.5, max: 1, step: 0.01, default: 0.92 }],
    duration: 0.7,
    ease: 'quartOut',
    build: (p) => [fadeIn, { property: 'scale', frames: [[0, Number(p.from)], [1, 1]] }],
  },
  {
    id: 'blur-in',
    name: 'Blur in',
    category: 'Entrance',
    description: 'Comes into focus as it fades in.',
    trigger: 'inView',
    params: [{ key: 'blur', label: 'Blur', kind: 'number', min: 0, max: 40, step: 1, unit: 'px', default: 16 }],
    duration: 0.9,
    ease: 'easeOut',
    build: (p) => [fadeIn, { property: 'blur', frames: [[0, Number(p.blur)], [1, 0]] }],
  },
  {
    id: 'wipe-reveal',
    name: 'Wipe reveal',
    category: 'Entrance',
    description: 'A clip mask uncovers the element from one side.',
    trigger: 'inView',
    params: [DIR],
    duration: 1,
    ease: 'expoInOut',
    build: (p) => {
      const prop: AnimProperty =
        p.direction === 'down' ? 'clipBottom' : p.direction === 'left' ? 'clipLeft' : p.direction === 'right' ? 'clipRight' : 'clipTop'
      return [{ property: prop, frames: [[0, 100], [1, 0]] }]
    },
  },
  {
    id: 'flip-up',
    name: 'Flip up',
    category: 'Entrance',
    description: 'Tilts forward in 3D space as it appears.',
    trigger: 'inView',
    params: [{ key: 'angle', label: 'Angle', kind: 'number', min: 0, max: 90, step: 1, unit: '°', default: 45 }],
    duration: 0.9,
    ease: 'expoOut',
    build: (p) => [fadeIn, { property: 'rotateX', frames: [[0, Number(p.angle)], [1, 0]] }, { property: 'y', frames: [[0, 30], [1, 0]] }],
  },
  {
    id: 'pop-spring',
    name: 'Spring pop',
    category: 'Entrance',
    description: 'Arrives with a physical spring settle.',
    trigger: 'inView',
    params: [{ key: 'from', label: 'Start scale', kind: 'number', min: 0.3, max: 1, step: 0.01, default: 0.6 }],
    duration: 0.9,
    ease: 'springBouncy',
    build: (p) => [
      { property: 'opacity', frames: [[0, 0], [0.25, 1]] },
      { property: 'scale', frames: [[0, Number(p.from)], [1, 1]] },
    ],
  },
  {
    id: 'rotate-in',
    name: 'Rotate in',
    category: 'Entrance',
    description: 'Swings into its resting angle.',
    trigger: 'inView',
    params: [{ key: 'angle', label: 'Angle', kind: 'number', min: -180, max: 180, step: 1, unit: '°', default: -8 }],
    duration: 0.9,
    ease: 'backOut',
    build: (p) => [fadeIn, { property: 'rotate', frames: [[0, Number(p.angle)], [1, 0]] }, { property: 'y', frames: [[0, 24], [1, 0]] }],
  },
  // ---------------------------------------------------------- text
  {
    id: 'text-rise-words',
    name: 'Words rise',
    category: 'Text reveal',
    description: 'Each word slides up in sequence.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [DIST(28)],
    duration: 0.8,
    ease: 'expoOut',
    split: 'words',
    stagger: 0.06,
    build: (p) => [fadeIn, { property: 'y', frames: [[0, Number(p.distance)], [1, 0]] }],
  },
  {
    id: 'text-chars-fade',
    name: 'Letters fade',
    category: 'Text reveal',
    description: 'Characters appear one after another.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [],
    duration: 0.5,
    ease: 'easeOut',
    split: 'chars',
    stagger: 0.025,
    build: () => [fadeIn],
  },
  {
    id: 'text-chars-drop',
    name: 'Letters drop',
    category: 'Text reveal',
    description: 'Characters fall into place with a spring.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [DIST(-40)],
    duration: 0.8,
    ease: 'springSoft',
    split: 'chars',
    stagger: 0.03,
    build: (p) => [
      { property: 'opacity', frames: [[0, 0], [0.3, 1]] },
      { property: 'y', frames: [[0, Number(p.distance)], [1, 0]] },
    ],
  },
  {
    id: 'text-blur-words',
    name: 'Words focus',
    category: 'Text reveal',
    description: 'Words resolve from blur, left to right.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [{ key: 'blur', label: 'Blur', kind: 'number', min: 0, max: 30, step: 1, unit: 'px', default: 10 }],
    duration: 0.8,
    ease: 'easeOut',
    split: 'words',
    stagger: 0.08,
    build: (p) => [fadeIn, { property: 'blur', frames: [[0, Number(p.blur)], [1, 0]] }],
  },
  {
    id: 'text-tracking',
    name: 'Tracking in',
    category: 'Text reveal',
    description: 'Letter spacing tightens as the text fades in.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [{ key: 'spread', label: 'Spread', kind: 'number', min: 0, max: 1, step: 0.01, unit: 'em', default: 0.4 }],
    duration: 1.2,
    ease: 'expoOut',
    build: (p) => [fadeIn, { property: 'letterSpacing', frames: [[0, Number(p.spread)], [1, 0]] }],
  },
  {
    id: 'text-type',
    name: 'Typewriter',
    category: 'Text reveal',
    description: 'Characters snap on in steps.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [],
    duration: 0.05,
    ease: 'linear',
    split: 'chars',
    stagger: 0.045,
    build: () => [{ property: 'opacity', frames: [[0, 0], [0.99, 0], [1, 1]] }],
  },
  {
    id: 'text-words-unveil',
    name: 'Words unveil',
    category: 'Text reveal',
    description: 'Each word is uncovered from the bottom up.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [DIST(16)],
    duration: 0.9,
    ease: 'expoOut',
    split: 'words',
    stagger: 0.07,
    build: (p) => [
      { property: 'clipTop', frames: [[0, 100], [1, 0]] },
      { property: 'y', frames: [[0, Number(p.distance)], [1, 0]] },
    ],
  },
  {
    id: 'text-chars-pop',
    name: 'Letters pop',
    category: 'Text reveal',
    description: 'Letters spring up from nothing, one by one.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [],
    duration: 0.7,
    ease: 'springSoft',
    split: 'chars',
    stagger: 0.03,
    build: () => [
      { property: 'opacity', frames: [[0, 0], [0.25, 1]] },
      { property: 'scale', frames: [[0, 0], [1, 1]] },
    ],
  },
  {
    id: 'text-chars-flip',
    name: 'Letters flip',
    category: 'Text reveal',
    description: 'Letters swing upright in 3D.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [{ key: 'angle', label: 'Angle', kind: 'number', min: 0, max: 180, step: 1, unit: '°', default: 90 }],
    duration: 0.8,
    ease: 'expoOut',
    split: 'chars',
    stagger: 0.035,
    build: (p) => [
      { property: 'opacity', frames: [[0, 0], [0.4, 1]] },
      { property: 'rotateX', frames: [[0, Number(p.angle)], [1, 0]] },
    ],
  },
  {
    id: 'text-chars-tumble',
    name: 'Letters tumble',
    category: 'Text reveal',
    description: 'Letters roll in at an angle and settle.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [{ key: 'angle', label: 'Angle', kind: 'number', min: 0, max: 90, step: 1, unit: '°', default: 24 }],
    duration: 0.8,
    ease: 'springSoft',
    split: 'chars',
    stagger: 0.03,
    build: (p) => [
      { property: 'opacity', frames: [[0, 0], [0.3, 1]] },
      { property: 'rotate', frames: [[0, Number(p.angle)], [1, 0]] },
      { property: 'y', frames: [[0, 24], [1, 0]] },
    ],
  },
  {
    id: 'text-wave',
    name: 'Wave',
    category: 'Loop',
    description: 'Letters ripple up and down, forever.',
    trigger: 'load',
    appliesTo: ['text', 'button'],
    params: [DIST(8)],
    duration: 0.6,
    ease: 'easeInOut',
    repeat: -1,
    direction: 'alternate',
    split: 'chars',
    stagger: 0.06,
    build: (p) => [{ property: 'y', frames: [[0, 0], [1, -Number(p.distance)]] }],
  },
  {
    id: 'text-hover-wave',
    name: 'Hover ripple',
    category: 'Hover',
    description: 'Letters lift in a ripple under the pointer.',
    trigger: 'hover',
    appliesTo: ['text', 'button'],
    params: [DIST(6)],
    duration: 0.3,
    ease: 'expoOut',
    split: 'chars',
    stagger: 0.02,
    build: (p) => [{ property: 'y', frames: [[0, 0], [1, -Number(p.distance)]] }],
  },
  // ---------------------------------------------------------- text effects (the words change)
  {
    id: 'text-scramble',
    name: 'Scramble',
    category: 'Text effect',
    description: 'Random characters settle into the real words, left to right.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [
      {
        key: 'charset',
        label: 'Characters',
        kind: 'select',
        options: [
          { value: 'letters', label: 'Letters' },
          { value: 'symbols', label: 'Symbols' },
          { value: 'binary', label: '0 1' },
        ],
        default: 'letters',
      },
    ],
    duration: 1.2,
    ease: 'linear',
    build: () => [reveal],
    text: (p) => ({ kind: 'scramble', charset: String(p.charset) as 'letters' | 'symbols' | 'binary' }),
  },
  {
    id: 'text-count-up',
    name: 'Count up',
    category: 'Text effect',
    description: 'The number in the text counts up — “12,400 customers”, “4.9 stars”.',
    trigger: 'inView',
    appliesTo: ['text', 'button'],
    params: [{ key: 'from', label: 'Count from', kind: 'number', min: -1e9, max: 1e9, step: 1, default: 0 }],
    duration: 1.8,
    ease: 'expoOut',
    build: () => [reveal],
    text: (p) => ({ kind: 'count', from: Number(p.from) || 0 }),
  },
  {
    id: 'text-rotate-words',
    name: 'Rotating word',
    category: 'Text effect',
    description: 'The last word keeps changing — “Websites that feel fast / alive / yours”.',
    trigger: 'load',
    appliesTo: ['text', 'button'],
    params: [
      { key: 'words', label: 'Words', kind: 'text', default: 'alive, bold, yours', hint: 'Separate with commas. Your own last word shows first.' },
      { key: 'hold', label: 'Each word', kind: 'number', min: 0.6, max: 8, step: 0.1, unit: 's', default: 2 },
    ],
    duration: 8,
    ease: 'linear',
    repeat: -1,
    build: () => [reveal],
    text: (p) => ({ kind: 'rotate', words: String(p.words ?? '') }),
    duration_: (p) => Number(p.hold || 2) * rotateList('', String(p.words ?? '')).length,
  },
  // ---------------------------------------------------------- text marks (drawn on the words)
  markPreset('text-underline', 'Underline draw', 'underline', 'A line draws itself under the text.'),
  markPreset('text-highlight', 'Highlighter', 'highlight', 'A marker stroke sweeps behind the words.', 'rgb(255 205 40 / 0.55)'),
  markPreset('text-strike', 'Strike through', 'strike', 'A line crosses the words out — for “old price” moments.'),
  // ---------------------------------------------------------- hover
  {
    id: 'hover-lift',
    name: 'Lift',
    category: 'Hover',
    description: 'Rises a couple of pixels under the pointer.',
    trigger: 'hover',
    params: [DIST(4)],
    duration: 0.25,
    ease: 'quartOut',
    build: (p) => [{ property: 'y', frames: [[0, 0], [1, -Number(p.distance)]] }],
  },
  {
    id: 'hover-grow',
    name: 'Grow',
    category: 'Hover',
    description: 'Scales up subtly on hover.',
    trigger: 'hover',
    params: [{ key: 'to', label: 'Scale', kind: 'number', min: 1, max: 1.4, step: 0.01, default: 1.04 }],
    duration: 0.3,
    ease: 'quartOut',
    build: (p) => [{ property: 'scale', frames: [[0, 1], [1, Number(p.to)]] }],
  },
  {
    id: 'hover-press',
    name: 'Press',
    category: 'Hover',
    description: 'Shrinks slightly, like a physical button.',
    trigger: 'hover',
    params: [{ key: 'to', label: 'Scale', kind: 'number', min: 0.8, max: 1, step: 0.01, default: 0.97 }],
    duration: 0.16,
    ease: 'easeOut',
    build: (p) => [{ property: 'scale', frames: [[0, 1], [1, Number(p.to)]] }],
  },
  {
    id: 'hover-tilt',
    name: 'Tilt',
    category: 'Hover',
    description: 'Leans back in 3D on hover.',
    trigger: 'hover',
    params: [{ key: 'angle', label: 'Angle', kind: 'number', min: 0, max: 30, step: 1, unit: '°', default: 8 }],
    duration: 0.4,
    ease: 'expoOut',
    build: (p) => [
      { property: 'rotateX', frames: [[0, 0], [1, Number(p.angle)]] },
      { property: 'rotateY', frames: [[0, 0], [1, -Number(p.angle) / 2]] },
    ],
  },
  {
    id: 'hover-dim',
    name: 'Dim',
    category: 'Hover',
    description: 'Fades back to signal interactivity.',
    trigger: 'hover',
    params: [{ key: 'to', label: 'Opacity', kind: 'number', min: 0, max: 1, step: 0.01, default: 0.7 }],
    duration: 0.2,
    ease: 'easeOut',
    build: (p) => [{ property: 'opacity', frames: [[0, 1], [1, Number(p.to)]] }],
  },
  {
    id: 'hover-wiggle',
    name: 'Wiggle',
    category: 'Hover',
    description: 'A short playful rotation.',
    trigger: 'hover',
    params: [{ key: 'angle', label: 'Angle', kind: 'number', min: 0, max: 20, step: 1, unit: '°', default: 4 }],
    duration: 0.5,
    ease: 'easeInOut',
    build: (p) => {
      const a = Number(p.angle)
      return [{ property: 'rotate', frames: [[0, 0], [0.25, -a], [0.5, a], [0.75, -a / 2], [1, 0]] }]
    },
  },
  // ---------------------------------------------------------- scroll
  {
    id: 'scroll-parallax',
    name: 'Parallax',
    category: 'Scroll',
    description: 'Moves slower or faster than the page as it scrolls.',
    trigger: 'scroll',
    params: [{ key: 'distance', label: 'Travel', kind: 'number', min: -600, max: 600, step: 1, unit: 'px', default: -120 }],
    duration: 1,
    ease: 'linear',
    build: (p) => [{ property: 'y', frames: [[0, -Number(p.distance) / 2], [1, Number(p.distance) / 2]] }],
  },
  {
    id: 'scroll-scale',
    name: 'Scale on scroll',
    category: 'Scroll',
    description: 'Grows as it travels through the viewport.',
    trigger: 'scroll',
    params: [{ key: 'from', label: 'Start scale', kind: 'number', min: 0.3, max: 1.5, step: 0.01, default: 0.8 }],
    duration: 1,
    ease: 'linear',
    build: (p) => [{ property: 'scale', frames: [[0, Number(p.from)], [0.5, 1], [1, 1]] }],
  },
  {
    id: 'scroll-rotate',
    name: 'Rotate on scroll',
    category: 'Scroll',
    description: 'Turns with the scroll position.',
    trigger: 'scroll',
    params: [{ key: 'angle', label: 'Rotation', kind: 'number', min: -720, max: 720, step: 1, unit: '°', default: 90 }],
    duration: 1,
    ease: 'linear',
    build: (p) => [{ property: 'rotate', frames: [[0, 0], [1, Number(p.angle)]] }],
  },
  {
    id: 'scroll-reveal-fade',
    name: 'Scroll fade',
    category: 'Scroll',
    description: 'Opacity follows scroll progress, scrubbed.',
    trigger: 'scroll',
    params: [],
    duration: 1,
    ease: 'linear',
    build: () => [{ property: 'opacity', frames: [[0, 0], [0.4, 1], [1, 1]] }],
  },
  {
    id: 'scroll-slide-x',
    name: 'Horizontal drift',
    category: 'Scroll',
    description: 'Slides sideways as the page scrolls.',
    trigger: 'scroll',
    params: [{ key: 'distance', label: 'Travel', kind: 'number', min: -1200, max: 1200, step: 1, unit: 'px', default: -300 }],
    duration: 1,
    ease: 'linear',
    build: (p) => [{ property: 'x', frames: [[0, 0], [1, Number(p.distance)]] }],
  },
  // ---------------------------------------------------------- loop
  {
    id: 'loop-float',
    name: 'Float',
    category: 'Loop',
    description: 'Bobs gently up and down, forever.',
    trigger: 'load',
    params: [DIST(12)],
    duration: 3,
    ease: 'easeInOut',
    repeat: -1,
    direction: 'alternate',
    build: (p) => [{ property: 'y', frames: [[0, 0], [1, -Number(p.distance)]] }],
  },
  {
    id: 'loop-spin',
    name: 'Spin',
    category: 'Loop',
    description: 'Continuous rotation.',
    trigger: 'load',
    params: [{ key: 'turns', label: 'Turns', kind: 'number', min: -4, max: 4, step: 0.25, default: 1 }],
    duration: 12,
    ease: 'linear',
    repeat: -1,
    build: (p) => [{ property: 'rotate', frames: [[0, 0], [1, 360 * Number(p.turns)]] }],
  },
  {
    id: 'loop-pulse',
    name: 'Pulse',
    category: 'Loop',
    description: 'Breathes in scale.',
    trigger: 'load',
    params: [{ key: 'to', label: 'Scale', kind: 'number', min: 1, max: 1.5, step: 0.01, default: 1.06 }],
    duration: 1.6,
    ease: 'easeInOut',
    repeat: -1,
    direction: 'alternate',
    build: (p) => [{ property: 'scale', frames: [[0, 1], [1, Number(p.to)]] }],
  },
  {
    id: 'loop-sway',
    name: 'Sway',
    category: 'Loop',
    description: 'Rocks side to side like a pendulum.',
    trigger: 'load',
    params: [{ key: 'angle', label: 'Angle', kind: 'number', min: 0, max: 45, step: 1, unit: '°', default: 6 }],
    duration: 2.4,
    ease: 'easeInOut',
    repeat: -1,
    direction: 'alternate',
    build: (p) => [{ property: 'rotate', frames: [[0, -Number(p.angle)], [1, Number(p.angle)]] }],
  },
  {
    id: 'loop-marquee',
    name: 'Marquee',
    category: 'Loop',
    description: 'Slides horizontally on a loop — pair with overflow hidden.',
    trigger: 'load',
    params: [{ key: 'distance', label: 'Travel', kind: 'number', min: -3000, max: 3000, step: 10, unit: 'px', default: -600 }],
    duration: 14,
    ease: 'linear',
    repeat: -1,
    build: (p) => [{ property: 'x', frames: [[0, 0], [1, Number(p.distance)]] }],
  },
  // ---------------------------------------------------------- click
  {
    id: 'click-bounce',
    name: 'Bounce',
    category: 'Click',
    description: 'A springy squash on click.',
    trigger: 'click',
    params: [],
    duration: 0.6,
    ease: 'easeOut',
    build: () => [{ property: 'scale', frames: [[0, 1], [0.3, 0.9], [0.65, 1.05], [1, 1]] }],
  },
  {
    id: 'click-shake',
    name: 'Shake',
    category: 'Click',
    description: 'Horizontal shake — useful for errors.',
    trigger: 'click',
    params: [DIST(8)],
    duration: 0.45,
    ease: 'linear',
    build: (p) => {
      const d = Number(p.distance)
      return [{ property: 'x', frames: [[0, 0], [0.2, -d], [0.4, d], [0.6, -d / 2], [0.8, d / 2], [1, 0]] }]
    },
  },
  // ---------------------------------------------------------- exit
  {
    id: 'exit-fade-out',
    name: 'Fade out',
    category: 'Exit',
    description: 'Fades away on click.',
    trigger: 'click',
    params: [DIST(20)],
    duration: 0.4,
    ease: 'easeIn',
    build: (p) => [
      { property: 'opacity', frames: [[0, 1], [1, 0]] },
      { property: 'y', frames: [[0, 0], [1, -Number(p.distance)]] },
    ],
  },
]

export function presetById(id: string | null | undefined) {
  return PRESETS.find((p) => p.id === id) ?? null
}

export function defaultParams(p: MotionPreset): Record<string, number | string> {
  const out: Record<string, number | string> = {}
  for (const d of p.params) out[d.key] = d.default
  return out
}

export function buildTracks(preset: MotionPreset, params: Record<string, number | string>): Track[] {
  return preset.build(params).map((t) => ({
    id: uid('tr'),
    property: t.property,
    keyframes: t.frames.map(([time, value]): Keyframe => ({ id: uid('kf'), t: time, value })),
  }))
}

export function animationFromPreset(preset: MotionPreset, params = defaultParams(preset)): Animation {
  return {
    id: uid('an'),
    name: preset.name,
    enabled: true,
    presetId: preset.id,
    params,
    provenance: CRAKEN_ORIGINAL,
    trigger: preset.trigger,
    once: true,
    timing: {
      duration: preset.duration_?.(params) ?? preset.duration,
      delay: 0,
      speed: 1,
      repeat: preset.repeat ?? 0,
      direction: preset.direction ?? 'normal',
      ease: ease(preset.ease),
    },
    tracks: buildTracks(preset, params),
    split: preset.split ?? 'none',
    stagger: preset.stagger ?? 0,
    scroll: { start: 1, end: 0 },
    ...(preset.text ? { text: preset.text(params) } : {}),
  }
}

export function blankAnimation(): Animation {
  return {
    id: uid('an'),
    name: 'Custom animation',
    enabled: true,
    presetId: null,
    params: null,
    provenance: CRAKEN_ORIGINAL,
    trigger: 'load',
    once: true,
    timing: { duration: 1, delay: 0, speed: 1, repeat: 0, direction: 'normal', ease: ease('expoOut') },
    tracks: [],
    split: 'none',
    stagger: 0,
    scroll: { start: 1, end: 0 },
  }
}

/** 3D behaviour presets map to scene props rather than keyframes. */
export const SCENE_PRESETS: { id: string; name: string; description: string; patch: Record<string, number | boolean> }[] = [
  { id: 'showcase', name: 'Product showcase', description: 'Slow turntable spin with a gentle float.', patch: { spin: 1, float: 0.12, pointerFollow: 0.2, scrollRotate: 0, orbitControls: false } },
  { id: 'follow', name: 'Follow pointer', description: 'Turns toward the cursor.', patch: { spin: 0, float: 0.05, pointerFollow: 0.8, scrollRotate: 0, orbitControls: false } },
  { id: 'scroll', name: 'Scroll-driven turn', description: 'Rotates as the visitor scrolls.', patch: { spin: 0, float: 0, pointerFollow: 0, scrollRotate: 1, orbitControls: false } },
  { id: 'orbit', name: 'Explore (orbit)', description: 'Visitors drag to orbit the model.', patch: { spin: 0.3, float: 0, pointerFollow: 0, scrollRotate: 0, orbitControls: true } },
  { id: 'still', name: 'Still', description: 'No motion — a lit render.', patch: { spin: 0, float: 0, pointerFollow: 0, scrollRotate: 0, orbitControls: false } },
]
