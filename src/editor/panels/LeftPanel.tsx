import {
  Box,
  ChevronDown,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  File,
  Film,
  Frame,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lock,
  MousePointerClick,
  Plus,
  Square,
  Trash2,
  Type,
  Unlock,
  GraduationCap,
  Check,
  Rows3,
  Shapes,
  Sparkle,
  ShieldCheck,
  Component as ComponentIcon,
  Diamond,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { fmtBytes, importFiles, pickFiles } from '../../lib/assets'
import { blockPreviewProject, BLOCKS, currentTheme, insertBlock, type Theme } from '../../model/blocks'
import { resolveStyle } from '../../model/factory'
import type { CrakenNode, NodeType } from '../../model/types'
import { addNode, addPage, addSection, deletePage, moveTo, rename, setLocked, toggleHidden } from '../../store/ops'
import { useProject } from '../../store/project'
import { useUI, type LeftTab } from '../../store/ui'
import { toast } from '../toast'
import { LivePreview } from '../LivePreview'
import { referencedAssets } from '../../export/exportSite'
import { QualityPanel, useBlockerCount } from '../../quality/QualityPanel'
import { componentSets } from '../../model/components'
import { insertInstance } from '../../store/componentOps'
import '../inspector/components.css'
import { ShapeLibrary } from '../inspector/ShapeSection'
import './panels.css'
import { ask, askText } from '../../lib/ask'

const TYPE_ICON: Record<NodeType, ReactNode> = {
  frame: <Frame size={13} />,
  text: <Type size={13} />,
  image: <ImageIcon size={13} />,
  button: <MousePointerClick size={13} />,
  shape: <Square size={13} />,
  scene3d: <Box size={13} />,
  video: <Film size={13} />,
}

export function LeftPanel() {
  const tab = useUI((s) => s.leftTab)
  const set = useUI((s) => s.set)
  const blockers = useBlockerCount()
  const tabs: { id: LeftTab; label: string; icon: ReactNode }[] = [
    { id: 'layers', label: 'Layers', icon: <Layers size={14} /> },
    { id: 'insert', label: 'Insert', icon: <Plus size={14} /> },
    { id: 'assets', label: 'Assets', icon: <ImageIcon size={14} /> },
    { id: 'check', label: 'Check', icon: <ShieldCheck size={14} /> },
    { id: 'learn', label: 'Learn', icon: <GraduationCap size={14} /> },
  ]
  return (
    <aside className="lp" aria-label="Project panel">
      <div className="lp-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} title={t.label} onClick={() => set({ leftTab: t.id })}>
            {t.icon}
            <span>{t.label}</span>
            {t.id === 'check' && blockers > 0 && <span className="lp-tab-badge" aria-label={`${blockers} to fix`}>{blockers}</span>}
          </button>
        ))}
      </div>
      <div className="lp-body">
        {tab === 'layers' && (
          <>
            <Pages />
            <LayerTree />
          </>
        )}
        {tab === 'insert' && <InsertPanel />}
        {tab === 'assets' && <AssetsPanel />}
        {tab === 'check' && <QualityPanel />}
        {tab === 'learn' && <LearnPanel />}
      </div>
    </aside>
  )
}

