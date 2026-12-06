import { ArrowLeft, CheckCircle2, CircleSlash, FolderOpen, Globe, Loader2, PlayCircle, ShieldAlert, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Logo } from '../home/Logo'
import { EngineClient, forgetConnection, parseEngineLink, takeConnection } from './engineClient'
import type { ScanReport } from './protocol'
import { SourceEditor } from './SourceEditor'
import './source.css'

type Stage =
  | { name: 'connect'; error?: string }
  | { name: 'scanning'; client: EngineClient }
  | { name: 'report'; client: EngineClient; report: ScanReport }
  | { name: 'editing'; client: EngineClient; report: ScanReport; url: string }

/**
 * Existing project mode. The user's folder stays where it is; the Craken
 * Local Source Engine (a small program they run on their own computer) scans
 * it, runs it, and writes visual edits back into its real files.
 */
export function SourceWorkspace({ onHome }: { onHome: () => void }) {
  const [stage, setStage] = useState<Stage>(() => {
    const c = takeConnection()
    if (!c) return { name: 'connect' }
    try {
      return { name: 'scanning', client: new EngineClient(c.base, c.token) }
    } catch (e) {
      return { name: 'connect', error: (e as Error).message }
    }
  })

  useEffect(() => {
    if (stage.name !== 'scanning') return
    let live = true
    stage.client
      .scan()
      .then((report) => live && setStage({ name: 'report', client: stage.client, report }))
      .catch((e) => live && setStage({ name: 'connect', error: (e as Error).message }))
    return () => {
      live = false
    }
  }, [stage])

  const connect = (link: string) => {
    const c = parseEngineLink(link)
    if (!c) return setStage({ name: 'connect', error: 'That is not an engine link. It should contain "engine=" and "token=".' })
    try {
      const client = new EngineClient(c.base, c.token)
      sessionStorage.setItem('craken.engine', JSON.stringify(c))
      setStage({ name: 'scanning', client })
    } catch (e) {
      setStage({ name: 'connect', error: (e as Error).message })
    }
  }

  const disconnect = () => {
    forgetConnection()
    setStage({ name: 'connect' })
  }

  if (stage.name === 'editing') {
    return <SourceEditor client={stage.client} report={stage.report} previewUrl={stage.url} onExit={() => setStage({ name: 'report', client: stage.client, report: stage.report })} />
  }

  return (
    <div className="src-page">
      <header className="src-top">
        <button className="btn btn-ghost" onClick={onHome}>
          <ArrowLeft size={14} /> Projects
        </button>
        <div className="home-brand">
          <Logo size={20} />
          <span>Open an existing website</span>
        </div>
        {stage.name !== 'connect' && (
          <button className="btn btn-ghost" onClick={disconnect}>
            Disconnect
          </button>
        )}
      </header>
      {stage.name === 'connect' && <Connect error={stage.error} connect={connect} />}
      {stage.name === 'scanning' && (
        <div className="src-center">
          <Loader2 className="spin" size={22} />
          <p>Reading the project…</p>
        </div>
      )}
      {stage.name === 'report' && <Report report={stage.report} client={stage.client} open={(url) => setStage({ name: 'editing', client: stage.client, report: stage.report, url })} />}
    </div>
  )
}

function Connect({ error, connect }: { error?: string; connect: (link: string) => void }) {
  const [link, setLink] = useState('')
  return (
    <main className="src-main">
      <h1>Edit a website you already have</h1>
      <p className="src-lede">Open a website's real source folder, select its elements visually, and Craken writes your changes into its own files. Your code stays on your computer.</p>

      <div className="src-modes">
        <section className="src-mode on">
          <FolderOpen size={18} />
          <h2>Source folder</h2>
          <p>A project on this computer: React with Vite, or plain HTML and CSS today. Edits go straight into its files.</p>
        </section>
        <section className="src-mode off" aria-disabled>
          <Globe size={18} />
          <h2>Live website URL</h2>
          <p>
            Not built yet. A published URL never contains a site's original source, so this will be a separate <em>visual reference</em> mode, clearly labelled, never a code import.
          </p>
        </section>
      </div>

      <ol className="src-steps">
        <li>
          <strong>Start the Craken engine on your folder.</strong> In a terminal, inside the Craken Studio folder:
          <pre className="src-cmd">npm run engine -- "C:\path\to\your-website"</pre>
        </li>
        <li>
          <strong>Open the link it prints.</strong> Or paste it here:
          <form
            className="src-link"
            onSubmit={(e) => {
              e.preventDefault()
              connect(link)
            }}
          >
            <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="http://localhost:5173/#/source?engine=…&token=…" aria-label="Engine link" />
            <button className="btn btn-primary" disabled={!link.trim()}>
              Connect
            </button>
          </form>
        </li>
      </ol>
      {error && (
        <p className="src-error" role="alert">
          <TriangleAlert size={14} /> {error}
        </p>
      )}
      <p className="hint">
        Why a separate program? A web page can't run your project's dev server or write into your folders. The engine does only that, listens on this computer alone, and only answers the
        Craken tab holding its key.
      </p>
    </main>
  )
}

const LEVEL_LABEL = { full: 'Ready to edit', partial: 'Read only for now', preserved: 'Left untouched' } as const

