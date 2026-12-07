import { useUpdates } from '../updates/store'
import { openPreview } from '../export/preview'
import { useTheme } from '../lib/theme'
import { useWorkspace } from '../lib/workspace'
import { isRoot } from '../model/tree'
import type { Breakpoint } from '../model/types'
import {
  addPage,
  addSection,
  copySelection,
  deleteSelection,
  duplicateSelection,
  groupSelection,
  paste,
  reorder,
  setLocked,
  toggleHidden,
  ungroup,
} from '../store/ops'
import { flushSave, useProject } from '../store/project'
import { createComponents, detachSelection, goToMain, resetInstances } from '../store/componentOps'
import { instanceRootOf } from '../model/components'
import { THEMES, currentTheme } from '../model/blocks'
import { SHAPE_INFO, VECTOR_SHAPES, isVectorNode } from '../model/shapes'
import { applyStyleKit, insertShape, shuffleShapes } from '../store/designOps'
import { useUI, type Tool } from '../store/ui'
import { toast } from './toast'

/**
 * One registry of everything the editor can do. The command palette, the canvas
 * context menu and (later) extensions all read from here, so an action exists
 * once, with one label and one shortcut, wherever the user reaches for it.
 */
export interface Command {
  id: string
  label: string
  group: 'Tools' | 'Edit' | 'Arrange' | 'View' | 'Page' | 'Site' | 'Workspace' | 'Motion'
  keys?: string
  /** Hidden from the palette and greyed in menus when false. */
  when?: () => boolean
  run: () => void
}

const ui = () => useUI.getState()
const doc = () => useProject.getState().doc!
const hasSel = () => ui().selection.length > 0
const editable = () => ui().selection.filter((id) => {
  const n = doc().nodes[id]
  return n && n.parent && !isRoot(doc(), n.parent)
})

const tool = (id: Tool, label: string, keys: string): Command => ({
  id: `tool.${id}`,
  label: `${label} tool`,
  group: 'Tools',
  keys,
  run: () => ui().set({ tool: id }),
})

const bp = (b: Breakpoint, label: string): Command => ({
  id: `view.bp.${b}`,
  label: `Edit ${label} layout`,
  group: 'View',
  when: () => ui().breakpoint !== b,
  run: () => ui().set({ breakpoint: b }),
})

