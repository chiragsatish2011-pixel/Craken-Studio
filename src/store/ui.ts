import { create } from 'zustand'
import type { Breakpoint } from '../model/types'
import type { Measure } from '../editor/canvas/snapping'

export type Tool = 'move' | 'hand' | 'frame' | 'text' | 'rect' | 'ellipse' | 'image' | 'button' | 'scene3d'
export type LeftTab = 'layers' | 'insert' | 'assets' | 'check' | 'learn'
export type RightTab = 'design' | 'motion' | 'page'

interface UIState {
  pageId: string | null
  selection: string[]
  hovered: string | null
  tool: Tool
  breakpoint: Breakpoint
  zoom: number
  pan: { x: number; y: number }
  leftTab: LeftTab
  rightTab: RightTab
  editingText: string | null
  dialog: null | 'publish' | 'export' | 'shortcuts' | 'palette'
  contextMenu: { x: number; y: number } | null
  // motion
  timelineOpen: boolean
  playhead: number
  playing: boolean
  selectedAnim: string | null
  selectedKeyframe: { anim: string; track: string; kf: string } | null
  previewToken: number // bump to replay entrance previews
  /** bump to open the Motion library for the selection (right-click → Animate) */
  motionBrowse: number
  guides: { x: number[]; y: number[] }
  /** live distance labels (artboard design px) while dragging or Alt-hovering */
  measures: Measure[]
  /** the frame dragged wider or narrower than its breakpoint, to preview the page at that width (null = breakpoint width) */
  frameW: number | null
  set: (p: Partial<UIState>) => void
  select: (ids: string[]) => void
}

export const useUI = create<UIState>()((set) => ({
  pageId: null,
  selection: [],
  hovered: null,
  tool: 'move',
  breakpoint: 'desktop',
  zoom: 0.6,
  pan: { x: 0, y: 0 },
  leftTab: 'layers',
  rightTab: 'design',
  editingText: null,
  dialog: null,
  contextMenu: null,
  timelineOpen: false,
  playhead: 0,
  playing: false,
  selectedAnim: null,
  selectedKeyframe: null,
  previewToken: 0,
  motionBrowse: 0,
  guides: { x: [], y: [] },
  measures: [],
  frameW: null,
  set: (p) => set(p),
  select: (ids) => set({ selection: ids, editingText: null, selectedKeyframe: null }),
}))
