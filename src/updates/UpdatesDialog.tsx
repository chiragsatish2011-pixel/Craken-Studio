import { ArchiveRestore, Check, Loader2, RefreshCw, RotateCw, ShieldAlert, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import '../editor/controls/controls.css'
import { Toggle } from '../editor/controls/controls'
import '../editor/dialogs/dialogs.css'
import { toast } from '../editor/toast'
import { compatibility, describeCompatibility } from '../model/compat'
import { uid } from '../lib/id'
import { deleteBackup, listBackups, loadBackup, saveProject, type ProjectBackup } from '../store/idb'
import { flushSave } from '../store/project'
import type { Decision } from './policy'
import { CURRENT, checkNow, installNow, setUpdateSettings, snooze, useUpdates } from './store'
import type { ReleaseNotes, UpdateState } from './types'
import './updates.css'

const when = (t: number | string) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const short = (build: string) => (build.length > 12 ? build.slice(0, 7) : build)

const STATUS: Record<UpdateState, string> = {
  idle: 'Not checked yet',
  checking: 'Checking for updates…',
  'up-to-date': 'Craken is up to date',
  available: 'Update found',
  downloading: 'Downloading update…',
  verifying: 'Verifying update…',
  staged: 'Update ready',
  installing: 'Reloading…',
  failed: 'Update check failed',
}

/** Why a published release was not offered, in plain words. */
const SKIPPED: Partial<Record<Decision['reason'], string>> = {
  'same-build': 'You are running the latest published build.',
  'older-version': 'The published build is older than yours; Craken never offers downgrades.',
  'not-in-rollout': 'A newer build is rolling out gradually and will reach this browser soon.',
  withdrawn: 'The latest release was withdrawn by the maintainers.',
  'other-channel': 'The latest release is a pre-release on another channel.',
  'other-app': 'The feed belongs to a different Craken distribution, so it is ignored.',
  expired: 'The update feed is out of date, so it is not trusted.',
}

export function UpdatesDialog() {
  const { snapshot, settings, versions, blocked, set } = useUpdates()
  const [backups, setBackups] = useState<Omit<ProjectBackup, 'doc'>[] | null>(null)
  const [installing, setInstalling] = useState(false)
  const dialog = useRef<HTMLDivElement>(null)
  const close = () => set({ dialogOpen: false, blocked: [] })

  const refreshBackups = () => listBackups().then(setBackups).catch(() => setBackups([]))
  useEffect(() => {
    refreshBackups()
    dialog.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const { state, release, decision, failure, lastChecked } = snapshot
  const offered = decision?.offer && release
  const busy = state === 'checking' || state === 'downloading' || state === 'verifying' || state === 'installing'

  const reload = async () => {
    setInstalling(true)
    try {
      await installNow(flushSave)
    } finally {
      setInstalling(false)
    }
  }

  const restore = async (key: string) => {
    const b = await loadBackup(key)
    if (!b) return toast('That backup no longer exists.', 'error')
    const compat = compatibility(b.doc)
    if (compat.status === 'newer') return toast(describeCompatibility(compat), 'error')
    // Restored as a copy, so the current project is never overwritten.
    const copy = { ...b.doc, id: uid(), name: `${b.name} (backup ${new Date(b.takenAt).toLocaleDateString()})`, updatedAt: Date.now() }
    await saveProject(copy)
    toast(`Restored as “${copy.name}”. It is upgraded when you open it.`, 'ok')
  }

  return (
    <div className="dlg-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dlg upd" role="dialog" aria-modal="true" aria-labelledby="upd-title" ref={dialog} tabIndex={-1}>
        <header className="dlg-head">
          <h2 id="upd-title">Updates</h2>
          <button className="icon-btn" onClick={close} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="dlg-body">
          <section className="upd-installed" aria-label="Installed version">
            <div>
              <span className="upd-label">Installed</span>
              <strong>Craken {CURRENT.version}</strong>
              <span className="upd-meta">
                build {short(CURRENT.build)} · {CURRENT.channel} · built {when(CURRENT.builtAt)}
              </span>
            </div>
            <button className="btn" onClick={() => checkNow()} disabled={busy}>
              {state === 'checking' ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Check for updates
            </button>
          </section>

          <p className={`upd-status upd-${state}`} role="status" aria-live="polite">
            {state === 'up-to-date' && <Check size={14} />}
            {STATUS[state]}
            {lastChecked && state !== 'checking' && <span className="upd-meta"> · checked {when(lastChecked)}</span>}
          </p>
          {state === 'up-to-date' && decision && !decision.offer && SKIPPED[decision.reason] && <p className="upd-note">{SKIPPED[decision.reason]}</p>}
          {state === 'failed' && failure && (
            <p className="upd-error" role="alert">
              {failure.kind === 'check' ? 'Craken could not reach the update feed. It will try again later; your work is not affected.' : `The ${failure.kind} step failed.`}{' '}
              <span className="upd-meta">{failure.message}</span>
            </p>
          )}

          {offered && (
            <section className="upd-release" aria-label="Available update">
              <div className="upd-release-head">
                <strong>
                  {decision.reason === 'new-build' ? `A new build of Craken ${release.version}` : `Craken ${release.version}`} is available
                </strong>
                {release.security && (
                  <span className="upd-badge">
                    <ShieldAlert size={12} /> Security fix
                  </span>
                )}
              </div>
              <span className="upd-meta">
                build {short(release.build)} · published {when(release.builtAt)}
              </span>
              <Notes notes={release.notes} />
              <p className="upd-note">Reloading loads the new version. Your open project is saved first; nothing in your projects changes.</p>
              {blocked.length > 0 && (
                <div className="upd-blocked" role="alert">
                  <strong>Not reloading yet:</strong>
                  <ul>
                    {blocked.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="dlg-actions-row">
                <button className="btn btn-primary" onClick={reload} disabled={state !== 'staged' || installing}>
                  {installing ? <Loader2 size={14} className="spin" /> : <RotateCw size={14} />} Reload now
                </button>
                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    snooze()
                    close()
                  }}
                >
                  Remind me later
                </button>
              </div>
            </section>
          )}

          <section className="upd-section" aria-labelledby="upd-prefs">
            <h3 id="upd-prefs">Preferences</h3>
            <Toggle label="Check for updates automatically" checked={settings.autoCheck} onChange={(v) => setUpdateSettings({ autoCheck: v })} />
            <Toggle label="Show a notice when an update is ready" checked={settings.notify} onChange={(v) => setUpdateSettings({ notify: v })} />
            <p className="upd-note">
              Channel: <strong>Stable</strong>. The hosted editor has one channel; Beta and Nightly channels arrive with the desktop app. Updates never install while you are working: you choose when to reload.
            </p>
          </section>

          <details className="upd-section adv">
            <summary>Version history on this browser ({versions.length})</summary>
            <ul className="upd-list">
              {[...versions].reverse().map((v) => (
                <li key={v.build + v.firstRunAt}>
                  <span>
                    Craken {v.version} <span className="upd-meta">build {short(v.build)}</span>
                  </span>
                  <span className="upd-meta">first opened {when(v.firstRunAt)}</span>
                </li>
              ))}
            </ul>
          </details>

          <details className="upd-section adv">
            <summary>Project backups ({backups?.length ?? '…'})</summary>
            <p className="upd-note">Craken keeps a copy of a project before upgrading its format. Restoring makes a new project; it never overwrites one.</p>
            {backups && backups.length === 0 && <p className="upd-meta">No backups yet. One is made the first time an older project is upgraded.</p>}
            <ul className="upd-list">
              {backups?.map((b) => (
                <li key={b.key}>
                  <span>
                    {b.name} <span className="upd-meta">format {b.version ?? '?'} · {when(b.takenAt)}</span>
                  </span>
                  <span className="upd-row-actions">
                    <button className="btn btn-ghost" onClick={() => restore(b.key)}>
                      <ArchiveRestore size={13} /> Restore as copy
                    </button>
                    <button
                      className="icon-btn"
                      aria-label={`Delete backup of ${b.name}`}
                      onClick={async () => {
                        await deleteBackup(b.key)
                        refreshBackups()
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </details>

          <details className="upd-section adv">
            <summary>Update activity</summary>
            {snapshot.history.length === 0 ? (
              <p className="upd-meta">Nothing yet this session.</p>
            ) : (
              <ol className="upd-log">
                {snapshot.history.map((h, i) => (
                  <li key={i}>
                    <span className="upd-meta">{new Date(h.at).toLocaleTimeString()}</span> {h.from} → {h.to}
                    {h.detail && <span className="upd-meta"> · {h.detail}</span>}
                  </li>
                ))}
              </ol>
            )}
          </details>
        </div>
      </div>
    </div>
  )
}

const SECTION_TITLES: [keyof ReleaseNotes, string][] = [
  ['features', 'New'],
  ['improvements', 'Improved'],
  ['fixes', 'Fixed'],
  ['security', 'Security'],
  ['knownIssues', 'Known issues'],
]

function Notes({ notes }: { notes: ReleaseNotes }) {
  const sections = SECTION_TITLES.filter(([k]) => notes[k].length)
  if (!sections.length) return <p className="upd-meta">No release notes were published for this build.</p>
  return (
    <div className="upd-notes">
      {sections.map(([k, title]) => (
        <div key={k}>
          <h4>{title}</h4>
          <ul>
            {notes[k].map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
