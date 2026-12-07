import { create } from 'zustand'
import { produce, freeze, type Draft } from 'immer'
import type { Project } from '../model/types'
import { saveProject } from './idb'
import { migrate } from '../model/migrate'
import { syncComponents } from '../model/components'

/**
 * Transactional project store.
 *
 * Every edit is a named command: `commit(label, recipe)`. Continuous gestures
 * (dragging, scrubbing a number field) open a transaction with `begin()`,
 * stream `preview()` updates that do not touch history, and close with
 * `end()` — producing exactly one undo step. Immer's structural sharing makes
 * whole-document snapshots cheap, so history stores snapshots, not diffs.
 */

const HISTORY_LIMIT = 200

interface HistoryEntry {
  doc: Project
  label: string
}

interface ProjectState {
  doc: Project | null
  past: HistoryEntry[]
  future: HistoryEntry[]
  txBase: Project | null
  txLabel: string
  saveState: 'saved' | 'saving' | 'unsaved' | 'error'
  load(doc: Project): void
  close(): void
  commit(label: string, recipe: (d: Draft<Project>) => void): void
  begin(label: string): void
  preview(recipe: (d: Draft<Project>) => void): void
  end(): void
  cancel(): void
  undo(): void
  redo(): void
}

let saveTimer: ReturnType<typeof setTimeout> | null = null

function scheduleSave() {
  useProject.setState({ saveState: 'unsaved' })
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(flushSave, 600)
}

export async function flushSave() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  const doc = useProject.getState().doc
  if (!doc) return
  useProject.setState({ saveState: 'saving' })
  try {
    await saveProject(doc)
    if (useProject.getState().doc === doc) useProject.setState({ saveState: 'saved' })
  } catch (e) {
    console.error('[craken] save failed', e)
    useProject.setState({ saveState: 'error' })
  }
}

const touch = (d: Draft<Project>) => {
  d.updatedAt = Date.now()
}

export const useProject = create<ProjectState>()((set, get) => ({
  doc: null,
  past: [],
  future: [],
  txBase: null,
  txLabel: '',
  saveState: 'saved',

  load(doc) {
    set({ doc: freeze(migrate(doc), true), past: [], future: [], txBase: null, saveState: 'saved' })
  },
  close() {
    void flushSave()
    set({ doc: null, past: [], future: [], txBase: null })
  },

  commit(label, recipe) {
    const { doc, txBase } = get()
    if (!doc) return
    if (txBase) {
      // inside a gesture: fold into the open transaction
      set({ doc: syncComponents(doc, produce(doc, (d) => (recipe(d), touch(d)))) })
      return
    }
    const next = syncComponents(
      doc,
      produce(doc, (d) => {
        recipe(d)
        touch(d)
      }),
    )
    if (next === doc) return
    set((s) => ({ doc: next, past: [...s.past, { doc, label }].slice(-HISTORY_LIMIT), future: [] }))
    scheduleSave()
  },

  begin(label) {
    const { doc, txBase } = get()
    if (!doc || txBase) return
    set({ txBase: doc, txLabel: label })
  },
  preview(recipe) {
    const { doc } = get()
    if (!doc) return
    // instances follow their main live while a slider or drag is in progress
    set({ doc: syncComponents(doc, produce(doc, recipe)) })
  },
  end() {
    const { doc, txBase, txLabel } = get()
    if (!doc || !txBase) return
    if (doc === txBase) {
      set({ txBase: null })
      return
    }
    const next = produce(doc, touch)
    set((s) => ({ doc: next, txBase: null, past: [...s.past, { doc: txBase, label: txLabel }].slice(-HISTORY_LIMIT), future: [] }))
    scheduleSave()
  },
  cancel() {
    const { txBase } = get()
    if (txBase) set({ doc: txBase, txBase: null })
  },

  undo() {
    const { past, doc, txBase } = get()
    if (!doc || txBase || !past.length) return
    const prev = past[past.length - 1]
    set((s) => ({ doc: prev.doc, past: s.past.slice(0, -1), future: [{ doc, label: prev.label }, ...s.future] }))
    scheduleSave()
  },
  redo() {
    const { future, doc, txBase } = get()
    if (!doc || txBase || !future.length) return
    const nxt = future[0]
    set((s) => ({ doc: nxt.doc, future: s.future.slice(1), past: [...s.past, { doc, label: nxt.label }] }))
    scheduleSave()
  },
}))

export const getDoc = () => {
  const d = useProject.getState().doc
  if (!d) throw new Error('no project open')
  return d
}
