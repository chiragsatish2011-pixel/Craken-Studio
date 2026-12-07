import type { Effect } from './effects'
import type { Interaction } from './interactions'
import type { ComponentInfo } from './components'
/**
 * Craken document model — the single source of truth.
 *
 * The editor canvas, the motion timeline, the 3D inspector, the exporter and
 * the publishers all read and write this structure. Nothing else holds
 * project state. Keep it JSON-serialisable (no class instances, no functions).
 */

export const DOC_VERSION = 1

export type Breakpoint = 'desktop' | 'tablet' | 'mobile'

export const BREAKPOINTS: Record<Breakpoint, { label: string; width: number; min: number; max: number | null }> = {
  desktop: { label: 'Desktop', width: 1440, min: 1024, max: null },
  tablet: { label: 'Tablet', width: 834, min: 600, max: 1023 },
  mobile: { label: 'Mobile', width: 390, min: 0, max: 599 },
}

export const BREAKPOINT_ORDER: Breakpoint[] = ['desktop', 'tablet', 'mobile']

export type NodeType = 'frame' | 'text' | 'image' | 'button' | 'shape' | 'scene3d' | 'video'

export type SizeMode = 'fixed' | 'fill' | 'hug'
export type LayoutMode = 'free' | 'stack'

export interface Style {
  // geometry (px, in the parent's coordinate space at the design width)
  x: number
  y: number
  w: number
  h: number
  wMode: SizeMode
  hMode: SizeMode
  rotation: number
  // appearance
  opacity: number
  fill: string // any CSS background value: colour, gradient, 'transparent'
  radius: number
  borderWidth: number
  borderColor: string
  borderStyle: 'solid' | 'dashed' | 'dotted'
  shadow: string // CSS box-shadow or ''
  blur: number // layer blur px
  backdropBlur: number
  blendMode: string
  overflow: 'visible' | 'hidden'
  cursor: string
  // layout (for frames)
  layout: LayoutMode
  direction: 'row' | 'column'
  gap: number
  padding: number
  align: 'start' | 'center' | 'end' | 'stretch'
  justify: 'start' | 'center' | 'end' | 'between'
  wrap: boolean
  // typography (text + button)
  fontFamily: string
  fontSize: number
  fontWeight: number
  lineHeight: number // unitless multiplier
  letterSpacing: number // em
  textAlign: 'left' | 'center' | 'right' | 'justify'
  color: string
  textTransform: 'none' | 'uppercase' | 'lowercase' | 'capitalize'
  fontStyle: 'normal' | 'italic'
  textDecoration: 'none' | 'underline' | 'line-through'
  // media
  objectFit: 'cover' | 'contain' | 'fill'
  // visibility per breakpoint
  hidden: boolean
}

export type StyleOverrides = Partial<Style>

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'blob' | 'burst' | 'arch' | 'flower' | 'squiggle' | 'star'

export interface Scene3DProps {
  source: 'primitive' | 'model'
  primitive: 'torusKnot' | 'sphere' | 'box' | 'torus' | 'icosahedron' | 'capsule' | 'cone'
  modelAssetId: string | null
  color: string
  metalness: number
  roughness: number
  wireframe: boolean
  emissive: string
  emissiveIntensity: number
  environment: 'studio' | 'soft' | 'dramatic'
  background: string // 'transparent' or a colour
  cameraDistance: number
  fov: number
  objectScale: number
  rotX: number
  rotY: number
  rotZ: number
  // behaviours — the 3D motion presets resolve to these
  spin: number // turns per 10s around Y
  float: number // amplitude in world units
  pointerFollow: number // 0..1 strength
  scrollRotate: number // turns across the page scroll
  orbitControls: boolean
}

export interface NodeProps {
  text?: string
  tag?: string // semantic tag: h1..h6, p, span, section, header, footer, nav, div, main
  href?: string
  newTab?: boolean
  src?: string // url or asset:<id>
  alt?: string
  shape?: ShapeKind
  /** vector shapes: lobes, rays, petals, waves or points (see model/shapes.ts) */
  points?: number
  /** vector shapes: the seed that picks one blob outline */
  seed?: number
  /** squiggle: line weight in px */
  weight?: number
  scene?: Scene3DProps
  autoplay?: boolean
  loop?: boolean
  muted?: boolean
  ariaLabel?: string
  /** a visual effect such as shimmering type or an aurora backdrop (see model/effects.ts) */
  effect?: Effect
  /** pointer and scroll behaviour: tilt, magnetic, parallax… (see model/interactions.ts) */
  interactions?: Interaction[]
  /** this node is a main component (see model/components.ts) */
  component?: ComponentInfo
  /** this node is an instance of the main with this id */
  instanceOf?: string
  /** inside an instance: the main-component node this layer mirrors */
  master?: string
}

