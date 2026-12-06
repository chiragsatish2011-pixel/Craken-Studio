import {
  Box,
  Circle,
  Clapperboard,
  Frame,
  Hand,
  Image as ImageIcon,
  Monitor,
  MousePointer2,
  MousePointerClick,
  Play,
  Redo2,
  Smartphone,
  Square,
  Tablet,
  Type,
  Undo2,
  Wand2,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { importFiles, pickFiles } from '../lib/assets'
import { applyOverrides, autoArrangePage } from '../model/responsive'
import type { Breakpoint } from '../model/types'
import { openPreview } from '../export/preview'
import { addNode } from '../store/ops'
import { useProject } from '../store/project'
import { useUI, type Tool } from '../store/ui'
import { toast } from './toast'
import { Logo } from '../home/Logo'

const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: 'move', label: 'Move', key: 'V', icon: <MousePointer2 size={15} /> },
  { id: 'hand', label: 'Hand', key: 'H', icon: <Hand size={15} /> },
  { id: 'frame', label: 'Frame', key: 'F', icon: <Frame size={15} /> },
  { id: 'text', label: 'Text', key: 'T', icon: <Type size={15} /> },
  { id: 'rect', label: 'Rectangle', key: 'R', icon: <Square size={15} /> },
  { id: 'ellipse', label: 'Ellipse', key: 'O', icon: <Circle size={15} /> },
  { id: 'button', label: 'Button', key: 'B', icon: <MousePointerClick size={15} /> },
  { id: 'scene3d', label: '3D object', key: '3', icon: <Box size={15} /> },
]

export function Topbar({ onHome }: { onHome: () => void }) {
  const doc = useProject((s) => s.doc)!
  const canUndo = useProject((s) => s.past.length > 0)
  const canRedo = useProject((s) => s.future.length > 0)
  const saveState = useProject((s) => s.saveState)
  const { tool, breakpoint, zoom, timelineOpen, pageId, set } = useUI()

  const rename = (name: string) => {
    const n = name.trim()
    if (n && n !== doc.name) useProject.getState().commit('Rename project', (d) => void (d.name = n))
  }

  const insertImage = async () => {
    const files = await pickFiles('image/*')
    if (!files.length) return
    const { assets, errors } = await importFiles(files)
    errors.forEach((e) => toast(e, 'error'))
    if (assets[0]) addNode('image', { props: { src: `asset:${assets[0].id}`, alt: '' }, name: assets[0].name })
  }

  const autoArrange = () => {
    if (breakpoint === 'desktop') return
    const page = doc.pages.find((p) => p.id === pageId)
    if (!page) return
    useProject.getState().commit(`Auto-arrange ${breakpoint}`, (d) => applyOverrides(d, breakpoint, autoArrangePage(d, page.rootId, breakpoint)))
    toast(`Arranged for ${breakpoint}. Fine-tune anything by dragging.`, 'ok')
  }

  return (
    <header className="top">
      <div className="top-left">
        <button className="icon-btn top-home" onClick={onHome} title="All projects" aria-label="All projects">
          <Logo size={18} />
        </button>
        <input
          className="top-name"
          defaultValue={doc.name}
          key={doc.name}
          aria-label="Project name"
          onBlur={(e) => rename(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
        />
        <span className={`top-save s-${saveState}`} title={saveState === 'error' ? 'Saving failed — export a backup' : 'Saved on this device'}>
          {saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : saveState === 'unsaved' ? 'Editing' : 'Not saved'}
        </span>
      </div>

      <div className="top-tools" role="toolbar" aria-label="Tools">
        {TOOLS.map((t) => (
          <button key={t.id} className="icon-btn" aria-pressed={tool === t.id} title={`${t.label} (${t.key})`} aria-label={t.label} onClick={() => set({ tool: t.id })}>
            {t.icon}
          </button>
        ))}
        <button className="icon-btn" title="Image" aria-label="Insert image" onClick={insertImage}>
          <ImageIcon size={15} />
        </button>
        <span className="top-sep" />
        <button className="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={() => useProject.getState().undo()}>
          <Undo2 size={15} />
        </button>
        <button className="icon-btn" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={() => useProject.getState().redo()}>
          <Redo2 size={15} />
        </button>
      </div>

      <div className="top-right">
        <div className="seg top-bp" role="radiogroup" aria-label="Breakpoint">
          {(
            [
              ['desktop', <Monitor size={14} key="d" />, 'Desktop'],
              ['tablet', <Tablet size={14} key="t" />, 'Tablet'],
              ['mobile', <Smartphone size={14} key="m" />, 'Mobile'],
            ] as [Breakpoint, ReactNode, string][]
          ).map(([bp, icon, label]) => (
            <button key={bp} className="seg-btn" role="radio" aria-checked={breakpoint === bp} title={label} aria-label={label} onClick={() => set({ breakpoint: bp })}>
              {icon}
            </button>
          ))}
        </div>
        {breakpoint !== 'desktop' && (
          <button className="btn btn-ghost" onClick={autoArrange} title="Re-flow this page into a single column for this screen size">
            <Wand2 size={13} /> Auto-arrange
          </button>
        )}
        <button className="btn btn-ghost top-zoom" onClick={() => window.dispatchEvent(new Event('craken:fit'))} title="Zoom to fit (Shift+1)">
          {Math.round(zoom * 100)}%
        </button>
        <button className="icon-btn" aria-pressed={timelineOpen} title="Timeline (M)" aria-label="Timeline" onClick={() => set({ timelineOpen: !timelineOpen, playing: false, playhead: 0 })}>
          <Clapperboard size={15} />
        </button>
        <button
          className="btn"
          title="Preview the real site in a new tab (Ctrl+Enter)"
          onClick={() => {
            const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0]
            openPreview(doc, page).catch((e) => toast(String(e), 'error'))
          }}
        >
          <Play size={13} /> Preview
        </button>
        <button className="btn btn-primary" onClick={() => set({ dialog: 'publish' })}>
          Publish
        </button>
      </div>
    </header>
  )
}