function Report({ report, client, open }: { report: ScanReport; client: EngineClient; open: (url: string) => void }) {
  const [consent, setConsent] = useState(false)
  const [starting, setStarting] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const start = async () => {
    setConsent(false)
    setError(null)
    setStarting('Starting the project…')
    try {
      let p = await client.startPreview()
      for (let i = 0; p.status === 'starting' && i < 120; i++) {
        await new Promise((r) => setTimeout(r, 500))
        p = (await client.info()).preview
        if (i === 10) setStarting('Still starting. Large projects can take a while the first time…')
      }
      if (p.status === 'running' && p.url) open(p.url)
      else throw new Error(p.error ?? 'The project did not start.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setStarting(null)
    }
  }

  const c = report.counts
  return (
    <main className="src-main">
      <div className="src-report-head">
        <div>
          <span className={`src-level src-level-${report.support.level}`}>{LEVEL_LABEL[report.support.level]}</span>
          <h1>{report.name}</h1>
          <code className="src-path">{report.root}</code>
        </div>
        {report.preview.mode && (
          <button className="btn btn-primary src-open" onClick={() => setConsent(true)} disabled={!!starting}>
            {starting ? <Loader2 className="spin" size={15} /> : <PlayCircle size={15} />} Open in Craken
          </button>
        )}
      </div>
      <p className="src-lede">{report.support.summary}</p>
      {starting && <p className="hint">{starting}</p>}
      {error && (
        <p className="src-error" role="alert">
          <TriangleAlert size={14} /> {error}
        </p>
      )}
      {report.preview.blocker && (
        <p className="src-note">
          <CircleSlash size={14} /> {report.preview.blocker}
        </p>
      )}

      <div className="src-chips">
        <span className="chip">{report.frameworkLabel}</span>
        {report.typescript && <span className="chip">TypeScript</span>}
        {report.styling.map((s) => (
          <span key={s} className="chip">
            {STYLE_LABEL[s]}
          </span>
        ))}
        {report.packageManager && <span className="chip">{report.packageManager}</span>}
      </div>

      <dl className="src-counts">
        {(
          [
            ['Pages', c.routes],
            ['Components', c.components],
            ['Source files', c.sourceFiles],
            ['Stylesheets', c.stylesheets],
            ['Media', c.assets],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="src-cols">
        <Col icon={<CheckCircle2 size={14} />} tone="ok" title="Editable" items={report.support.editable} empty="Nothing yet for this kind of project." />
        <Col icon={<TriangleAlert size={14} />} tone="warn" title="Limited" items={report.support.limited} />
        <Col icon={<ShieldAlert size={14} />} tone="keep" title="Kept exactly as written" items={report.support.preserved} />
      </div>

      {report.warnings.length > 0 && (
        <ul className="src-warn">
          {report.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="src-lists">
        {report.components.length > 0 && (
          <section>
            <h2>Components</h2>
            <ul>
              {report.components.slice(0, 40).map((x) => (
                <li key={x.file + x.name}>
                  <span>{x.name}</span>
                  <span className="muted">
                    {x.file}
                    {x.uses > 1 ? ` · used ${x.uses}×` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {report.routes.length > 0 && (
          <section>
            <h2>Pages</h2>
            <ul>
              {report.routes.slice(0, 40).map((r) => (
                <li key={r}>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {consent && <Consent report={report} confirm={start} cancel={() => setConsent(false)} />}
    </main>
  )
}

const STYLE_LABEL: Record<ScanReport['styling'][number], string> = {
  tailwind: 'Tailwind',
  'css-modules': 'CSS Modules',
  'styled-components': 'styled-components',
  emotion: 'Emotion',
  sass: 'Sass',
  'vanilla-css': 'CSS',
}

function Col({ icon, tone, title, items, empty }: { icon: React.ReactNode; tone: string; title: string; items: string[]; empty?: string }) {
  return (
    <section className={`src-col src-col-${tone}`}>
      <h2>
        {icon} {title}
      </h2>
      {items.length ? (
        <ul>
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      ) : (
        <p className="muted">{empty ?? 'None'}</p>
      )}
    </section>
  )
}

/** Running a project runs its code. Say so plainly and let the user decide. */
function Consent({ report, confirm, cancel }: { report: ScanReport; confirm: () => void; cancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog ref={ref} className="src-dialog" aria-labelledby="src-consent-h" onClose={cancel}>
      <h2 id="src-consent-h">Run {report.name} on this computer?</h2>
      {report.preview.mode === 'vite' ? (
        <p>
          To show the real website, the engine starts the project's own development server. That runs code from the project (its Vite config and plugins) with your user's permissions.
          Only continue for projects you trust.
        </p>
      ) : (
        <p>The engine will serve these HTML files on a private address on this computer. Scripts in the pages run inside the preview frame, as they would in a browser.</p>
      )}
      <p className="hint">Nothing is installed and nothing leaves your computer. Craken writes to the folder only when you edit an element.</p>
      <div className="src-dialog-actions">
        <button className="btn" onClick={cancel}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={confirm} autoFocus>
          Run and open
        </button>
      </div>
    </dialog>
  )
}
