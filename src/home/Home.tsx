import { Code2, Copy, Eye, FileJson, FolderOpen, MoreHorizontal, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { useUpdates } from '../updates/store'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createProject } from '../model/factory'
import { projectFromTemplate, TEMPLATES, type Template } from '../model/blocks'
import { migrate } from '../model/migrate'
import { LivePreview } from '../editor/LivePreview'
import { deleteProject, listProjects, loadProject, saveProject, type ProjectSummary } from '../store/idb'
import { toast } from '../editor/toast'
import type { Project } from '../model/types'
import { Logo } from './Logo'
import './home.css'

/** Opens Settings → Updates; a dot shows when an update is ready. */
function UpdatesButton() {
  const ready = useUpdates((s) => s.snapshot.state === 'staged' && !!s.snapshot.decision?.offer)
  return (
    <button className="btn btn-ghost" onClick={() => useUpdates.getState().set({ dialogOpen: true })} aria-label={ready ? 'Updates, an update is ready' : 'Updates'}>
      <RefreshCw size={14} /> Updates {ready && <span className="upd-dot" aria-hidden="true" />}
    </button>
  )
}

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

  const [previewing, setPreviewing] = useState<string | null>(null)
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
          <a href="#/source" className="btn btn-ghost">
            <FolderOpen size={14} /> Open existing website
          </a>
          <UpdatesButton />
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
            <TemplateCard key={t.id} t={t} doc={doc} use={() => create(projectFromTemplate(t))} preview={() => setPreviewing(t.id)} />
          ))}
        </div>
        {previewing && (
          <TemplatePreview
            entry={templateDocs.find((x) => x.t.id === previewing)!}
            close={() => setPreviewing(null)}
            use={(t) => create(projectFromTemplate(t))}
          />
        )}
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
        <span className="home-credits">
          Effects inspired by{" "}
          <a href="https://reactbits.dev" target="_blank" rel="noreferrer noopener">React Bits</a> (
          <a href="https://reactbits.dev/sponsors" target="_blank" rel="noreferrer noopener">sponsor them</a>) and{" "}
          <a href="https://coss.com/origin" target="_blank" rel="noreferrer noopener">Origin UI</a>.{" "}
          <a href="https://github.com/chiragsatish2011-pixel/Craken-Studio/blob/main/docs/CREDITS.md" target="_blank" rel="noreferrer noopener">All credits</a>
        </span>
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

/** A template as it really renders. On hover its motion plays and it scrolls through the whole page. */
function TemplateCard({ t, doc, use, preview }: { t: Template; doc: Project; use: () => void; preview: () => void }) {
  const [hot, setHot] = useState(false)
  return (
    <div className="tpl" onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)} onFocus={() => setHot(true)} onBlur={() => setHot(false)}>
      <span className="tpl-thumb">
        <LivePreview project={doc} page={doc.pages[0]} height={900} playing={hot} autoScroll />
        <span className="tpl-actions">
          <button className="btn btn-primary" onClick={use}>
            <Plus size={14} /> Use template
          </button>
          <button className="btn tpl-peek" onClick={preview}>
            <Eye size={14} /> Preview
          </button>
        </span>
      </span>
      <span className="tpl-name">{t.name}</span>
      <span className="tpl-desc">{t.description}</span>
    </div>
  )
}

/** Full-size, scrollable, animated preview, so people can judge a template before committing to it. */
function TemplatePreview({ entry, close, use }: { entry: { t: Template; doc: Project }; close: () => void; use: (t: Template) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  // No close() on cleanup: closing fires `close`, which would unmount us straight away
  // (React's dev double-mount runs cleanup immediately). Unmounting removes the dialog anyway.
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])
  const { t, doc } = entry
  return (
    <dialog ref={ref} className="tpl-dialog" aria-labelledby="tpl-dlg-h" onClose={close} onClick={(e) => e.target === e.currentTarget && close()}>
      <header className="tpl-dialog-top">
        <div>
          <h2 id="tpl-dlg-h">{t.name}</h2>
          <p>{t.description}</p>
        </div>
        <button className="btn btn-primary" onClick={() => use(t)}>
          <Plus size={14} /> Use template
        </button>
        <button className="icon-btn" aria-label="Close preview" onClick={close}>
          <X size={16} />
        </button>
      </header>
      <div className="tpl-dialog-body">
        <LivePreview project={doc} page={doc.pages[0]} height={900} playing interactive />
      </div>
    </dialog>
  )
}

function relTime(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}
