import { useId } from 'react'

/**
 * The Craken mark: a heavy "C" ring in the editor's violet (design, intent) around
 * an amber dot (the playhead, motion). The same geometry is drawn by the boot
 * splash in index.html and by public/favicon.svg, so keep the three in step.
 */
export const LOGO_ARC = 'M23.42 8.58A10.5 10.5 0 1 0 23.42 23.42'

export function Logo({ size = 20, mono = false }: { size?: number; mono?: boolean }) {
  const id = useId()
  const grad = `ck-logo-${id.replace(/:/g, '')}`
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="ck-logo">
      {!mono && (
        <defs>
          <linearGradient id={grad} x1="6" y1="5" x2="26" y2="27" gradientUnits="userSpaceOnUse">
            <stop stopColor="#b9a6ff" />
            <stop offset="1" stopColor="#6d4aff" />
          </linearGradient>
        </defs>
      )}
      <path d={LOGO_ARC} stroke={mono ? 'currentColor' : `url(#${grad})`} strokeWidth="5.2" strokeLinecap="round" />
      <circle cx="16" cy="16" r="3.4" fill={mono ? 'currentColor' : '#f5b544'} />
    </svg>
  )
}
