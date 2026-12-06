import { compatibility, describeCompatibility } from './compat'
import { BASE_STYLE, DEFAULT_SCENE } from './factory'
import { DOC_VERSION, type Project } from './types'

/**
 * Bring any stored or imported document up to the current schema. Fills
 * newly-added style keys with defaults so older projects keep opening.
 */
export function migrate(input: Project): Project {
  const p: Project = JSON.parse(JSON.stringify(input))
  if (!p || typeof p !== 'object' || !Array.isArray(p.pages) || typeof p.nodes !== 'object') {
    throw new Error('This file is not a Craken project.')
  }
  // Never migrate "down": a newer format may hold data this version would silently drop.
  const compat = compatibility(p)
  if (compat.status === 'newer') throw new Error(describeCompatibility(compat))
  p.assets ??= {}
  p.presets ??= []
  const defaults: Project['settings'] = { siteName: p.name, lang: 'en', favicon: null, customDomain: '', fonts: ['Inter'], background: '#ffffff' }
  p.settings = Object.assign(defaults, p.settings)
  for (const n of Object.values(p.nodes)) {
    n.style = { ...BASE_STYLE, ...n.style }
    n.overrides ??= {}
    n.animations ??= []
    n.children ??= []
    n.props ??= {}
    n.locked ??= false
    for (const a of n.animations) {
      a.params ??= null
      a.scroll ??= { start: 1, end: 0 }
      a.split ??= 'none'
      a.stagger ??= 0
      a.once ??= true
    }
    if (n.type === 'scene3d') n.props.scene = { ...DEFAULT_SCENE, ...n.props.scene }
  }
  p.version = DOC_VERSION
  return p
}
