// @vitest-environment node
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hashText, safeResolve } from '../engine/fsutil.ts'
import { describeHtml, instrumentHtml, patchHtml } from '../engine/html.ts'
import { inspectorScript } from '../engine/inspector.ts'
import { instrumentJsx } from '../engine/jsx/instrument.ts'
import { describeJsx, NotEditable, patchJsx, type JsxContext } from '../engine/jsx/patch.ts'
import { scanProject } from '../engine/scan.ts'
import { startEngineServer, type EngineServer } from '../engine/server.ts'
import { applyTailwind } from '../engine/tailwind.ts'
import { parseLoc } from '../src/source/protocol.ts'

const FIX = resolve(import.meta.dirname, 'fixtures')
const ctx = (file: string, line: number, column: number, tailwind = false): JsxContext => ({ file, line, column, tailwind, componentUses: () => 1 })
/** Line/column of the n-th occurrence of `needle` in `code` (1-based, like the engine). */
function at(code: string, needle: string, n = 0) {
  let i = -1
  for (let k = 0; k <= n; k++) i = code.indexOf(needle, i + 1)
  const before = code.slice(0, i).split('\n')
  return { line: before.length, column: before[before.length - 1].length + 1 }
}

describe('JSX instrumentation', () => {
  const code = readFileSync(join(FIX, 'react-vite-portfolio/src/App.jsx'), 'utf8')
  it('tags host elements with their exact source location and leaves components alone', () => {
    const out = instrumentJsx(code, 'src/App.jsx')!.code
    const h1 = at(code, '<h1')
    expect(out).toContain(`<h1 data-ck-loc="src/App.jsx:${h1.line}:${h1.column}"`)
    expect(out).toContain('<Nav />')
    expect(out).not.toMatch(/<ProjectCard data-ck-loc/)
    expect(out).not.toMatch(/<> ?data-ck-loc/)
  })
  it('emits a source map and skips files without JSX', () => {
    expect(instrumentJsx(code, 'src/App.jsx')!.map.mappings.length).toBeGreaterThan(0)
    expect(instrumentJsx('export const x = 1', 'src/x.js')).toBeNull()
  })
})

