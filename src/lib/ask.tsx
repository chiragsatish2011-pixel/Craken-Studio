import { AlertTriangle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import '../editor/dialogs/dialogs.css'
import './ask.css'

/**
 * In-app replacements for window.confirm and window.prompt. The browser's own
 * boxes say "localhost says", ignore the theme and block the page; these match
 * the studio and return a promise.
 *
 *   if (await ask({ title: 'Delete page?', confirm: 'Delete', danger: true })) …
 *   const name = await askText({ title: 'New page', label: 'Name', value: 'About' })
 */

interface AskOptions {
  title: string
  body?: string
  confirm?: string
  cancel?: string
  /** a red confirm button, and Cancel gets the initial focus */
  danger?: boolean
}
interface AskTextOptions extends Omit<AskOptions, 'danger'> {
  label: string
  value?: string
  placeholder?: string
}

type Pending = { kind: 'confirm'; opts: AskOptions; done: (v: boolean) => void } | { kind: 'text'; opts: AskTextOptions; done: (v: string | null) => void }

let root: Root | null = null
let push: ((p: Pending | null) => void) | null = null
let queued: Pending | null = null
let seq = 0

function mount() {
  if (root) return
  const el = document.createElement('div')
  el.id = 'ck-ask'
  document.body.appendChild(el)
  root = createRoot(el)
  root.render(<Host />)
}

function open(p: Pending) {
  seq++
  mount()
  if (push) push(p)
  else queued = p
}

export const ask = (opts: AskOptions) => new Promise<boolean>((done) => open({ kind: 'confirm', opts, done }))
export const askText = (opts: AskTextOptions) => new Promise<string | null>((done) => open({ kind: 'text', opts, done }))

function Host() {
  const [cur, setCur] = useState<Pending | null>(queued)
  useEffect(() => {
    push = setCur
    queued = null
    return () => void (push = null)
  }, [])
  if (!cur) return null
  return <AskDialog key={seq} p={cur} close={() => setCur(null)} />
}

function AskDialog({ p, close }: { p: Pending; close: () => void }) {
  const [text, setText] = useState(p.kind === 'text' ? (p.opts.value ?? '') : '')
  const box = useRef<HTMLDivElement>(null)
  const returnTo = useRef<Element | null>(document.activeElement)
  const finish = (ok: boolean) => {
    if (p.kind === 'confirm') p.done(ok)
    else p.done(ok && text.trim() ? text.trim() : null)
    close()
    ;(returnTo.current as HTMLElement | null)?.focus?.()
  }

  useEffect(() => {
    const el = box.current
    if (!el) return
    const first = p.kind === 'text' ? el.querySelector<HTMLInputElement>('input') : el.querySelector<HTMLElement>(p.opts.danger ? '[data-cancel]' : '[data-ok]')
    first?.focus()
    if (first instanceof HTMLInputElement) first.select()
  }, [p])

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // the editor's shortcuts must not see these keys
    if (e.key === 'Escape') finish(false)
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) finish(true)
    if (e.key === 'Tab') {
      // keep focus inside the dialog
      const f = [...box.current!.querySelectorAll<HTMLElement>('input, button')]
      const i = f.indexOf(document.activeElement as HTMLElement)
      const next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : i === f.length - 1 ? 0 : i + 1
      f[next]?.focus()
      e.preventDefault()
    }
  }

  const danger = p.kind === 'confirm' && p.opts.danger
  return (
    <div className="dlg-backdrop ask-backdrop" onMouseDown={(e) => e.target === e.currentTarget && finish(false)}>
      <div ref={box} className="dlg dlg-sm ask" role={danger ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="ask-title" aria-describedby={p.opts.body ? 'ask-body' : undefined} onKeyDown={onKey}>
        <div className="ask-main">
          {danger && (
            <span className="ask-ico" aria-hidden="true">
              <AlertTriangle size={16} />
            </span>
          )}
          <div className="ask-text">
            <h2 id="ask-title">{p.opts.title}</h2>
            {p.opts.body && <p id="ask-body">{p.opts.body}</p>}
            {p.kind === 'text' && (
              <label className="ask-field">
                <span>{p.opts.label}</span>
                <input className="input" value={text} placeholder={p.opts.placeholder} onChange={(e) => setText(e.target.value)} />
              </label>
            )}
          </div>
        </div>
        <div className="ask-actions">
          <button className="btn" data-cancel onClick={() => finish(false)}>
            {p.opts.cancel ?? 'Cancel'}
          </button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} data-ok disabled={p.kind === 'text' && !text.trim()} onClick={() => finish(true)}>
            {p.opts.confirm ?? 'OK'}
          </button>
        </div>
      </div>
    </div>
  )
}
