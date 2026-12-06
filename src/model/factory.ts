import { uid } from '../lib/id'
import {
  DOC_VERSION,
  type Breakpoint,
  type CrakenNode,
  type NodeType,
  type Page,
  type Project,
  type Scene3DProps,
  type Style,
} from './types'

export const BASE_STYLE: Style = {
  x: 0,
  y: 0,
  w: 200,
  h: 120,
  wMode: 'fixed',
  hMode: 'fixed',
  rotation: 0,
  opacity: 1,
  fill: 'transparent',
  radius: 0,
  borderWidth: 0,
  borderColor: '#000000',
  borderStyle: 'solid',
  shadow: '',
  blur: 0,
  backdropBlur: 0,
  blendMode: 'normal',
  overflow: 'visible',
  cursor: 'auto',
  layout: 'free',
  direction: 'column',
  gap: 16,
  padding: 0,
  align: 'start',
  justify: 'start',
  wrap: false,
  fontFamily: 'Inter',
  fontSize: 18,
  fontWeight: 400,
  lineHeight: 1.4,
  letterSpacing: 0,
  textAlign: 'left',
  color: '#111111',
  textTransform: 'none',
  fontStyle: 'normal',
  textDecoration: 'none',
  objectFit: 'cover',
  hidden: false,
}

export const DEFAULT_SCENE: Scene3DProps = {
  source: 'primitive',
  primitive: 'torusKnot',
  modelAssetId: null,
  color: '#c9ccd3',
  metalness: 0.85,
  roughness: 0.22,
  wireframe: false,
  emissive: '#000000',
  emissiveIntensity: 0,
  environment: 'studio',
  background: 'transparent',
  cameraDistance: 5,
  fov: 35,
  objectScale: 1,
  rotX: 0,
  rotY: 0,
  rotZ: 0,
  spin: 1,
  float: 0.15,
  pointerFollow: 0.3,
  scrollRotate: 0,
  orbitControls: false,
}

const NAMES: Record<NodeType, string> = {
  frame: 'Frame',
  text: 'Text',
  image: 'Image',
  button: 'Button',
  shape: 'Shape',
  scene3d: '3D Scene',
  video: 'Video',
}

export function createNode(type: NodeType, patch: Partial<Style> = {}, props: CrakenNode['props'] = {}): CrakenNode {
  const style: Style = { ...BASE_STYLE }
  const p: CrakenNode['props'] = {}
  switch (type) {
    case 'frame':
      Object.assign(style, { w: 400, h: 300, fill: '#ffffff' })
      p.tag = 'div'
      break
    case 'text':
      Object.assign(style, { w: 360, h: 40, hMode: 'hug' })
      p.text = 'Write something worth reading'
      p.tag = 'p'
      break
    case 'button':
      Object.assign(style, {
        w: 168,
        h: 52,
        fill: '#111111',
        color: '#ffffff',
        radius: 999,
        fontSize: 16,
        fontWeight: 500,
        textAlign: 'center',
        cursor: 'pointer',
      })
      p.text = 'Get started'
      p.href = '#'
      break
    case 'image':
      Object.assign(style, { w: 480, h: 320, fill: '#e7e7e4', overflow: 'hidden' })
      p.src = ''
      p.alt = ''
      break
    case 'shape':
      Object.assign(style, { w: 160, h: 160, fill: '#d6d3cc' })
      p.shape = 'rect'
      break
    case 'scene3d':
      Object.assign(style, { w: 520, h: 520 })
      p.scene = { ...DEFAULT_SCENE }
      break
    case 'video':
      Object.assign(style, { w: 640, h: 360, fill: '#000000', overflow: 'hidden' })
      p.src = ''
      p.autoplay = true
      p.loop = true
      p.muted = true
      break
  }
  return {
    id: uid(),
    type,
    name: NAMES[type],
    parent: null,
    children: [],
    props: { ...p, ...props },
    style: { ...style, ...patch },
    overrides: {},
    animations: [],
    locked: false,
  }
}

export function createPage(project: Project, name: string, slug: string): { page: Page; root: CrakenNode } {
  const root = createNode('frame', {
    w: 1440,
    h: 2400,
    fill: project.settings.background,
    layout: 'stack',
    direction: 'column',
    gap: 0,
    align: 'stretch',
    overflow: 'hidden',
  })
  root.name = 'Page'
  root.props.tag = 'main'
  return {
    root,
    page: { id: uid('pg'), name, slug, rootId: root.id, title: name, description: '' },
  }
}

export function createSection(name = 'Section', h = 800, fill = 'transparent'): CrakenNode {
  const s = createNode('frame', { w: 1440, h, wMode: 'fill', fill, overflow: 'hidden' })
  s.name = name
  s.props.tag = 'section'
  return s
}

export function createProject(name = 'Untitled site'): Project {
  const project: Project = {
    id: uid('prj'),
    version: DOC_VERSION,
    name,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    pages: [],
    nodes: {},
    assets: {},
    presets: [],
    settings: { siteName: name, lang: 'en', favicon: null, customDomain: '', fonts: ['Inter'], background: '#ffffff' },
  }
  const { page, root } = createPage(project, 'Home', '')
  project.pages.push(page)
  project.nodes[root.id] = root
  const section = createSection('Hero', 900)
  section.parent = root.id
  root.children.push(section.id)
  project.nodes[section.id] = section
  return project
}

/** Resolve the effective style of a node at a breakpoint (desktop → tablet → mobile cascade). */
export function resolveStyle(node: CrakenNode, bp: Breakpoint): Style {
  if (bp === 'desktop') return node.style
  if (bp === 'tablet') return { ...node.style, ...node.overrides.tablet }
  return { ...node.style, ...node.overrides.tablet, ...node.overrides.mobile }
}