// ------------------------------------------------------------------ pages
function Pages() {
  const pages = useProject((s) => s.doc!.pages)
  const pageId = useUI((s) => s.pageId)
  const set = useUI((s) => s.set)
  const [open, setOpen] = useState(true)
  return (
    <div className="lp-group">
      <div className="lp-group-head">
        <button className="lp-group-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Pages
        </button>
        <button
          className="icon-btn sm"
          title="Add page"
          aria-label="Add page"
          onClick={async () => {
            const name = await askText({ title: 'New page', label: 'Page name', value: 'About', confirm: 'Add page' })
            if (name?.trim()) addPage(name.trim())
          }}
        >
          <Plus size={13} />
        </button>
      </div>
      {open && (
        <ul className="page-list">
          {pages.map((p) => (
            <li key={p.id} className={p.id === pageId ? 'is-sel' : ''}>
              <button className="page-btn" onClick={() => set({ pageId: p.id, selection: [], playhead: 0 })}>
                <File size={13} />
                <span>{p.name}</span>
                <span className="page-slug">/{p.slug}</span>
              </button>
              {pages.length > 1 && (
                <button className="icon-btn sm page-del" title="Delete page" aria-label={`Delete ${p.name}`} onClick={async () => (await ask({ title: `Delete “${p.name}”?`, body: 'Its layers go with it. You can undo this with Ctrl+Z.', confirm: 'Delete page', danger: true })) && deletePage(p.id)}>
                  <Trash2 size={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ layers
function LayerTree() {
  const doc = useProject((s) => s.doc)!
  const pageId = useUI((s) => s.pageId)
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0]
  const root = doc.nodes[page.rootId]
  return (
    <div className="lp-group lp-layers">
      <div className="lp-group-head">
        <span className="lp-group-title">Layers</span>
        <button className="icon-btn sm" title="Add section" aria-label="Add section" onClick={() => addSection()}>
          <Rows3 size={13} />
        </button>
      </div>
      <ul className="tree" role="tree" aria-label="Layers">
        {root.children.map((c) => (
          <LayerRow key={c} id={c} depth={0} />
        ))}
      </ul>
    </div>
  )
}

let dragId: string | null = null

function LayerRow({ id, depth }: { id: string; depth: number }) {
  const node = useProject((s) => s.doc!.nodes[id]) as CrakenNode | undefined
  const selected = useUI((s) => s.selection.includes(id))
  const bp = useUI((s) => s.breakpoint)
  const [open, setOpen] = useState(depth < 1)
  const [editing, setEditing] = useState(false)
  const [drop, setDrop] = useState<null | 'before' | 'after' | 'inside'>(null)
  if (!node) return null
  const hidden = resolveStyle(node, bp).hidden
  const hasKids = node.children.length > 0
  const animated = node.animations.some((a) => a.enabled)

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const where = drop
    setDrop(null)
    if (!dragId || dragId === id || !where) return
    const doc = useProject.getState().doc!
    if (where === 'inside') {
      if (node.type !== 'frame') return
      moveTo(dragId, id, node.children.length)
    } else {
      const parent = doc.nodes[node.parent!]
      const idx = parent.children.indexOf(id) + (where === 'after' ? 1 : 0)
      moveTo(dragId, parent.id, idx)
    }
    dragId = null
  }

  return (
    <li role="treeitem" aria-selected={selected} aria-expanded={hasKids ? open : undefined}>
      <div
        className={`layer${node.props.component ? ' is-cmp' : node.props.instanceOf ? ' is-inst' : node.props.master ? ' is-mirror' : ''}${selected ? ' is-sel' : ''}${hidden ? ' is-hidden' : ''}${drop ? ` drop-${drop}` : ''}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={!editing}
        onDragStart={(e) => {
          dragId = id
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragOver={(e) => {
          if (!dragId || dragId === id) return
          e.preventDefault()
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
          const f = (e.clientY - r.top) / r.height
          setDrop(node.type === 'frame' && f > 0.3 && f < 0.7 ? 'inside' : f < 0.5 ? 'before' : 'after')
        }}
        onDragLeave={() => setDrop(null)}
        onDrop={onDrop}
        onClick={(e) => {
          const ui = useUI.getState()
          if (e.shiftKey) ui.select(ui.selection.includes(id) ? ui.selection.filter((x) => x !== id) : [...ui.selection, id])
          else ui.select([id])
        }}
        onMouseEnter={() => useUI.getState().set({ hovered: id })}
        onMouseLeave={() => useUI.getState().set({ hovered: null })}
        onDoubleClick={() => setEditing(true)}
      >
        <button className={`layer-caret${hasKids ? '' : ' none'}`} onClick={(e) => (e.stopPropagation(), setOpen(!open))} aria-label={open ? 'Collapse' : 'Expand'} tabIndex={hasKids ? 0 : -1}>
          {hasKids && (open ? <ChevronDown size={11} /> : <ChevronRight size={11} />)}
        </button>
        <span className="layer-icon">{node.props.component ? <ComponentIcon size={13} /> : node.props.instanceOf ? <Diamond size={12} /> : node.type === 'shape' && node.props.shape === 'ellipse' ? <Circle size={13} /> : TYPE_ICON[node.type]}</span>
        {editing ? (
          <input
            className="input layer-input"
            autoFocus
            defaultValue={node.name}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'Escape') setEditing(false)
            }}
            onBlur={(e) => {
              rename(id, e.target.value)
              setEditing(false)
            }}
          />
        ) : (
          <span className="layer-name">{node.name}</span>
        )}
        {animated && <span className="layer-motion" title="Animated" />}
        <span className="layer-tools">
          <button className="icon-btn sm" aria-label={node.locked ? 'Unlock' : 'Lock'} title={node.locked ? 'Unlock' : 'Lock'} onClick={(e) => (e.stopPropagation(), setLocked(id, !node.locked))}>
            {node.locked ? <Lock size={11} /> : <Unlock size={11} />}
          </button>
          <button className="icon-btn sm" aria-label={hidden ? 'Show' : 'Hide'} title={hidden ? 'Show on this breakpoint' : 'Hide on this breakpoint'} onClick={(e) => (e.stopPropagation(), toggleHidden(id))}>
            {hidden ? <EyeOff size={11} /> : <Eye size={11} />}
          </button>
        </span>
        {node.locked && <Lock size={10} className="layer-locked" />}
      </div>
      {hasKids && open && (
        <ul role="group">
          {node.children.map((c) => (
            <LayerRow key={c} id={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

// ------------------------------------------------------------------ insert
const ELEMENTS: { label: string; icon: ReactNode; key?: string; run: () => void }[] = [
  { label: 'Section', icon: <Rows3 size={18} />, run: () => addSection() },
  { label: 'Frame', icon: <Frame size={18} />, key: 'F', run: () => addNode('frame') },
  { label: 'Heading', icon: <Type size={18} />, run: () => addNode('text', { name: 'Heading', props: { text: 'A heading with intent', tag: 'h2' }, style: { fontSize: 56, fontWeight: 700, lineHeight: 1.05, w: 640 } }) },
  { label: 'Text', icon: <Type size={14} />, key: 'T', run: () => addNode('text') },
  { label: 'Button', icon: <MousePointerClick size={18} />, key: 'B', run: () => addNode('button') },
  { label: 'Rectangle', icon: <Square size={18} />, key: 'R', run: () => addNode('shape', { props: { shape: 'rect' } }) },
  { label: 'Ellipse', icon: <Circle size={18} />, key: 'O', run: () => addNode('shape', { name: 'Ellipse', props: { shape: 'ellipse' } }) },
  { label: '3D object', icon: <Box size={18} />, key: '3', run: () => addNode('scene3d') },
  {
    label: 'Image',
    icon: <ImageIcon size={18} />,
    run: async () => {
      const files = await pickFiles('image/*')
      if (!files.length) return addNode('image')
      const { assets, errors } = await importFiles(files)
      errors.forEach((e) => toast(e, 'error'))
      if (assets[0]) addNode('image', { props: { src: `asset:${assets[0].id}`, alt: '' }, name: assets[0].name })
    },
  },
  { label: 'Video', icon: <Film size={18} />, run: () => addNode('video') },
]

function InsertPanel() {
  const doc = useProject((s) => s.doc)!
  const pageId = useUI((s) => s.pageId)
  const theme = currentTheme(doc)
  const addBlock = (id: string) => {
    const page = doc.pages.find((p) => p.id === pageId)
    if (!page) return
    const block = BLOCKS.find((b) => b.id === id)!
    const sub = block.make(theme)
    const sel = useUI.getState().selection[0]
    const root = doc.nodes[page.rootId]
    const idx = sel ? root.children.indexOf(sel) : -1
    useProject.getState().commit(`Add ${block.name}`, (d) => insertBlock(d, page.rootId, sub, idx >= 0 ? idx + 1 : undefined))
    useUI.getState().select([sub.rootId])
    requestAnimationFrame(() => document.querySelector(`[data-node="${sub.rootId}"]`)?.scrollIntoView?.({ block: 'center' }))
  }
  return (
    <div className="ins">
      <h3 className="lp-h">
        <Shapes size={13} /> Elements
      </h3>
      <div className="ins-grid">
        {ELEMENTS.map((e) => (
          <button key={e.label} className="ins-item" onClick={e.run} title={e.key ? `${e.label} (${e.key})` : e.label}>
            {e.icon}
            <span>{e.label}</span>
          </button>
        ))}
      </div>
      <h3 className="lp-h">
        <Sparkle size={13} /> Decorative shapes
      </h3>
      <ShapeLibrary accent={theme.accent} />
      <ComponentLibrary />
      <h3 className="lp-h">
        <LayoutTemplate size={13} /> Sections
      </h3>
      <p className="hint">Styled to match this site. Hover to see the motion; everything stays editable.</p>
      <div className="ins-blocks">
        {BLOCKS.map((b) => (
          <BlockCard key={b.id} id={b.id} name={b.name} description={b.description} theme={theme} fonts={doc.settings.fonts} onAdd={() => addBlock(b.id)} />
        ))}
      </div>
    </div>
  )
}

/** A section block shown as it will look on this site, with its motion playing on hover. */
function BlockCard({ id, name, description, theme, fonts, onAdd }: { id: string; name: string; description: string; theme: Theme; fonts: string[]; onAdd: () => void }) {
  const [hot, setHot] = useState(false)
  const preview = useMemo(() => blockPreviewProject(id, theme, fonts), [id, theme, fonts])
  return (
    <button
      className="ins-block"
      onClick={onAdd}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      aria-label={`Add ${name} section: ${description}`}
    >
      <LivePreview project={preview.project} page={preview.project.pages[0]} height={preview.height} playing={hot} />
      <span className="ins-block-text">
        <b>{name}</b>
        <span>{description}</span>
      </span>
    </button>
  )
}

/** The project's own components. Click to place a copy that stays in sync with its main. */
function ComponentLibrary() {
  const doc = useProject((s) => s.doc)!
  const sets = useMemo(() => componentSets(doc), [doc])
  return (
    <>
      <h3 className="lp-h">
        <ComponentIcon size={13} /> Components
      </h3>
      {sets.length === 0 ? (
        <p className="hint ins-cmp-empty">Select any layer and press Ctrl+Alt+K to make it a component. Copies you place from here update when you edit the main.</p>
      ) : (
        <div className="ins-cmps">
          {sets.map((s) => (
            <button key={s.set} className="ins-cmp" onClick={() => insertInstance(s.variants[0].id)} title={`Insert ${s.name}`}>
              <span className="ins-cmp-ico"><ComponentIcon size={14} /></span>
              <span className="ins-cmp-text">
                <b>{s.name}</b>
                <span>{s.variants.length > 1 ? `${s.variants.length} variants · ${Object.keys(s.properties).join(', ')}` : 'Single component'}</span>
              </span>
              <Plus size={13} className="ins-cmp-add" />
            </button>
          ))}
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------------ assets
function AssetsPanel() {
  const assets = useProject((s) => s.doc!.assets)
  const doc = useProject((s) => s.doc)!
  const [over, setOver] = useState(false)
  const list = Object.values(assets)
  const used = referencedAssets(doc)
  const upload = async (files: FileList | File[]) => {
    const { assets: added, errors } = await importFiles(files)
    errors.forEach((e) => toast(e, 'error'))
    if (added.length) toast(`Added ${added.length} file${added.length > 1 ? 's' : ''}`, 'ok')
  }
  const insert = (id: string) => {
    const a = assets[id]
    if (a.kind === 'image') addNode('image', { props: { src: `asset:${id}`, alt: '' }, name: a.name })
    else if (a.kind === 'video') addNode('video', { props: { src: `asset:${id}`, autoplay: true, loop: true, muted: true }, name: a.name })
    else if (a.kind === 'model') {
      const nid = addNode('scene3d', { name: a.name })
      if (nid) useProject.getState().commit('Use model', (d) => Object.assign(d.nodes[nid].props.scene!, { source: 'model', modelAssetId: id }))
    }
  }
  const [kind, setKind] = useState<AssetFilter>('all')
  const counts = { all: list.length, image: 0, video: 0, model: 0 } as Record<AssetFilter, number>
  for (const a of list) if (a.kind in counts) counts[a.kind as AssetFilter]++
  const shown = list.filter((a) => kind === 'all' || a.kind === kind)
  const browse = async () => upload(await pickFiles('image/*,video/mp4,video/webm,.glb', true))
  return (
    <div
      className={`assets${over ? ' is-over' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setOver(true)
        }
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        upload(e.dataTransfer.files)
      }}
    >
      <button className={`drop-zone${list.length ? ' is-compact' : ''}`} onClick={browse}>
        <span className="dz-icons" aria-hidden="true">
          <span><ImageIcon size={15} /></span>
          <span><Film size={15} /></span>
          <span><Box size={15} /></span>
        </span>
        <span className="dz-title">{over ? 'Drop to add' : list.length ? 'Add more files' : 'Drop files or browse'}</span>
        {!list.length && <span className="dz-sub">Images, MP4 or WebM video, and .glb 3D models. Photos are optimised and stay on this device until you publish.</span>}
        <span className="dz-formats" aria-hidden="true">
          {['PNG', 'JPG', 'WEBP', 'SVG', 'MP4', 'GLB'].map((f) => (
            <span key={f}>{f}</span>
          ))}
        </span>
      </button>
      {list.length > 0 && (
        <>
          <div className="asset-filters" role="tablist" aria-label="Asset type">
            {ASSET_FILTERS.map(([k, label]) => (
              <button key={k} role="tab" className="chip" aria-selected={kind === k} onClick={() => setKind(k)} disabled={!counts[k] && k !== 'all'}>
                {label} <span className="chip-n">{counts[k]}</span>
              </button>
            ))}
          </div>
          <div className="asset-grid">
            {shown.map((a) => (
              <div key={a.id} className="asset">
                <button className="asset-thumb" onClick={() => insert(a.id)} title={`Insert ${a.name}`}>
                  {a.kind === 'image' ? <img src={a.data} alt="" /> : a.kind === 'video' ? <Film size={22} /> : <Box size={22} />}
                  <span className="asset-kind">{a.kind === 'model' ? '3D' : a.kind === 'video' ? 'Video' : ''}</span>
                  <span className="asset-insert">
                    <Plus size={12} /> Insert
                  </span>
                </button>
                <div className="asset-meta">
                  <span className="asset-name" title={a.name}>
                    {a.name}
                  </span>
                  <span className="asset-size">
                    {fmtBytes(a.size)}
                    {used.has(a.id) && <span className="asset-used">In use</span>}
                  </span>
                </div>
                <button
                  className="icon-btn sm asset-del"
                  aria-label={`Delete ${a.name}`}
                  title={used.has(a.id) ? 'In use on the canvas' : 'Delete'}
                  disabled={used.has(a.id)}
                  onClick={() => useProject.getState().commit('Delete asset', (d) => void delete d.assets[a.id])}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

type AssetFilter = 'all' | 'image' | 'video' | 'model'
const ASSET_FILTERS: [AssetFilter, string][] = [
  ['all', 'All'],
  ['image', 'Images'],
  ['video', 'Video'],
  ['model', '3D'],
]

// ------------------------------------------------------------------ learn
function LearnPanel() {
  const doc = useProject((s) => s.doc)!
  const nodes = Object.values(doc.nodes)
  const steps: { title: string; body: string; done: boolean; action?: { label: string; run: () => void } }[] = [
    {
      title: 'Find your way around',
      body: 'Scroll to pan, hold Ctrl/Cmd and scroll to zoom. Press Shift+1 to fit the page. Hold Space and drag to move the canvas.',
      done: true,
    },
    {
      title: 'Write a headline',
      body: 'Press T, click inside a section, and type. Double-click any text later to edit it.',
      done: nodes.some((n) => n.type === 'text' && n.props.text !== 'Write something worth reading'),
      action: { label: 'Add heading', run: () => ELEMENTS[2].run() },
    },
    {
      title: 'Set type with care',
      body: 'Pick a display font for headings and a calm one for body text. Keep body text 16–20px with a line height around 1.5.',
      done: new Set(nodes.filter((n) => n.type === 'text').map((n) => n.style.fontFamily)).size >= 2,
    },
    {
      title: 'Make something move',
      body: 'Select an element, open the Motion tab and try an entrance. Change duration and easing until it feels calm, not busy.',
      done: nodes.some((n) => n.animations.length > 0),
      action: { label: 'Open Motion', run: () => useUI.getState().set({ rightTab: 'motion' }) },
    },
    {
      title: 'Edit keyframes',
      body: 'Press M to open the timeline. Drag a diamond to change when it happens; click it to change its value and curve.',
      done: nodes.some((n) => n.animations.some((a) => a.params === null && a.tracks.length > 0)),
      action: { label: 'Open timeline', run: () => useUI.getState().set({ timelineOpen: true }) },
    },
    {
      title: 'Add a 3D object',
      body: 'Press 3 and click. Try the 3D motion presets, then the material sliders. Upload your own .glb from Blender for real products.',
      done: nodes.some((n) => n.type === 'scene3d'),
      action: { label: 'Add 3D', run: () => addNode('scene3d') },
    },
    {
      title: 'Check every screen size',
      body: 'Switch to Tablet and Mobile at the top. Use Auto-arrange, then fine-tune. Changes there only affect that size and smaller.',
      done: nodes.some((n) => n.overrides.mobile && Object.keys(n.overrides.mobile).length > 0),
    },
    {
      title: 'Publish',
      body: 'Press Publish to download your site or put it live on Vercel, Netlify or GitHub Pages under your own name.',
      done: !!localStorage.getItem(`craken-published-${doc.id}`),
      action: { label: 'Publish', run: () => useUI.getState().set({ dialog: 'publish' }) },
    },
  ]
  const done = steps.filter((s) => s.done).length
  const current = steps.findIndex((s) => !s.done)
  const [openStep, setOpenStep] = useState<number | null>(null)
  const expanded = openStep ?? current
  const pct = done / steps.length
  return (
    <div className="learn">
      <div className="learn-head">
        <svg className="learn-ring" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="16" />
          <circle cx="20" cy="20" r="16" className="learn-ring-on" style={{ strokeDashoffset: 100.5 * (1 - pct) }} />
        </svg>
        <div>
          <b>{current === -1 ? 'You know the studio' : 'Your first site, step by step'}</b>
          <span>
            {done} of {steps.length} done{current !== -1 ? ` · next: ${steps[current].title.toLowerCase()}` : ''}
          </span>
        </div>
      </div>
      <ol className="learn-steps">
        {steps.map((s, i) => {
          const open = i === expanded
          return (
            <li key={i} className={`${s.done ? 'is-done' : ''}${open ? ' is-open' : ''}${i === current ? ' is-current' : ''}`}>
              <button className="learn-row" aria-expanded={open} onClick={() => setOpenStep(open ? -2 : i)}>
                <span className="learn-check">{s.done ? <Check size={11} strokeWidth={3} /> : i + 1}</span>
                <b>{s.title}</b>
                <ChevronDown size={13} className="learn-chev" />
              </button>
              {open && (
                <div className="learn-body">
                  <p>{s.body}</p>
                  {s.action && !s.done && (
                    <button className="btn btn-primary" onClick={s.action.run}>
                      {s.action.label}
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <h3 className="lp-h">Craft notes</h3>
      <ul className="learn-notes">
        <li>Animate transform and opacity. They stay smooth on phones.</li>
        <li>Entrances: ease-out, 0.5–0.9s. Hover: 0.15–0.3s. Loops: slow and subtle.</li>
        <li>One idea per screen. Leave room around your headline.</li>
        <li>Visitors who prefer reduced motion see the finished state automatically.</li>
      </ul>
    </div>
  )
}

