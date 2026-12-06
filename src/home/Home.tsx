import { Code2, Copy, FileJson, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createProject } from '../model/factory'
import { projectFromTemplate, TEMPLATES } from '../model/blocks'
import { migrate } from '../model/migrate'
import { renderPageHTML } from '../export/exportSite'
import { deleteProject, listProjects, loadProject, saveProject, type ProjectSummary } from '../store/idb'
import { toast } from '../editor/toast'
import type { Project } from '../model/types'
import { Logo } from './Logo'
import './home.css'

export function Home({ open }: { open: (id: string) => void }) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const refresh = () => listProjects().then(setProjects).catch(() => setProjects([]))
  useEffect(() => {
    refresh()
  }, [])

  const create = async (p: Project) => {
    await saveProject(p)
    open(p.id)
  }

  const templateDocs = useMemo(() => TEMPLATES.map((t) => ({ t, doc: projectFromTemplate(t) })), [])

  return (
    <div className="home">
      <header className="home-top">
        <div className="home-brand">
          <Logo size={22} />
          <span>Craken Studio</span>
        </div>
        <nav className="home-nav">
          <a href="https://github.com/chiragsatish2011-pixel/Craken-Studio" target="_blank" rel="noreferrer noopener" className="btn btn-ghost">
            <Code2 size={14} /> Source
          </a>
          <label className="btn btn-ghost">
            <FileJson size={14} /> Open backup
            <input
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                try {
                  const p = migrate(JSON.parse(await f.text()))
                  await create(p)
                } catch (err) {
                  toast(err instanceof Error ? err.message : 'Could not open that file', 'error')
                }
              }}
            />
          </label>
        </nav>
      </header>

      <section className="home-hero">
        <h1>
          Design it like a poster.
          <br />
          Animate it like a film.
          <br />
          Publish it in one click.
        </h1>
        <p>Craken is a free, open-source studio for building expressive websites by hand: layout, keyframed motion and real-time 3D, without writing code.</p>
        <button className="btn btn-primary home-cta" onClick={() => create(createProject('Untitled site'))}>
          <Plus size={15} /> New blank site
        </button>
      </section>

      <section className="home-section" aria-labelledby="tpl-h">
        <h2 id="tpl-h">Start from a template</h2>
        <div className="tpl-grid">
          {templateDocs.map(({ t, doc }) => (
            <button key={t.id} className="tpl" onClick={() => create(projectFromTemplate(t))}>
              <TemplateThumb doc={doc} />
              <span className="tpl-name">{t.name}</span>
              <span className="tpl-desc">{t.description}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="home-section" aria-labelledby="rec-h">
        <h2 id="rec-h">Your projects</h2>
        {projects === null ? (
          <p className="muted">Loading…</p>
        ) : projects.length === 0 ? (
          <p className="muted">Nothing yet. Projects are saved in this browser, privately, as you work.</p>
        ) : (
          <ul className="proj-list">
            {projects.map((p) => (
              <ProjectRow key={p.id} p={p} open={open} refresh={refresh} />
            ))}
          </ul>
        )}
      </section>

      <footer className="home-foot">
        <span>MIT licensed. No account, no tracking, no AI credits. Your work stays on your device until you publish.</span>
      </footer>
    </div>
  )
}

function ProjectRow({ p, open, refresh }: { p: ProjectSummary; open: (id: string) => void; refresh: () => void }) {
  const [menu, setMenu] = useState(false)
  return (
    <li className="proj">
      <button className="proj-main" onClick={() => open(p.id)}>
        <span className="proj-name">{p.name}</span>
        <span className="muted">
          {p.pages} page{p.pages === 1 ? '' : 's'}, edited {relTime(p.updatedAt)}
        </span>
      </button>
      <div className="proj-menu">
        <button className="icon-btn" aria-label="Project actions" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <MoreHorizontal size={15} />
        </button>
        {menu && (
          <div className="menu" role="menu" onMouseLeave={() => setMenu(false)}>
            <button
              role="menuitem"
              onClick={async () => {
                const src = await loadProject(p.id)
                if (!src) return
                const copy = migrate(src)
                copy.id = `${src.id}-${Date.now().toString(36)}`
                copy.name = `${src.name} copy`
                copy.updatedAt = Date.now()
                await saveProject(copy)
                setMenu(false)
                refresh()
              }}
            >
              <Copy size={13} /> Duplicate
            </button>
            <button
              role="menuitem"
              className="danger"
              onClick={async () => {
                if (!confirm(`Delete “${p.name}” from this browser? This cannot be undone.`)) return
                await deleteProject(p.id)
                refresh()
              }}
            >
              <Trash2 size={13} /> Delete
            </button>
          </div>
        )}
      </div>
    </li>
  )
}

/** A faithful thumbnail: the template's real exported HTML, rendered sandboxed and scaled. */
function TemplateThumb({ doc }: { doc: Project }) {
  const html = useMemo(() => renderPageHTML(doc, doc.pages[0], { prefix: '', hasMotion: false, hasScene: false }), [doc])
  return (
    <span className="tpl-thumb" aria-hidden="true">
      <iframe title="" srcDoc={html} sandbox="" loading="lazy" tabIndex={-1} />
    </span>
  )
}

function relTime(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}
