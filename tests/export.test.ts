import { describe, expect, it } from 'vitest'
import { createNode, createProject } from '../src/model/factory'
import { insertNode } from '../src/model/tree'
import { BASE_CSS, compileBreakpointCSS, compileSiteCSS, nodeDecls } from '../src/export/css'
import { exportSite, motionEntries } from '../src/export/exportSite'
import { safeHref } from '../src/export/html'
import { animationFromPreset, presetById } from '../src/motion/presets'
import { migrate } from '../src/model/migrate'

const ASSETS = { runtimeJS: '/*rt*/', sceneJS: '/*scene*/', threeFiles: { 'three.module.js': '/*three*/' }, threeLicense: 'MIT' }

function sample() {
  const p = createProject('Test site')
  const page = p.pages[0]
  const section = p.nodes[p.nodes[page.rootId].children[0]]
  const h = createNode('text', { x: 144, y: 100, w: 720, fontSize: 64 }, { text: 'Hello <world>', tag: 'h1' })
  h.animations.push(animationFromPreset(presetById('fade-slide')!))
  insertNode(p, h, section.id)
  const b = createNode('button', { x: 144, y: 300 }, { href: 'javascript:alert(1)' })
  insertNode(p, b, section.id)
  return { p, page, section, h, b }
}

describe('style compiler', () => {
  it('positions free children as % of the parent design width', () => {
    const { p, h } = sample()
    const d = nodeDecls(p, h, 'desktop')
    expect(d.position).toBe('absolute')
    expect(d.left).toBe('10%')
    expect(d.width).toBe('50%')
    expect(d.top).toBe('100px')
  })
  it('breakpoint overrides cascade desktop → tablet → mobile', () => {
    const { p, h } = sample()
    h.overrides.tablet = { fontSize: 48 }
    h.overrides.mobile = { y: 40 }
    expect(nodeDecls(p, h, 'tablet')['font-size']).toBe('48px')
    expect(nodeDecls(p, h, 'mobile')['font-size']).toBe('48px')
    expect(nodeDecls(p, h, 'mobile').top).toBe('40px')
  })
  it('site CSS emits only changed declarations inside media queries', () => {
    const { p, page, h } = sample()
    h.overrides.mobile = { fontSize: 32 }
    const css = compileSiteCSS(p, page)
    expect(css).toMatch(/@media \(max-width:599px\)\{[\s\S]*\.n-[a-z0-9]+\{[^}]*font-size:32px/)
    expect(css).toContain(`html.ck-js:not(.ck-ready) .n-${h.id}{opacity:0}`)
  })
  it('editor CSS has no media queries', () => {
    const { p, page } = sample()
    expect(compileBreakpointCSS(p, page, 'tablet')).not.toContain('@media')
  })
  it('base resets never outrank a node class (button colours survive)', () => {
    // a reset like `a.ck{color:inherit}` is (0,1,1) and beats `.n-id{color}` at (0,1,0)
    const selectors = BASE_CSS.split('}').map((r) => r.split('{')[0].trim())
    for (const sel of selectors.filter((s) => /(^|,)\s*[a-z]+\.ck\b/.test(s))) expect(sel).toMatch(/^:where\(/)
  })
})

describe('site export', () => {
  it('produces semantic, escaped, sanitised HTML with motion data', () => {
    const { p, page } = sample()
    const files = exportSite(p, ASSETS)
    const html = files.get('index.html') as string
    expect(html).toContain('<h1 class="ck n-')
    expect(html).toContain('Hello &lt;world&gt;')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('id="ck-motion"')
    expect(html).toContain('assets/craken.js')
    expect(files.get('assets/craken.js')).toBe('/*rt*/')
    expect(files.has('assets/craken-scene.js')).toBe(false)
    expect(motionEntries(p, page)).toHaveLength(1)
  })
  it('includes three.js and an import map only when a page has 3D', () => {
    const { p, section } = sample()
    insertNode(p, createNode('scene3d'), section.id)
    const files = exportSite(p, ASSETS)
    expect(files.get('index.html')).toContain('type="importmap"')
    expect(files.get('assets/three/three.module.js')).toBe('/*three*/')
    expect(String(files.get('THIRD_PARTY_NOTICES.txt'))).toContain('three.js')
  })
  it('sub-pages use folder index files with relative asset paths', () => {
    const { p } = sample()
    const root = createNode('frame')
    p.nodes[root.id] = root
    p.pages.push({ id: 'pg_2', name: 'About', slug: 'about', rootId: root.id, title: 'About', description: '' })
    const n = createNode('text')
    n.animations.push(animationFromPreset(presetById('fade-in')!))
    insertNode(p, n, root.id)
    const files = exportSite(p, ASSETS)
    expect(files.get('about/index.html')).toContain('src="../assets/craken.js"')
  })
  it('custom domain adds CNAME, canonical and sitemap', () => {
    const { p } = sample()
    p.settings.customDomain = 'https://example.org/'
    const files = exportSite(p, ASSETS)
    expect(files.get('CNAME')).toBe('example.org\n')
    expect(files.get('index.html')).toContain('rel="canonical" href="https://example.org/"')
    expect(files.has('sitemap.xml')).toBe(true)
  })
  it('motion JSON cannot break out of its script tag', () => {
    const { p, h } = sample()
    h.animations[0].name = '</script><script>alert(1)</script>'
    const html = exportSite(p, ASSETS).get('index.html') as string
    expect(html).not.toContain('</script><script>alert(1)')
  })
})

describe('safety and migration', () => {
  it('rejects dangerous link schemes', () => {
    expect(safeHref('javascript:alert(1)')).toBe('#')
    expect(safeHref('data:text/html,x')).toBe('#')
    expect(safeHref('https://a.b')).toBe('https://a.b')
    expect(safeHref('/about')).toBe('/about')
    expect(safeHref('mailto:a@b.c')).toBe('mailto:a@b.c')
  })
  it('migrate fills new fields and rejects junk', () => {
    const { p, h } = sample()
    const old = JSON.parse(JSON.stringify(p))
    delete old.nodes[h.id].style.backdropBlur
    delete old.settings.fonts
    const m = migrate(old)
    expect(m.nodes[h.id].style.backdropBlur).toBe(0)
    expect(m.settings.fonts).toEqual(['Inter'])
    expect(() => migrate({} as never)).toThrow()
  })
})
