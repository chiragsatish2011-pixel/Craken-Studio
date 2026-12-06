import { X } from 'lucide-react'
import { useEffect } from 'react'
import { useProject, flushSave } from '../store/project'
import { useUI } from '../store/ui'
import { Canvas } from './canvas/Canvas'
import { PublishDialog } from './dialogs/PublishDialog'
import { Inspector } from './inspector/Inspector'
import { LeftPanel } from './panels/LeftPanel'
import { SHORTCUTS, useShortcuts } from './shortcuts'
import { Timeline } from './timeline/Timeline'
import { Topbar } from './Topbar'
import './editor.css'

export function Editor({ onHome }: { onHome: () => void }) {
  const doc = useProject((s) => s.doc)
  const pageId = useUI((s) => s.pageId)
  const timelineOpen = useUI((s) => s.timelineOpen)
  const dialog = useUI((s) => s.dialog)
  useShortcuts()

  useEffect(() => {
    if (doc && (!pageId || !doc.pages.some((p) => p.id === pageId))) useUI.getState().set({ pageId: doc.pages[0].id, selection: [] })
  }, [doc, pageId])

  // never lose work: save when the tab is hidden or closed
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flushSave()
    const onUnload = (e: BeforeUnloadEvent) => {
      if (useProject.getState().saveState !== 'saved') {
        flushSave()
        e.preventDefault()
      }
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [])

  if (!doc || !pageId) return null
  return (
    <>
    <div className="center-msg ed-small">
      <p>Craken Studio's editor needs a screen at least 900px wide. Your project is saved; open it on a laptop or desktop to keep designing.</p>
      <button className="btn" onClick={onHome}>
        Back to projects
      </button>
    </div>
    <div className={`ed${timelineOpen ? ' has-tl' : ''}`}>
      <Topbar onHome={onHome} />
      <LeftPanel />
      <main className="ed-stage">
        <Canvas />
      </main>
      <Inspector />
      {timelineOpen && <Timeline />}
      {dialog === 'publish' && <PublishDialog />}
      {dialog === 'shortcuts' && <ShortcutsDialog />}
    </div>
    </>
  )
}

function ShortcutsDialog() {
  const close = () => useUI.getState().set({ dialog: null })
  return (
    <div className="dlg-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dlg dlg-sm" role="dialog" aria-modal="true" aria-labelledby="sc-title">
        <header className="dlg-head">
          <h2 id="sc-title">Keyboard shortcuts</h2>
          <button className="icon-btn" onClick={close} aria-label="Close" autoFocus>
            <X size={16} />
          </button>
        </header>
        <dl className="sc-list">
          {SHORTCUTS.map(([k, v]) => (
            <div key={k}>
              <dt>
                <span className="kbd">{k}</span>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}
