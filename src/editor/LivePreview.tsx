import { useEffect, useMemo, useRef } from 'react'
import { interactionEntries, motionEntries, renderPageHTML } from '../export/exportSite'
import type { Page, Project } from '../model/types'
import { mountInteractions } from '../runtime/interactions'
import { CrakenRuntime } from '../runtime/runtime'

/**
 * A faithful, animated preview of a page: the same HTML the exporter publishes,
 * rendered at design width and scaled to fit its box.
 *
 * The iframe is sandboxed WITHOUT `allow-scripts`, so nothing inside it can run.
 * Motion is driven from out here: we hand the iframe's document to Craken's own
 * runtime, exactly as a published site would run it. 3D scenes stay as a static
 * stand-in, since loading three.js for every thumbnail would be wasteful.
 */
export function LivePreview({
  project,
  page,
  width = 1440,
  height,
  playing,
  autoScroll = false,
  interactive = false,
}: {
  project: Project
  page: Page
  /** design width the page is laid out at */
  width?: number
  /** design height of the visible window (scrolls if the page is taller) */
  height: number
  /** play the page's motion; turning it on again replays from the start */
  playing: boolean
  /** slowly scroll through the whole page while playing, so a card shows more than its first screen */
  autoScroll?: boolean
  /** let the visitor scroll it themselves (large preview dialogs) */
  interactive?: boolean
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const html = useMemo(() => renderPageHTML(project, page, { prefix: '', hasMotion: false, hasScene: false }).replace('</head>', `<style>${PREVIEW_CSS}</style></head>`), [project, page])
  const entries = useMemo(() => motionEntries(project, page), [project, page])
  const ixEntries = useMemo(() => (interactive ? interactionEntries(project, page) : []), [interactive, project, page])

  useEffect(() => {
    const f = frame.current
    if (!f || !playing) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let runtime: CrakenRuntime | null = null
    let unmountIx = () => {}
    let raf = 0
    let cancelled = false

    const start = () => {
      const doc = f.contentDocument
      if (!doc || cancelled) return
      runtime?.destroy()
      unmountIx()
      unmountIx = mountInteractions(doc, ixEntries, { reducedMotion: reduced })
      runtime = new CrakenRuntime(doc, entries, { mode: 'live', reducedMotion: reduced })
      if (!autoScroll || reduced) return
      const el = doc.scrollingElement ?? doc.documentElement
      const t0 = performance.now() + 900 // let the first screen play before moving
      const tick = (now: number) => {
        const max = el.scrollHeight - el.clientHeight
        if (max > 0 && now > t0) el.scrollTop = Math.min(max, ((now - t0) / 1000) * 260)
        if (el.scrollTop < max) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    // reload the document so every animation replays from its first frame
    f.addEventListener('load', start, { once: true })
    f.srcdoc = html

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      f.removeEventListener('load', start)
      runtime?.destroy()
      unmountIx()
      // back to the resting first screen
      const el = f.contentDocument?.scrollingElement
      if (el) el.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
    }
  }, [playing, html, entries, ixEntries, autoScroll])

  return (
    <span className="live-preview" style={{ aspectRatio: `${width} / ${height}` }}>
      <iframe
        ref={frame}
        title=""
        srcDoc={html}
        sandbox="allow-same-origin"
        loading="lazy"
        tabIndex={-1}
        style={{ width, height, pointerEvents: interactive ? 'auto' : 'none' }}
      />
    </span>
  )
}

/** Only for previews: hide scrollbars and give 3D scenes a lit stand-in instead of text. */
const PREVIEW_CSS = `
html{scrollbar-width:none}
::-webkit-scrollbar{display:none}
.ck-scene-fallback{font-size:0;opacity:1;background:radial-gradient(circle at 38% 34%,rgb(255 255 255/.95),rgb(200 210 255/.55) 18%,rgb(120 130 170/.35) 38%,transparent 62%);filter:blur(.5px)}
`
