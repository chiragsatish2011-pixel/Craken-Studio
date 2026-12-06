import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useUI } from '../store/ui'
import { commandById } from './commands'

/* What a right-click offers depends on what is under the pointer: actions for the
   selection, or canvas-level actions on empty space. `null` draws a divider. */
const ON_SELECTION = ['motion.animate', null, 'edit.copy', 'edit.paste', 'edit.duplicate', null, 'arrange.forward', 'arrange.backward', 'arrange.group', 'arrange.ungroup', null, 'arrange.lock', 'arrange.hide', null, 'view.selection', null, 'edit.delete']
const ON_CANVAS = ['edit.paste', 'page.section', null, 'view.fit', 'view.100', 'ws.rulers', 'page.clear-guides', null, 'ws.minimal', 'site.preview']

export function ContextMenu() {
  const menu = useUI((s) => s.contextMenu)
  const hasSel = useUI((s) => s.selection.length > 0)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)

  // keep the menu inside the window
  useLayoutEffect(() => {
    if (!menu || !ref.current) return setPos(null)
    const r = ref.current.getBoundingClientRect()
    setPos({ x: Math.min(menu.x, innerWidth - r.width - 8), y: Math.min(menu.y, innerHeight - r.height - 8) })
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const close = () => useUI.getState().set({ contextMenu: null })
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', close)
    }
  }, [menu])

  if (!menu) return null
  const ids = hasSel ? ON_SELECTION : ON_CANVAS
  return (
    <div
      ref={ref}
      className="ctx"
      role="menu"
      style={{ left: pos?.x ?? menu.x, top: pos?.y ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {ids.map((id, i) => {
        if (!id) return <div key={i} className="ctx-sep" role="separator" />
        const c = commandById(id)
        if (!c) return null
        const ok = !c.when || c.when()
        return (
          <button
            key={id}
            role="menuitem"
            className="ctx-item"
            disabled={!ok}
            onClick={() => {
              useUI.getState().set({ contextMenu: null })
              c.run()
            }}
          >
            <span>{c.label}</span>
            {c.keys && <span className="ctx-keys">{c.keys}</span>}
          </button>
        )
      })}
    </div>
  )
}