export interface CrakenNode {
  id: string
  type: NodeType
  name: string
  parent: string | null
  children: string[]
  props: NodeProps
  style: Style // desktop base
  overrides: Partial<Record<Exclude<Breakpoint, 'desktop'>, StyleOverrides>>
  animations: Animation[]
  locked: boolean
}

// ---------------------------------------------------------------- motion

export type Ease =
  | { type: 'linear' }
  | { type: 'cubic'; p: [number, number, number, number] }
  | { type: 'spring'; stiffness: number; damping: number; mass: number }
  | { type: 'steps'; n: number }

export type AnimProperty =
  | 'x'
  | 'y'
  | 'scale'
  | 'scaleX'
  | 'scaleY'
  | 'rotate'
  | 'rotateX'
  | 'rotateY'
  | 'skewX'
  | 'opacity'
  | 'blur'
  | 'clipTop'
  | 'clipRight'
  | 'clipBottom'
  | 'clipLeft'
  | 'letterSpacing'
  /** drives a TextEffect: 0 = the effect's start, 1 = the real text */
  | 'textReveal'

export interface Keyframe {
  id: string
  /** normalised offset within one iteration, 0..1 — changing duration rescales */
  t: number
  value: number
  /** ease of the segment that ENDS at this keyframe; falls back to the animation ease */
  ease?: Ease
}

/**
 * Effects that change the words themselves while they play. They read the
 * animation's `textReveal` track, so timing, easing and triggers work as for
 * any other animation. Screen readers always get the real text.
 */
export type TextEffect =
  /** letters start as random characters and settle left to right */
  | { kind: 'scramble'; charset: 'letters' | 'symbols' | 'binary' }
  /** the last word cycles through `words` (comma-separated), starting with the real one */
  | { kind: 'rotate'; words: string }
  /** the first number in the text counts up from `from` */
  | { kind: 'count'; from: number }
  /** a line or marker is drawn under, behind or through the text */
  | { kind: 'mark'; style: 'underline' | 'highlight' | 'strike'; color: string }

export interface Track {
  id: string
  property: AnimProperty
  keyframes: Keyframe[]
}

export type Trigger = 'load' | 'inView' | 'hover' | 'click' | 'scroll'

export interface Timing {
  duration: number // seconds per iteration
  delay: number // seconds
  speed: number // playback rate multiplier (timeScale) — distinct from duration
  repeat: number // extra iterations; -1 = infinite
  direction: 'normal' | 'reverse' | 'alternate'
  ease: Ease
}

export interface Provenance {
  source: string // 'Craken original' or the upstream library
  author: string
  url?: string
  license: string
  modify: boolean
  redistribute: boolean
}

export interface Animation {
  id: string
  name: string
  enabled: boolean
  presetId: string | null
  /** parameter values the preset recipe was built with; null once keyframes are hand-edited */
  params: Record<string, number | string> | null
  provenance: Provenance | null
  trigger: Trigger
  /** inView: play once or every time it enters */
  once: boolean
  timing: Timing
  tracks: Track[]
  /** text splitting for per-character / per-word staggers */
  split: 'none' | 'chars' | 'words'
  stagger: number // seconds between split pieces
  /** optional effect on the words themselves (scramble, count-up…) */
  text?: TextEffect
  /** scroll trigger: viewport fractions where progress is 0 and 1 */
  scroll: { start: number; end: number }
}

// ---------------------------------------------------------------- project

export interface Asset {
  id: string
  name: string
  kind: 'image' | 'model' | 'video' | 'font'
  mime: string
  /** data: URL — local-first; exporter writes it out as a real file */
  data: string
  size: number
}

export interface Page {
  id: string
  name: string
  slug: string // '' for home
  rootId: string
  title: string
  description: string
  /** Ruler guides in artboard px, per breakpoint (an x of 720 means nothing on mobile). Optional: older projects have none. */
  guides?: Partial<Record<Breakpoint, { x: number[]; y: number[] }>>
}

export interface SavedPreset {
  id: string
  name: string
  category: string
  animation: Animation
  createdAt: number
}

export interface Project {
  id: string
  version: number
  name: string
  createdAt: number
  updatedAt: number
  pages: Page[]
  nodes: Record<string, CrakenNode>
  assets: Record<string, Asset>
  presets: SavedPreset[]
  settings: {
    siteName: string
    lang: string
    favicon: string | null
    customDomain: string
    fonts: string[] // Google Fonts families to load in the exported site
    background: string
  }
}
