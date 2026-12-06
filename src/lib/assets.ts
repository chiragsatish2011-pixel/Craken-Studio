import { uid } from './id'
import type { Asset } from '../model/types'
import { useProject } from '../store/project'

export const LIMITS = { image: 12, model: 40, video: 60 } // MB

const KIND_BY_MIME = (mime: string, name: string): Asset['kind'] | null => {
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime === 'model/gltf-binary' || /\.glb$/i.test(name)) return 'model'
  return null
}

function readDataURL(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

/**
 * Large photos are downscaled to 2560px on the long edge (WebP) before they
 * are stored — sites stay fast and local storage stays small. SVG and GIF are kept as-is.
 */
async function optimiseImage(file: File): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || typeof createImageBitmap === 'undefined') return file
  try {
    const bmp = await createImageBitmap(file)
    const max = 2560
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    if (scale === 1 && file.size < 900_000) return file
    const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale))
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const out = await canvas.convertToBlob({ type: 'image/webp', quality: 0.86 })
    return out.size < file.size ? out : file
  } catch {
    return file
  }
}

export async function fileToAsset(file: File): Promise<Asset> {
  const kind = KIND_BY_MIME(file.type, file.name)
  if (!kind) throw new Error(`${file.name}: unsupported file type. Use images, MP4/WebM video or .glb 3D models.`)
  const limit = LIMITS[kind as keyof typeof LIMITS] ?? 20
  if (file.size > limit * 1024 * 1024) throw new Error(`${file.name} is larger than ${limit} MB. Compress it first.`)
  const blob = kind === 'image' ? await optimiseImage(file) : file
  const mime = kind === 'model' ? 'model/gltf-binary' : blob.type || file.type
  const data = await readDataURL(blob.type === mime ? blob : new Blob([blob], { type: mime }))
  return { id: uid('as'), name: file.name, kind, mime, data, size: blob.size }
}

export async function importFiles(files: FileList | File[]): Promise<{ assets: Asset[]; errors: string[] }> {
  const assets: Asset[] = []
  const errors: string[] = []
  for (const f of Array.from(files)) {
    try {
      assets.push(await fileToAsset(f))
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e))
    }
  }
  if (assets.length)
    useProject.getState().commit(assets.length > 1 ? `Add ${assets.length} assets` : 'Add asset', (d) => {
      for (const a of assets) d.assets[a.id] = a
    })
  return { assets, errors }
}

export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = multiple
    input.onchange = () => resolve(Array.from(input.files ?? []))
    input.click()
  })
}

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`)
