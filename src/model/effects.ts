import type { CrakenNode, NodeType } from './types'

/**
 * Visual effects: shimmering and gradient type, glows, outlines, aurora and
 * grain backdrops, pattern grids and a travelling border light.
 *
 * Everything here is plain CSS, written from scratch for Craken (see
 * docs/CREDITS.md). The same rules style the editor canvas, previews and the
 * published site, and every animated effect stops when the visitor asks the
 * system for reduced motion.
 */

export type EffectKind = 'shine' | 'gradient-text' | 'glow' | 'outline' | 'aurora' | 'grain' | 'grid' | 'dots' | 'border-beam'

export interface Effect {
  kind: EffectKind
  /** 1–3 colours; meaning depends on the effect (see EFFECTS[].colorLabels) */
  colors: string[]
  /** seconds per cycle; 0 = still */
  speed: number
  /** 0–1 */
  intensity: number
}

export type EffectGroup = 'Text' | 'Surface'

export interface EffectDef {
  kind: EffectKind
  name: string
  description: string
  group: EffectGroup
  /** which node types it suits */
  types: NodeType[]
  colorLabels: string[]
  defaults: Omit<Effect, 'kind'>
  animated: boolean
}

const TEXT_TYPES: NodeType[] = ['text', 'button']
const SURFACE_TYPES: NodeType[] = ['frame', 'shape', 'image', 'button', 'video']

export const EFFECTS: EffectDef[] = [
  { kind: 'shine', name: 'Shine', description: 'A light sweeps across the words.', group: 'Text', types: TEXT_TYPES, colorLabels: ['Base', 'Shine'], defaults: { colors: ['#9aa0ad', '#ffffff'], speed: 3, intensity: 1 }, animated: true },
  { kind: 'gradient-text', name: 'Gradient', description: 'Colours flow through the letters.', group: 'Text', types: TEXT_TYPES, colorLabels: ['From', 'Via', 'To'], defaults: { colors: ['#7c5cff', '#ff7ab6', '#ffb36b'], speed: 6, intensity: 1 }, animated: true },
  { kind: 'glow', name: 'Glow', description: 'A soft, breathing halo.', group: 'Text', types: TEXT_TYPES, colorLabels: ['Glow'], defaults: { colors: ['#8aa2ff'], speed: 3, intensity: 0.7 }, animated: true },
  { kind: 'outline', name: 'Outline', description: 'Hollow letters drawn with a stroke.', group: 'Text', types: TEXT_TYPES, colorLabels: ['Stroke'], defaults: { colors: ['#ffffff'], speed: 0, intensity: 0.5 }, animated: false },
  { kind: 'aurora', name: 'Aurora', description: 'Slow-moving colour light behind the content.', group: 'Surface', types: SURFACE_TYPES, colorLabels: ['One', 'Two', 'Three'], defaults: { colors: ['#7c5cff', '#22d3ee', '#ff7ab6'], speed: 14, intensity: 0.6 }, animated: true },
  { kind: 'grain', name: 'Film grain', description: 'Fine noise over everything, like print or film.', group: 'Surface', types: SURFACE_TYPES, colorLabels: [], defaults: { colors: [], speed: 0, intensity: 0.4 }, animated: false },
  { kind: 'grid', name: 'Grid', description: 'Fine lines that fade out at the edges.', group: 'Surface', types: SURFACE_TYPES, colorLabels: ['Lines'], defaults: { colors: ['#ffffff'], speed: 0, intensity: 0.12 }, animated: false },
  { kind: 'dots', name: 'Dots', description: 'A dot pattern that fades out at the edges.', group: 'Surface', types: SURFACE_TYPES, colorLabels: ['Dots'], defaults: { colors: ['#ffffff'], speed: 0, intensity: 0.25 }, animated: false },
  { kind: 'border-beam', name: 'Border light', description: 'A light travels around the edge.', group: 'Surface', types: SURFACE_TYPES, colorLabels: ['Light', 'Tail'], defaults: { colors: ['#ffffff', '#7c5cff'], speed: 4, intensity: 0.8 }, animated: true },
]

export const effectDef = (k: EffectKind) => EFFECTS.find((e) => e.kind === k)!
export const effectsFor = (type: NodeType) => EFFECTS.filter((e) => e.types.includes(type))
/**
 * A new effect with defaults that suit the node it lands on. `ink` is the node's
 * text colour: dark ink means a light page, so the catalogue defaults (tuned for
 * dark pages) would wash the words out. Lines, strokes and shines follow the ink.
 */
export function newEffect(kind: EffectKind, ink?: string): Effect {
  const fx: Effect = { kind, ...structuredClone(effectDef(kind).defaults) }
  const rgb = ink ? hexRGB(ink) : null
  if (!rgb) return fx
  const dark = luminance(rgb) < 0.5
  switch (kind) {
    case 'shine':
      fx.colors = dark ? [ink!, mixHex(rgb, [255, 255, 255], 0.6)] : [mixHex(rgb, [0, 0, 0], 0.4), ink!]
      break
    case 'outline':
    case 'grid':
    case 'dots':
      fx.colors = [ink!]
      break
    case 'border-beam':
      if (dark) fx.colors = [ink!, '#7c5cff']
      break
  }
  return fx
}

function hexRGB(c: string): [number, number, number] | null {
  const m = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(c.trim())
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}
const luminance = ([r, g, b]: number[]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
const mixHex = (a: number[], b: number[], t: number) => '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')

