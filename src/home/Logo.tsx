/** Craken mark: a tentacle curl forming a C. Drawn, not an emoji or stock icon. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M24.5 8.2A11 11 0 1 0 25 23.4" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M25 23.4c-2.6 2.2-6.4 1.9-7.9-.7-1.3-2.2-.2-5 2.3-5.5 1.8-.4 3.3 1 3 2.6" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  )
}
