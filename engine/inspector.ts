/**
 * The inspector bridge, injected only into the preview the engine serves.
 * It talks to the Craken editor with postMessage, and only to the editor
 * origins the engine was started with: any other parent is ignored.
 *
 * In edit mode it draws its own hover and selection outlines inside the page
 * (so they stay glued to elements through scrolling, layout and hot reloads)
 * and swallows clicks so links and buttons don't navigate while you select.
 */
export function inspectorScript(editorOrigins: string[]): string {
  // The origins go in as one JSON string literal, so no origin text can break out of it.
  const body = String(bridge).replace(/(['"])__ORIGINS__\1/, () => JSON.stringify(JSON.stringify(editorOrigins)))
  if (body.includes('__ORIGINS__')) throw new Error('inspector origins placeholder not replaced')
  return `<script data-craken-inspector>(${body})()</script>`
}

/* eslint-disable */
// Runs in the previewed page. Kept dependency-free and ES2017 so it works in any project.
function bridge() {
  const ORIGINS: string[] = JSON.parse('__ORIGINS__')
  if (window.parent === window) return
  const ATTR = 'data-ck-loc'
  const PROPS = ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'text-align', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-radius', 'opacity', 'gap', 'display', 'width', 'height']
  let parentOrigin: string | null = null
  let edit = false
  let selected: string | null = null
  let hover: Element | null = null

  const box = (color: string, dashed: boolean) => {
    const d = document.createElement('div')
    d.setAttribute('data-craken-overlay', '')
    d.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;box-sizing:border-box;border:${dashed ? '1px dashed' : '2px solid'} ${color};border-radius:2px;display:none;transition:none`
    document.documentElement.appendChild(d)
    return d
  }
  const hoverBox = box('#7c5cff', true)
  const selBox = box('#7c5cff', false)
  const badge = document.createElement('div')
  badge.setAttribute('data-craken-overlay', '')
  badge.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;font:500 11px/18px system-ui,sans-serif;padding:0 6px;border-radius:4px;background:#7c5cff;color:#fff;display:none;white-space:nowrap'
  document.documentElement.appendChild(badge)

  const send = (msg: Record<string, unknown>) => {
    if (parentOrigin) window.parent.postMessage(msg, parentOrigin)
  }
  const target = (el: EventTarget | null): Element | null => (el instanceof Element ? el.closest(`[${ATTR}]`) : null)
  const place = (d: HTMLElement, el: Element | null) => {
    if (!el) return void (d.style.display = 'none')
    const r = el.getBoundingClientRect()
    Object.assign(d.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
  }
  const find = (loc: string | null) => (loc ? document.querySelector(`[${ATTR}="${CSS.escape(loc)}"]`) : null)
  const redraw = () => {
    const el = find(selected)
    place(selBox, edit ? el : null)
    place(hoverBox, edit && hover !== el ? hover : null)
    if (edit && el) {
      const r = el.getBoundingClientRect()
      badge.textContent = el.tagName.toLowerCase()
      Object.assign(badge.style, { display: 'block', left: `${r.left}px`, top: `${Math.max(0, r.top - 20)}px` })
    } else badge.style.display = 'none'
  }
  const describe = (el: Element) => {
    const cs = getComputedStyle(el)
    const computed: Record<string, string> = {}
    for (const p of PROPS) computed[p] = cs.getPropertyValue(p)
    const loc = el.getAttribute(ATTR)!
    send({ ck: 'selected', loc, tag: el.tagName.toLowerCase(), instances: document.querySelectorAll(`[${ATTR}="${CSS.escape(loc)}"]`).length, text: (el.textContent || '').trim().slice(0, 240), computed })
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || ORIGINS.indexOf(e.origin) < 0) return
    parentOrigin = e.origin
    const m = e.data
    if (!m || typeof m !== 'object') return
    if (m.ck === 'mode') {
      edit = !!m.edit
      document.documentElement.style.cursor = edit ? 'default' : ''
      if (!edit) hover = null
    } else if (m.ck === 'select') {
      selected = m.loc
      const el = find(selected)
      if (el) describe(el)
      else if (selected) send({ ck: 'lost', loc: selected })
    }
    redraw()
  })

  const swallow = (e: Event) => {
    if (!edit) return
    const t = e.target as Element
    if (t && t.closest && t.closest('[data-craken-overlay]')) return
    e.preventDefault()
    e.stopPropagation()
  }
  document.addEventListener(
    'pointerover',
    (e) => {
      if (!edit) return
      hover = target(e.target)
      redraw()
    },
    true,
  )
  document.addEventListener(
    'click',
    (e) => {
      if (!edit) return
      swallow(e)
      const el = target(e.target)
      if (!el) return
      selected = el.getAttribute(ATTR)
      describe(el)
      redraw()
    },
    true,
  )
  for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'submit', 'dblclick', 'auxclick']) document.addEventListener(t, swallow, true)
  document.addEventListener('keydown', (e) => {
    if (edit && e.key === 'Escape') {
      selected = null
      redraw()
      send({ ck: 'deselect' })
    }
  })
  addEventListener('scroll', redraw, true)
  addEventListener('resize', redraw)
  // After a hot update the element is a new node; follow it by its source location.
  // Our own overlays mutate too (badge text, box styles): ignore those records, or
  // every redraw would schedule another one and freeze the page. Redraws are batched per frame.
  const isOverlay = (n: Node) => {
    const el = n instanceof Element ? n : n.parentElement
    return !!(el && el.closest('[data-craken-overlay]'))
  }
  let queued = false
  new MutationObserver((records) => {
    if (records.every((r) => isOverlay(r.target))) return
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      redraw()
      if (selected && !find(selected)) send({ ck: 'lost', loc: selected })
    })
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true })
  // The parent origin isn't known until it speaks; announce to every allowed editor origin.
  for (const o of ORIGINS) {
    try {
      window.parent.postMessage({ ck: 'ready', path: location.pathname }, o)
    } catch {
      /* the parent is not on this origin */
    }
  }
}
