import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { EditRequest, EngineError } from '../src/source/protocol.ts'
import { Engine, EngineFailure, type EngineOptions } from './engine.ts'

export interface EngineServer {
  server: Server
  engine: Engine
  port: number
  token: string
  close: () => Promise<void>
}

const MAX_BODY = 256 * 1024

/**
 * The engine's HTTP API. It is reachable only from this machine and only by
 * the Craken editor holding this session's token:
 *  - binds 127.0.0.1, never 0.0.0.0;
 *  - rejects any Host header but localhost/127.0.0.1 (blocks DNS-rebinding);
 *  - answers CORS only for the editor origins it was started with;
 *  - requires `Authorization: Bearer <token>` on every call;
 *  - never runs shell commands; the only process it starts is the preview runner.
 */
export async function startEngineServer(opts: { root: string; port?: number; editorOrigins: string[]; token?: string } & EngineOptions): Promise<EngineServer> {
  const token = opts.token ?? randomBytes(24).toString('base64url')
  const engine = new Engine(opts.root, opts.editorOrigins, { launchRunner: opts.launchRunner, previewTimeoutMs: opts.previewTimeoutMs })
  const tokenBuf = Buffer.from(token)
  let port = 0

  const authed = (req: IncomingMessage) => {
    const h = req.headers.authorization ?? ''
    const given = Buffer.from(h.startsWith('Bearer ') ? h.slice(7) : '')
    return given.length === tokenBuf.length && timingSafeEqual(given, tokenBuf)
  }

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin
    const host = req.headers.host ?? ''
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(res, 403, err('Unexpected host.', 'forbidden'))
    if (origin) {
      if (!opts.editorOrigins.includes(origin)) return send(res, 403, err('This origin may not use the Craken engine.', 'forbidden'))
      res.setHeader('access-control-allow-origin', origin)
      res.setHeader('vary', 'origin')
      res.setHeader('access-control-allow-headers', 'authorization, content-type')
      res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS')
      res.setHeader('access-control-max-age', '600')
    }
    if (req.method === 'OPTIONS') return void res.writeHead(204).end()
    if (!authed(req)) return send(res, 401, err('Missing or wrong engine token. Copy the link the engine printed.', 'forbidden'))

    const url = new URL(req.url ?? '/', 'http://x')
    try {
      const route = `${req.method} ${url.pathname}`
      switch (route) {
        case 'GET /api/info':
          return send(res, 200, engine.info())
        case 'GET /api/scan':
          return send(res, 200, await engine.scan())
        case 'GET /api/element':
          return send(res, 200, await engine.element(url.searchParams.get('loc') ?? ''))
        case 'GET /api/file':
          return send(res, 200, await engine.fileText(url.searchParams.get('path') ?? ''))
        case 'GET /api/history':
          return send(res, 200, engine.history())
        case 'POST /api/edit': {
          const body = (await readBody(req)) as EditRequest
          if (!body || typeof body.loc !== 'string' || typeof body.hash !== 'string' || !body.op) throw new EngineFailure('Malformed edit.', 'bad-request')
          return send(res, 200, await engine.edit(body))
        }
        case 'POST /api/undo': {
          const body = (await readBody(req)) as { revision?: number } | null
          return send(res, 200, await engine.undo(body?.revision))
        }
        case 'POST /api/preview/start': {
          const body = (await readBody(req)) as { consent?: boolean } | null
          if (body?.consent !== true) throw new EngineFailure('Running a project needs your explicit consent.', 'forbidden')
          return send(res, 200, await engine.startPreview())
        }
        case 'POST /api/preview/stop':
          await engine.stopPreview()
          return send(res, 200, engine.info().preview)
        case 'GET /api/events':
          return events(req, res, engine)
        default:
          return send(res, 404, err('No such endpoint.', 'not-found'))
      }
    } catch (e) {
      if (e instanceof EngineFailure) {
        const status = { conflict: 409, 'not-editable': 422, 'not-found': 404, 'bad-request': 400, forbidden: 403 }[e.code]
        return send(res, status, { error: e.message, code: e.code, hash: e.hash } satisfies EngineError)
      }
      console.error('[craken-engine]', e)
      return send(res, 500, err(e instanceof Error ? e.message : 'Internal error', 'internal'))
    }
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(opts.port ?? 0, '127.0.0.1', () => resolve())
  })
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('engine has no address')
  port = addr.port
  engine.startWatching()
  return {
    server,
    engine,
    port,
    token,
    close: async () => {
      await engine.dispose()
      server.closeAllConnections()
      await new Promise<void>((r) => server.close(() => r()))
    },
  }
}

const err = (error: string, code: EngineError['code']): EngineError => ({ error, code })

function send(res: ServerResponse, status: number, body: unknown) {
  if (res.headersSent) return
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  res.end(JSON.stringify(body))
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (!(req.headers['content-type'] ?? '').includes('application/json')) return reject(new EngineFailure('Expected JSON.', 'bad-request'))
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new EngineFailure('Request too large.', 'bad-request'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null)
      } catch {
        reject(new EngineFailure('Invalid JSON.', 'bad-request'))
      }
    })
    req.on('error', reject)
  })
}

/** Server-sent events over an authenticated fetch (EventSource can't send headers, so we don't use it). */
function events(req: IncomingMessage, res: ServerResponse, engine: Engine) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
  res.write(`data: ${JSON.stringify({ type: 'preview', ...engine.info().preview })}\n\n`)
  const off = engine.on((e) => res.write(`data: ${JSON.stringify(e)}\n\n`))
  const ping = setInterval(() => res.write(': ping\n\n'), 20000)
  req.on('close', () => {
    off()
    clearInterval(ping)
  })
}
