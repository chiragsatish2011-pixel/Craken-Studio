import { CrakenRuntime, type RuntimeEntry } from './runtime'

/** Entry for exported sites: boots motion from the page's embedded animation document. */
function boot() {
  const html = document.documentElement
  const data = document.getElementById('ck-motion')
  // Remove the no-flash pre-hide BEFORE reading base styles.
  html.classList.add('ck-ready')
  if (!data) return
  let entries: RuntimeEntry[] = []
  try {
    entries = JSON.parse(data.textContent || '[]')
  } catch {
    return
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ;(window as unknown as { craken: CrakenRuntime }).craken = new CrakenRuntime(document, entries, { mode: 'live', reducedMotion: reduced })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
else boot()
