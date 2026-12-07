import {
  ArrowRight,
  Code2,
  Copy,
  Download,
  Eye,
  FileJson,
  FolderClosed,
  FolderOpen,
  Home as HomeIcon,
  LayoutTemplate,
  Moon,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { useUpdates } from '../updates/store'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createProject } from '../model/factory'
import { projectFromTemplate, TEMPLATE_CATEGORIES, TEMPLATES, type Template, type TemplateCategory } from '../model/blocks'
import { migrate } from '../model/migrate'
import { LivePreview } from '../editor/LivePreview'
import { deleteProject, listProjects, loadProject, saveProject, type ProjectSummary } from '../store/idb'
import { toast } from '../editor/toast'
import { useTheme } from '../lib/theme'
import type { Project } from '../model/types'
import { Logo } from './Logo'
import './home.css'
import { ask } from '../lib/ask'

type View = 'home' | 'templates' | 'projects'
const REPO = 'https://github.com/chiragsatish2011-pixel/Craken-Studio'

export function Home({ open }: { open: (id: string) => void }) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const refresh = () => listProjects().then(setProjects).catch(() => setProjects([]))
  useEffect(() => {
    refresh()
  }, [])

  const [view, setView] = useState<View>('home')
  const [query, setQuery] = useState('')
  const [previewing, setPreviewing] = useState<string | null>(null)
  const templateDocs = useMemo(() => TEMPLATES.map((t) => ({ t, doc: projectFromTemplate(t) })), [])

  const create = async (p: Project) => {
    await saveProject(p)
    open(p.id)
  }
  const importBackup = async (f: File | undefined) => {
    if (!f) return
    try {
      await create(migrate(JSON.parse(await f.text())))
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open that file', 'error')
    }
  }
  const fileInput = useRef<HTMLInputElement>(null)
  const search = useRef<HTMLInputElement>(null)
  // "/" jumps to search, as in Figma and most file browsers
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key !== '/' || e.metaKey || e.ctrlKey || t.closest('input, textarea, [contenteditable]')) return
      e.preventDefault()
      search.current?.focus()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  const q = query.trim().toLowerCase()
  const shownProjects = (projects ?? []).filter((p) => !q || p.name.toLowerCase().includes(q))
  const templatesFor = (cat: TemplateCategory | 'All') =>
    templateDocs.filter(({ t }) => (cat === 'All' || t.category === cat) && (!q || `${t.name} ${t.description} ${t.category}`.toLowerCase().includes(q)))

  return (
    <div className="home">
      <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={(e) => importBackup(e.target.files?.[0])} />

      <aside className="home-side" aria-label="Craken Studio">
        <div className="home-brand">
          <Logo size={24} />
          <span>Craken Studio</span>
        </div>
        <button className="btn btn-primary home-new" onClick={() => create(createProject('Untitled site'))}>
          <Plus size={15} /> New site
        </button>
        <nav className="side-nav" aria-label="Sections">
          <SideItem icon={<HomeIcon size={15} />} on={view === 'home'} onClick={() => setView('home')}>
            Home
          </SideItem>
          <SideItem icon={<LayoutTemplate size={15} />} on={view === 'templates'} onClick={() => setView('templates')} count={TEMPLATES.length}>
            Templates
          </SideItem>
          <SideItem icon={<FolderClosed size={15} />} on={view === 'projects'} onClick={() => setView('projects')} count={projects?.length}>
            Your sites
          </SideItem>
        </nav>
        <div className="side-label">Open</div>
        <nav className="side-nav" aria-label="Open">
          <a className="side-item" href="#/source">
            <FolderOpen size={15} /> <span>Website folder</span>
          </a>
          <button className="side-item" onClick={() => fileInput.current?.click()}>
            <FileJson size={15} /> <span>Backup file</span>
          </button>
        </nav>
        <div className="side-foot">
          <UpdatesButton />
          <ThemeButton />
          <a className="side-item" href={REPO} target="_blank" rel="noreferrer noopener">
            <Code2 size={15} /> <span>Source code</span>
          </a>
          <p className="side-note">Free and open source. No account, no tracking: your work stays in this browser until you publish.</p>
        </div>
      </aside>

      <main className="home-main">
        <header className="home-bar">
          <h1>{view === 'home' ? 'Home' : view === 'templates' ? 'Templates' : 'Your sites'}</h1>
          <label className="home-search">
            <Search size={14} aria-hidden="true" />
            <input ref={search} type="search" placeholder="Search sites and templates" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search sites and templates" />
            {!query && <kbd className="kbd">/</kbd>}
            {query && (
              <button className="icon-btn sm" aria-label="Clear search" onClick={() => setQuery('')}>
                <X size={13} />
              </button>
            )}
          </label>
        </header>

        <div className="home-scroll">
          {view === 'home' && (
            <>
              <section className="create-row" aria-label="Create">
                <CreateTile tone="accent" art={<BlankArt />} title="Blank site" sub="An empty 1440 canvas with tablet and mobile" onClick={() => create(createProject('Untitled site'))} />
                <CreateTile art={<TemplateArt />} title="Start from a template" sub={`${TEMPLATES.length} designed, animated starting points`} onClick={() => setView('templates')} />
                <CreateTile art={<FolderArt />} title="Open a website folder" sub="Edit a real site's code visually" href="#/source" />
                <CreateTile art={<BackupArt />} title="Import a backup" sub="A .json file saved from Craken" onClick={() => fileInput.current?.click()} />
              </section>

              <Section title="Recent" action={projects && projects.length > 4 ? { label: 'All sites', run: () => setView('projects') } : undefined}>
                <ProjectGrid projects={projects} shown={shownProjects.slice(0, 8)} open={open} refresh={refresh} onNew={() => create(createProject('Untitled site'))} />
              </Section>

              <TemplateGallery entries={templatesFor} use={(t) => create(projectFromTemplate(t))} preview={setPreviewing} more={() => setView('templates')} compact />
            </>
          )}

          {view === 'templates' && <TemplateGallery entries={templatesFor} use={(t) => create(projectFromTemplate(t))} preview={setPreviewing} />}

          {view === 'projects' && (
            <Section title={`${shownProjects.length} site${shownProjects.length === 1 ? '' : 's'}`}>
              <ProjectGrid projects={projects} shown={shownProjects} open={open} refresh={refresh} onNew={() => create(createProject('Untitled site'))} />
            </Section>
          )}

          <footer className="home-foot">
            <span>MIT licensed.</span>
            <span>
              Effects inspired by{' '}
              <a href="https://reactbits.dev" target="_blank" rel="noreferrer noopener">
                React Bits
              </a>{' '}
              (
              <a href="https://reactbits.dev/sponsors" target="_blank" rel="noreferrer noopener">
                sponsor them
              </a>
              ) and{' '}
              <a href="https://coss.com/origin" target="_blank" rel="noreferrer noopener">
                Origin UI
              </a>
              .{' '}
              <a href={`${REPO}/blob/main/docs/CREDITS.md`} target="_blank" rel="noreferrer noopener">
                All credits
              </a>
            </span>
          </footer>
        </div>
      </main>

      {previewing && (
        <TemplatePreview entry={templateDocs.find((x) => x.t.id === previewing)!} close={() => setPreviewing(null)} use={(t) => create(projectFromTemplate(t))} />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ sidebar */

function SideItem({ icon, on, onClick, count, children }: { icon: ReactNode; on: boolean; onClick: () => void; count?: number; children: ReactNode }) {
  return (
    <button className="side-item" aria-current={on ? 'page' : undefined} onClick={onClick}>
      {icon} <span>{children}</span>
      {count !== undefined && count > 0 && <span className="side-count">{count}</span>}
    </button>
  )
}

/** Opens Settings → Updates; a dot shows when an update is ready. */
function UpdatesButton() {
  const ready = useUpdates((s) => s.snapshot.state === 'staged' && !!s.snapshot.decision?.offer)
  return (
    <button className="side-item" onClick={() => useUpdates.getState().set({ dialogOpen: true })} aria-label={ready ? 'Updates, an update is ready' : 'Updates'}>
      <RefreshCw size={15} /> <span>Updates</span>
      {ready && <span className="upd-dot" aria-hidden="true" />}
    </button>
  )
}

function ThemeButton() {
  const { theme, toggle } = useTheme()
  return (
    <button className="side-item" onClick={toggle}>
      {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />} <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
    </button>
  )
}

/* ------------------------------------------------------------------ create tiles */

function CreateTile({ art, title, sub, onClick, href, tone }: { art: ReactNode; title: string; sub: string; onClick?: () => void; href?: string; tone?: 'accent' }) {
  const body = (
    <>
      <span className="ct-art" aria-hidden="true">
        {art}
      </span>
      <span className="ct-text">
        <span className="ct-title">{title}</span>
        <span className="ct-sub">{sub}</span>
      </span>
    </>
  )
  const cls = `create-tile${tone ? ` ct-${tone}` : ''}`
  return href ? (
    <a className={cls} href={href}>
      {body}
    </a>
  ) : (
    <button className={cls} onClick={onClick}>
      {body}
    </button>
  )
}

/* Small line illustrations, drawn in currentColor so they follow the theme. */
const BlankArt = () => (
  <svg viewBox="0 0 64 44" fill="none">
    <rect x="6" y="5" width="52" height="34" rx="4" stroke="currentColor" strokeOpacity=".5" strokeWidth="1.5" />
    <rect x="6" y="5" width="52" height="7" rx="3" fill="currentColor" fillOpacity=".12" />
    <path d="M32 18v12M26 24h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)
const TemplateArt = () => (
  <svg viewBox="0 0 64 44" fill="none">
    <rect x="4" y="9" width="30" height="26" rx="3" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.5" />
    <rect x="18" y="4" width="42" height="30" rx="3.5" fill="var(--ink-1)" stroke="currentColor" strokeOpacity=".6" strokeWidth="1.5" />
    <rect x="23" y="10" width="18" height="3" rx="1.5" fill="currentColor" fillOpacity=".7" />
    <rect x="23" y="16" width="12" height="2" rx="1" fill="currentColor" fillOpacity=".35" />
    <circle cx="49" cy="21" r="6" fill="#f5b544" fillOpacity=".85" />
  </svg>
)
const FolderArt = () => (
  <svg viewBox="0 0 64 44" fill="none">
    <path d="M8 12a3 3 0 0 1 3-3h12l4 4h26a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V12Z" stroke="currentColor" strokeOpacity=".55" strokeWidth="1.5" />
    <path d="m27 21-4 4 4 4M37 21l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
const BackupArt = () => (
  <svg viewBox="0 0 64 44" fill="none">
    <path d="M20 5h17l9 9v24a2 2 0 0 1-2 2H20a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" stroke="currentColor" strokeOpacity=".55" strokeWidth="1.5" />
    <path d="M37 5v9h9" stroke="currentColor" strokeOpacity=".55" strokeWidth="1.5" />
    <path d="M32 19v11m-4.5-4.5L32 30l4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

function Section({ title, action, children }: { title: string; action?: { label: string; run: () => void }; children: ReactNode }) {
  return (
    <section className="home-section">
      <header className="sec-head">
        <h2>{title}</h2>
        {action && (
          <button className="btn btn-ghost" onClick={action.run}>
            {action.label} <ArrowRight size={13} />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}

/* ------------------------------------------------------------------ projects */

function ProjectGrid({
  projects,
  shown,
  open,
  refresh,
  onNew,
}: {
  projects: ProjectSummary[] | null
  shown: ProjectSummary[]
  open: (id: string) => void
  refresh: () => void
  onNew: () => void
}) {
  if (projects === null)
    return (
      <div className="proj-grid" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="proj-card skeleton" />
        ))}
      </div>
    )
  if (projects.length === 0)
    return (
      <div className="home-empty">
        <svg viewBox="0 0 120 72" fill="none" aria-hidden="true">
          <rect x="10" y="10" width="100" height="56" rx="6" stroke="currentColor" strokeOpacity=".25" strokeDasharray="4 4" />
          <rect x="22" y="22" width="38" height="5" rx="2.5" fill="currentColor" fillOpacity=".25" />
          <rect x="22" y="32" width="24" height="3" rx="1.5" fill="currentColor" fillOpacity=".15" />
          <circle cx="86" cy="40" r="12" fill="var(--accent)" fillOpacity=".25" />
        </svg>
        <div>
          <strong>No sites yet</strong>
          <p>Start blank or from a template. Everything saves in this browser as you work.</p>
        </div>
        <button className="btn btn-primary" onClick={onNew}>
          <Plus size={14} /> New site
        </button>
      </div>
    )
  if (shown.length === 0) return <p className="muted">No sites match that search.</p>
  return (
    <ul className="proj-grid">
      {shown.map((p) => (
        <ProjectCard key={p.id} p={p} open={open} refresh={refresh} />
      ))}
    </ul>
  )
}

/** Loads a project only once its card scrolls into view, so a long list stays cheap. */
function useLazyProject(id: string, updatedAt: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<Project | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let live = true
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        loadProject(id)
          .then((p) => live && p && setDoc(p))
          .catch(() => {})
      },
      { rootMargin: '200px' },
    )
    io.observe(el)
    return () => {
      live = false
      io.disconnect()
    }
  }, [id, updatedAt])
  return { ref, doc }
}

function ProjectCard({ p, open, refresh }: { p: ProjectSummary; open: (id: string) => void; refresh: () => void }) {
  const { ref, doc } = useLazyProject(p.id, p.updatedAt)
  const [hot, setHot] = useState(false)
  const [menu, setMenu] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const page = doc?.pages[0]

  const rename = async (name: string) => {
    setRenaming(false)
    const next = name.trim()
    if (!next || next === p.name) return
    const src = await loadProject(p.id)
    if (!src) return
    await saveProject({ ...src, name: next, updatedAt: Date.now() })
    refresh()
  }

  return (
    <li className="proj-card" onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)}>
      <button className="proj-thumb" onClick={() => open(p.id)} aria-label={`Open ${p.name}`}>
        <div ref={ref} className="proj-thumb-in">
          {doc && page ? <LivePreview project={doc} page={page} height={900} playing={hot} /> : <span className="proj-thumb-blank" style={{ background: tint(p.id) }} />}
        </div>
      </button>
      <div className="proj-meta">
        {renaming ? (
          <input
            className="input proj-rename"
            defaultValue={p.name}
            autoFocus
            aria-label="Site name"
            maxLength={120}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => rename(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setRenaming(false)
            }}
          />
        ) : (
          <button className="proj-name" onClick={() => open(p.id)} onDoubleClick={() => setRenaming(true)}>
            {p.name}
          </button>
        )}
        <span className="proj-sub">
          {p.pages} page{p.pages === 1 ? '' : 's'} · {relTime(p.updatedAt)}
        </span>
        <Menu open={menu} setOpen={setMenu}>
          <button role="menuitem" onClick={() => (setMenu(false), setRenaming(true))}>
            <Pencil size={13} /> Rename
          </button>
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
            onClick={async () => {
              const src = await loadProject(p.id)
              setMenu(false)
              if (src) downloadJSON(src)
            }}
          >
            <Download size={13} /> Download backup
          </button>
          <hr />
          <button
            role="menuitem"
            className="danger"
            onClick={async () => {
              setMenu(false)
              if (!(await ask({ title: `Delete “${p.name}”?`, body: 'It is removed from this browser and cannot be undone. Download a backup first if you might want it later.', confirm: 'Delete site', danger: true }))) return
              await deleteProject(p.id)
              refresh()
            }}
          >
            <Trash2 size={13} /> Delete
          </button>
        </Menu>
      </div>
    </li>
  )
}