export function staticCommands(): Command[] {
  return [
    tool('move', 'Move', 'V'),
    tool('hand', 'Hand', 'H'),
    tool('frame', 'Frame', 'F'),
    tool('text', 'Text', 'T'),
    tool('rect', 'Rectangle', 'R'),
    tool('ellipse', 'Ellipse', 'O'),
    tool('button', 'Button', 'B'),
    tool('scene3d', '3D object', '3'),

    { id: 'edit.undo', label: 'Undo', group: 'Edit', keys: 'Ctrl+Z', when: () => useProject.getState().past.length > 0, run: () => useProject.getState().undo() },
    { id: 'edit.redo', label: 'Redo', group: 'Edit', keys: 'Ctrl+Shift+Z', when: () => useProject.getState().future.length > 0, run: () => useProject.getState().redo() },
    {
      id: 'motion.animate',
      label: 'Animate…',
      group: 'Motion',
      when: () => ui().selection.length === 1,
      run: () => ui().set({ rightTab: 'motion', motionBrowse: Date.now() }),
    },
    { id: 'edit.copy', label: 'Copy', group: 'Edit', keys: 'Ctrl+C', when: hasSel, run: copySelection },
    { id: 'edit.paste', label: 'Paste', group: 'Edit', keys: 'Ctrl+V', run: paste },
    { id: 'edit.duplicate', label: 'Duplicate', group: 'Edit', keys: 'Ctrl+D', when: hasSel, run: () => duplicateSelection() },
    { id: 'edit.delete', label: 'Delete', group: 'Edit', keys: 'Del', when: hasSel, run: deleteSelection },

    { id: 'arrange.group', label: 'Group selection', group: 'Arrange', keys: 'Ctrl+G', when: hasSel, run: groupSelection },
    { id: 'arrange.ungroup', label: 'Ungroup', group: 'Arrange', keys: 'Ctrl+Shift+G', when: hasSel, run: () => ui().selection.forEach(ungroup) },
    { id: 'component.create', label: 'Create component', group: 'Arrange', keys: 'Ctrl+Alt+K', when: () => ui().selection.some((id) => !doc().nodes[id]?.props.component && !doc().nodes[id]?.props.master && !isRoot(doc(), id)), run: createComponents },
    { id: 'component.detach', label: 'Detach instance', group: 'Arrange', keys: 'Ctrl+Alt+B', when: () => ui().selection.some((id) => !!instanceRootOf(doc(), id)), run: detachSelection },
    { id: 'component.reset', label: 'Reset all overrides', group: 'Arrange', when: () => ui().selection.some((id) => !!doc().nodes[id]?.props.instanceOf), run: () => resetInstances(ui().selection.filter((id) => doc().nodes[id]?.props.instanceOf)) },
    { id: 'component.main', label: 'Go to main component', group: 'Arrange', when: () => ui().selection.length === 1 && !!doc().nodes[ui().selection[0]]?.props.instanceOf, run: () => goToMain(ui().selection[0]) },
    { id: 'arrange.forward', label: 'Bring forward', group: 'Arrange', keys: ']', when: hasSel, run: () => ui().selection.forEach((id) => reorder(id, 1)) },
    { id: 'arrange.backward', label: 'Send backward', group: 'Arrange', keys: '[', when: hasSel, run: () => ui().selection.forEach((id) => reorder(id, -1)) },
    {
      id: 'arrange.lock',
      label: 'Lock / unlock',
      group: 'Arrange',
      when: () => editable().length > 0,
      run: () => editable().forEach((id) => setLocked(id, !doc().nodes[id].locked)),
    },
    { id: 'arrange.hide', label: 'Show / hide', group: 'Arrange', when: () => editable().length > 0, run: () => editable().forEach(toggleHidden) },
    {
      id: 'shape.shuffle',
      label: 'Shuffle shape outline',
      group: 'Arrange',
      when: () => ui().selection.some((id) => { const n = doc().nodes[id]; return !!n && isVectorNode(n) && !!SHAPE_INFO[n.props.shape as keyof typeof SHAPE_INFO]?.seeded }),
      run: () => shuffleShapes(ui().selection),
    },
    ...VECTOR_SHAPES.map((k): Command => ({ id: `shape.add.${k}`, label: `Add shape: ${SHAPE_INFO[k].label}`, group: 'Page', run: () => insertShape(k) })),
    ...Object.values(THEMES).map((t): Command => ({
      id: `site.kit.${t.name.toLowerCase()}`,
      label: `Style kit: ${t.name}`,
      group: 'Site',
      when: () => currentTheme(doc()).name !== t.name,
      run: () => {
        const n = applyStyleKit(t)
        toast(n ? `Restyled ${n} layers to ${t.name}. Undo puts it back.` : `${t.name} applied`, 'ok')
      },
    })),

    { id: 'workspace.updates', label: 'Check for updates…', group: 'Workspace', run: () => useUpdates.getState().set({ dialogOpen: true }) },
    { id: 'view.fit', label: 'Zoom to fit', group: 'View', keys: 'Shift+1', run: () => window.dispatchEvent(new Event('craken:fit')) },
    { id: 'view.selection', label: 'Zoom to selection', group: 'View', keys: 'Shift+2', when: hasSel, run: () => window.dispatchEvent(new Event('craken:zoom-selection')) },
    { id: 'view.100', label: 'Zoom to 100%', group: 'View', keys: 'Ctrl+0', run: () => ui().set({ zoom: 1 }) },
    { id: 'view.timeline', label: 'Toggle timeline', group: 'View', keys: 'M', run: () => ui().set({ timelineOpen: !ui().timelineOpen, playing: false, playhead: 0 }) },
    {
      id: 'view.play',
      label: 'Play / pause motion',
      group: 'View',
      keys: 'K',
      run: () => ui().set({ timelineOpen: true, playing: !ui().playing }),
    },
    bp('desktop', 'desktop'),
    bp('tablet', 'tablet'),
    bp('mobile', 'mobile'),

    { id: 'page.section', label: 'Add section', group: 'Page', run: () => addSection() },
    { id: 'page.new', label: 'New page', group: 'Page', run: () => addPage('New page') },

    {
      id: 'site.preview',
      label: 'Preview site',
      group: 'Site',
      keys: 'Ctrl+Enter',
      run: () => {
        const d = doc()
        openPreview(d, d.pages.find((p) => p.id === ui().pageId) ?? d.pages[0]).catch((e) => toast(String(e), 'error'))
      },
    },
    { id: 'site.publish', label: 'Publish…', group: 'Site', run: () => ui().set({ dialog: 'publish' }) },
    { id: 'site.save', label: 'Save now', group: 'Site', keys: 'Ctrl+S', run: () => void flushSave().then(() => toast('Saved on this device', 'ok')) },
    { id: 'site.home', label: 'All projects', group: 'Site', run: () => void (location.hash = '#/') },

    { id: 'ws.left', label: 'Toggle layers panel', group: 'Workspace', keys: 'Ctrl+Alt+1', run: () => useWorkspace.getState().patch({ leftOpen: !useWorkspace.getState().leftOpen }) },
    { id: 'ws.right', label: 'Toggle inspector', group: 'Workspace', keys: 'Ctrl+Alt+2', run: () => useWorkspace.getState().patch({ rightOpen: !useWorkspace.getState().rightOpen }) },
    { id: 'ws.minimal', label: 'Minimize UI', group: 'Workspace', keys: 'Ctrl+\\', run: () => useWorkspace.getState().patch({ minimal: !useWorkspace.getState().minimal }) },
    { id: 'ws.rulers', label: 'Show / hide rulers', group: 'Workspace', keys: 'Shift+R', run: () => useWorkspace.getState().patch({ rulers: !useWorkspace.getState().rulers }) },
    {
      id: 'page.clear-guides',
      label: 'Clear guides on this layout',
      group: 'Page',
      when: () => {
        const g = doc().pages.find((p) => p.id === ui().pageId)?.guides?.[ui().breakpoint]
        return !!g && g.x.length + g.y.length > 0
      },
      run: () =>
        useProject.getState().commit('Clear guides', (d) => {
          const p = d.pages.find((pp) => pp.id === ui().pageId)
          if (p?.guides) delete p.guides[ui().breakpoint]
        }),
    },
    { id: 'ws.reset', label: 'Reset workspace layout', group: 'Workspace', run: () => useWorkspace.getState().reset() },
    { id: 'ws.theme', label: 'Toggle light / dark theme', group: 'Workspace', run: () => useTheme.getState().toggle() },
    { id: 'ws.shortcuts', label: 'Keyboard shortcuts', group: 'Workspace', keys: '?', run: () => ui().set({ dialog: 'shortcuts' }) },
  ]
}

/** Commands generated from the document, e.g. jump to any page. */
export function dynamicCommands(): Command[] {
  const d = useProject.getState().doc
  if (!d) return []
  return d.pages.map((p) => ({
    id: `page.go.${p.id}`,
    label: `Go to page: ${p.name}`,
    group: 'Page' as const,
    when: () => ui().pageId !== p.id,
    run: () => ui().set({ pageId: p.id, selection: [] }),
  }))
}

export const allCommands = () => [...staticCommands(), ...dynamicCommands()]
export const commandById = (id: string) => allCommands().find((c) => c.id === id)
export const runCommand = (id: string) => {
  const c = commandById(id)
  if (c && (!c.when || c.when())) c.run()
}
