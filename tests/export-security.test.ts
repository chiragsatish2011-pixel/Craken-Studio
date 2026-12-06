import { describe, expect, it } from 'vitest'
import { cssValue } from '../src/export/css'
import { renderPageHTML } from '../src/export/exportSite'
import { safeHref, safeSrc } from '../src/export/html'
import { createNode, createProject } from '../src/model/factory'
import type { CrakenNode, Project } from '../src/model/types'

/**
 * A project file can come from anyone (a shared backup, a template). These tests
 * pin that nothing in one can make a published page, or the editor canvas, run
 * script. Each payload was a confirmed hole before the guards were added.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const any = (x: unknown) => x as any

function hostile(): Project {
  const p = createProject('x')
  const page = p.pages[0]
  const root = p.nodes[page.rootId]
  const add = (n: CrakenNode) => {
    p.nodes[n.id] = n
    n.parent = root.id
    root.children.push(n.id)
  }
  add(createNode('text', any({ color: `red;}</style><script>alert('css')</script>`, fontFamily: `Inter'</style><script>alert('font')</script>` }), { text: '<img src=x onerror=alert(1)>' }))
  add(createNode('image', any({ fill: 'url(javascript:alert(1))' }), any({ src: 'javascript:alert(2)', alt: '"><script>alert(3)</script>' })))
  add(createNode('button', {}, any({ text: 'Go', href: 'java\nscript:alert(4)' })))
  p.settings.background = '#fff}</style><script>alert(6)</script>'
  page.title = '</title><script>alert(7)</script>'
  return p
}

describe('export security', () => {
  it('a hostile project renders without any script', () => {
    const p = hostile()
    const html = renderPageHTML(p, p.pages[0], { prefix: '', hasMotion: false, hasScene: false })
    expect(html).not.toMatch(/<script>alert/i)
    expect(html).not.toMatch(/javascript:/i)
    // the words may appear as escaped text; a real tag with a handler may not
    expect(html).not.toMatch(/<img[^>]*onerror/i)
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('links: control characters cannot smuggle a script scheme', () => {
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', 'java\tscript:x', '\u0001javascript:x', 'data:text/html,x', 'vbscript:x'])
      expect(safeHref(bad), JSON.stringify(bad)).toBe('#')
    for (const ok of ['https://example.com', '/about', '#work', 'mailto:a@b.c', 'tel:+100', 'about.html'])
      expect(safeHref(ok)).toBe(ok)
  })

  it('media: only web, relative and inline media sources', () => {
    for (const bad of ['javascript:alert(2)', 'java\nscript:x', 'data:text/html,<script>', 'file:///etc/passwd']) expect(safeSrc(bad), bad).toBe('')
    for (const ok of ['https://cdn.example.com/a.jpg', 'assets/a.png', '/a.mp4', 'data:image/svg+xml,%3Csvg%3E', 'blob:http://x/1']) expect(safeSrc(ok)).toBe(ok)
  })

  it('css values cannot end a rule or the style element, but real values survive', () => {
    expect(cssValue('red;}</style><script>x</script>')).not.toMatch(/[;{}<>]/)
    expect(cssValue('url(javascript:alert(1))')).not.toMatch(/javascript/i)
    for (const ok of ['#1a1d27', 'rgb(1 2 3 / 50%)', 'linear-gradient(90deg, #fff 0%, #000 100%)', '"Instrument Serif", ui-sans-serif, system-ui, sans-serif', 'cubic-bezier(0.16, 1, 0.3, 1)'])
      expect(cssValue(ok)).toBe(ok)
  })
})
