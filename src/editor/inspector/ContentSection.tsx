import { ImagePlus, Link2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { importFiles, pickFiles } from '../../lib/assets'
import type { CrakenNode } from '../../model/types'
import { setProps, setStyle } from '../../store/ops'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { Row, Section, Select, Toggle } from '../controls/controls'
import { toast } from '../toast'

/** Content fields: text, links, media sources, accessibility text. */
export function ContentSection({ node }: { node: CrakenNode }) {
  const assets = useProject((s) => s.doc!.assets)
  const pages = useProject((s) => s.doc!.pages)
  const bp = useUI((s) => s.breakpoint)

  if (node.type === 'text' || node.type === 'button') {
    return (
      <Section title="Content" id="content">
        <DeferredText label="Text" multiline={node.type === 'text'} value={node.props.text ?? ''} onCommit={(text) => setProps([node.id], { text }, 'Edit text')} />
        {node.type === 'button' && (
          <>
            <Row label={<Link2 size={12} />}>
              <LinkField value={node.props.href ?? ''} pages={pages} onCommit={(href) => setProps([node.id], { href }, 'Edit link')} />
            </Row>
            <Toggle checked={!!node.props.newTab} onChange={(v) => setProps([node.id], { newTab: v })} label="Open in new tab" />
          </>
        )}
      </Section>
    )
  }

  if (node.type === 'image' || node.type === 'video') {
    const kind = node.type
    const options = Object.values(assets).filter((a) => a.kind === kind)
    const current = node.props.src?.startsWith('asset:') ? node.props.src.slice(6) : ''
    const upload = async () => {
      const files = await pickFiles(kind === 'image' ? 'image/*' : 'video/mp4,video/webm')
      if (!files.length) return
      const { assets: added, errors } = await importFiles(files)
      errors.forEach((e) => toast(e, 'error'))
      if (added[0]) setProps([node.id], { src: `asset:${added[0].id}` }, `Set ${kind}`)
    }
    return (
      <Section title={kind === 'image' ? 'Image' : 'Video'} id="media">
        <div className="media-row">
          <Select
            aria-label={`Choose ${kind}`}
            value={current || (node.props.src ? 'url' : '')}
            onChange={(v) => v && v !== 'url' && setProps([node.id], { src: `asset:${v}` }, `Set ${kind}`)}
            options={[
              { value: '', label: options.length ? `Choose from assets…` : 'No assets yet' },
              ...(node.props.src && !current ? [{ value: 'url', label: 'External URL' }] : []),
              ...options.map((a) => ({ value: a.id, label: a.name })),
            ]}
          />
          <button className="btn" onClick={upload}>
            <ImagePlus size={13} /> Upload
          </button>
        </div>
        <DeferredText label="Or paste a URL" value={current ? '' : (node.props.src ?? '')} placeholder="https://…" onCommit={(src) => setProps([node.id], { src: src.trim() }, `Set ${kind} URL`)} />
        {kind === 'image' && (
          <DeferredText
            label="Alt text"
            value={node.props.alt ?? ''}
            placeholder="Describe the image for screen readers"
            onCommit={(alt) => setProps([node.id], { alt }, 'Edit alt text')}
          />
        )}
        <Row label="Fit">
          <Select
            aria-label="Object fit"
            value={node.style.objectFit}
            onChange={(v) => setStyle([node.id], { objectFit: v }, 'Image fit')}
            options={[
              { value: 'cover', label: 'Cover (crop)' },
              { value: 'contain', label: 'Contain' },
              { value: 'fill', label: 'Stretch' },
            ]}
          />
        </Row>
        {kind === 'video' && (
          <>
            <Toggle checked={!!node.props.autoplay} onChange={(v) => setProps([node.id], { autoplay: v })} label="Autoplay (muted)" />
            <Toggle checked={!!node.props.loop} onChange={(v) => setProps([node.id], { loop: v })} label="Loop" />
          </>
        )}
        {bp !== 'desktop' && <p className="hint">Media is shared across breakpoints; sizing and position can differ per breakpoint.</p>}
      </Section>
    )
  }
  return null
}

function LinkField({ value, pages, onCommit }: { value: string; pages: { id: string; name: string; slug: string }[]; onCommit: (v: string) => void }) {
  const pageLinks = pages.map((p) => ({ value: p.slug ? `/${p.slug}/` : '/', label: `Page: ${p.name}` }))
  const isPage = pageLinks.some((p) => p.value === value)
  return (
    <div className="link-field">
      <Select aria-label="Link to page" value={isPage ? value : ''} onChange={(v) => v && onCommit(v)} options={[{ value: '', label: 'Link to…' }, ...pageLinks, { value: '#', label: 'Nowhere (#)' }]} />
      <DeferredText value={value} placeholder="https://, mailto:, /page/ or #section" onCommit={onCommit} />
    </div>
  )
}

/** Text input that commits on blur/Enter, so typing is one undo step. */
export function DeferredText(p: { label?: string; value: string; onCommit: (v: string) => void; multiline?: boolean; placeholder?: string }) {
  const [v, setV] = useState(p.value)
  useEffect(() => setV(p.value), [p.value])
  const commit = () => v !== p.value && p.onCommit(v)
  const common = {
    className: 'input',
    value: v,
    placeholder: p.placeholder,
    'aria-label': p.label,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Enter' && (!p.multiline || e.metaKey || e.ctrlKey)) (e.target as HTMLElement).blur()
      if (e.key === 'Escape') setV(p.value)
    },
  }
  return (
    <label className="field">
      {p.label && <span className="label">{p.label}</span>}
      {p.multiline ? <textarea rows={3} {...common} /> : <input {...common} />}
    </label>
  )
}
