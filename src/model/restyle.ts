import type { Theme } from './blocks'
import type { CrakenNode, Project, Style } from './types'

/**
 * Restyle a whole site from one style kit to another, by role.
 *
 * A kit is a set of roles (background, surface, text, muted, accent, accent
 * text, display font, body font, corner radius). Every layer that uses a role
 * of the old kit moves to the same role in the new one; anything the designer
 * picked by hand (a colour no role owns, a font outside the kit) is left alone.
 * Works on an immer draft or a plain object: it only mutates in place.
 */

const ROLES = ['bg', 'surface', 'text', 'muted', 'accent', 'accentText'] as const
const COLOR_FIELDS = ['fill', 'color', 'borderColor', 'shadow'] as const
const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi

/** #abc → #aabbcc, lowercase, so the same colour written two ways still matches. */
export function normHex(h: string): string {
  const s = h.toLowerCase()
  return s.length === 4 ? `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}` : s
}

/** Old role colour → new role colour. When two roles share a colour, the first role wins. */
export function colorMap(from: Theme, to: Theme): Map<string, string> {
  const m = new Map<string, string>()
  for (const r of ROLES) {
    const k = normHex(from[r])
    if (!m.has(k)) m.set(k, to[r])
  }
  // illustration colours move by position; a kit without them falls back to its accent
  from.palette?.forEach((c, i) => {
    const k = normHex(c)
    if (!m.has(k)) m.set(k, to.palette?.length ? to.palette[i % to.palette.length] : to.accent)
  })
  return m
}

/** Swap every role colour inside a CSS value (plain colours, gradients and shadows alike). */
export function remapColors(value: string, map: Map<string, string>): string {
  return value.replace(HEX, (h) => map.get(normHex(h)) ?? h)
}

function restyleStyle(s: Partial<Style>, node: CrakenNode, from: Theme, to: Theme, map: Map<string, string>) {
  // A kit often shares one colour between roles (accent text = background). On a button
  // the label is accent text, so resolve that role first instead of guessing.
  const label = node.type === 'button' && typeof s.color === 'string' && normHex(s.color) === normHex(from.accentText)
  if (label) s.color = to.accentText
  // likewise a button's fill is the accent, even when the accent doubles as the text colour
  const solid = node.type === 'button' && typeof s.fill === 'string' && normHex(s.fill) === normHex(from.accent)
  if (solid) s.fill = to.accent
  for (const f of COLOR_FIELDS) {
    if ((label && f === 'color') || (solid && f === 'fill')) continue
    const v = s[f]
    if (typeof v === 'string' && v) s[f] = remapColors(v, map)
  }
  if (s.fontFamily === from.display) {
    s.fontFamily = to.display
    if (s.fontWeight === from.displayWeight) s.fontWeight = to.displayWeight
  } else if (s.fontFamily === from.body) s.fontFamily = to.body
  // buttons always carry the kit's corner; other layers only when they used it exactly
  if (typeof s.radius === 'number' && (node.type === 'button' || (from.radius > 0 && s.radius === from.radius))) s.radius = to.radius
}

export function restyleProject(p: Project, from: Theme, to: Theme): number {
  const map = colorMap(from, to)
  let changed = 0
  for (const node of Object.values(p.nodes)) {
    const before = JSON.stringify([node.style, node.overrides])
    restyleStyle(node.style, node, from, to, map)
    for (const ov of Object.values(node.overrides)) if (ov) restyleStyle(ov, node, from, to, map)
    if (node.props.scene?.color) node.props.scene.color = remapColors(node.props.scene.color, map)
    if (JSON.stringify([node.style, node.overrides]) !== before) changed++
  }
  p.settings.background = remapColors(p.settings.background, map)
  const fonts = new Set(p.settings.fonts.filter((f) => f !== from.display && f !== from.body))
  fonts.add(to.display).add(to.body)
  p.settings.fonts = [...fonts]
  return changed
}
