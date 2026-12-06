import { animationFromPreset, presetById } from '../motion/presets'
import { createNode, createProject, createSection, DEFAULT_SCENE } from './factory'
import type { CrakenNode, NodeProps, NodeType, Project, Scene3DProps, Style } from './types'
import { applyOverrides, autoArrangePage } from './responsive'

/**
 * Section blocks and starter templates — original Craken designs.
 * Placeholder copy tells the user what to write; there are no invented
 * metrics, client logos or testimonials.
 */

export interface Theme {
  name: string
  bg: string
  surface: string
  text: string
  muted: string
  accent: string
  accentText: string
  display: string
  body: string
  displayWeight: number
  radius: number
}

export const THEMES: Record<string, Theme> = {
  ink: { name: 'Ink', bg: '#0d1117', surface: '#161b24', text: '#eef1f6', muted: '#97a0af', accent: '#c9d6ff', accentText: '#0d1117', display: 'Bricolage Grotesque', body: 'Inter', displayWeight: 700, radius: 999 },
  paper: { name: 'Paper', bg: '#f3f4f6', surface: '#ffffff', text: '#16181d', muted: '#5d6370', accent: '#2847ff', accentText: '#ffffff', display: 'Newsreader', body: 'Inter', displayWeight: 500, radius: 6 },
  forest: { name: 'Forest', bg: '#0f1f17', surface: '#163024', text: '#e3efe6', muted: '#9db8a6', accent: '#e3efe6', accentText: '#0f1f17', display: 'Anton', body: 'Manrope', displayWeight: 400, radius: 0 },
}

type Sub = { rootId: string; nodes: CrakenNode[] }
type Spec = { type: NodeType; name?: string; style?: Partial<Style>; props?: NodeProps; anim?: string[]; children?: Spec[] }

function build(spec: Spec): Sub {
  const nodes: CrakenNode[] = []
  const make = (s: Spec, parent: string | null): string => {
    const n = createNode(s.type, s.style ?? {}, s.props ?? {})
    if (s.name) n.name = s.name
    n.parent = parent
    for (const id of s.anim ?? []) {
      const p = presetById(id)
      if (p) n.animations.push(animationFromPreset(p))
    }
    nodes.push(n)
    n.children = (s.children ?? []).map((c) => make(c, n.id))
    return n.id
  }
  const rootId = make(spec, null)
  return { rootId, nodes }
}

const section = (name: string, h: number, fill: string, children: Spec[], extra: Partial<Style> = {}): Spec => {
  const s = createSection(name, h, fill)
  return { type: 'frame', name, style: { ...s.style, ...extra }, props: { tag: name === 'Navigation' ? 'header' : name === 'Footer' ? 'footer' : 'section' }, children }
}

const text = (t: Theme, txt: string, tag: string, style: Partial<Style>, anim?: string[]): Spec => ({
  type: 'text',
  name: tag.startsWith('h') ? 'Heading' : 'Text',
  props: { text: txt, tag },
  style: { fontFamily: tag.startsWith('h') ? t.display : t.body, color: tag.startsWith('h') ? t.text : t.muted, hMode: 'hug', fontWeight: tag.startsWith('h') ? t.displayWeight : 400, ...style },
  anim,
})

const button = (t: Theme, label: string, style: Partial<Style>, primary = true, anim?: string[]): Spec => ({
  type: 'button',
  name: 'Button',
  props: { text: label, href: '#' },
  style: {
    fill: primary ? t.accent : 'transparent',
    color: primary ? t.accentText : t.text,
    borderWidth: primary ? 0 : 1,
    borderColor: t.muted,
    radius: t.radius,
    fontFamily: t.body,
    fontWeight: 600,
    fontSize: 15,
    ...style,
  },
  anim: anim ?? ['hover-press'],
})

const scene = (patch: Partial<Scene3DProps>, style: Partial<Style>): Spec => ({ type: 'scene3d', name: '3D Scene', props: { scene: { ...DEFAULT_SCENE, ...patch }, ariaLabel: 'Rotating 3D object' }, style })

