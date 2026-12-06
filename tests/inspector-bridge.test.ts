// @vitest-environment node
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { inspectorScript } from '../engine/inspector.ts'

const EDITOR = 'http://localhost:5173'

/** Runs the real bridge in a page whose parent is a fake editor that records messages. */
function bootBridge() {
  const dom = new JSDOM('<body><p data-ck-loc="src/App.jsx:3:5">Hello</p></body>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'http://127.0.0.1:5800/',
  })
  const win = dom.window
  const sent: unknown[] = []
  const parent = { postMessage: (m: unknown) => sent.push(m) }
  Object.defineProperty(win, 'parent', { value: parent, configurable: true })
  const script = inspectorScript([EDITOR]).replace(/^<script[^>]*>|<\/script>$/g, '')
  win.eval(script)
  const fromEditor = (data: unknown) => win.dispatchEvent(new win.MessageEvent('message', { data, origin: EDITOR, source: parent as never }))
  return { win, sent, fromEditor }
}

const frame = (win: JSDOM['window']) => new Promise((r) => win.requestAnimationFrame(() => r(null)))

describe('inspector bridge', () => {
  it('announces ready, then selects without looping on its own overlays', async () => {
    const { win, sent, fromEditor } = bootBridge()
    expect(sent[0]).toMatchObject({ ck: 'ready' })

    fromEditor({ ck: 'mode', edit: true })
    fromEditor({ ck: 'select', loc: 'src/App.jsx:3:5' })
    expect(sent.at(-1)).toMatchObject({ ck: 'selected', loc: 'src/App.jsx:3:5', tag: 'p', instances: 1 })

    // Before the fix, the badge redraw re-triggered the observer forever and froze the page.
    const before = sent.length
    for (let i = 0; i < 5; i++) await frame(win)
    expect(sent.length).toBe(before)
    const badge = [...win.document.querySelectorAll('[data-craken-overlay]')].find((d) => d.textContent === 'p')
    expect(badge).toBeTruthy()
  })

  it('ignores messages from origins it was not started with', () => {
    const { win, sent } = bootBridge()
    win.dispatchEvent(new win.MessageEvent('message', { data: { ck: 'select', loc: 'src/App.jsx:3:5' }, origin: 'http://evil.test', source: win.parent as never }))
    expect(sent).toHaveLength(1)
  })
})
