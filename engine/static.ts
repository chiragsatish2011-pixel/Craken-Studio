import { promises as fs } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { extname } from 'node:path'
import { safeResolve } from './fsutil.ts'
import { instrumentHtml } from './html.ts'
import { inspectorScript } from './inspector.ts'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.txt': 'text/plain; charset=utf-8',
}

/**
 * Preview server for plain HTML sites. HTML is instrumented as it is served;
 * files on disk are untouched. It runs on its own loopback port, a different
 * origin from the engine API, so the previewed page can never call the API.
 * Changes reload the page: the engine tells the editor, which reloads the frame.
 */
export function startStaticPreview(root: string, editorOrigins: string[]): Promise<{ server: Server; url: string }> {
  const inject = inspectorScript(editorOrigins)
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x')
      let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
      if (rel === '' || rel.endsWith('/')) rel += 'index.html'
      let abs = safeResolve(root, rel)
      let stat = await fs.stat(abs).catch(() => null)
      if (stat?.isDirectory()) {
        rel += '/index.html'
        abs = safeResolve(root, rel)
        stat = await fs.stat(abs).catch(() => null)
      }
      if (!stat?.isFile()) {
        res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found')
        return
      }
      const type = MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream'
      const headers = { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
      if (type.startsWith('text/html')) {
        const html = await fs.readFile(abs, 'utf8')
        res.writeHead(200, headers).end(instrumentHtml(html, rel.replace(/\\/g, '/'), inject))
      } else {
        res.writeHead(200, headers).end(await fs.readFile(abs))
      }
    } catch {
      res.writeHead(403, { 'content-type': 'text/plain' }).end('Forbidden')
    }
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const a = server.address()
      if (!a || typeof a === 'string') return reject(new Error('no address'))
      resolve({ server, url: `http://127.0.0.1:${a.port}/` })
    })
  })
}
