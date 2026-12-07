import { useEffect } from 'react'
import { isRoot } from '../model/tree'
import { resolveStyle } from '../model/factory'
import { openPreview } from '../export/preview'
import { copySelection, deleteSelection, duplicateSelection, groupSelection, paste, reorder, setStyle, ungroup } from '../store/ops'
import { flushSave, useProject } from '../store/project'
import { useUI, type Tool } from '../store/ui'
import { isTyping } from './canvas/Canvas'
import { toast } from './toast'
import { runCommand } from './commands'
import { createComponents, detachSelection } from '../store/componentOps'

const TOOL_KEYS: Record<string, Tool> = { v: 'move', h: 'hand', f: 'frame', t: 'text', r: 'rect', o: 'ellipse', b: 'button', '3': 'scene3d' }

export const SHORTCUTS: [string, string][] = [
  ['V / H', 'Move / hand tool'],
  ['F T R O B 3', 'Frame, text, rectangle, ellipse, button, 3D'],
  ['Space + drag', 'Pan the canvas'],
  ['Ctrl/Cmd + scroll', 'Zoom'],
  ['Shift + 1', 'Zoom to fit'],
  ['Shift + 2', 'Zoom to selection'],
  ['Drag on empty canvas', 'Select by box (Shift adds)'],
  ['Alt + hover', 'Measure distance from the selection'],
  ['Shift + R', 'Show / hide rulers; drag from a ruler to add a guide'],
  ['Ctrl/Cmd + click', 'Select deep inside groups'],
  ['Double-click text', 'Edit text'],
  ['Arrows (+Shift)', 'Nudge 1px (10px)'],
  ['Ctrl/Cmd + D', 'Duplicate'],
  ['Ctrl/Cmd + C / V', 'Copy / paste'],
  ['Ctrl/Cmd + G', 'Group (Shift to ungroup)'],
  ['[ / ]', 'Send backward / bring forward'],
  ['Delete', 'Delete selection'],
  ['Esc', 'Select parent / deselect'],
  ['Ctrl/Cmd + Z', 'Undo (Shift to redo)'],
  ['M', 'Toggle timeline'],
  ['K', 'Play / pause timeline'],
  ['Ctrl/Cmd + Enter', 'Preview the site'],
  ['Ctrl/Cmd + S', 'Save now'],
  ['Ctrl/Cmd + K', 'Command palette: search every action'],
  ['Right-click', 'Actions for the selection'],
  ['Ctrl/Cmd + \\', 'Minimize UI'],
  ['Ctrl/Cmd + Alt + 1 / 2', 'Toggle layers / inspector'],
  ['?', 'Show shortcuts'],
]

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || useUI.getState().editingText) return
      const ui = useUI.getState()
      const proj = useProject.getState()
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()

      // Figma's component shortcuts; checked by key position because Alt changes e.key on some layouts
      if (mod && e.altKey && (e.code === 'KeyK' || e.code === 'KeyB')) {
        e.preventDefault()
        if (e.code === 'KeyK') createComponents()
        else detachSelection()
        return
      }
      if (mod && (k === 'k' || k === '/')) {
        e.preventDefault()
        ui.set({ dialog: ui.dialog === 'palette' ? null : 'palette', contextMenu: null })
        return
      }
      if (mod && e.key === '\\') {
        e.preventDefault()
        runCommand('ws.minimal')
        return
      }
      if (mod && e.altKey && (e.code === 'Digit1' || e.code === 'Digit2')) {
        e.preventDefault()
        runCommand(e.code === 'Digit1' ? 'ws.left' : 'ws.right')
        return
      }
      if (mod && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) proj.redo()
        else proj.undo()
        return
      }
      if (mod && k === 'y') {
        e.preventDefault()
        proj.redo()
        return
      }
      if (mod && k === 's') {
        e.preventDefault()
        flushSave().then(() => toast('Saved on this device', 'ok'))
        return
      }
      if (mod && k === 'd') {
        e.preventDefault()
        duplicateSelection()
        return
      }
      if (mod && k === 'c') {
        copySelection()
        return
      }
      if (mod && k === 'v') {
        e.preventDefault()
        paste()
        return
      }
      if (mod && k === 'g') {
        e.preventDefault()
        if (e.shiftKey) ui.selection.forEach(ungroup)
        else groupSelection()
        return
      }
      if (mod && k === 'a') {
        e.preventDefault()
        const doc = proj.doc!
        const first = ui.selection[0] ? doc.nodes[ui.selection[0]] : undefined
        const parent = first?.parent ? doc.nodes[first.parent] : null
        if (parent) ui.select(parent.children.filter((c) => !doc.nodes[c].locked))
        return
      }
      if (mod && e.key === 'Enter') {
        e.preventDefault()
        const doc = proj.doc!
        openPreview(doc, doc.pages.find((p) => p.id === ui.pageId) ?? doc.pages[0])
        return
      }
      if (mod && (e.key === '=' || e.key === '+' || e.key === '-')) {
        e.preventDefault()
        const z = Math.min(8, Math.max(0.05, ui.zoom * (e.key === '-' ? 1 / 1.25 : 1.25)))
        ui.set({ zoom: z })
        return
      }
      if (mod && e.key === '0') {
        e.preventDefault()
        ui.set({ zoom: 1 })
        return
      }
      if (mod) return

      if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) {
        window.dispatchEvent(new Event('craken:fit'))
        return
      }
      if (e.shiftKey && e.code === 'Digit2') {
        runCommand('view.selection')
        return
      }
      if (e.shiftKey && k === 'r') {
        runCommand('ws.rulers')
        return
      }
      if (e.key === '?') {
        ui.set({ dialog: ui.dialog === 'shortcuts' ? null : 'shortcuts' })
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteSelection()
        return
      }
      if (e.key === 'Escape') {
        if (ui.dialog) return ui.set({ dialog: null })
        if (ui.tool !== 'move') return ui.set({ tool: 'move' })
        const doc = proj.doc!
        const first = ui.selection[0] ? doc.nodes[ui.selection[0]] : undefined
        if (first?.parent && !isRoot(doc, first.parent)) ui.select([first.parent])
        else ui.select([])
        return
      }
      if (e.key === '[' || e.key === ']') {
        ui.selection.forEach((id) => reorder(id, e.key === ']' ? 1 : -1))
        return
      }
      if (e.key.startsWith('Arrow') && ui.selection.length) {
        e.preventDefault()
        const doc = proj.doc!
        const d = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0
        const dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0
        for (const id of ui.selection) {
          const n = doc.nodes[id]
          if (!n || n.locked || !n.parent || isRoot(doc, n.parent)) continue
          const s = resolveStyle(n, ui.breakpoint)
          setStyle([id], { x: s.x + dx, y: s.y + dy }, 'Nudge')
        }
        return
      }
      if (k === 'm') {
        ui.set({ timelineOpen: !ui.timelineOpen, playing: false, playhead: 0 })
        return
      }
      if (k === 'k') {
        if (!ui.timelineOpen) ui.set({ timelineOpen: true })
        ui.set({ playing: !ui.playing })
        return
      }
      const tool = TOOL_KEYS[k]
      if (tool && !e.altKey) ui.set({ tool })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
