import { mountScene } from './scene3d'
import type { Scene3DProps } from '../model/types'

/** Entry for exported sites: mounts every [data-ck-scene] element. */
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
document.querySelectorAll<HTMLElement>('[data-ck-scene]').forEach((el) => {
  try {
    const props = JSON.parse(el.dataset.ckScene || '{}') as Scene3DProps
    el.querySelector('.ck-scene-fallback')?.remove()
    mountScene(el, props, { modelUrl: el.dataset.ckModel || null, reducedMotion: reduced })
  } catch (err) {
    console.warn('[craken] 3D scene failed to start', err)
  }
})
