import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { motionEntries } from '../../export/exportSite'
import { CrakenRuntime } from '../../runtime/runtime'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'

/**
 * Drives the shared motion runtime on the canvas in controlled mode.
 *
 * - Timeline open: the canvas shows the frame at the playhead (scrubbing).
 * - Playing: advances the playhead in real time.
 * - previewToken bump (e.g. after applying a preset): plays the selected
 *   element's animations once, then returns the canvas to its design state.
 *
 * With the timeline closed the canvas shows the *design state* (the resting
 * end of every entrance), so motion never gets in the way of layout work.
 */
export function useMotionPreview(artboard: RefObject<HTMLDivElement | null>, pageId: string) {
  const doc = useProject((s) => s.doc)
  const breakpoint = useUI((s) => s.breakpoint)
  const timelineOpen = useUI((s) => s.timelineOpen)
  const playhead = useUI((s) => s.playhead)
  const playing = useUI((s) => s.playing)
  const previewToken = useUI((s) => s.previewToken)
  const [previewing, setPreviewing] = useState(false)
  const rt = useRef<CrakenRuntime | null>(null)

  const page = doc?.pages.find((p) => p.id === pageId)
  const entriesKey = useMemo(() => (doc && page ? JSON.stringify(motionEntries(doc, page)) : '[]'), [doc, page])
  const active = timelineOpen || previewing || playing

  useLayoutEffect(() => {
    if (!active || !artboard.current) return
    const entries = JSON.parse(entriesKey)
    const runtime = new CrakenRuntime(artboard.current, entries, { mode: 'controlled' })
    rt.current = runtime
    runtime.seek(useUI.getState().playhead)
    return () => {
      runtime.destroy()
      if (rt.current === runtime) rt.current = null
    }
  }, [active, entriesKey, breakpoint, artboard])

  useLayoutEffect(() => {
    rt.current?.seek(playhead)
  }, [playhead])

  // real-time playback
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const dur = Math.max(0.5, rt.current?.duration ?? 2)
      let t = useUI.getState().playhead + dt
      if (t >= dur) {
        t = dur
        useUI.getState().set({ playhead: t, playing: false })
        return
      }
      useUI.getState().set({ playhead: t })
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  // one-shot preview after applying a preset
  useEffect(() => {
    if (!previewToken || useUI.getState().timelineOpen) return
    setPreviewing(true)
    useUI.getState().set({ playhead: 0, playing: true })
  }, [previewToken])
  useEffect(() => {
    if (previewing && !playing) {
      const t = setTimeout(() => {
        setPreviewing(false)
        if (!useUI.getState().timelineOpen) useUI.getState().set({ playhead: 0 })
      }, 350)
      return () => clearTimeout(t)
    }
  }, [previewing, playing])

  return rt
}

/** Duration of all animations on the page, for the timeline ruler. */
export function useSequenceDuration(pageId: string | null): number {
  const doc = useProject((s) => s.doc)
  return useMemo(() => {
    const page = doc?.pages.find((p) => p.id === pageId)
    if (!doc || !page) return 2
    let d = 1
    for (const e of motionEntries(doc, page))
      for (const a of e.anims) {
        const n = a.timing.repeat < 0 ? 1 : a.timing.repeat + 1 // infinite loops show one cycle (labelled "loops")
        const text = doc.nodes[e.id].props.text ?? ''
        // stagger runs once per split piece: words for 'words', visible characters for 'chars'
        const pieces = a.split === 'words' ? text.split(/\s+/).filter(Boolean).length : a.split === 'chars' ? text.replace(/\s/g, '').length : 1
        d = Math.max(d, (a.timing.delay + a.timing.duration * n + a.stagger * (pieces - 1)) / Math.max(0.01, a.timing.speed))
      }
    return Math.ceil(d * 2) / 2 + 0.5
  }, [doc, pageId])
}