describe('JSX source patching', () => {
  const code = readFileSync(join(FIX, 'react-vite-portfolio/src/App.jsx'), 'utf8')
  const h1 = at(code, '<h1')
  const p = at(code, '<p>')

  it('describes an element from its source', () => {
    const info = describeJsx(code, ctx('src/App.jsx', h1.line, h1.column), 'h')
    expect(info.tag).toBe('h1')
    expect(info.component).toBe('App')
    expect(info.text).toEqual({ kind: 'static', value: 'Designer and engineer.' })
    expect(info.style).toEqual({ 'font-size': '64', margin: '0' })
    expect(info.editable.text).toBe(true)
  })

  it('changes text with a minimal diff', () => {
    const out = patchJsx(code, ctx('src/App.jsx', p.line, p.column), { kind: 'text', value: 'I build calm, quick interfaces.' }).code
    const changed = out.split('\n').filter((l, i) => l !== code.split('\n')[i])
    expect(changed).toEqual(['        <p>I build calm, quick interfaces.</p>'])
  })

  it('escapes text that JSX cannot hold raw', () => {
    const out = patchJsx(code, ctx('src/App.jsx', p.line, p.column), { kind: 'text', value: 'Fast {and} <calm>' }).code
    expect(out).toContain('<p>{"Fast {and} <calm>"}</p>')
  })

  it('updates, adds and removes inline style properties in place', () => {
    let out = patchJsx(code, ctx('src/App.jsx', h1.line, h1.column), { kind: 'style', prop: 'font-size', value: '72px' }).code
    expect(out).toContain(`<h1 style={{ fontSize: "72px", margin: 0 }}>`)
    out = patchJsx(code, ctx('src/App.jsx', h1.line, h1.column), { kind: 'style', prop: 'color', value: '#ff0066' }).code
    expect(out).toContain(`style={{ fontSize: 64, margin: 0, color: "#ff0066" }}`)
    out = patchJsx(code, ctx('src/App.jsx', h1.line, h1.column), { kind: 'style', prop: 'margin', value: null }).code
    expect(out).toContain(`style={{ fontSize: 64 }}`)
    out = patchJsx(code, ctx('src/App.jsx', p.line, p.column), { kind: 'style', prop: 'text-align', value: 'center' }).code
    expect(out).toContain(`<p style={{ textAlign: "center" }}>I build`)
  })

  it('refuses to edit text that comes from code, and components', () => {
    const card = readFileSync(join(FIX, 'react-vite-portfolio/src/ProjectCard.jsx'), 'utf8')
    const h3 = at(card, '<h3')
    expect(describeJsx(card, ctx('src/ProjectCard.jsx', h3.line, h3.column), 'h').text).toEqual({ kind: 'dynamic', source: 'title' })
    expect(() => patchJsx(card, ctx('src/ProjectCard.jsx', h3.line, h3.column), { kind: 'text', value: 'x' })).toThrow(NotEditable)
    const nav = at(code, '<Nav')
    expect(() => patchJsx(code, ctx('src/App.jsx', nav.line, nav.column), { kind: 'text', value: 'x' })).toThrow(/component/)
  })

  it('rejects style values that could inject code', () => {
    expect(() => patchJsx(code, ctx('src/App.jsx', h1.line, h1.column), { kind: 'style', prop: 'color', value: 'red; } evil' })).toThrow(NotEditable)
    expect(() => patchJsx(code, ctx('src/App.jsx', h1.line, h1.column), { kind: 'style', prop: 'col}or', value: 'red' })).toThrow(NotEditable)
  })

  it('refuses a location that no longer points at an element', () => {
    expect(() => describeJsx(code, ctx('src/App.jsx', 1, 1), 'h')).toThrow(NotEditable)
  })
})

describe('Tailwind adapter', () => {
  it('replaces only the utility in the same group, keeping variants', () => {
    const r = applyTailwind('text-lg md:text-xl font-semibold text-slate-900', 'font-size', '18')!
    expect(r.className).toBe('text-[18px] md:text-xl font-semibold text-slate-900')
    expect(r.removed).toEqual(['text-lg'])
  })
  it('keeps colour, size and alignment utilities apart', () => {
    expect(applyTailwind('text-lg text-slate-900', 'color', '#ff0066')!.className).toBe('text-lg text-[#ff0066]')
    expect(applyTailwind('text-lg text-slate-900 text-left', 'text-align', 'center')!.className).toBe('text-lg text-slate-900 text-center')
    expect(applyTailwind('font-semibold', 'font-weight', '700')!.className).toBe('font-bold')
    expect(applyTailwind('px-8 py-24', 'padding', '16')!.className).toBe('p-[16px]')
    expect(applyTailwind('rounded-lg', 'border-radius', null)!.className).toBe('')
  })
  it('writes classes in a Tailwind project, inline styles when the class list is dynamic', () => {
    const code = readFileSync(join(FIX, 'react-tailwind/src/Hero.tsx'), 'utf8')
    const h1 = at(code, '<h1')
    const out = patchJsx(code, ctx('src/Hero.tsx', h1.line, h1.column, true), { kind: 'style', prop: 'font-size', value: '18px' })
    expect(out.code).toContain('className="text-[18px] md:text-xl font-semibold text-slate-900"')
    expect(out.summary).toMatch(/added text-\[18px\], removed text-lg/)
    const a = at(code, '<a ')
    const info = describeJsx(code, ctx('src/Hero.tsx', a.line, a.column, true), 'h')
    expect(info.strategy).toBe('inline-style')
    expect(patchJsx(code, ctx('src/Hero.tsx', a.line, a.column, true), { kind: 'style', prop: 'color', value: 'red' }).code).toContain('style={{ color: "red" }}')
  })
})

