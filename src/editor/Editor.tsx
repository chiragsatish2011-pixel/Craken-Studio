import { PanelLeftOpen, PanelRightOpen, X } from 'lucide-react'
import { useEffect, type CSSProperties } from 'react'
import { PANEL_MAX, PANEL_MIN, useWorkspace } from '../lib/workspace'
import { CommandPalette } from './CommandPalette'
import { ContextMenu } from './ContextMenu'
import { useProject, flushSave } from '../store/project'
import { useUI } from '../store/ui'
import { Canvas } from './canvas/Canvas'
import { ToolDock } from './ToolDock'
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
  const ws = useWorkspace()
  const showLeft = ws.leftOpen && !ws.minimal
  const showRight = ws.rightOpen && !ws.minimal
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
    <div
      className={`ed${timelineOpen ? ' has-tl' : ''}`}
      style={{ '--panel-w': showLeft ? `${ws.panelW}px` : '0px', '--inspector-w': showRight ? `${ws.inspectorW}px` : '0px' } as CSSProperties}
    >
      <Topbar onHome={onHome} />
      {showLeft && <LeftPanel />}
      <main className="ed-stage">
        <Canvas />
        <ToolDock />
        {showLeft ? (
          <PanelResizer side="left" />
        ) : (
          <button className="panel-reveal panel-reveal-l" title="Show layers (Ctrl+Alt+1)" aria-label="Show layers panel" onClick={() => ws.patch({ leftOpen: true, minimal: false })}>
            <PanelLeftOpen size={15} />
          </button>
        )}
        {showRight ? (
          <PanelResizer side="right" />
        ) : (
          <button className="panel-reveal panel-reveal-r" title="Show inspector (Ctrl+Alt+2)" aria-label="Show inspector" onClick={() => ws.patch({ rightOpen: true, minimal: false })}>
            <PanelRightOpen size={15} />
          </button>
        )}
      </main>
      {showRight && <Inspector />}
      {timelineOpen && <Timeline />}
      {dialog === 'publish' && <PublishDialog />}
      {dialog === 'shortcuts' && <ShortcutsDialog />}
      {dialog === 'palette' && <CommandPalette />}
      <ContextMenu />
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

/** Drag a panel edge to resize it; double-click to restore the default width. Also keyboard-operable. */
function PanelResizer({ side }: { side: 'left' | 'right' }) {
  const key = side === 'left' ? 'panelW' : 'inspectorW'
  const width = useWorkspace((s) => s[key])
  const set = (w: number) => useWorkspace.getState().patch({ [key]: Math.round(Math.min(PANEL_MAX, Math.max(PANEL_MIN, w))) })
  const onDown = (e: React.PointerEvent) => {
    e.preventDefault()
    const x0 = e.clientX
    const w0 = width
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    document.body.style.cursor = 'col-resize'
    const move = (ev: PointerEvent) => set(w0 + (side === 'left' ? ev.clientX - x0 : x0 - ev.clientX))
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      document.body.style.cursor = ''
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  return (
    <div
      className={`panel-resizer panel-resizer-${side[0]}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={side === 'left' ? 'Resize layers panel' : 'Resize inspector'}
      aria-valuemin={PANEL_MIN}
      aria-valuemax={PANEL_MAX}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={onDown}
      onDoubleClick={() => set(side === 'left' ? 256 : 288)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        e.stopPropagation()
        const d = (e.key === 'ArrowRight' ? 16 : -16) * (side === 'left' ? 1 : -1)
        set(width + d)
      }}
    />
  )
}
