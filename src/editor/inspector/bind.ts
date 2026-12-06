import { resolveStyle } from '../../model/factory'
import type { CrakenNode, Style } from '../../model/types'
import { previewStyle, setStyle } from '../../store/ops'
import { useProject } from '../../store/project'
import { useShallow } from 'zustand/react/shallow'
import { useUI } from '../../store/ui'
import type { NumberFieldProps } from '../controls/controls'

/** Shared inspector binding: mixed values, breakpoint overrides, gesture transactions. */
export function useBind(ids: string[]) {
  const bp = useUI((s) => s.breakpoint)
  // useShallow: the selector builds a new array, so compare its items, not its identity
  const nodes = useProject(useShallow((s) => ids.map((id) => s.doc?.nodes[id]).filter(Boolean) as CrakenNode[]))
  const get = <K extends keyof Style>(k: K): Style[K] | null => {
    if (!nodes.length) return null
    const vals = nodes.map((n) => resolveStyle(n, bp)[k])
    return vals.every((v) => v === vals[0]) ? vals[0] : null
  }
  const over = (k: keyof Style) => bp !== 'desktop' && nodes.some((n) => n.overrides[bp]?.[k] !== undefined)
  const set = (patch: Partial<Style>, label?: string) => setStyle(ids, patch, label)
  const num = (k: keyof Style, label: string, extra: Partial<NumberFieldProps> = {}): NumberFieldProps => ({
    value: get(k) as number | null,
    overridden: over(k),
    onCommit: (v) => setStyle(ids, { [k]: v }, `Change ${label.toLowerCase()}`),
    onScrubStart: () => useProject.getState().begin(`Change ${label.toLowerCase()}`),
    onScrub: (v) => previewStyle(ids, { [k]: v }),
    onScrubEnd: () => useProject.getState().end(),
    ...extra,
  })
  const color = (k: keyof Style, label: string) => ({
    value: (get(k) as string | null) ?? '',
    onCommit: (v: string) => setStyle(ids, { [k]: v }, `Change ${label}`),
    onStart: () => useProject.getState().begin(`Change ${label}`),
    onPreview: (v: string) => previewStyle(ids, { [k]: v }),
    onEnd: () => useProject.getState().end(),
  })
  return { nodes, bp, get, over, set, num, color }
}
