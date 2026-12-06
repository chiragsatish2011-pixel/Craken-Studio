import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import './controls.css'

/* ---------------------------------------------------------------- NumberField
 * Drag the label to scrub (Shift = ×10, Alt = ×0.1), type exact values,
 * ArrowUp/ArrowDown to nudge. Scrubbing reports start/preview/end so the
 * caller can wrap it in one undo transaction.
 */
export interface NumberFieldProps {
  label?: ReactNode
  value: number | null // null = mixed selection
  onCommit: (v: number) => void
  onScrubStart?: () => void
  onScrub?: (v: number) => void
  onScrubEnd?: () => void
  min?: number
  max?: number
  step?: number
  unit?: string
  precision?: number
  title?: string
  overridden?: boolean
  width?: number | string
}

export function NumberField(p: NumberFieldProps) {
  const { value, min = -Infinity, max = Infinity, step = 1, precision = step < 1 ? 2 : 0 } = p
  const fmt = (v: number | null) => (v === null ? '' : String(Number(v.toFixed(precision))))
  const [text, setText] = useState(fmt(value))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(fmt(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, precision])

  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  const commitText = () => {
    const v = parseFloat(text)
    if (Number.isFinite(v)) p.onCommit(clamp(v))
    else setText(fmt(value))
  }

  const onLabelDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    const startX = e.clientX
    let cur = value ?? 0
    const start = cur
    let moved = false
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      if (!moved && Math.abs(dx) < 2) return
      if (!moved) {
        moved = true
        p.onScrubStart?.()
        document.body.style.cursor = 'ew-resize'
      }
      const mult = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1
      cur = clamp(Number((start + Math.round(dx / 2) * step * mult).toFixed(Math.max(precision, 2))))
      setText(fmt(cur))
      ;(p.onScrub ?? p.onCommit)(cur)
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      document.body.style.cursor = ''
      if (moved) p.onScrubEnd?.()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  return (
    <label className={`nf${p.overridden ? ' nf-over' : ''}`} title={p.title} style={p.width ? { width: p.width } : undefined}>
      {p.label !== undefined && (
        <span className="nf-label" onPointerDown={onLabelDown}>
          {p.label}
        </span>
      )}
      <input
        className="nf-input"
        value={text}
        placeholder={value === null ? 'Mixed' : ''}
        inputMode="decimal"
        onFocus={(e) => {
          focused.current = true
          e.currentTarget.select()
        }}
        onBlur={() => {
          focused.current = false
          commitText()
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitText()
            ;(e.target as HTMLInputElement).blur()
          } else if (e.key === 'Escape') {
            setText(fmt(value))
            ;(e.target as HTMLInputElement).blur()
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)
            const v = clamp(Number(((value ?? 0) + d).toFixed(Math.max(precision, 2))))
            setText(fmt(v))
            p.onCommit(v)
          }
          e.stopPropagation()
        }}
      />
      {p.unit && <span className="nf-unit">{p.unit}</span>}
    </label>
  )
}

/* ---------------------------------------------------------------- Slider */
export function Slider(p: {
  value: number
  min: number
  max: number
  step?: number
  onScrubStart?: () => void
  onScrub: (v: number) => void
  onScrubEnd?: () => void
  'aria-label'?: string
}) {
  return (
    <input
      type="range"
      className="slider"
      min={p.min}
      max={p.max}
      step={p.step ?? 0.01}
      value={p.value}
      aria-label={p['aria-label']}
      style={{ ['--p' as string]: `${((p.value - p.min) / (p.max - p.min)) * 100}%` }}
      onPointerDown={p.onScrubStart}
      onPointerUp={p.onScrubEnd}
      onKeyUp={p.onScrubEnd}
      onKeyDown={(e) => e.stopPropagation()}
      onChange={(e) => p.onScrub(parseFloat(e.target.value))}
    />
  )
}

