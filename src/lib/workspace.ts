import { create } from 'zustand'

/** The user's own workspace arrangement. Saved per browser, never inside a project,
 *  so opening someone else's project never rearranges your editor. */
export interface Workspace {
  leftOpen: boolean
  rightOpen: boolean
  panelW: number
  inspectorW: number
  /** Shift+\ / Ctrl+\ : hide every panel and keep only the canvas and dock. */
  minimal: boolean
  /** Shift+R */
  rulers: boolean
}

const KEY = 'craken-workspace'
const DEFAULTS: Workspace = { leftOpen: true, rightOpen: true, panelW: 256, inspectorW: 288, minimal: false, rulers: true }
export const PANEL_MIN = 200
export const PANEL_MAX = 440

function load(): Workspace {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Workspace>
    return { ...DEFAULTS, ...raw }
  } catch {
    return DEFAULTS
  }
}

export const useWorkspace = create<Workspace & { patch: (p: Partial<Workspace>) => void; reset: () => void }>((set, get) => ({
  ...load(),
  patch: (p) => {
    set(p)
    const { leftOpen, rightOpen, panelW, inspectorW, minimal, rulers } = get()
    try {
      localStorage.setItem(KEY, JSON.stringify({ leftOpen, rightOpen, panelW, inspectorW, minimal, rulers }))
    } catch {
      /* storage blocked: the arrangement just won't persist */
    }
  },
  reset: () => get().patch(DEFAULTS),
}))
