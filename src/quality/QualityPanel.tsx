import { AlertOctagon, AlertTriangle, ArrowUpRight, Check, Lightbulb, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useProject } from '../store/project'
import { useUI } from '../store/ui'
import { toast } from '../editor/toast'
import { applyFix, auditProject, CATEGORIES, type Category, type Issue, type Severity } from './audit'
import './quality.css'

const SEV_ICON: Record<Severity, typeof AlertOctagon> = { blocker: AlertOctagon, warning: AlertTriangle, tip: Lightbulb }
const SEV_LABEL: Record<Severity, string> = { blocker: 'Must fix', warning: 'Should fix', tip: 'Tip' }

/** Live audit of the whole site. Re-runs on every edit, so fixing something ticks it off at once. */
export function QualityPanel() {
  const doc = useProject((s) => s.doc)!
  const report = useMemo(() => auditProject(doc), [doc])
  const [filter, setFilter] = useState<Category | 'all'>('all')
  const shown = report.issues.filter((i) => filter === 'all' || i.category === filter)
  const fixable = report.issues.filter((i) => i.fix)

  const fixAll = () => {
    useProject.getState().commit(`Fix ${fixable.length} issue${fixable.length > 1 ? 's' : ''}`, (d) => fixable.forEach((i) => applyFix(d, i.fix!)))
    toast(`Fixed ${fixable.length}. Undo with Ctrl+Z.`, 'ok')
  }

  return (
    <div className="qa">
      <div className="qa-head">
        <ScoreRing value={report.score} size={52} />
        <div>
          <b>{report.counts.blocker ? `${report.counts.blocker} to fix before publishing` : report.issues.length ? 'Ready to publish' : 'Nothing to improve'}</b>
          <span>
            {report.counts.warning} worth fixing · {report.counts.tip} tip{report.counts.tip === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div className="qa-cats" role="tablist" aria-label="Check category">
        {CATEGORIES.map((c) => (
          <button key={c} role="tab" aria-selected={filter === c} className="qa-cat" onClick={() => setFilter(filter === c ? 'all' : c)}>
            <ScoreRing value={report.scores[c]} size={28} />
            <span>{c}</span>
          </button>
        ))}
      </div>

      {fixable.length > 1 && (
        <button className="btn qa-fixall" onClick={fixAll}>
          <Wand2 size={13} /> Fix {fixable.length} automatically
        </button>
      )}

      {shown.length === 0 ? (
        <div className="qa-empty">
          <Check size={18} />
          <b>All clear{filter !== 'all' ? ` in ${filter}` : ''}</b>
          <span>Text on photos and gradients, focus order and real loading speed need the published page: check those in Preview.</span>
        </div>
      ) : (
        <ul className="qa-list">
          {shown.map((i) => (
            <IssueRow key={i.id} issue={i} />
          ))}
        </ul>
      )}
      <p className="hint qa-foot">Checks run on this device against WCAG 2.2 AA and common search guidance. Nothing is uploaded.</p>
    </div>
  )
}

function IssueRow({ issue: i }: { issue: Issue }) {
  const Icon = SEV_ICON[i.severity]
  const canJump = !!(i.nodeId || i.pageId)
  const jump = () => {
    const ui = useUI.getState()
    if (i.pageId && i.pageId !== ui.pageId) ui.set({ pageId: i.pageId, selection: [] })
    if (i.nodeId) {
      ui.select([i.nodeId])
      requestAnimationFrame(() => document.querySelector(`[data-node="${i.nodeId}"]`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }))
    } else ui.set({ rightTab: 'page' })
  }
  return (
    <li className={`qa-issue is-${i.severity}`}>
      <span className="qa-sev" title={SEV_LABEL[i.severity]}>
        <Icon size={13} />
      </span>
      <div className="qa-text">
        <b>{i.title}</b>
        <p>{i.detail}</p>
        <div className="qa-actions">
          {i.fix && (
            <button className="btn btn-primary sm" onClick={() => useProject.getState().commit(i.fixLabel ?? 'Fix', (d) => applyFix(d, i.fix!))}>
              {i.fixLabel ?? 'Fix'}
            </button>
          )}
          {canJump && (
            <button className="btn sm" onClick={jump}>
              {i.nodeId ? 'Show me' : 'Page settings'} <ArrowUpRight size={12} />
            </button>
          )}
          <span className="qa-cat-tag">{i.category}</span>
        </div>
      </div>
    </li>
  )
}

export function ScoreRing({ value, size }: { value: number; size: number }) {
  const r = 16
  const c = 2 * Math.PI * r
  const tone = value >= 90 ? 'good' : value >= 60 ? 'fair' : 'poor'
  return (
    <svg className={`qa-ring is-${tone}`} width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={`${value} out of 100`}>
      <circle cx="20" cy="20" r={r} />
      <circle cx="20" cy="20" r={r} className="qa-ring-on" style={{ strokeDasharray: c, strokeDashoffset: c * (1 - value / 100) }} />
      {size >= 40 && (
        <text x="20" y="20" dominantBaseline="central" textAnchor="middle">
          {value}
        </text>
      )}
    </svg>
  )
}

/** Count for the tab badge, without re-rendering the whole panel. */
export function useBlockerCount() {
  const doc = useProject((s) => s.doc)
  return useMemo(() => (doc ? auditProject(doc).counts.blocker : 0), [doc])
}

/** One line in the Publish dialog: what the audit found, and a way to it. Advisory: the site is yours to ship. */
export function PublishCheck({ onOpen }: { onOpen: () => void }) {
  const doc = useProject((s) => s.doc)!
  const { counts, score } = useMemo(() => auditProject(doc), [doc])
  const open = () => {
    onOpen()
    useUI.getState().set({ leftTab: 'check' })
  }
  const clear = !counts.blocker && !counts.warning
  return (
    <div className={`qa-pub${counts.blocker ? ' is-blocker' : clear ? ' is-clear' : ''}`} role="status">
      <ScoreRing value={score} size={28} />
      <span>
        {counts.blocker
          ? `${counts.blocker} issue${counts.blocker > 1 ? 's' : ''} will hurt visitors: missing descriptions, unreadable text or broken links.`
          : counts.warning
            ? `${counts.warning} thing${counts.warning > 1 ? 's' : ''} worth fixing first. Nothing blocks publishing.`
            : 'Accessibility, search and links checked. Looks good.'}
      </span>
      {!clear && (
        <button className="btn sm" onClick={open}>
          Review
        </button>
      )}
    </div>
  )
}
