import type { EditRequest, EditResult, ElementInfo, EngineError, EngineEvent, EngineInfo, HistoryEntry, ScanReport } from './protocol'

/** A refusal from the engine, with its machine-readable code (conflict, not-editable, ...). */
export class EngineRequestError extends Error {
  readonly code: EngineError['code'] | 'offline'
  readonly hash?: string
  constructor(message: string, code: EngineError['code'] | 'offline', hash?: string) {
    super(message)
    this.code = code
    this.hash = hash
  }
}

/** Talks to the Craken Local Source Engine over loopback with this session's token. */
export class EngineClient {
  readonly base: string
  private readonly token: string
  constructor(base: string, token: string) {
    const u = new URL(base)
    if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') throw new Error('The engine must run on this computer (127.0.0.1).')
    this.base = u.origin
    this.token = token
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response
    try {
      res = await fetch(this.base + path, { ...init, headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json', ...init.headers } })
    } catch {
      throw new EngineRequestError('Craken cannot reach the engine. Is it still running in your terminal?', 'offline')
    }
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      const e = body as EngineError | null
      throw new EngineRequestError(e?.error ?? `Engine error ${res.status}`, e?.code ?? 'internal', e?.hash)
    }
    return body as T
  }

  info = () => this.call<EngineInfo>('/api/info')
  scan = () => this.call<ScanReport>('/api/scan')
  element = (loc: string) => this.call<ElementInfo>(`/api/element?loc=${encodeURIComponent(loc)}`)
  edit = (req: EditRequest) => this.call<EditResult>('/api/edit', { method: 'POST', body: JSON.stringify(req) })
  undo = (revision?: number) => this.call<HistoryEntry>('/api/undo', { method: 'POST', body: JSON.stringify({ revision }) })
  history = () => this.call<HistoryEntry[]>('/api/history')
  startPreview = () => this.call<EngineInfo['preview']>('/api/preview/start', { method: 'POST', body: JSON.stringify({ consent: true }) })
  stopPreview = () => this.call<EngineInfo['preview']>('/api/preview/stop', { method: 'POST', body: '{}' })

  /** Subscribe to engine events. Returns a function that stops listening. */
  events(onEvent: (e: EngineEvent) => void, onDrop: () => void): () => void {
    const ctrl = new AbortController()
    ;(async () => {
      try {
        const res = await fetch(`${this.base}/api/events`, { headers: { authorization: `Bearer ${this.token}` }, signal: ctrl.signal })
        if (!res.ok || !res.body) throw new Error('no stream')
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
        let buf = ''
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buf += value
          const parts = buf.split('\n\n')
          buf = parts.pop()!
          for (const p of parts) {
            const line = p.split('\n').find((l) => l.startsWith('data: '))
            if (line) onEvent(JSON.parse(line.slice(6)) as EngineEvent)
          }
        }
        if (!ctrl.signal.aborted) onDrop()
      } catch {
        if (!ctrl.signal.aborted) onDrop()
      }
    })()
    return () => ctrl.abort()
  }
}

const KEY = 'craken.engine'

/**
 * Read the engine link from the URL once, keep it for this tab only
 * (sessionStorage), and strip the token from the address bar and history.
 */
export function takeConnection(): { base: string; token: string } | null {
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '')
  const base = q.get('engine')
  const token = q.get('token')
  if (base && token) {
    sessionStorage.setItem(KEY, JSON.stringify({ base, token }))
    history.replaceState(null, '', `${location.pathname}${location.search}#/source`)
    return { base, token }
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    return saved?.base && saved?.token ? saved : null
  } catch {
    return null
  }
}

export function forgetConnection() {
  sessionStorage.removeItem(KEY)
}

/** Accept the whole link the engine printed, or just its query. */
export function parseEngineLink(text: string): { base: string; token: string } | null {
  const q = new URLSearchParams(text.trim().split('?')[1] ?? '')
  const base = q.get('engine')
  const token = q.get('token')
  return base && token ? { base, token } : null
}