/** A small popover menu that closes on outside click and Escape. */
function Menu({ open, setOpen, children }: { open: boolean; setOpen: (v: boolean) => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open, setOpen])
  return (
    <div className="proj-menu" ref={box}>
      <button className="icon-btn" aria-label="Site actions" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={15} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {children}
        </div>
      )}
    </div>
  )
}

function downloadJSON(p: Project) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${p.name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'site'}.craken.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** A stable soft colour per project while its real thumbnail loads. */
function tint(id: string) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const hue = h % 360
  return `linear-gradient(135deg, hsl(${hue} 40% 22%), hsl(${(hue + 40) % 360} 45% 12%))`
}

/* ------------------------------------------------------------------ templates */

function TemplateGallery({
  entries,
  use,
  preview,
  more,
  compact,
}: {
  entries: (cat: TemplateCategory | 'All') => { t: Template; doc: Project }[]
  use: (t: Template) => void
  preview: (id: string) => void
  more?: () => void
  compact?: boolean
}) {
  const [cat, setCat] = useState<TemplateCategory | 'All'>('All')
  const list = entries(cat)
  return (
    <section className="home-section" aria-labelledby="tpl-h">
      <header className="sec-head">
        <h2 id="tpl-h">{compact ? 'Templates' : 'Start from a designed site'}</h2>
        <div className="tpl-cats" role="tablist" aria-label="Template categories">
          {(['All', ...TEMPLATE_CATEGORIES] as const).map((c) => (
            <button key={c} role="tab" className="chip" aria-selected={cat === c} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>
        {more && (
          <button className="btn btn-ghost" onClick={more}>
            See all <ArrowRight size={13} />
          </button>
        )}
      </header>
      {list.length === 0 ? (
        <p className="muted">No templates match.</p>
      ) : (
        <div className="tpl-grid">
          {list.map(({ t, doc }) => (
            <TemplateCard key={t.id} t={t} doc={doc} use={() => use(t)} preview={() => preview(t.id)} />
          ))}
        </div>
      )}
    </section>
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
      <span className="tpl-row">
        <span className="tpl-name">{t.name}</span>
        <span className="tpl-tag">{t.category}</span>
      </span>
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
  if (s < 60) return 'edited just now'
  if (s < 3600) return `edited ${Math.floor(s / 60)} min ago`
  if (s < 86400) return `edited ${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `edited ${Math.floor(s / 86400)} d ago`
  return `edited ${new Date(t).toLocaleDateString()}`
}
