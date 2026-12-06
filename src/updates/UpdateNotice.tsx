import { RotateCw, Sparkles, X } from 'lucide-react'
import { useEffect } from 'react'
import { toast } from '../editor/toast'
import { flushSave } from '../store/project'
import { CURRENT, installNow, snooze, startUpdates, useUpdates } from './store'
import { UpdatesDialog } from './UpdatesDialog'
import './updates.css'

let announced = false

/**
 * Starts the Update Manager and shows the small, dismissible "update ready"
 * card. It never reloads by itself: the person chooses when, and the reload
 * is refused while a save, source write or publish is in flight.
 */
export function UpdateNotice() {
  const { snapshot, settings, snoozedBuild, launch, dialogOpen, blocked, set } = useUpdates()

  useEffect(() => {
    startUpdates({ beforeReload: flushSave })
    if (announced) return // StrictMode runs effects twice in development
    announced = true
    if (launch.kind === 'updated') toast(`Craken updated to ${CURRENT.version} (build ${CURRENT.build.slice(0, 7)}).`, 'ok')
    if (launch.kind === 'missed') toast('The reload did not pick up the new version yet. Craken will offer it again shortly.', 'info')
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const { state, release, decision } = snapshot
  const show = settings.notify && state === 'staged' && release && decision?.offer && snoozedBuild !== release.build && !dialogOpen

  return (
    <>
      {show && (
        <aside className="upd-toast" role="status" aria-live="polite" aria-label="Update ready">
          <Sparkles size={15} className="upd-toast-icon" aria-hidden="true" />
          <div className="upd-toast-text">
            <strong>{release.security ? 'Security update ready' : 'A new version of Craken is ready'}</strong>
            <span>
              {decision.reason === 'newer-version' ? `Version ${release.version}. ` : ''}Reload when you're ready; your work is saved first.
            </span>
            {blocked.length > 0 && <span className="upd-toast-blocked">Waiting for: {blocked.join(', ')}</span>}
            <span className="upd-toast-actions">
              <button className="btn btn-primary" onClick={() => installNow(flushSave)}>
                <RotateCw size={13} /> Reload
              </button>
              <button className="btn btn-ghost" onClick={() => set({ dialogOpen: true })}>
                What's new
              </button>
            </span>
          </div>
          <button className="icon-btn" aria-label="Remind me later" title="Remind me later" onClick={snooze}>
            <X size={14} />
          </button>
        </aside>
      )}
      {dialogOpen && <UpdatesDialog />}
    </>
  )
}
