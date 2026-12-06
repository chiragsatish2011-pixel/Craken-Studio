/**
 * Tailwind adapter: turn a visual property change into utility classes that
 * follow the project's own convention, instead of bolting on inline styles.
 *
 * Only unprefixed base utilities are replaced. `md:text-lg` or `hover:bg-x`
 * are left exactly as the developer wrote them, because they encode
 * responsive and state intent this edit does not know about.
 */

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const COLOR_VALUE = `(\\[(#|rgb|hsl|oklch|color|var).*\\]|black|white|transparent|current|inherit|(${PALETTE})-\\d{2,3})(\\/\\d+)?`

interface Group {
  /** Matches every base utility this property owns (so the old one is removed). */
  owns: RegExp
  /** The utility for a CSS value, or null when Tailwind can't express it. */
  toClass: (v: string) => string | null
}

const arb = (v: string) => v.trim().replace(/\s+/g, '_')
const px = (v: string) => (/^-?\d+(\.\d+)?$/.test(v.trim()) ? `${v.trim()}px` : v.trim())
const WEIGHTS: Record<string, string> = {
  '100': 'thin',
  '200': 'extralight',
  '300': 'light',
  '400': 'normal',
  '500': 'medium',
  '600': 'semibold',
  '700': 'bold',
  '800': 'extrabold',
  '900': 'black',
}

export const GROUPS: Record<string, Group> = {
  'text-align': {
    owns: /^text-(left|center|right|justify|start|end)$/,
    toClass: (v) => (/^(left|center|right|justify|start|end)$/.test(v) ? `text-${v}` : null),
  },
  'font-size': {
    owns: /^text-(xs|sm|base|lg|xl|[2-9]xl|\[[\d.]+(px|rem|em|vw|%)\])$/,
    toClass: (v) => `text-[${arb(px(v))}]`,
  },
  color: {
    owns: new RegExp(`^text-${COLOR_VALUE}$`),
    toClass: (v) => `text-[${arb(v)}]`,
  },
  'background-color': {
    owns: new RegExp(`^bg-${COLOR_VALUE}$`),
    toClass: (v) => `bg-[${arb(v)}]`,
  },
  'font-weight': {
    owns: /^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black|\[\d+\])$/,
    toClass: (v) => (WEIGHTS[v] ? `font-${WEIGHTS[v]}` : /^\d+$/.test(v) ? `font-[${v}]` : null),
  },
  padding: {
    owns: /^p[xytrbl]?-(\d+(\.\d+)?|px|\[.+\])$/,
    toClass: (v) => `p-[${arb(px(v))}]`,
  },
  'border-radius': {
    owns: /^rounded(-(none|sm|md|lg|xl|2xl|3xl|full|\[.+\]))?$/,
    toClass: (v) => `rounded-[${arb(px(v))}]`,
  },
  'letter-spacing': {
    owns: /^tracking-(tighter|tight|normal|wide|wider|widest|\[.+\])$/,
    toClass: (v) => `tracking-[${arb(px(v))}]`,
  },
  'line-height': {
    owns: /^leading-(none|tight|snug|normal|relaxed|loose|\d+|\[.+\])$/,
    toClass: (v) => `leading-[${arb(v)}]`,
  },
  opacity: {
    owns: /^opacity-(\d+|\[.+\])$/,
    toClass: (v) => `opacity-[${arb(v)}]`,
  },
  gap: {
    owns: /^gap-(\d+(\.\d+)?|px|\[.+\])$/,
    toClass: (v) => `gap-[${arb(px(v))}]`,
  },
}

export const tailwindSupports = (prop: string) => prop in GROUPS

export interface ClassEdit {
  className: string
  added: string | null
  removed: string[]
}

/**
 * Apply one property change to a class list. `value: null` clears the
 * property (removes its base utilities). Returns null when Tailwind can't
 * express the value, so the caller can fall back to an inline style.
 */
export function applyTailwind(className: string, prop: string, value: string | null): ClassEdit | null {
  const group = GROUPS[prop]
  if (!group) return null
  const next = value === null ? null : group.toClass(value)
  if (value !== null && !next) return null
  const tokens = className.split(/\s+/).filter(Boolean)
  const removed = tokens.filter((t) => group.owns.test(t))
  const kept = tokens.filter((t) => !group.owns.test(t))
  // Keep the new utility where the old one was, so diffs stay small and readable.
  const first = removed.length ? tokens.indexOf(removed[0]) : tokens.length
  const at = tokens.slice(0, first).filter((t) => !group.owns.test(t)).length
  if (next) kept.splice(at, 0, next)
  return { className: kept.join(' '), added: next, removed }
}
