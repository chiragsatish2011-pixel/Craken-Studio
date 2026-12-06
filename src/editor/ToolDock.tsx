import { Box, Circle, Frame, Hand, Image as ImageIcon, MousePointer2, MousePointerClick, Square, Type } from 'lucide-react'
import type { ReactNode } from 'react'
import { importFiles, pickFiles } from '../lib/assets'
import { addNode } from '../store/ops'
import { useUI, type Tool } from '../store/ui'
import { toast } from './toast'

type Item = { id: Tool; label: string; key: string; icon: ReactNode }

/* Grouped the way people think about them: navigate, then lay out, then draw, then rich media. */
const GROUPS: Item[][] = [
  [
    { id: 'move', label: 'Move', key: 'V', icon: <MousePointer2 size={16} /> },
    { id: 'hand', label: 'Hand', key: 'H', icon: <Hand size={16} /> },
  ],
  [
    { id: 'frame', label: 'Frame', key: 'F', icon: <Frame size={16} /> },
    { id: 'text', label: 'Text', key: 'T', icon: <Type size={16} /> },
    { id: 'button', label: 'Button', key: 'B', icon: <MousePointerClick size={16} /> },
  ],
  [
    { id: 'rect', label: 'Rectangle', key: 'R', icon: <Square size={16} /> },
    { id: 'ellipse', label: 'Ellipse', key: 'O', icon: <Circle size={16} /> },
  ],
  [{ id: 'scene3d', label: '3D object', key: '3', icon: <Box size={16} /> }],
]

/** Figma UI3-style floating tool dock, pinned to the bottom of the canvas. */
export function ToolDock() {
  const tool = useUI((s) => s.tool)
  const set = useUI((s) => s.set)

  const insertImage = async () => {
    const files = await pickFiles('image/*')
    if (!files.length) return
    const { assets, errors } = await importFiles(files)
    errors.forEach((e) => toast(e, 'error'))
    if (assets[0]) addNode('image', { props: { src: `asset:${assets[0].id}`, alt: '' }, name: assets[0].name })
  }

  return (
    <div className="dock" role="toolbar" aria-label="Tools">
      {GROUPS.map((g, i) => (
        <div className="dock-group" key={i}>
          {g.map((t) => (
            <button
              key={t.id}
              className="dock-btn"
              aria-pressed={tool === t.id}
              aria-label={t.label}
              data-tip={`${t.label}  ${t.key}`}
              onClick={() => set({ tool: t.id })}
            >
              {t.icon}
            </button>
          ))}
          {i === 3 && (
            <button className="dock-btn" aria-label="Image" data-tip="Image" onClick={insertImage}>
              <ImageIcon size={16} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