describe('HTML adapter', () => {
  const html = readFileSync(join(FIX, 'static-site/index.html'), 'utf8')
  it('instruments authored elements and injects the bridge before </body>', () => {
    const out = instrumentHtml(html, 'index.html', '<script>bridge</script>')
    const h1 = at(html, '<h1')
    expect(out).toContain(`<h1 data-ck-loc="index.html:${h1.line}:${h1.column}"`)
    expect(out).not.toMatch(/<head data-ck-loc/)
    expect(out).toMatch(/<script>bridge<\/script><\/body>/)
  })
  it('edits text and the style attribute without reformatting the page', () => {
    const lead = at(html, '<p class="lead"')
    let out = patchHtml(html, lead.line, lead.column, { kind: 'text', value: 'Bread & butter' }).code
    expect(out).toContain('<p class="lead">Bread &amp; butter</p>')
    out = patchHtml(html, lead.line, lead.column, { kind: 'style', prop: 'color', value: '#8a3b12' }).code
    expect(out).toContain('<p class="lead" style="color: #8a3b12">')
    const h1 = at(html, '<h1')
    out = patchHtml(html, h1.line, h1.column, { kind: 'style', prop: 'font-size', value: '48px' }).code
    expect(out).toContain('<h1 style="letter-spacing: -0.02em; font-size: 48px">')
    expect(out.length - html.length).toBe('; font-size: 48px'.length)
  })
  it('refuses text edits on elements that mix text and children', () => {
    const p = at(html, '<p>Open')
    expect(describeHtml(html, 'index.html', p.line, p.column, 'h').editable.text).toBe(false)
    expect(() => patchHtml(html, p.line, p.column, { kind: 'text', value: 'x' })).toThrow(NotEditable)
  })
})

describe('project scan', () => {
  it('recognises a React + Vite project, its components and how often they are used', async () => {
    const { report, uses } = await scanProject(join(FIX, 'react-vite-portfolio'))
    expect(report.framework).toBe('vite-react')
    expect(report.support.level).toBe('full')
    expect(report.depsInstalled).toBe(true) // resolves from this repo's node_modules
    expect(report.preview.mode).toBe('vite')
    expect(report.components.map((c) => c.name).sort()).toEqual(['App', 'Nav', 'ProjectCard'])
    expect(uses.get('ProjectCard')).toBe(2)
    expect(report.support.summary).toContain('3 components')
  })
  it('recognises Tailwind, TypeScript and react-router routes', async () => {
    const { report, tailwind } = await scanProject(join(FIX, 'react-tailwind'))
    expect(tailwind).toBe(true)
    expect(report.typescript).toBe(true)
    expect(report.routes).toEqual(['/', '/about'])
  })
  it('recognises a static site and its pages', async () => {
    const { report } = await scanProject(join(FIX, 'static-site'))
    expect(report.framework).toBe('static-html')
    expect(report.routes).toEqual(['/', '/about.html'])
    expect(report.counts.stylesheets).toBe(1)
    expect(report.counts.assets).toBe(1)
  })
})

describe('safety helpers', () => {
  it('never resolves outside the project or into generated folders', () => {
    const root = join(FIX, 'static-site')
    expect(() => safeResolve(root, '../react-tailwind/package.json')).toThrow()
    expect(() => safeResolve(root, 'C:/Windows/win.ini')).toThrow()
    expect(() => safeResolve(root, 'node_modules/x.js')).toThrow()
    expect(safeResolve(root, 'index.html')).toBe(join(root, 'index.html'))
  })
  it('parses locations, including paths with colons', () => {
    expect(parseLoc('src/App.jsx:12:5')).toEqual({ file: 'src/App.jsx', line: 12, column: 5 })
    expect(parseLoc('a:b/c.jsx:1:2')).toEqual({ file: 'a:b/c.jsx', line: 1, column: 2 })
    expect(parseLoc('nope')).toBeNull()
  })
  it('injects editor origins as data, not code', () => {
    const s = inspectorScript(["http://x');alert(1)//"])
    expect(s).toContain(JSON.stringify(JSON.stringify(["http://x');alert(1)//"])))
  })
})