/* ---------------------------------------------------------------- ColorField */
export function ColorField(p: { value: string; onCommit: (v: string) => void; onPreview?: (v: string) => void; onStart?: () => void; onEnd?: () => void; label?: string; allowNone?: boolean }) {
  const [text, setText] = useState(p.value)
  useEffect(() => setText(p.value), [p.value])
  const started = useRef(false)
  const picker = useRef<HTMLInputElement>(null)
  const latest = useRef(p)
  latest.current = p
  // the native `change` event fires once when the picker closes: commit / close the transaction
  useEffect(() => {
    const el = picker.current
    if (!el) return
    const onNativeChange = () => {
      const cur = latest.current
      if (cur.onPreview && started.current) {
        started.current = false
        cur.onEnd?.()
      } else cur.onCommit(el.value)
    }
    el.addEventListener('change', onNativeChange)
    return () => el.removeEventListener('change', onNativeChange)
  }, [])
  const hex = toHex(p.value)
  const isNone = p.value === 'transparent' || p.value === ''
  const finish = () => {
    if (started.current) {
      started.current = false
      p.onEnd?.()
    }
  }
  return (
    <div className="cf">
      <span className="cf-swatch" style={{ background: isNone ? undefined : p.value }} data-none={isNone || undefined}>
        <input
          type="color"
          aria-label={p.label ?? 'Pick colour'}
          ref={picker}
          value={hex}
          // React's onChange is the native `input` event: live preview inside one transaction
          onChange={(e) => {
            const v = e.target.value
            if (!p.onPreview) return
            if (!started.current) {
              started.current = true
              p.onStart?.()
            }
            p.onPreview(v)
          }}
          onBlur={finish}
        />
      </span>
      <input
        className="input cf-text"
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== p.value && p.onCommit(text.trim() || 'transparent')}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
      />
      {p.allowNone && !isNone && (
        <button className="icon-btn sm" title="No fill" onClick={() => p.onCommit('transparent')}>
          <span className="cf-none" />
        </button>
      )}
    </div>
  )
}

export function toHex(c: string): string {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(c)) return '#' + c.slice(1).replace(/./g, (x) => x + x).toLowerCase()
  const m = c.match(/rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/)
  if (m) return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')
  return '#000000'
}

/* ---------------------------------------------------------------- Select / Segmented / Toggle */
export function Select<T extends string>(p: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; 'aria-label'?: string; title?: string }) {
  return (
    <select className="input" value={p.value} aria-label={p['aria-label']} title={p.title} onChange={(e) => p.onChange(e.target.value as T)} onKeyDown={(e) => e.stopPropagation()}>
      {p.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Segmented<T extends string>(p: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; 'aria-label'?: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={p['aria-label']}>
      {p.options.map((o) => (
        <button key={o.value} role="radio" aria-checked={p.value === o.value} title={o.title} className="seg-btn" onClick={() => p.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle(p: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true" />
      <span>{p.label}</span>
    </label>
  )
}

/* ---------------------------------------------------------------- layout helpers */
export function Section(p: { title: string; children: ReactNode; actions?: ReactNode; defaultOpen?: boolean; id?: string }) {
  const key = `ck-sec-${p.id ?? p.title}`
  const [open, setOpen] = useState(() => {
    const v = localStorage.getItem(key)
    return v === null ? p.defaultOpen !== false : v === '1'
  })
  return (
    <section className="sec">
      <header className="sec-head">
        <button
          className="sec-toggle"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open)
            localStorage.setItem(key, open ? '0' : '1')
          }}
        >
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <span>{p.title}</span>
        </button>
        <div className="sec-actions">{p.actions}</div>
      </header>
      {open && <div className="sec-body">{p.children}</div>}
    </section>
  )
}

export function Row(p: { label?: ReactNode; children: ReactNode; cols?: number }) {
  return (
    <div className="row">
      {p.label !== undefined && <span className="row-label">{p.label}</span>}
      <div className="row-fields" style={{ gridTemplateColumns: `repeat(${p.cols ?? 1}, minmax(0, 1fr))` }}>
        {p.children}
      </div>
    </div>
  )
}
