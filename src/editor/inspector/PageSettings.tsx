import { ImagePlus } from 'lucide-react'
import { importFiles, pickFiles } from '../../lib/assets'
import { resolveStyle } from '../../model/factory'
import { setStyle, updatePage } from '../../store/ops'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { ColorField, NumberField, Row, Section } from '../controls/controls'
import { toast } from '../toast'
import { DeferredText } from './ContentSection'
import { StyleKits } from './StyleKits'

export function PageSettings() {
  const doc = useProject((s) => s.doc)!
  const pageId = useUI((s) => s.pageId)
  const bp = useUI((s) => s.breakpoint)
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0]
  const root = doc.nodes[page.rootId]
  const rs = resolveStyle(root, bp)
  const setSettings = (patch: Partial<typeof doc.settings>, label = 'Site settings') =>
    useProject.getState().commit(label, (d) => void Object.assign(d.settings, patch))

  return (
    <div>
      <Section title="Page" id="page">
        <DeferredText label="Name" value={page.name} onCommit={(name) => updatePage(page.id, { name })} />
        {page.slug !== '' && <DeferredText label="Address" value={page.slug} onCommit={(slug) => updatePage(page.id, { slug })} />}
        {page.slug === '' && <p className="hint">This is the home page, published at the site root.</p>}
        <DeferredText label="Search title" value={page.title} onCommit={(title) => updatePage(page.id, { title })} />
        <DeferredText label="Search description" multiline value={page.description} placeholder="One or two sentences shown in search results and link previews." onCommit={(description) => updatePage(page.id, { description })} />
        {rs.layout !== 'stack' && (
          <Row label="Height">
            <NumberField value={rs.h} min={200} unit="px" onCommit={(h) => setStyle([root.id], { h }, 'Page height')} />
          </Row>
        )}
      </Section>
      <StyleKits />
      <Section title="Site" id="site">
        <DeferredText label="Site name" value={doc.settings.siteName} onCommit={(siteName) => setSettings({ siteName })} />
        <Row label="Background">
          <ColorField
            label="Site background"
            value={doc.settings.background}
            onCommit={(background) =>
              useProject.getState().commit('Site background', (d) => {
                d.settings.background = background
                for (const p of d.pages) d.nodes[p.rootId].style.fill = background
              })
            }
          />
        </Row>
        <Row label="Language">
          <DeferredText value={doc.settings.lang} placeholder="en" onCommit={(lang) => setSettings({ lang: lang.trim() || 'en' })} />
        </Row>
        <DeferredText label="Custom domain" value={doc.settings.customDomain} placeholder="www.example.com" onCommit={(customDomain) => setSettings({ customDomain: customDomain.trim() })} />
        <div className="media-row">
          <span className="label">Favicon</span>
          <button
            className="btn"
            onClick={async () => {
              const files = await pickFiles('image/png,image/svg+xml,image/x-icon')
              if (!files.length) return
              const { assets, errors } = await importFiles(files)
              errors.forEach((e) => toast(e, 'error'))
              if (assets[0]) setSettings({ favicon: `asset:${assets[0].id}` }, 'Set favicon')
            }}
          >
            <ImagePlus size={13} /> {doc.settings.favicon ? 'Replace' : 'Upload'}
          </button>
        </div>
      </Section>
      <p className="hint pad">Select anything on the canvas to edit its design and motion. Press ? for keyboard shortcuts.</p>
    </div>
  )
}
