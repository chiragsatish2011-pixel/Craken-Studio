import { useEffect } from 'react'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { DesignTab } from './DesignTab'
import { MotionTab } from './MotionTab'
import { PageSettings } from './PageSettings'
import { isRoot } from '../../model/tree'
import { PanelBoundary } from '../../lib/PanelBoundary'
import './inspector.css'

export function Inspector() {
  const selection = useUI((s) => s.selection)
  const tab = useUI((s) => s.rightTab)
  const set = useUI((s) => s.set)
  const doc = useProject((s) => s.doc)!
  const ids = selection.filter((id) => doc.nodes[id])
  const node = ids.length === 1 ? doc.nodes[ids[0]] : null
  const hasSel = ids.length > 0 && !(ids.length === 1 && isRoot(doc, ids[0]))

  useEffect(() => {
    if (!hasSel && tab !== 'page') set({ rightTab: 'page' })
    if (hasSel && tab === 'page') set({ rightTab: 'design' })
  }, [hasSel, tab, set])

  return (
    <aside className="insp" aria-label="Inspector">
      <div className="insp-tabs" role="tablist">
        {hasSel ? (
          <>
            <button role="tab" aria-selected={tab === 'design'} onClick={() => set({ rightTab: 'design' })}>
              Design
            </button>
            <button role="tab" aria-selected={tab === 'motion'} onClick={() => set({ rightTab: 'motion' })} disabled={!node}>
              Motion
              {node && node.animations.length > 0 && <span className="insp-count">{node.animations.length}</span>}
            </button>
          </>
        ) : (
          <button role="tab" aria-selected>
            Page &amp; site
          </button>
        )}
      </div>
      <div className="insp-body">
        <PanelBoundary name="The inspector" resetKey={`${tab}:${ids.join()}`}>
        {!hasSel && <PageSettings />}
        {hasSel && tab === 'design' && <DesignTab ids={ids} />}
        {hasSel && tab === 'motion' && node && <MotionTab node={node} />}
        {hasSel && tab === 'motion' && !node && <p className="hint pad">Select a single element to animate it.</p>}
        </PanelBoundary>
      </div>
    </aside>
  )
}
