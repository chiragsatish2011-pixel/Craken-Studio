import { useEffect } from 'react'
import { ensureFont } from '../../lib/fonts'
import { THEMES, currentTheme, type Theme } from '../../model/blocks'
import { restyleProject } from '../../model/restyle'
import type { Project } from '../../model/types'
import { useProject } from '../../store/project'
import { Section } from '../controls/controls'
import { toast } from '../toast'
import './stylekits.css'

/**
 * Page settings → Style kit: restyle the whole site in one undoable step.
 * Colours, fonts and corners move by role, so hand-picked choices survive.
 */
export function StyleKits() {
  const doc = useProject((s) => s.doc)!
  const now = currentTheme(doc)
  useEffect(() => Object.values(THEMES).forEach((t) => ensureFont(t.display)), [])

  const apply = (to: Theme) => {
    if (to.name === now.name) return
    let changed = 0
    useProject.getState().commit(`Style kit: ${to.name}`, (d) => void (changed = restyleProject(d as Project, now, to)))
    toast(changed ? `Restyled ${changed} layers to ${to.name}. Undo puts it back.` : `${to.name} applied`, 'ok')
  }

  return (
    <Section title="Style kit" id="stylekit">
      <p className="hint">Swap the whole look at once. Colours you picked yourself stay as they are.</p>
      <div className="kit-grid" role="radiogroup" aria-label="Style kit">
        {Object.values(THEMES).map((t) => (
          <button key={t.name} role="radio" aria-checked={t.name === now.name} className={`kit${t.name === now.name ? ' is-on' : ''}`} onClick={() => apply(t)} title={`${t.display} and ${t.body}`}>
            <span className="kit-face" style={{ background: t.bg, color: t.text }}>
              <span className="kit-aa" style={{ fontFamily: `'${t.display}', serif`, fontWeight: t.displayWeight }}>
                Aa
              </span>
              <span className="kit-chip" style={{ background: t.accent, borderRadius: Math.min(t.radius, 8) }} />
              <span className="kit-card" style={{ background: t.surface }} />
            </span>
            <span className="kit-name">{t.name}</span>
          </button>
        ))}
      </div>
    </Section>
  )
}