export const BLOCKS: { id: string; name: string; description: string; make: (t: Theme) => Sub }[] = [
  {
    id: 'nav',
    name: 'Navigation',
    description: 'Logo, links and a call to action.',
    make: (t) =>
      build(
        section('Navigation', 88, 'transparent', [
          text(t, 'Studio name', 'p', { x: 72, y: 30, w: 240, fontSize: 18, fontWeight: 600, color: t.text, fontFamily: t.body }),
          button(t, 'Work', { x: 900, y: 22, w: 84, h: 44, fill: 'transparent', color: t.muted, fontWeight: 500 }, false, ['hover-dim']),
          button(t, 'About', { x: 992, y: 22, w: 88, h: 44, fill: 'transparent', color: t.muted, fontWeight: 500, borderWidth: 0 }, false, ['hover-dim']),
          button(t, 'Get in touch', { x: 1218, y: 22, w: 150, h: 44 }),
        ]),
      ),
  },
  {
    id: 'hero-3d',
    name: 'Hero with 3D',
    description: 'Headline, a sentence, actions and a lit 3D object.',
    make: (t) =>
      build(
        section('Hero', 860, 'transparent', [
          text(t, 'Say what you make\nin one clear line.', 'h1', { x: 72, y: 230, w: 700, fontSize: 72, lineHeight: 1.02, letterSpacing: -0.025 }, ['text-rise-words']),
          text(t, 'One sentence about who it is for and why it matters. Keep it short enough to read in a breath.', 'p', { x: 72, y: 450, w: 520, fontSize: 19, lineHeight: 1.5 }, ['fade-slide']),
          button(t, 'Start a project', { x: 72, y: 560, w: 184, h: 54 }, true, ['fade-slide', 'hover-press']),
          button(t, 'See the work', { x: 272, y: 560, w: 168, h: 54 }, false, ['fade-slide', 'hover-lift']),
          scene({ color: t.accent, metalness: 0.9, roughness: 0.18 }, { x: 780, y: 120, w: 600, h: 620 }),
        ]),
      ),
  },
  {
    id: 'hero-centered',
    name: 'Centred hero',
    description: 'A large centred statement with a soft backdrop.',
    make: (t) =>
      build(
        section('Hero', 820, t.surface, [
          text(t, 'Big idea, said plainly.', 'h1', { x: 220, y: 270, w: 1000, fontSize: 104, lineHeight: 1, textAlign: 'center', letterSpacing: -0.03 }, ['text-chars-drop']),
          text(t, 'A supporting line that gives the headline its context.', 'p', { x: 420, y: 420, w: 600, fontSize: 20, textAlign: 'center' }, ['blur-in']),
          button(t, 'Get started', { x: 628, y: 510, w: 184, h: 56 }, true, ['scale-in', 'hover-grow']),
        ]),
      ),
  },
  {
    id: 'features',
    name: 'Three points',
    description: 'A heading and three short explanations.',
    make: (t) => {
      const col = (title: string, body: string, x: number): Spec[] => [
        text(t, title, 'h3', { x, y: 300, w: 360, fontSize: 28, lineHeight: 1.15, fontFamily: t.body, fontWeight: 600 }, ['fade-slide']),
        text(t, body, 'p', { x, y: 350, w: 360, fontSize: 17, lineHeight: 1.6 }, ['fade-in']),
      ]
      return build(
        section('Points', 620, 'transparent', [
          text(t, 'What you get', 'h2', { x: 72, y: 140, w: 800, fontSize: 56, lineHeight: 1.05 }, ['fade-slide']),
          ...col('First point', 'Explain the first benefit in two sentences. Focus on the outcome, not the feature.', 72),
          ...col('Second point', 'The second reason to choose you. Concrete details beat adjectives.', 540),
          ...col('Third point', 'Close with the reason people come back. Keep each column about the same length.', 1008),
        ]),
      )
    },
  },
  {
    id: 'gallery',
    name: 'Image gallery',
    description: 'Three framed images with hover zoom.',
    make: (t) =>
      build(
        section('Gallery', 760, 'transparent', [
          text(t, 'Selected work', 'h2', { x: 72, y: 100, w: 700, fontSize: 56 }, ['fade-slide']),
          { type: 'image', name: 'Image', style: { x: 72, y: 220, w: 624, h: 440, radius: Math.min(t.radius, 16), fill: t.surface }, anim: ['fade-slide', 'hover-grow'] },
          { type: 'image', name: 'Image', style: { x: 744, y: 220, w: 624, h: 200, radius: Math.min(t.radius, 16), fill: t.surface }, anim: ['fade-slide', 'hover-grow'] },
          { type: 'image', name: 'Image', style: { x: 744, y: 460, w: 624, h: 200, radius: Math.min(t.radius, 16), fill: t.surface }, anim: ['fade-slide', 'hover-grow'] },
        ]),
      ),
  },
  {
    id: 'marquee',
    name: 'Scrolling banner',
    description: 'A looping line of large type.',
    make: (t) =>
      build(
        section('Banner', 220, t.surface, [
          text(t, 'Design  —  Motion  —  3D  —  Publish  —  Design  —  Motion  —  3D  —  Publish', 'p', { x: 0, y: 60, w: 3200, wMode: 'hug', fontSize: 88, fontFamily: t.display, fontWeight: t.displayWeight, color: t.text, lineHeight: 1.1 }, ['loop-marquee']),
        ], { overflow: 'hidden' }),
      ),
  },
  {
    id: 'cta',
    name: 'Call to action',
    description: 'One message, one button.',
    make: (t) =>
      build(
        section('Call to action', 520, t.accent, [
          text(t, 'Ready when you are.', 'h2', { x: 72, y: 170, w: 900, fontSize: 72, color: t.accentText }, ['text-rise-words']),
          button(t, 'Book a call', { x: 72, y: 320, w: 180, h: 56, fill: t.accentText, color: t.accent }, true, ['fade-slide', 'hover-lift']),
        ]),
      ),
  },
  {
    id: 'footer',
    name: 'Footer',
    description: 'Small print and contact link.',
    make: (t) =>
      build(
        section('Footer', 160, 'transparent', [
          text(t, '© Your name. Made with Craken Studio.', 'p', { x: 72, y: 66, w: 520, fontSize: 14 }),
          button(t, 'hello@example.com', { x: 1168, y: 52, w: 200, h: 48, fill: 'transparent', color: t.text, fontWeight: 500, borderWidth: 0 }, false, ['hover-dim']),
        ]),
      ),
  },
]

