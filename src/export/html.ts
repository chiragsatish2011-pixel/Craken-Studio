import type { CrakenNode, Project } from '../model/types'
import { hasInner, isRootNode } from './css'
import { isVectorNode, shapeSVG } from '../model/shapes'

/**
 * Element structure for a node — consumed by BOTH the static exporter below
 * and the React canvas (editor/canvas/NodeView.tsx), so markup cannot drift.
 */
export interface ElementSpec {
  tag: string
  className: string
  attrs: Record<string, string>
  content: 'children' | 'text' | 'image' | 'video' | 'scene' | 'svg' | 'none'
  inner: boolean // wrap children in .ck-inner
}

const SAFE_TAGS = new Set(['div', 'section', 'header', 'footer', 'nav', 'main', 'article', 'aside', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'blockquote', 'figure'])

export function safeTag(t: string | undefined, fallback: string) {
  return t && SAFE_TAGS.has(t) ? t : fallback
}

/** Only allow navigable URL schemes in exported links. */
export function safeHref(href: string | undefined): string {
  const h = (href ?? '').trim()
  if (!h) return '#'
  // Browsers drop tabs, newlines and other control characters inside URLs, so
  // `java\nscript:` still runs. Judge the scheme on the cleaned-up form.
  const probe = stripControl(h)
  if (/^(https?:|mailto:|tel:|#|\/|\.\/|\.\.\/)/i.test(probe)) return h
  if (/^[a-z][a-z0-9+.-]*:/i.test(probe)) return '#' // javascript:, data:, etc.
  return h
}

const stripControl = (s: string) => s.replace(/[\u0000- \u007f]/g, '') // eslint-disable-line no-control-regex

/** Media sources: web URLs, relative paths and inline images, video or audio only. */
export function safeSrc(src: string | undefined): string {
  const h = (src ?? '').trim()
  const probe = stripControl(h)
  if (!probe) return ''
  if (/^(https?:|blob:|data:(image|video|audio)\/|\/|\.\/|\.\.\/)/i.test(probe)) return h
  if (/^[a-z][a-z0-9+.-]*:/i.test(probe)) return ''
  return h
}

export function elementSpec(project: Project, node: CrakenNode): ElementSpec {
  const className = `ck n-${node.id}`
  const attrs: Record<string, string> = {}
  if (node.animations.some((a) => a.enabled) || node.props.interactions?.length) attrs['data-ck'] = node.id
  switch (node.type) {
    case 'frame':
      return {
        tag: safeTag(node.props.tag, isRootNode(project, node.id) ? 'main' : 'div'),
        className,
        attrs,
        content: 'children',
        inner: hasInner(project, node, 'desktop'),
      }
    case 'text':
      return { tag: safeTag(node.props.tag, 'p'), className, attrs, content: 'text', inner: false }
    case 'button': {
      attrs.href = safeHref(node.props.href)
      if (node.props.newTab) {
        attrs.target = '_blank'
        attrs.rel = 'noopener noreferrer'
      }
      if (node.props.ariaLabel) attrs['aria-label'] = node.props.ariaLabel
      return { tag: 'a', className, attrs, content: 'text', inner: false }
    }
    case 'image':
      return { tag: 'div', className, attrs, content: 'image', inner: false }
    case 'video':
      return { tag: 'div', className, attrs, content: 'video', inner: false }
    case 'scene3d':
      attrs.role = 'img'
      attrs['aria-label'] = node.props.ariaLabel || node.name
      return { tag: 'div', className: className + ' ck-scene', attrs, content: 'scene', inner: false }
    case 'shape':
      attrs['aria-hidden'] = 'true'
      return { tag: 'div', className, attrs, content: isVectorNode(node) ? 'svg' : 'none', inner: false }
  }
}

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export const textToHTML = (s: string) => esc(s).replace(/\n/g, '<br>')

export type AssetResolver = (src: string | undefined) => string

/** Render a node subtree to static HTML. Inner breakpoint differences are handled by CSS. */
export function renderNodeHTML(project: Project, id: string, resolve: AssetResolver, depth = 0): string {
  const node = project.nodes[id]
  if (!node) return ''
  const spec = elementSpec(project, node)
  const attrs = Object.entries(spec.attrs)
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join('')
  const pad = '  '.repeat(depth)
  let inner = ''
  switch (spec.content) {
    case 'children': {
      const kids = node.children.map((c) => renderNodeHTML(project, c, resolve, depth + (spec.inner ? 2 : 1))).join('\n')
      inner = spec.inner ? `\n${pad}  <div class="ck-inner">\n${kids}\n${pad}  </div>\n${pad}` : kids ? `\n${kids}\n${pad}` : ''
      break
    }
    case 'text':
      inner = node.type === 'button' ? `<span data-ck-text>${textToHTML(node.props.text ?? '')}</span>` : textToHTML(node.props.text ?? '')
      break
    case 'image': {
      const src = safeSrc(resolve(node.props.src))
      inner = src ? `<img class="ck-media" src="${esc(src)}" alt="${esc(node.props.alt ?? '')}" loading="lazy" decoding="async">` : ''
      break
    }
    case 'video': {
      const src = safeSrc(resolve(node.props.src))
      const flags = [node.props.autoplay && 'autoplay', node.props.loop && 'loop', node.props.muted && 'muted', 'playsinline'].filter(Boolean).join(' ')
      inner = src ? `<video class="ck-media" src="${esc(src)}" ${flags}></video>` : ''
      break
    }
    case 'svg':
      inner = shapeSVG(node)
      break
    case 'scene': {
      const scene = node.props.scene
      if (scene) {
        const model = scene.source === 'model' && scene.modelAssetId ? resolve(`asset:${scene.modelAssetId}`) : ''
        return `${pad}<div class="${spec.className}"${attrs} data-ck-scene="${esc(JSON.stringify(scene))}"${model ? ` data-ck-model="${esc(model)}"` : ''}><div class="ck-scene-fallback">${esc(node.props.ariaLabel || '3D scene')}</div></div>`
      }
      break
    }
  }
  return `${pad}<${spec.tag} class="${spec.className}"${attrs}>${inner}</${spec.tag}>`
}
