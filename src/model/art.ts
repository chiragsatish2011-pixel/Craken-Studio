/**
 * Starter artwork: original, procedurally generated SVG pictures (soft colour
 * fields with film grain). They give galleries and image slots something
 * beautiful to show before people add their own photos, and they carry no
 * licence strings because we make them here. Deterministic: same seed, same art.
 */

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}

export interface ArtOptions {
  /** 3–4 colours; the first is the base */
  palette: string[]
  seed: number
  width?: number
  height?: number
  /** film grain strength 0–1 */
  grain?: number
}

export function artSVG({ palette, seed, width = 1200, height = 800, grain = 0.35 }: ArtOptions): string {
  const r = rng(seed)
  const [base, ...rest] = palette
  const blobs = Array.from({ length: 5 }, (_, i) => {
    const c = rest[i % rest.length]
    const cx = Math.round(r() * width)
    const cy = Math.round(r() * height)
    const rx = Math.round(width * (0.25 + r() * 0.35))
    const ry = Math.round(height * (0.25 + r() * 0.35))
    return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${c}" opacity="${(0.55 + r() * 0.4).toFixed(2)}"/>`
  }).join('')
  const blur = Math.round(Math.min(width, height) * 0.14)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid slice">` +
    `<defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${blur}"/></filter>` +
    `<filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 ${grain} 0"/></filter></defs>` +
    `<rect width="100%" height="100%" fill="${base}"/><g filter="url(#b)">${blobs}</g>` +
    `<rect width="100%" height="100%" filter="url(#g)" style="mix-blend-mode:overlay"/></svg>`
  )
}

export const artDataURI = (o: ArtOptions) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(artSVG(o))}`

/** Curated palettes, named for the starter-art picker. */
export const ART_PALETTES: { name: string; colors: string[]; light?: boolean }[] = [
  { name: 'Dusk', colors: ['#1b1530', '#7c5cff', '#ff7ab6', '#ffb36b'] },
  { name: 'Lagoon', colors: ['#06212b', '#0fb5ae', '#4f8cff', '#c9f2e7'] },
  { name: 'Ember', colors: ['#1f0d08', '#ff5a1f', '#ffb000', '#7a1f3d'] },
  { name: 'Moss', colors: ['#10201a', '#3e8e63', '#c7e57a', '#1f5e5b'] },
  { name: 'Porcelain', colors: ['#eef0f5', '#b9c6ff', '#ffd6e0', '#cfeee6'], light: true },
  { name: 'Sand', colors: ['#efe7da', '#e7b98f', '#c9d3c0', '#f2d6c9'], light: true },
  { name: 'Clay', colors: ['#f3e9e2', '#d98c6f', '#9fb3c8', '#e9cfa8'], light: true },
  { name: 'Ink', colors: ['#0b0d12', '#2b3245', '#8aa2ff', '#e6e9f2'] },
]

/** Pick starter art that fits a theme: dark themes get deep palettes, light ones get pale. */
export function themeArt(dark: boolean, index: number, w = 1200, h = 800) {
  const pool = ART_PALETTES.filter((p) => !!p.light !== dark)
  const p = pool[index % pool.length]
  return artDataURI({ palette: p.colors, seed: 7 + index * 131, width: w, height: h })
}