export function insertBlock(p: Project, rootId: string, sub: Sub, index?: number) {
  for (const n of sub.nodes) p.nodes[n.id] = n
  const root = p.nodes[rootId]
  sub.nodes[0].parent = rootId
  if (index === undefined) root.children.push(sub.rootId)
  else root.children.splice(index, 0, sub.rootId)
}

export interface Template {
  id: string
  name: string
  description: string
  theme: string
  blocks: string[]
}

export const TEMPLATES: Template[] = [
  { id: 'launch', name: 'Launch', description: 'Dark product page with a 3D hero and scroll motion.', theme: 'ink', blocks: ['nav', 'hero-3d', 'marquee', 'features', 'cta', 'footer'] },
  { id: 'portfolio', name: 'Portfolio', description: 'Editorial serif portfolio with a work gallery.', theme: 'paper', blocks: ['nav', 'hero-centered', 'gallery', 'features', 'footer'] },
  { id: 'event', name: 'Event', description: 'Loud condensed type, looping banner, one big call to action.', theme: 'forest', blocks: ['nav', 'hero-centered', 'marquee', 'cta', 'footer'] },
]

export function projectFromTemplate(tpl: Template): Project {
  const t = THEMES[tpl.theme]
  const p = createProject(`${tpl.name} site`)
  p.settings.background = t.bg
  p.settings.fonts = [...new Set([t.display, t.body])]
  const page = p.pages[0]
  page.title = `${tpl.name} — made with Craken`
  const root = p.nodes[page.rootId]
  root.style.fill = t.bg
  // drop the default empty hero
  for (const c of root.children) delete p.nodes[c]
  root.children = []
  for (const b of tpl.blocks) insertBlock(p, root.id, BLOCKS.find((x) => x.id === b)!.make(t))
  applyOverrides(p, 'tablet', autoArrangePage(p, root.id, 'tablet'))
  applyOverrides(p, 'mobile', autoArrangePage(p, root.id, 'mobile'))
  return p
}

/** A throwaway one-section project, used only to preview a block before inserting it. */
export function blockPreviewProject(blockId: string, t: Theme, fonts: string[] = []): { project: Project; height: number } {
  const p = createProject('Preview')
  p.settings.background = t.bg
  p.settings.fonts = [...new Set([t.display, t.body, ...fonts])]
  const root = p.nodes[p.pages[0].rootId]
  root.style.fill = t.bg
  for (const c of root.children) delete p.nodes[c]
  root.children = []
  const sub = BLOCKS.find((b) => b.id === blockId)!.make(t)
  insertBlock(p, root.id, sub)
  return { project: p, height: sub.nodes[0].style.h || 600 }
}

export function currentTheme(p: Project): Theme {
  const bg = p.settings.background.toLowerCase()
  return Object.values(THEMES).find((t) => t.bg === bg) ?? (isDark(bg) ? THEMES.ink : THEMES.paper)
}

function isDark(hex: string) {
  const m = hex.match(/^#([0-9a-f]{6})$/i)
  if (!m) return false
  const n = parseInt(m[1], 16)
  const l = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)
  return l < 128
}