describe('engine server', () => {
  const EDITOR = 'http://localhost:5173'
  let dir: string
  let s: EngineServer
  let base: string
  const call = async (path: string, init: RequestInit = {}, token = s.token) => {
    const res = await fetch(base + path, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', origin: EDITOR, ...init.headers } })
    return { status: res.status, body: await res.json() }
  }

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'craken-engine-'))
    cpSync(join(FIX, 'static-site'), dir, { recursive: true })
    s = await startEngineServer({ root: dir, editorOrigins: [EDITOR] })
    base = `http://127.0.0.1:${s.port}`
  })
  afterAll(async () => {
    await s.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('rejects calls without the token, from other origins and with a foreign Host', async () => {
    expect((await call('/api/info', {}, 'wrong')).status).toBe(401)
    expect((await call('/api/info', { headers: { origin: 'https://evil.example' } })).status).toBe(403)
    const { request } = await import('node:http')
    const status = await new Promise<number>((r) => {
      const req = request({ host: '127.0.0.1', port: s.port, path: '/api/info', headers: { host: 'evil.example', authorization: `Bearer ${s.token}` } }, (res) => r(res.statusCode!))
      req.end()
    })
    expect(status).toBe(403)
  })

  it('writes an edit into the real file, then undoes it', async () => {
    const html = readFileSync(join(dir, 'index.html'), 'utf8')
    const lead = at(html, '<p class="lead"')
    const loc = `index.html:${lead.line}:${lead.column}`
    const el = await call(`/api/element?loc=${encodeURIComponent(loc)}`)
    expect(el.status).toBe(200)
    expect(el.body.text).toEqual({ kind: 'static', value: 'Bread baked before sunrise, every day.' })

    const dry = await call('/api/edit', { method: 'POST', body: JSON.stringify({ loc, hash: el.body.hash, op: { kind: 'text', value: 'Fresh daily.' }, dryRun: true }) })
    expect(dry.body.diff).toContain('+      <p class="lead">Fresh daily.</p>')
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(html) // review mode writes nothing

    const done = await call('/api/edit', { method: 'POST', body: JSON.stringify({ loc, hash: el.body.hash, op: { kind: 'text', value: 'Fresh daily.' } }) })
    expect(done.status).toBe(200)
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain('<p class="lead">Fresh daily.</p>')
    expect(done.body.hash).toBe(hashText(readFileSync(join(dir, 'index.html'), 'utf8')))

    const undo = await call('/api/undo', { method: 'POST', body: '{}' })
    expect(undo.status).toBe(200)
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(html)
  })

  it('refuses to overwrite a file changed outside Craken', async () => {
    const html = readFileSync(join(dir, 'index.html'), 'utf8')
    const lead = at(html, '<p class="lead"')
    const loc = `index.html:${lead.line}:${lead.column}`
    const el = await call(`/api/element?loc=${encodeURIComponent(loc)}`)
    const external = html.replace('Northwind Bakery</h1>', 'Northwind Bakery &amp; Cafe</h1>')
    writeFileSync(join(dir, 'index.html'), external) // e.g. saved from VS Code
    const r = await call('/api/edit', { method: 'POST', body: JSON.stringify({ loc, hash: el.body.hash, op: { kind: 'text', value: 'Mine' } }) })
    expect(r.status).toBe(409)
    expect(r.body.code).toBe('conflict')
    expect(r.body.hash).toBe(hashText(external))
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(external)
  })

  it('needs explicit consent before running a project', async () => {
    expect((await call('/api/preview/start', { method: 'POST', body: '{}' })).status).toBe(403)
  })
})
