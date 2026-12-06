/**
 * Deterministic render probe for the shell comparison. It mounts the editor's
 * real 3D scene module (src/runtime/scene3d.ts) with motion turned off, waits
 * a few frames, then reports the canvas pixels and the WebGL backend. Each
 * shell loads this same page, so differences come from the web engine only.
 */
import { mountScene } from '../../../src/runtime/scene3d'
import type { Scene3DProps } from '../../../src/model/types'

// Keep the drawing buffer so the frame can be read back after compositing.
const orig = HTMLCanvasElement.prototype.getContext
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, attrs?: object) {
  if (type === 'webgl2' || type === 'webgl') attrs = { ...(attrs ?? {}), preserveDrawingBuffer: true }
  return orig.call(this, type as never, attrs as never) as never
} as typeof orig

const props: Scene3DProps = {
  source: 'primitive', primitive: 'torusKnot', modelAssetId: null, color: '#7c5cff', metalness: 0.35, roughness: 0.25,
  wireframe: false, emissive: '#000000', emissiveIntensity: 0, environment: 'studio', background: '#14161b',
  cameraDistance: 4.2, fov: 40, objectScale: 1, rotX: 0.3, rotY: 0.6, rotZ: 0, spin: 0, float: 0, pointerFollow: 0,
  scrollRotate: 0, orbitControls: false,
}

const t0 = performance.now()
const stage = document.getElementById('stage')!
mountScene(stage, props, { reducedMotion: true, editor: true })
const frames = (n: number) => new Promise<void>((r) => { const f = () => (n-- <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) })

await frames(30)
const canvas = stage.querySelector('canvas')!
const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGL2RenderingContext
const dbg = gl.getExtension('WEBGL_debug_renderer_info')
const px = new Uint8Array(canvas.width * canvas.height * 4)
gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px)
let hash = 2166136261
for (let i = 0; i < px.length; i++) hash = Math.imul(hash ^ px[i], 16777619) >>> 0
const report = {
  userAgent: navigator.userAgent,
  devicePixelRatio: devicePixelRatio,
  canvas: [canvas.width, canvas.height],
  webgl: gl.getParameter(gl.VERSION),
  vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
  renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
  maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
  extensions: (gl.getSupportedExtensions() ?? []).length,
  fnv1a: hash.toString(16),
  msToFirstReadback: Math.round(performance.now() - t0),
  png: canvas.toDataURL('image/png'),
}
;(window as unknown as { __probe: unknown }).__probe = report
document.getElementById('out')!.textContent = JSON.stringify({ ...report, png: `${report.png.length} chars` }, null, 1)
// The shells listen for this to save the report.
window.dispatchEvent(new CustomEvent('probe-done'))
