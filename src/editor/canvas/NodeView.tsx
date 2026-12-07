import { createElement, memo, useEffect, useLayoutEffect, useRef } from 'react'
import { resolveStyle } from '../../model/factory'
import { elementSpec, textToHTML } from '../../export/html'
import { shapeSVG } from '../../model/shapes'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { setProps } from '../../store/ops'
import { ensureFont } from '../../lib/fonts'
import type { CrakenNode, Scene3DProps } from '../../model/types'
import type { SceneHandle } from '../../runtime/scene3d'

/**
 * Renders one document node on the canvas using the exporter's elementSpec(),
 * so the canvas DOM mirrors the published markup. Each NodeView subscribes to
 * its own node only — immer's structural sharing means an edit re-renders
 * just the nodes that changed.
 */
export const NodeView = memo(function NodeView({ id }: { id: string }) {
  const node = useProject((s) => s.doc?.nodes[id])
  const editing = useUI((s) => s.editingText === id)
  const clip = useUI((s) => (node ? resolveStyle(node, s.breakpoint).overflow === 'hidden' : false))
  if (!node) return null
  const doc = useProject.getState().doc!
  const spec = elementSpec(doc, node)
  const props: Record<string, unknown> = { ...spec.attrs, className: spec.className, 'data-node': id }
  // 'Clip content' is honoured on the canvas too; unclipped frames let overflow show past the page
  if (clip) props['data-clip'] = ''
  if (spec.tag === 'a') {
    props.onClick = (e: React.MouseEvent) => e.preventDefault()
    props.draggable = false
  }
  if (node.type === 'text' || node.type === 'button') ensureFont(node.style.fontFamily)

  switch (spec.content) {
    case 'children': {
      const kids = node.children.map((c) => <NodeView key={c} id={c} />)
      return createElement(spec.tag, props, spec.inner ? <div className="ck-inner">{kids}</div> : kids)
    }
    case 'text':
      return <TextNodeView tag={spec.tag} props={props} node={node} editing={editing} />
    case 'image':
      return createElement(spec.tag, props, <ImageContent node={node} />)
    case 'video':
      return createElement(spec.tag, props, <VideoContent node={node} />)
    case 'scene':
      return createElement(spec.tag, props, <SceneContent node={node} />)
    case 'svg':
      // markup built from numbers only (model/shapes.ts), never from user text
      return createElement(spec.tag, { ...props, dangerouslySetInnerHTML: { __html: shapeSVG(node) } })
    default:
      return createElement(spec.tag, props)
  }
})

function useAssetUrl(src: string | undefined): string {
  return useProject((s) => {
    if (!src) return ''
    if (src.startsWith('asset:')) return s.doc?.assets[src.slice(6)]?.data ?? ''
    return src
  })
}

function TextNodeView({ tag, props, node, editing }: { tag: string; props: Record<string, unknown>; node: CrakenNode; editing: boolean }) {
  const outer = useRef<HTMLElement>(null)
  const inner = useRef<HTMLSpanElement>(null)
  const button = node.type === 'button'
  const html = textToHTML(node.props.text ?? '')
  const host = () => (button ? inner.current : outer.current)

  // Text is written via innerHTML (React never owns these children) so the
  // motion runtime may split it into spans for previews.
  useLayoutEffect(() => {
    const el = host()
    if (el && !editing && el.innerHTML !== html) el.innerHTML = html
  })

  useEffect(() => {
    if (!editing) return
    const el = host()
    if (!el) return
    el.contentEditable = 'plaintext-only'
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'
    el.innerText = node.props.text ?? ''
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    let cancelled = false
    const finish = () => {
      el.removeAttribute('contenteditable')
      const text = el.innerText.replace(/\n$/, '')
      el.innerHTML = textToHTML(cancelled ? (node.props.text ?? '') : text)
      if (!cancelled && text !== node.props.text) setProps([node.id], { text }, 'Edit text')
      useUI.getState().set({ editingText: null })
    }
    const key = (e: KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Escape') {
        cancelled = true
        el.blur()
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || button)) {
        e.preventDefault()
        el.blur()
      }
    }
    el.addEventListener('blur', finish, { once: true })
    el.addEventListener('keydown', key)
    return () => {
      el.removeEventListener('keydown', key)
      el.removeEventListener('blur', finish)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  if (button) return createElement(tag, { ...props, ref: outer }, <span data-ck-text ref={inner} />)
  return createElement(tag, { ...props, ref: outer })
}

function ImageContent({ node }: { node: CrakenNode }) {
  const url = useAssetUrl(node.props.src)
  if (!url) return <div className="ck-placeholder">Image</div>
  return <img className="ck-media" src={url} alt={node.props.alt ?? ''} draggable={false} />
}

function VideoContent({ node }: { node: CrakenNode }) {
  const url = useAssetUrl(node.props.src)
  if (!url) return <div className="ck-placeholder">Video</div>
  return <video className="ck-media" src={url} autoPlay={node.props.autoplay} loop={node.props.loop} muted playsInline />
}

function SceneContent({ node }: { node: CrakenNode }) {
  const host = useRef<HTMLDivElement>(null)
  const handle = useRef<SceneHandle | null>(null)
  const scene = node.props.scene as Scene3DProps
  const modelUrl = useProject((s) => (scene?.modelAssetId ? (s.doc?.assets[scene.modelAssetId]?.data ?? null) : null))

  useEffect(() => {
    let alive = true
    import('../../runtime/scene3d').then(({ mountScene }) => {
      if (!alive || !host.current) return
      handle.current = mountScene(host.current, scene, { modelUrl, editor: true })
    })
    return () => {
      alive = false
      handle.current?.destroy()
      handle.current = null
    }
    // mount once; updates flow through handle.update
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    handle.current?.update(scene, modelUrl)
  }, [scene, modelUrl])

  return <div ref={host} style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', overflow: 'hidden' }} />
}
