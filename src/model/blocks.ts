import { animationFromPreset, presetById } from '../motion/presets'
import { createNode, createProject, createSection, DEFAULT_SCENE } from './factory'
import type { CrakenNode, NodeProps, NodeType, Project, Scene3DProps, Style } from './types'
import { applyOverrides, autoArrangePage } from './responsive'
import { themeArt } from './art'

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
  /** extra illustration colours for stickers and shapes; kits without one use the accent */
  palette?: string[]
}

/** The kit's nth illustration colour. */
export const pal = (t: Theme, i: number) => (t.palette?.length ? t.palette[i % t.palette.length] : t.accent)

export const THEMES: Record<string, Theme> = {
  ink: { name: 'Ink', bg: '#0d1117', surface: '#161b24', text: '#eef1f6', muted: '#97a0af', accent: '#c9d6ff', accentText: '#0d1117', display: 'Bricolage Grotesque', body: 'Inter', displayWeight: 700, radius: 999 },
  paper: { name: 'Paper', bg: '#f3f4f6', surface: '#ffffff', text: '#16181d', muted: '#5d6370', accent: '#2847ff', accentText: '#ffffff', display: 'Newsreader', body: 'Inter', displayWeight: 500, radius: 6 },
  studio: { name: 'Studio', bg: '#f4f1ea', surface: '#ebe6db', text: '#1a1814', muted: '#5f5a50', accent: '#1a1814', accentText: '#f4f1ea', display: 'Instrument Serif', body: 'Inter', displayWeight: 400, radius: 999 },
  product: { name: 'Product', bg: '#0a0b10', surface: '#12141c', text: '#f2f3f8', muted: '#8d93a6', accent: '#7c5cff', accentText: '#ffffff', display: 'Geist', body: 'Geist', displayWeight: 600, radius: 10 },
  agency: { name: 'Agency', bg: '#0e0e0e', surface: '#181818', text: '#f5f5f0', muted: '#9a9a92', accent: '#d4ff3a', accentText: '#0e0e0e', display: 'Syne', body: 'DM Sans', displayWeight: 700, radius: 0 },
  bloom: { name: 'Bloom', bg: '#fbefe7', surface: '#f6e2d5', text: '#2a1610', muted: '#7a5a4d', accent: '#e2552d', accentText: '#fff7f2', display: 'Fraunces', body: 'Manrope', displayWeight: 600, radius: 18 },
  meadow: { name: 'Meadow', bg: '#f3eee0', surface: '#ffffff', text: '#24261f', muted: '#6b6d66', accent: '#24261f', accentText: '#f3eee0', display: 'Inter Tight', body: 'Inter', displayWeight: 500, radius: 999, palette: ['#92d167', '#3c9ef2', '#ff7b62', '#f0dc2c'] },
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

/** An image slot filled with original starter art that suits the theme. */
const art = (t: Theme, i: number, style: Partial<Style>, anim: string[] = ['fade-slide', 'hover-grow']): Spec => ({
  type: 'image',
  name: 'Image',
  props: { src: themeArt(isDark(t.bg), i, Math.round(style.w ?? 1200), Math.round(style.h ?? 800)), alt: '' },
  style: { radius: Math.min(t.radius, 20), fill: t.surface, objectFit: 'cover', ...style },
  anim,
})

/** A decorative vector shape (see model/shapes.ts) in one of the kit's colours. */
const shape = (kind: NonNullable<NodeProps['shape']>, fill: string, style: Partial<Style>, props: NodeProps = {}, anim?: string[]): Spec => ({
  type: 'shape',
  name: kind[0].toUpperCase() + kind.slice(1),
  props: { shape: kind, ...props },
  style: { fill, radius: 0, ...style },
  anim,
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
          art(t, 0, { x: 72, y: 220, w: 624, h: 440 }),
          art(t, 1, { x: 744, y: 220, w: 624, h: 200 }),
          art(t, 2, { x: 744, y: 460, w: 624, h: 200 }),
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
    id: 'hero-art',
    name: 'Hero with artwork',
    description: 'Headline and actions beside a large image that drifts on scroll.',
    make: (t) =>
      build(
        section('Hero', 860, 'transparent', [
          text(t, 'Name the outcome\nyou deliver.', 'h1', { x: 72, y: 230, w: 640, fontSize: 76, lineHeight: 1.02, letterSpacing: -0.03 }, ['text-blur-words']),
          text(t, 'Describe who this is for and what changes for them, in a sentence or two.', 'p', { x: 72, y: 440, w: 500, fontSize: 19, lineHeight: 1.55 }, ['fade-slide']),
          button(t, 'Get started', { x: 72, y: 548, w: 168, h: 54 }, true, ['fade-slide', 'hover-press']),
          button(t, 'Learn more', { x: 256, y: 548, w: 156, h: 54 }, false, ['fade-slide', 'hover-lift']),
          art(t, 3, { x: 776, y: 100, w: 592, h: 660 }, ['scale-in', 'scroll-parallax']),
        ]),
      ),
  },
  {
    id: 'hero-editorial',
    name: 'Editorial hero',
    description: 'A small label over very large centred type.',
    make: (t) =>
      build(
        section('Hero', 880, 'transparent', [
          text(t, 'Your studio, in three words', 'p', { x: 470, y: 230, w: 500, fontSize: 13, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 0.16, fontWeight: 500 }, ['fade-in']),
          text(t, 'Work that feels\nmade by hand.', 'h1', { x: 120, y: 280, w: 1200, fontSize: 128, lineHeight: 0.95, textAlign: 'center', letterSpacing: -0.035 }, ['text-rise-words']),
          text(t, 'One line on what you make and for whom.', 'p', { x: 420, y: 590, w: 600, fontSize: 20, textAlign: 'center' }, ['blur-in']),
          button(t, 'See the work', { x: 632, y: 670, w: 176, h: 54 }, true, ['scale-in', 'hover-grow']),
        ]),
      ),
  },
  {
    id: 'split',
    name: 'Image and story',
    description: 'A picture beside a short story and a link.',
    make: (t) =>
      build(
        section('About', 720, 'transparent', [
          art(t, 4, { x: 72, y: 100, w: 620, h: 520 }, ['wipe-reveal']),
          text(t, 'A short story about\nwhy you started.', 'h2', { x: 768, y: 160, w: 600, fontSize: 52, lineHeight: 1.08 }, ['fade-slide']),
          text(t, 'Two or three sentences about your approach. What do you care about that others skip? Say it plainly, the way you would to a friend.', 'p', { x: 768, y: 320, w: 540, fontSize: 18, lineHeight: 1.65 }, ['fade-in']),
          button(t, 'Read more', { x: 768, y: 480, w: 148, h: 50 }, false, ['fade-slide', 'hover-lift']),
        ]),
      ),
  },
  {
    id: 'steps',
    name: 'Process steps',
    description: 'Three numbered steps that explain how it works.',
    make: (t) => {
      const num = t.accent.toLowerCase() === t.surface.toLowerCase() ? t.text : t.accent
      const step = (n: string, title: string, body: string, x: number): Spec[] => [
        text(t, n, 'p', { x, y: 250, w: 360, fontSize: 64, fontFamily: t.display, fontWeight: t.displayWeight, color: num, lineHeight: 1 }, ['fade-slide']),
        text(t, title, 'h3', { x, y: 350, w: 360, fontSize: 26, lineHeight: 1.2, fontFamily: t.body, fontWeight: 600 }, ['fade-slide']),
        text(t, body, 'p', { x, y: 398, w: 340, fontSize: 17, lineHeight: 1.6 }, ['fade-in']),
      ]
      return build(
        section('Process', 640, t.surface, [
          text(t, 'How it works', 'h2', { x: 72, y: 110, w: 800, fontSize: 56, lineHeight: 1.05 }, ['fade-slide']),
          ...step('01', 'First step', 'What happens first, and what the visitor needs to do.', 72),
          ...step('02', 'Second step', 'What you do next. Keep it concrete and short.', 540),
          ...step('03', 'Result', 'What they end up with, in their words rather than yours.', 1008),
        ]),
      )
    },
  },
  {
    id: 'faq',
    name: 'Questions',
    description: 'A heading with four questions and short answers.',
    make: (t) => {
      const qa = (q: string, a: string, i: number): Spec[] => [
        text(t, q, 'h3', { x: 600, y: 120 + i * 150, w: 768, fontSize: 22, lineHeight: 1.3, fontFamily: t.body, fontWeight: 600 }, ['fade-slide']),
        text(t, a, 'p', { x: 600, y: 160 + i * 150, w: 720, fontSize: 17, lineHeight: 1.6 }, ['fade-in']),
      ]
      return build(
        section('Questions', 760, 'transparent', [
          text(t, 'Questions,\nanswered.', 'h2', { x: 72, y: 110, w: 440, fontSize: 56, lineHeight: 1.05 }, ['fade-slide']),
          ...qa('The question people ask first?', 'Answer it directly in one or two sentences.', 0),
          ...qa('What does it cost?', 'Say how pricing works, or where to find out.', 1),
          ...qa('How long does it take?', 'Give a realistic range and what affects it.', 2),
          ...qa('What if it is not right for me?', 'Explain what happens next. Reassure without overpromising.', 3),
        ]),
      )
    },
  },
  {
    id: 'contact',
    name: 'Contact',
    description: 'A big, clickable email address.',
    make: (t) =>
      build(
        section('Contact', 600, 'transparent', [
          text(t, 'Have a project in mind?', 'p', { x: 72, y: 170, w: 600, fontSize: 20 }, ['fade-in']),
          text(t, 'hello@yourname.com', 'h2', { x: 72, y: 220, w: 1300, fontSize: 104, lineHeight: 1, letterSpacing: -0.03 }, ['text-chars-fade']),
          button(t, 'Write to us', { x: 72, y: 400, w: 160, h: 54 }, true, ['fade-slide', 'hover-press']),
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
  {
    id: 'pill-nav',
    name: 'Floating pill nav',
    description: 'Links in a rounded bar that floats over the page.',
    make: (t) =>
      build(
        section('Navigation', 112, 'transparent', [
          {
            type: 'frame',
            name: 'Pill',
            props: { tag: 'nav' },
            style: { x: 72, y: 24, w: 1296, h: 64, fill: t.surface, radius: 999 },
            children: [
              shape('flower', pal(t, 0), { x: 20, y: 16, w: 32, h: 32 }, { points: 6 }, ['loop-spin']),
              text(t, 'Studio name', 'p', { x: 62, y: 20, w: 200, fontSize: 18, fontWeight: 600, color: t.text, fontFamily: t.body }),
              button(t, 'Work', { x: 820, y: 10, w: 84, h: 44, fill: 'transparent', color: t.text, fontWeight: 500, borderWidth: 0 }, false, ['hover-dim']),
              button(t, 'About', { x: 908, y: 10, w: 90, h: 44, fill: 'transparent', color: t.text, fontWeight: 500, borderWidth: 0 }, false, ['hover-dim']),
              button(t, 'Notes', { x: 1002, y: 10, w: 90, h: 44, fill: 'transparent', color: t.text, fontWeight: 500, borderWidth: 0 }, false, ['hover-dim']),
              button(t, 'Say hello', { x: 1124, y: 10, w: 160, h: 44 }),
            ],
          },
        ]),
      ),
  },
  {
    id: 'hero-display',
    name: 'Giant display hero',
    description: 'Huge tight type with paper-cut shapes around it.',
    make: (t) =>
      build(
        section('Hero', 900, 'transparent', [
          shape('blob', pal(t, 0), { x: 1150, y: 20, w: 230, h: 210 }, { seed: 41, points: 6 }, ['scale-in', 'loop-float']),
          shape('burst', pal(t, 3), { x: 90, y: 560, w: 190, h: 190 }, { points: 16 }, ['scale-in', 'loop-spin']),
          shape('flower', pal(t, 2), { x: 1150, y: 600, w: 170, h: 170 }, { points: 6 }, ['scale-in', 'loop-sway']),
          shape('squiggle', pal(t, 1), { x: 560, y: 760, w: 300, h: 60 }, { points: 5, weight: 14 }, ['fade-in']),
          text(t, 'Make things\npeople smile at.', 'h1', { x: 110, y: 190, w: 1220, fontSize: 148, lineHeight: 0.95, letterSpacing: -0.06, textAlign: 'center' }, ['text-rise-words']),
          text(t, 'A sentence about what you do and who it is for. Warm, plain and short.', 'p', { x: 420, y: 520, w: 600, fontSize: 20, lineHeight: 1.5, textAlign: 'center' }, ['fade-slide']),
          button(t, 'Start something', { x: 618, y: 616, w: 204, h: 60, fontSize: 16 }, true, ['fade-slide', 'hover-press']),
        ]),
      ),
  },
  {
    id: 'stickers',
    name: 'Sticker cards',
    description: 'Three rounded cards, each with its own paper-cut sticker.',
    make: (t) => {
      const card = (i: number, kind: NonNullable<NodeProps['shape']>, title: string, body: string, x: number, props: NodeProps = {}): Spec => ({
        type: 'frame',
        name: 'Card',
        props: { tag: 'article' },
        style: { x, y: 250, w: 400, h: 420, fill: t.surface, radius: 40 },
        anim: ['fade-slide', 'hover-lift'],
        children: [
          shape(kind, pal(t, i), { x: 40, y: 40, w: 120, h: 120, rotation: i % 2 ? 8 : -6 }, props, ['hover-wiggle']),
          text(t, title, 'h3', { x: 40, y: 220, w: 320, fontSize: 32, lineHeight: 1.05, letterSpacing: -0.03 }),
          text(t, body, 'p', { x: 40, y: 280, w: 320, fontSize: 17, lineHeight: 1.55 }),
        ],
      })
      return build(
        section('Stickers', 780, 'transparent', [
          text(t, 'Why people come back', 'h2', { x: 72, y: 110, w: 900, fontSize: 72, lineHeight: 1, letterSpacing: -0.05 }, ['fade-slide']),
          card(0, 'blob', 'Plain words', 'Say what it does in a sentence a friend would use. No jargon to decode.', 72, { seed: 7 }),
          card(1, 'star', 'Made with care', 'Name one detail you obsess over. Specifics are more convincing than claims.', 520, { points: 6 }),
          card(2, 'arch', 'Easy to start', 'Tell people the first step and how long it takes. Then make it that easy.', 968),
        ]),
      )
    },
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
  /** gallery filter on the home screen */
  category: TemplateCategory
}

export const TEMPLATE_CATEGORIES = ['Startup', 'Portfolio', 'Agency', 'Event'] as const
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]

export const TEMPLATES: Template[] = [
  { id: 'launch', category: 'Startup', name: 'Launch', description: 'Dark product page with a 3D hero and scroll motion.', theme: 'ink', blocks: ['nav', 'hero-3d', 'marquee', 'features', 'steps', 'cta', 'footer'] },
  { id: 'studio', category: 'Portfolio', name: 'Studio', description: 'Warm editorial portfolio set in Instrument Serif.', theme: 'studio', blocks: ['nav', 'hero-editorial', 'gallery', 'split', 'faq', 'contact', 'footer'] },
  { id: 'product', category: 'Startup', name: 'Product', description: 'Crisp software page in Geist with a violet accent.', theme: 'product', blocks: ['nav', 'hero-art', 'features', 'steps', 'faq', 'cta', 'footer'] },
  { id: 'agency', category: 'Agency', name: 'Agency', description: 'Loud Syne type on black with an acid accent.', theme: 'agency', blocks: ['nav', 'hero-editorial', 'marquee', 'gallery', 'contact', 'footer'] },
  { id: 'bloom', category: 'Startup', name: 'Bloom', description: 'Soft Fraunces serif on peach, friendly and warm.', theme: 'bloom', blocks: ['nav', 'hero-art', 'split', 'features', 'cta', 'footer'] },
  { id: 'portfolio', category: 'Portfolio', name: 'Portfolio', description: 'Editorial serif portfolio with a work gallery.', theme: 'paper', blocks: ['nav', 'hero-centered', 'gallery', 'split', 'footer'] },
  { id: 'meadow', category: 'Startup', name: 'Meadow', description: 'Cream paper, giant type and paper-cut stickers in four colours.', theme: 'meadow', blocks: ['pill-nav', 'hero-display', 'stickers', 'marquee', 'faq', 'cta', 'footer'] },
  { id: 'event', category: 'Event', name: 'Event', description: 'Loud condensed type, looping banner, one big call to action.', theme: 'forest', blocks: ['nav', 'hero-centered', 'marquee', 'steps', 'cta', 'footer'] },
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