/* ------------------------------------------------------------------ CSS */

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0))
const secs = (n: number) => `${Math.max(0.2, Number.isFinite(n) ? n : 1)}s`
/** Colours come from the document: only allow characters a CSS colour can contain. */
const safeColor = (c: string | undefined, fallback: string) => (c && /^[#\w\s(),.%/-]+$/.test(c) ? c : fallback)

const GRAIN_SVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

/** Keyframes shared by all effects; emitted once per stylesheet when any effect animates. */
export const EFFECT_KEYFRAMES = `@property --ck-a{syntax:'<angle>';inherits:false;initial-value:0deg}
@keyframes ck-fx-sweep{from{background-position:150% 0}to{background-position:-50% 0}}
@keyframes ck-fx-flow{to{background-position:200% 50%}}
@keyframes ck-fx-breathe{0%,100%{text-shadow:0 0 .15em var(--ck-c)}50%{text-shadow:0 0 .35em var(--ck-c),0 0 .9em var(--ck-c)}}
@keyframes ck-fx-drift{0%{transform:translate(-6%,-4%) rotate(0deg) scale(1)}50%{transform:translate(5%,3%) rotate(10deg) scale(1.12)}100%{transform:translate(-3%,5%) rotate(-6deg) scale(1.04)}}
@keyframes ck-fx-orbit{to{--ck-a:360deg}}`

/**
 * CSS rules for one node's effect. `sel` is the node's selector (".n-<id>"),
 * `textColor` its resolved text colour, used as a sensible base.
 */
export function effectCSS(node: CrakenNode, sel: string, textColor: string): string {
  const fx = node.props.effect
  if (!fx) return ''
  const def = EFFECTS.find((e) => e.kind === fx.kind)
  if (!def || !def.types.includes(node.type)) return ''
  const c = (i: number) => safeColor(fx.colors[i], def.defaults.colors[i] ?? textColor)
  const k = clamp01(fx.intensity)
  const still = !fx.speed
  const anim = (a: string) => (still ? '' : `animation:${a};`)
  const clipText = '-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;'
  const layer = `content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;`
  let css = ''

  switch (fx.kind) {
    case 'shine': {
      const base = safeColor(fx.colors[0], textColor)
      css = `${sel}{background:linear-gradient(110deg,${base} 35%,${c(1)} 50%,${base} 65%) 0 0/250% 100%;${clipText}${anim(`ck-fx-sweep ${secs(fx.speed)} linear infinite`)}}`
      break
    }
    case 'gradient-text':
      css = `${sel}{background:linear-gradient(90deg,${c(0)},${c(1)},${c(2)},${c(0)}) 0 50%/200% 100%;${clipText}${anim(`ck-fx-flow ${secs(fx.speed)} linear infinite`)}}`
      break
    case 'glow':
      css = `${sel}{--ck-c:color-mix(in srgb,${c(0)} ${Math.round(k * 100)}%,transparent);text-shadow:0 0 .25em var(--ck-c);${anim(`ck-fx-breathe ${secs(fx.speed)} ease-in-out infinite`)}}`
      break
    case 'outline':
      css = `${sel}{-webkit-text-fill-color:transparent;color:transparent;-webkit-text-stroke:max(1px,${(0.01 + k * 0.04).toFixed(3)}em) ${c(0)}}`
      break
    case 'aurora':
      css =
        `${sel}{isolation:isolate;overflow:clip}` +
        `${sel}::before{${layer}inset:-25%;z-index:-1;opacity:${k};filter:blur(60px);` +
        `background:radial-gradient(40% 50% at 25% 30%,${c(0)},transparent 70%),radial-gradient(45% 55% at 75% 35%,${c(1)},transparent 70%),radial-gradient(50% 45% at 50% 80%,${c(2)},transparent 70%);` +
        `${anim(`ck-fx-drift ${secs(fx.speed)} ease-in-out infinite alternate`)}}`
      break
    case 'grain':
      css = `${sel}{isolation:isolate}${sel}::after{${layer}z-index:1;background-image:${GRAIN_SVG};background-size:200px;opacity:${(k * 0.6).toFixed(3)};mix-blend-mode:overlay}`
      break
    case 'grid':
    case 'dots': {
      const col = `color-mix(in srgb,${c(0)} ${Math.round(k * 100)}%,transparent)`
      const pattern =
        fx.kind === 'grid'
          ? `background-image:linear-gradient(${col} 1px,transparent 1px),linear-gradient(90deg,${col} 1px,transparent 1px);background-size:48px 48px`
          : `background-image:radial-gradient(${col} 1.2px,transparent 1.6px);background-size:22px 22px`
      const mask = 'radial-gradient(ellipse 70% 70% at 50% 50%,#000 30%,transparent 100%)'
      css = `${sel}{isolation:isolate}${sel}::before{${layer}z-index:-1;${pattern};-webkit-mask-image:${mask};mask-image:${mask}}`
      break
    }
    case 'border-beam':
      css =
        `${sel}::before{${layer}padding:1.5px;opacity:${k};` +
        `background:conic-gradient(from var(--ck-a),transparent 0 62%,${c(1)} 80%,${c(0)} 92%,transparent 100%);` +
        `-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);` +
        `${anim(`ck-fx-orbit ${secs(fx.speed)} linear infinite`)}}`
      break
  }
  if (def.animated && !still) css += `@media (prefers-reduced-motion:reduce){${sel},${sel}::before,${sel}::after{animation:none}}`
  return css
}

/** Whether any node on the list animates an effect (decides if keyframes are needed). */
export const usesEffectKeyframes = (nodes: CrakenNode[]) => nodes.some((n) => n.props.effect && n.props.effect.speed > 0 && EFFECTS.some((e) => e.kind === n.props.effect!.kind && e.animated))
