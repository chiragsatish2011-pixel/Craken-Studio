import { useRef } from 'react'
import type { Ease } from '../../model/types'
import { easeFn } from '../../motion/easing'

/**
 * Visual easing editor. Cubic curves get two draggable control points (like
 * the After Effects / CSS bezier editors); springs and steps are previewed.
 */
export function CurveEditor({ ease, onChange, onStart, onEnd, size = 120 }: { ease: Ease; onChange?: (e: Ease) => void; onStart?: () => void; onEnd?: () => void; size?: number }) {
  const svg = useRef<SVGSVGElement>(null)
  const pad = 14
  const inner = size - pad * 2
  // y range allows overshoot from -0.5..1.5 for back/spring curves
  const yMin = -0.5
  const yMax = 1.5
  const X = (v: number) => pad + v * inner
  const Y = (v: number) => pad + (1 - (v - yMin) / (yMax - yMin)) * inner
  const fn = easeFn(ease)
  const pts: string[] = []
  for (let i = 0; i <= 64; i++) {
    const t = i / 64
    pts.push(`${X(t).toFixed(1)},${Y(fn(t)).toFixed(1)}`)
  }

  const drag = (idx: 0 | 1) => (e: React.PointerEvent) => {
    if (ease.type !== 'cubic' || !onChange) return
    e.preventDefault()
    const el = e.currentTarget as SVGElement
    el.setPointerCapture(e.pointerId)
    onStart?.()
    const move = (ev: PointerEvent) => {
      const r = svg.current!.getBoundingClientRect()
      const sx = size / r.width
      const x = Math.min(1, Math.max(0, ((ev.clientX - r.left) * sx - pad) / inner))
      const y = yMin + (1 - ((ev.clientY - r.top) * sx - pad) / inner) * (yMax - yMin)
      if (ease.type !== 'cubic') return
      const p = [...ease.p] as [number, number, number, number]
      p[idx * 2] = Math.round(x * 100) / 100
      p[idx * 2 + 1] = Math.round(Math.min(yMax, Math.max(yMin, y)) * 100) / 100
      ease = { type: 'cubic', p }
      onChange(ease)
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      onEnd?.()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  return (
    <svg ref={svg} className="curve" viewBox={`0 0 ${size} ${size}`} width="100%" role="img" aria-label="Easing curve">
      <rect x={X(0)} y={Y(1)} width={inner} height={Y(0) - Y(1)} className="curve-box" />
      <polyline points={pts.join(' ')} className="curve-line" />
      {ease.type === 'cubic' && (
        <>
          <line x1={X(0)} y1={Y(0)} x2={X(ease.p[0])} y2={Y(ease.p[1])} className="curve-arm" />
          <line x1={X(1)} y1={Y(1)} x2={X(ease.p[2])} y2={Y(ease.p[3])} className="curve-arm" />
          {onChange && (
            <>
              <circle cx={X(ease.p[0])} cy={Y(ease.p[1])} r={5} className="curve-pt" onPointerDown={drag(0)} />
              <circle cx={X(ease.p[2])} cy={Y(ease.p[3])} r={5} className="curve-pt" onPointerDown={drag(1)} />
            </>
          )}
        </>
      )}
    </svg>
  )
}
