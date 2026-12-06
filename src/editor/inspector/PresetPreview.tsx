import { useEffect, useRef } from 'react'
import type { Animation } from '../../model/types'
import { CrakenRuntime } from '../../runtime/runtime'
import { totalDuration } from '../../motion/evaluate'

/**
 * A live, looping preview of an animation recipe on a sample element — the
 * same runtime that powers the canvas and published sites. Plays on hover or
 * focus only, so a grid of previews costs nothing while idle.
 */
export function PresetPreview({ anim, sample, active }: { anim: Animation; sample: 'text' | 'box'; active: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el) return
    const a: Animation = { ...anim, trigger: anim.trigger === 'scroll' ? 'load' : anim.trigger, timing: { ...anim.timing, delay: 0 } }
    const rt = new CrakenRuntime(el, [{ id: 'pv', anims: [a] }], { mode: 'controlled' })
    const pieces = a.split === 'none' ? 1 : a.split === 'words' ? 3 : 10
    const finite = totalDuration(a.timing, a.stagger * (pieces - 1))
    const loopLen = (Number.isFinite(finite) ? finite : a.timing.duration * 2) + 0.6
    // resting frame: the end of entrances, the start of loops / hover
    const rest = a.trigger === 'load' || a.trigger === 'inView' ? loopLen : 0
    if (!active) {
      rt.seek(rest)
      return () => rt.destroy()
    }
    let raf = 0
    const t0 = performance.now()
    const loop = (now: number) => {
      const t = ((now - t0) / 1000) % loopLen
      // hover-type previews go there and back
      if (a.trigger === 'hover') {
        const half = loopLen / 2
        rt.seek(t < half ? t : Math.max(0, loopLen - t))
      } else rt.seek(t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      rt.destroy()
    }
  }, [anim, active])

  return (
    <div ref={host} className="pp-stage" aria-hidden="true">
      {sample === 'text' ? (
        <span className="pp-text" data-ck="pv">
          Make it move
        </span>
      ) : (
        <span className="pp-box" data-ck="pv" />
      )}
    </div>
  )
}
