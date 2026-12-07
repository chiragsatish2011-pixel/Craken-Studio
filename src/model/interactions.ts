import type { NodeType } from './types'

/**
 * Interactions: behaviour that answers the visitor's pointer and scroll, the
 * kind of thing a hand-built award site wires up in custom JavaScript (cards
 * that tilt toward the cursor, buttons that pull toward it, layers that drift
 * as you move or scroll). Each one is a few lines of physics in
 * runtime/interactions.ts, written from scratch for Craken.
 *
 * They run in previews and on the published site. The editing canvas stays
 * still, so selecting and dragging is never fought by the element moving away.
 */

export type InteractionKind =
  | 'tilt'
  | 'magnetic'
  | 'parallax'
  | 'look-at'
  | 'spotlight'
  | 'lift'
  | 'press'
  | 'drag'
  | 'ripple'
  | 'scroll-parallax'
  | 'scroll-skew'

export interface Interaction {
  kind: InteractionKind
  /** 0–1; what it scales is described by the catalogue's `strengthLabel` */
  strength: number
  /** 0–1; 0 snaps, 1 glides slowly behind the pointer */
  smooth: number
  /** spotlight and ripple colour */
  color?: string
}

export type InteractionGroup = 'Pointer' | 'Press' | 'Scroll'

export interface InteractionDef {
  kind: InteractionKind
  name: string
  description: string
  group: InteractionGroup
  strengthLabel: string
  types: NodeType[]
  defaults: Omit<Interaction, 'kind'>
  usesColor: boolean
}

const ALL: NodeType[] = ['frame', 'text', 'image', 'button', 'shape', 'scene3d', 'video']
const SURFACES: NodeType[] = ['frame', 'image', 'button', 'shape', 'video', 'scene3d']

export const INTERACTIONS: InteractionDef[] = [
  { kind: 'tilt', name: 'Tilt', description: 'Leans in 3D toward the pointer while it hovers.', group: 'Pointer', strengthLabel: 'Angle', types: SURFACES, defaults: { strength: 0.5, smooth: 0.5 }, usesColor: false },
  { kind: 'magnetic', name: 'Magnetic', description: 'Pulls toward the pointer when it comes close.', group: 'Pointer', strengthLabel: 'Pull', types: ALL, defaults: { strength: 0.4, smooth: 0.55 }, usesColor: false },
  { kind: 'parallax', name: 'Pointer depth', description: 'Drifts as the pointer moves anywhere on the page, like a layer at a different depth.', group: 'Pointer', strengthLabel: 'Depth', types: ALL, defaults: { strength: 0.4, smooth: 0.7 }, usesColor: false },
  { kind: 'look-at', name: 'Look at', description: 'Turns to face the pointer, like an eye or an arrow.', group: 'Pointer', strengthLabel: 'Turn', types: ALL, defaults: { strength: 1, smooth: 0.6 }, usesColor: false },
  { kind: 'spotlight', name: 'Spotlight', description: 'A soft light follows the pointer across the surface.', group: 'Pointer', strengthLabel: 'Brightness', types: SURFACES, defaults: { strength: 0.5, smooth: 0.35, color: '#ffffff' }, usesColor: true },
  { kind: 'lift', name: 'Lift', description: 'Rises and grows a little on hover.', group: 'Press', strengthLabel: 'Height', types: ALL, defaults: { strength: 0.5, smooth: 0.5 }, usesColor: false },
  { kind: 'press', name: 'Press', description: 'Squeezes when pressed and springs back.', group: 'Press', strengthLabel: 'Squeeze', types: ALL, defaults: { strength: 0.5, smooth: 0.3 }, usesColor: false },
  { kind: 'drag', name: 'Drag', description: 'Visitors can pull it around; it springs home when let go.', group: 'Press', strengthLabel: 'Give', types: ALL, defaults: { strength: 1, smooth: 0.6 }, usesColor: false },
  { kind: 'ripple', name: 'Ripple', description: 'A ring spreads from where it is clicked.', group: 'Press', strengthLabel: 'Size', types: SURFACES, defaults: { strength: 0.6, smooth: 0.5, color: '#ffffff' }, usesColor: true },
  { kind: 'scroll-parallax', name: 'Scroll depth', description: 'Moves at a different speed from the page as it scrolls.', group: 'Scroll', strengthLabel: 'Speed', types: ALL, defaults: { strength: 0.4, smooth: 0.5 }, usesColor: false },
  { kind: 'scroll-skew', name: 'Scroll skew', description: 'Leans with the speed of the scroll and settles when it stops.', group: 'Scroll', strengthLabel: 'Lean', types: ALL, defaults: { strength: 0.5, smooth: 0.6 }, usesColor: false },
]

export const interactionDef = (k: InteractionKind) => INTERACTIONS.find((d) => d.kind === k)!
export const interactionsFor = (type: NodeType) => INTERACTIONS.filter((d) => d.types.includes(type))

export function newInteraction(kind: InteractionKind): Interaction {
  return { kind, ...structuredClone(interactionDef(kind).defaults) }
}

/** Per-frame catch-up factor for a 0–1 smoothness: 0 snaps (1), 1 glides (0.04). */
export function lerpFactor(smooth: number): number {
  const s = Math.max(0, Math.min(1, smooth))
  return 1 - s * 0.96
}
