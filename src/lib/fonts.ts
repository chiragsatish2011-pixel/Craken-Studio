/**
 * Curated Google Fonts (all SIL Open Font License). Each entry records the
 * axis spec Google actually serves, because css2 rejects a whole request if
 * any requested weight is missing.
 */
export interface FontDef {
  family: string
  category: 'sans' | 'serif' | 'display' | 'mono'
  spec: string // css2 axis spec after the colon
}

export const FONT_LIBRARY: FontDef[] = [
  { family: 'Inter', category: 'sans', spec: 'ital,opsz,wght@0,14..32,100..900;1,14..32,100..900' },
  { family: 'Inter Tight', category: 'sans', spec: 'ital,wght@0,100..900;1,100..900' },
  { family: 'Geist', category: 'sans', spec: 'wght@100..900' },
  { family: 'Manrope', category: 'sans', spec: 'wght@200..800' },
  { family: 'DM Sans', category: 'sans', spec: 'ital,opsz,wght@0,9..40,100..1000;1,9..40,100..1000' },
  { family: 'Plus Jakarta Sans', category: 'sans', spec: 'ital,wght@0,200..800;1,200..800' },
  { family: 'Space Grotesk', category: 'sans', spec: 'wght@300..700' },
  { family: 'Sora', category: 'sans', spec: 'wght@100..800' },
  { family: 'Outfit', category: 'sans', spec: 'wght@100..900' },
  { family: 'Archivo', category: 'sans', spec: 'ital,wdth,wght@0,62..125,100..900;1,62..125,100..900' },
  { family: 'Bricolage Grotesque', category: 'display', spec: 'opsz,wdth,wght@12..96,75..100,200..800' },
  { family: 'Syne', category: 'display', spec: 'wght@400..800' },
  { family: 'Unbounded', category: 'display', spec: 'wght@200..900' },
  { family: 'Big Shoulders Display', category: 'display', spec: 'wght@100..900' },
  { family: 'Anton', category: 'display', spec: 'wght@400' },
  { family: 'Bebas Neue', category: 'display', spec: 'wght@400' },
  { family: 'Fraunces', category: 'serif', spec: 'ital,opsz,wght@0,9..144,100..900;1,9..144,100..900' },
  { family: 'Instrument Serif', category: 'serif', spec: 'ital,wght@0,400;1,400' },
  { family: 'Playfair Display', category: 'serif', spec: 'ital,wght@0,400..900;1,400..900' },
  { family: 'Cormorant Garamond', category: 'serif', spec: 'ital,wght@0,300..700;1,300..700' },
  { family: 'Newsreader', category: 'serif', spec: 'ital,opsz,wght@0,6..72,200..800;1,6..72,200..800' },
  { family: 'EB Garamond', category: 'serif', spec: 'ital,wght@0,400..800;1,400..800' },
  { family: 'DM Serif Display', category: 'serif', spec: 'ital,wght@0,400;1,400' },
  { family: 'JetBrains Mono', category: 'mono', spec: 'ital,wght@0,100..800;1,100..800' },
  { family: 'IBM Plex Mono', category: 'mono', spec: 'ital,wght@0,300;0,400;0,500;0,600;0,700;1,400' },
  { family: 'Space Mono', category: 'mono', spec: 'ital,wght@0,400;0,700;1,400;1,700' },
]

export function fontHref(family: string): string {
  const def = FONT_LIBRARY.find((f) => f.family === family)
  const fam = encodeURIComponent(family).replace(/%20/g, '+')
  return `https://fonts.googleapis.com/css2?family=${fam}${def ? ':' + def.spec : ''}&display=swap`
}

/** Load a font into the editor document on demand. */
const loaded = new Set<string>()
export function ensureFont(family: string) {
  if (typeof document === 'undefined' || loaded.has(family) || SYSTEM.has(family)) return
  loaded.add(family)
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = fontHref(family)
  document.head.appendChild(link)
}

export const SYSTEM = new Set(['system-ui', 'Georgia', 'Times New Roman', 'Arial', 'Helvetica', 'Courier New'])
