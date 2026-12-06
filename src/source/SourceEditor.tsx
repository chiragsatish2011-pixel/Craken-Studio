import { ArrowLeft, Check, FileCode2, History, Monitor, MousePointer2, RefreshCw, Smartphone, Tablet, TriangleAlert, Undo2, Users, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ColorField, NumberField, Row, Section, Segmented, Select } from '../editor/controls/controls'
import { toast } from '../editor/toast'
import { addBlocker } from '../updates/store'
import { EngineRequestError, type EngineClient } from './engineClient'
import type { BridgeFromPreview, BridgeToPreview, EditOp, ElementInfo, HistoryEntry, ScanReport } from './protocol'

type Width = 'desktop' | 'tablet' | 'mobile'
const WIDTHS: Record<Width, number | null> = { desktop: null, tablet: 820, mobile: 390 }

interface Pending {
  id: number
  loc: string
  label: string
  op: EditOp
  diff: string
}

interface Conflict {
  file: string
  message: string
  retry: () => void
}

let pendingId = 0

export function SourceEditor({ client, report, previewUrl, onExit }: { client: EngineClient; report: ScanReport; previewUrl: string; onExit: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const previewOrigin = new URL(previewUrl).origin
  const [editMode, setEditMode] = useState(true)
  const [review, setReview] = useState(false)
  const [width, setWidth] = useState<Width>('desktop')
  const [loc, setLoc] = useState<string | null>(null)
  const [info, setInfo] = useState<ElementInfo | null>(null)
  const [infoError, setInfoError] = useState<string | null>(null)
  const [computed, setComputed] = useState<Record<string, string>>({})
  const [instances, setInstances] = useState(1)
  const [pending, setPending] = useState<Pending[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [busy, setBusy] = useState(false)
  const [frameKey, setFrameKey] = useState(0)
  const [online, setOnline] = useState(true)
  const locRef = useRef(loc)
  locRef.current = loc

  const post = useCallback(
    (m: BridgeToPreview) => frame.current?.contentWindow?.postMessage(m, previewOrigin),
    [previewOrigin],
  )

  const loadInfo = useCallback(
    async (l: string) => {
      try {
        setInfo(await client.element(l))
        setInfoError(null)
      } catch (e) {
        setInfo(null)
        setInfoError((e as Error).message)
      }
    },
    [client],
  )

  const refreshHistory = useCallback(() => client.history().then(setHistory).catch(() => {}), [client])

  // Messages from the inspector bridge inside the preview, from that frame only.
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== previewOrigin || e.source !== frame.current?.contentWindow) return
      const m = e.data as BridgeFromPreview
      if (!m || typeof m !== 'object') return
      if (m.ck === 'ready') {
        post({ ck: 'mode', edit: editMode })
        post({ ck: 'select', loc: locRef.current })
      } else if (m.ck === 'selected') {
        setComputed(m.computed)
        setInstances(m.instances)
        if (m.loc !== locRef.current) {
          setLoc(m.loc)
          loadInfo(m.loc)
        }
      } else if (m.ck === 'deselect') {
        setLoc(null)
        setInfo(null)
      }
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [previewOrigin, post, editMode, loadInfo])

  useEffect(() => post({ ck: 'mode', edit: editMode }), [editMode, post])

  // An update reload waits for source writes, and keeps reviewed-but-unapplied changes from being lost.
  useEffect(() => {
    if (busy) return addBlocker('source-write', () => 'Writing a change to your source files')
    if (pending.length) return addBlocker('source-review', () => `${pending.length} change${pending.length > 1 ? 's' : ''} waiting in Review`)
  }, [busy, pending.length])

  // Engine events: outside edits, preview restarts.
  useEffect(() => {
    refreshHistory()
    return client.events(
      (ev) => {
        setOnline(true)
        if (ev.type === 'file-changed') {
          if (!ev.byCraken) toast(`${ev.file} changed outside Craken`, 'info')
          if (report.preview.mode === 'static' && /\.(html?|css|js)$/.test(ev.file)) setFrameKey((k) => k + 1)
          const l = locRef.current
          if (l && l.startsWith(`${ev.file}:`)) loadInfo(l)
        } else if (ev.type === 'preview' && ev.status === 'failed') {
          toast(ev.error ?? 'The preview stopped', 'error')
        }
      },
      () => setOnline(false),
    )
  }, [client, report.preview.mode, loadInfo, refreshHistory])

  /** Apply one edit now, or queue it in Review mode. Every write carries the hash we last saw. */
  const run = useCallback(
    async (op: EditOp, label: string) => {
      if (!info || !loc) return
      if (review) {
        try {
          const r = await client.edit({ loc, hash: info.hash, op, dryRun: true })
          setPending((p) => [...p.filter((x) => !(x.loc === loc && sameTarget(x.op, op))), { id: ++pendingId, loc, label, op, diff: r.diff }])
        } catch (e) {
          handle(e, () => run(op, label))
        }
        return
      }
      setBusy(true)
      try {
        const r = await client.edit({ loc, hash: info.hash, op })
        setInfo({ ...info, hash: r.hash })
        await loadInfo(loc)
        refreshHistory()
        if (report.preview.mode === 'static') setFrameKey((k) => k + 1)
        setTimeout(() => post({ ck: 'select', loc }), 250) // re-measure after hot reload
      } catch (e) {
        handle(e, () => run(op, label))
      } finally {
        setBusy(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [info, loc, review, client, loadInfo, refreshHistory, post, report.preview.mode],
  )

  const handle = (e: unknown, retry: () => void) => {
    if (e instanceof EngineRequestError && e.code === 'conflict' && info) {
      setConflict({
        file: info.file,
        message: e.message,
        retry: async () => {
          setConflict(null)
          if (locRef.current) await loadInfo(locRef.current)
          retry()
        },
      })
    } else if (e instanceof EngineRequestError && e.code === 'offline') {
      setOnline(false)
      toast(e.message, 'error')
    } else toast((e as Error).message, 'error')
  }

  const applyPending = async () => {
    setBusy(true)
    const queue = [...pending]
    for (const p of queue) {
      try {
        const fresh = await client.element(p.loc) // hashes change after each write; always use the current one
        await client.edit({ loc: p.loc, hash: fresh.hash, op: p.op })
        setPending((list) => list.filter((x) => x.id !== p.id))
      } catch (e) {
        toast(`${p.label}: ${(e as Error).message}`, 'error')
        break
      }
    }
    setBusy(false)
    refreshHistory()
    if (loc) loadInfo(loc)
    if (report.preview.mode === 'static') setFrameKey((k) => k + 1)
  }

  const undo = async (revision?: number) => {
    try {
      await client.undo(revision)
      refreshHistory()
      if (loc) loadInfo(loc)
      if (report.preview.mode === 'static') setFrameKey((k) => k + 1)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const px = WIDTHS[width]
  return (
    <div className="srced">
      <header className="srced-top">
        <button className="btn btn-ghost" onClick={onExit} title="Back to the project report">
          <ArrowLeft size={14} />
        </button>
        <div className="srced-title">
          <strong>{report.name}</strong>
          <span className="muted">{report.frameworkLabel}</span>
          {!online && (
            <span className="src-offline" role="status">
              Engine disconnected
            </span>
          )}
        </div>
        <Segmented
          aria-label="Pointer mode"
          value={editMode ? 'edit' : 'use'}
          onChange={(v) => setEditMode(v === 'edit')}
          options={[
            { value: 'edit', label: <MousePointer2 size={13} />, title: 'Select elements to edit' },
            { value: 'use', label: 'Use', title: 'Click through: use the site normally' },
          ]}
        />
        <Segmented
          aria-label="Preview width"
          value={width}
          onChange={setWidth}
          options={[
            { value: 'desktop', label: <Monitor size={13} />, title: 'Desktop' },
            { value: 'tablet', label: <Tablet size={13} />, title: 'Tablet (820 px)' },
            { value: 'mobile', label: <Smartphone size={13} />, title: 'Mobile (390 px)' },
          ]}
        />
        <button className="icon-btn" onClick={() => setFrameKey((k) => k + 1)} aria-label="Reload preview" title="Reload preview">
          <RefreshCw size={14} />
        </button>
        <Segmented
          aria-label="How changes are written"
          value={review ? 'review' : 'live'}
          onChange={(v) => setReview(v === 'review')}
          options={[
            { value: 'live', label: 'Live apply', title: 'Write each change to the files right away' },
            { value: 'review', label: 'Review changes', title: 'Collect changes and approve them first' },
          ]}
        />
      </header>

      <div className="srced-body">
        <div className="srced-stage">
          <iframe
            key={frameKey}
            ref={frame}
            className="srced-frame"
            src={previewUrl}
            title={`${report.name} preview`}
            style={px ? { width: px } : undefined}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
          />
          {/* No onLoad posting: the bridge announces 'ready' once it listens, and that handler sends mode and selection. */}
        </div>

        <aside className="srced-side" aria-label="Element inspector">
          {conflict && (
            <div className="src-conflict" role="alert">
              <p>
                <TriangleAlert size={14} /> <strong>{conflict.file}</strong> was changed outside Craken. Nothing was overwritten.
              </p>
              <div>
                <button className="btn" onClick={() => {
                    setConflict(null)
                    if (locRef.current) loadInfo(locRef.current)
                  }}>
                  Keep their version
                </button>
                <button className="btn btn-primary" onClick={conflict.retry}>
                  Apply mine on top
                </button>
              </div>
            </div>
          )}
          {!loc && <p className="empty">{editMode ? 'Click any element in the preview to edit it.' : 'Switch to select mode to pick an element.'}</p>}
          {loc && infoError && <p className="src-error pad">{infoError}</p>}
          {info && <Inspector info={info} computed={computed} instances={instances} busy={busy} run={run} />}

          {review && (
            <Section title={`Pending changes (${pending.length})`} id="src-pending">
              {pending.length === 0 ? (
                <p className="hint">Changes you make are collected here. Nothing is written until you apply them.</p>
              ) : (
                <>
                  <ul className="src-pending">
                    {pending.map((p) => (
                      <li key={p.id}>
                        <div className="src-pending-head">
                          <span>{p.label}</span>
                          <button className="icon-btn" aria-label={`Discard ${p.label}`} onClick={() => setPending((l) => l.filter((x) => x.id !== p.id))}>
                            <X size={12} />
                          </button>
                        </div>
                        <Diff text={p.diff} />
                      </li>
                    ))}
                  </ul>
                  <button className="btn btn-primary src-apply" onClick={applyPending} disabled={busy}>
                    <Check size={14} /> Apply {pending.length} change{pending.length === 1 ? '' : 's'} to files
                  </button>
                </>
              )}
            </Section>
          )}

          <Section title="Activity" id="src-history" defaultOpen={false} actions={<History size={13} />}>
            {history.length === 0 ? (
              <p className="hint">Every change Craken writes is listed here and can be undone, as long as the file hasn't changed since.</p>
            ) : (
              <ul className="src-history">
                {history.slice(0, 30).map((h) => (
                  <li key={h.revision} className={h.undone ? 'undone' : ''}>
                    <span>
                      {h.summary}
                      <span className="muted"> · {h.file}</span>
                    </span>
                    {!h.undone && (
                      <button className="icon-btn" aria-label={`Undo ${h.summary}`} title="Undo" onClick={() => undo(h.revision)}>
                        <Undo2 size={12} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </aside>
      </div>
    </div>
  )
}

const sameTarget = (a: EditOp, b: EditOp) => a.kind === b.kind && (a.kind === 'text' || (b.kind === 'style' && a.prop === b.prop))
const num = (v: string | undefined) => (v ? parseFloat(v) : NaN)

function Inspector({ info, computed, instances, busy, run }: { info: ElementInfo; computed: Record<string, string>; instances: number; busy: boolean; run: (op: EditOp, label: string) => void }) {
  const set = (prop: string, value: string | null) => run({ kind: 'style', prop, value }, `${prop}: ${value ?? 'removed'}`)
  const shared = info.componentUses > 1 || instances > 1
  const writesTo = { tailwind: 'Tailwind classes', 'inline-style': 'an inline style', 'html-style': 'the style attribute' }[info.strategy]
  const [text, setText] = useState(info.text.kind === 'static' ? info.text.value : '')
  useEffect(() => setText(info.text.kind === 'static' ? info.text.value : ''), [info.loc, info.text])

  return (
    <div className={busy ? 'src-insp busy' : 'src-insp'}>
      <div className="src-where">
        <FileCode2 size={14} />
        <div>
          <strong>&lt;{info.tag}&gt;</strong>
          {info.component && <span className="muted"> in {info.component}</span>}
          <code>
            {info.file}:{info.line}
          </code>
        </div>
      </div>
      {shared && (
        <p className="src-shared">
          <Users size={13} />
          {info.componentUses > 1
            ? `${info.component} is used in ${info.componentUses} places. Changes here apply to all of them.`
            : `This element is rendered ${instances} times (a list). Changes apply to every copy.`}
        </p>
      )}
      {info.editable.reason && <p className="hint pad">{info.editable.reason}</p>}

      <Section title="Text" id="src-text">
        {info.editable.text ? (
          <textarea
            className="input src-text"
            value={text}
            rows={Math.min(6, Math.max(2, Math.ceil(text.length / 34)))}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => info.text.kind === 'static' && text !== info.text.value && run({ kind: 'text', value: text }, `Text of <${info.tag}>`)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.target as HTMLTextAreaElement).blur()
            }}
            aria-label="Text"
          />
        ) : (
          <p className="hint">
            {info.text.kind === 'dynamic'
              ? `This text comes from code: ${info.text.source}`
              : info.text.kind === 'mixed'
                ? 'This element mixes text with other elements. Select a single piece of text to edit it.'
                : 'This element has no text.'}
          </p>
        )}
      </Section>

      {info.editable.style && (
        <>
          <Section title="Typography" id="src-type">
            <Row cols={2}>
              <NumberField label="Size" value={num(computed['font-size']) || null} unit="px" min={1} onCommit={(v) => set('font-size', `${v}px`)} />
              <Select
                aria-label="Weight"
                value={String(Math.round((num(computed['font-weight']) || 400) / 100) * 100)}
                onChange={(v) => set('font-weight', v)}
                options={['100', '200', '300', '400', '500', '600', '700', '800', '900'].map((w) => ({ value: w, label: WEIGHT[w] }))}
              />
            </Row>
            <Row cols={2}>
              <NumberField label="Line" value={num(computed['line-height']) || null} unit="px" min={0} onCommit={(v) => set('line-height', `${v}px`)} />
              <NumberField label="Spacing" value={num(computed['letter-spacing']) || 0} unit="px" step={0.1} onCommit={(v) => set('letter-spacing', `${v}px`)} />
            </Row>
            <Row>
              <Segmented
                aria-label="Alignment"
                value={(['left', 'center', 'right', 'justify'].includes(computed['text-align']) ? computed['text-align'] : 'left') as 'left'}
                onChange={(v) => set('text-align', v)}
                options={[
                  { value: 'left', label: 'Left' },
                  { value: 'center', label: 'Center' },
                  { value: 'right', label: 'Right' },
                  { value: 'justify', label: 'Justify' },
                ]}
              />
            </Row>
            <Row label="Colour">
              <ColorField value={computed.color || '#000000'} onCommit={(v) => set('color', v)} />
            </Row>
          </Section>
          <Section title="Box" id="src-box">
            <Row label="Fill">
              <ColorField value={computed['background-color'] || 'transparent'} allowNone onCommit={(v) => set('background-color', v === 'transparent' || !v ? null : v)} />
            </Row>
            <Row cols={2}>
              <NumberField label="Padding" value={num(computed['padding-top']) || 0} unit="px" min={0} onCommit={(v) => set('padding', `${v}px`)} />
              <NumberField label="Radius" value={num(computed['border-radius']) || 0} unit="px" min={0} onCommit={(v) => set('border-radius', `${v}px`)} />
            </Row>
            <Row>
              <NumberField label="Opacity" value={num(computed.opacity) * 100} unit="%" min={0} max={100} onCommit={(v) => set('opacity', String(v / 100))} />
            </Row>
          </Section>
          <p className="hint pad">
            Style changes are written as {writesTo} in {info.file}. Values shown are what the browser renders now.
          </p>
        </>
      )}
    </div>
  )
}

const WEIGHT: Record<string, string> = { '100': 'Thin', '200': 'Extra light', '300': 'Light', '400': 'Regular', '500': 'Medium', '600': 'Semibold', '700': 'Bold', '800': 'Extra bold', '900': 'Black' }

function Diff({ text }: { text: string }) {
  if (!text) return <p className="hint">No change to the file.</p>
  return (
    <pre className="src-diff">
      {text
        .split('\n')
        .slice(2)
        .map((l, i) => (
          <span key={i} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : ''}>
            {l}
            {'\n'}
          </span>
        ))}
    </pre>
  )
}
