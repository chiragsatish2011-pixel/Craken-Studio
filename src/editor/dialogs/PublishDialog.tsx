import { Check, Copy, Download, ExternalLink, FileJson, FolderGit2, Globe, Loader2, ShieldCheck, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { exportSite, loadExportAssets, zipSite } from '../../export/exportSite'
import { slugify } from '../../lib/id'
import { migrate } from '../../model/migrate'
import { PROVIDERS, publish, type Provider, type PublishResult } from '../../publish/publish'
import { flushSave, useProject } from '../../store/project'
import { saveProject } from '../../store/idb'
import { useUI } from '../../store/ui'
import { addBlocker } from '../../updates/store'
import { toast } from '../toast'
import { PublishCheck } from '../../quality/QualityPanel'
import './dialogs.css'

type Tab = 'download' | Provider

export function PublishDialog() {
  const doc = useProject((s) => s.doc)!
  const close = () => useUI.getState().set({ dialog: null })
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('craken-last-provider') as Tab) || 'vercel')
  const [siteName, setSiteName] = useState(() => localStorage.getItem(`craken-site-name-${doc.id}`) || slugify(doc.name) || 'my-site')
  const [token, setToken] = useState(() => (tab !== 'download' ? sessionStorage.getItem(`craken-token-${tab}`) || '' : ''))
  const [remember, setRemember] = useState(() => tab !== 'download' && !!sessionStorage.getItem(`craken-token-${tab}`))
  const [domain, setDomain] = useState(doc.settings.customDomain)
  const [teamId, setTeamId] = useState('')
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState<string[]>([])
  const [result, setResult] = useState<PublishResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dialog = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (tab === 'download') return
    const t = sessionStorage.getItem(`craken-token-${tab}`) || ''
    setToken(t)
    setRemember(!!t)
    setResult(null)
    setError(null)
    setLog([])
  }, [tab])

  // An update reload never interrupts a publish.
  useEffect(() => (busy ? addBlocker('publish', () => 'Publishing your site') : undefined), [busy])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) close()
    }
    window.addEventListener('keydown', key)
    dialog.current?.querySelector<HTMLElement>('input, button')?.focus()
    return () => window.removeEventListener('keydown', key)
  }, [busy])

  const build = async () => {
    const assets = await loadExportAssets()
    return exportSite(useProject.getState().doc!, assets)
  }

  const download = async () => {
    setBusy(true)
    try {
      const blob = await zipSite(await build())
      saveBlob(blob, `${slugify(doc.name) || 'site'}.zip`)
      toast('Site downloaded. Upload the folder to any static host.', 'ok')
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const run = async () => {
    if (tab === 'download') return
    setBusy(true)
    setError(null)
    setResult(null)
    setLog([])
    localStorage.setItem('craken-last-provider', tab)
    localStorage.setItem(`craken-site-name-${doc.id}`, siteName)
    if (remember) sessionStorage.setItem(`craken-token-${tab}`, token)
    else sessionStorage.removeItem(`craken-token-${tab}`)
    if (domain !== doc.settings.customDomain) useProject.getState().commit('Custom domain', (d) => void (d.settings.customDomain = domain.trim()))
    try {
      const files = await build()
      const res = await publish(files, { provider: tab, token: token.trim(), siteName, customDomain: domain.trim() || undefined, teamId: teamId.trim() || undefined }, (m) => setLog((l) => [...l, m]))
      setResult(res)
      localStorage.setItem(`craken-published-${doc.id}`, JSON.stringify({ provider: tab, url: res.url, at: Date.now() }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const info = tab !== 'download' ? PROVIDERS[tab] : null
  const slug = slugify(siteName) || 'craken-site'

  return (
    <div className="dlg-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div className="dlg dlg-publish" role="dialog" aria-modal="true" aria-labelledby="pub-title" ref={dialog}>
        <header className="dlg-head">
          <div className="pub-title">
            <h2 id="pub-title">Publish your site</h2>
            <p>Put it live under your own account, or take the files anywhere.</p>
          </div>
          <button className="icon-btn" onClick={close} aria-label="Close" disabled={busy}>
            <X size={16} />
          </button>
        </header>
        <div className="pub-providers" role="tablist" aria-label="Where to publish">
          {(
            [
              ['vercel', 'Vercel', 'Global edge, free hobby plan', <TriangleMark key="v" />],
              ['netlify', 'Netlify', 'Free tier, instant URL', <Globe size={16} key="n" />],
              ['github', 'GitHub Pages', 'Free hosting from a repo', <FolderGit2 size={16} key="g" />],
              ['download', 'Download', 'A .zip for any host', <Download size={16} key="d" />],
            ] as [Tab, string, string, React.ReactNode][]
          ).map(([id, label, sub, icon]) => (
            <button key={id} role="tab" className={`pub-card pub-${id}`} aria-selected={tab === id} onClick={() => !busy && setTab(id)}>
              <span className="pub-logo">{icon}</span>
              <span className="pub-name">{label}</span>
              <span className="pub-sub">{sub}</span>
              <span className="pub-tick" aria-hidden="true">
                <Check size={11} strokeWidth={3} />
              </span>
            </button>
          ))}
        </div>
        <PublishCheck onOpen={close} />

        {tab === 'download' ? (
          <div className="dlg-body">
            <p>Get a folder of plain HTML, CSS and JavaScript. It runs on any static host: Cloudflare Pages, your own server, or a USB stick.</p>
            <div className="dlg-actions-row">
              <button className="btn btn-primary" onClick={download} disabled={busy}>
                {busy ? <Loader2 size={14} className="spin" /> : <Download size={14} />} Download site (.zip)
              </button>
              <button
                className="btn"
                onClick={async () => {
                  await flushSave()
                  saveBlob(new Blob([JSON.stringify(useProject.getState().doc)], { type: 'application/json' }), `${slugify(doc.name) || 'project'}.craken.json`)
                }}
              >
                <FileJson size={14} /> Back up project
              </button>
              <ImportButton />
            </div>
            <p className="hint">The project backup opens in Craken Studio on any device. The site zip is what visitors see.</p>
          </div>
        ) : (
          <div className="dlg-body">
            <label className="field">
              <span className="label">Site name</span>
              <input className="input" value={siteName} onChange={(e) => setSiteName(e.target.value)} disabled={busy} />
              <span className="hint">
                Goes live at{' '}
                <b>
                  {tab === 'vercel' && `${slug}.vercel.app`}
                  {tab === 'netlify' && `${slug}.netlify.app`}
                  {tab === 'github' && `<your-username>.github.io/${slug}`}
                </b>{' '}
                if the name is free.
              </span>
            </label>
            <label className="field">
              <span className="label">
                {info!.name} access token{' '}
                <a href={info!.tokenUrl} target="_blank" rel="noreferrer noopener" className="link">
                  Create one <ExternalLink size={11} />
                </a>
              </span>
              <input className="input" type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} disabled={busy} placeholder="Paste token" />
              <span className="hint">{info!.tokenHelp}</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember until this tab closes
            </label>
            <label className="field">
              <span className="label">Your own domain (optional)</span>
              <input className="input" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="www.example.com" disabled={busy} />
              <span className="hint">{info!.domainHelp}</span>
            </label>
            {tab === 'vercel' && (
              <details className="adv">
                <summary>Advanced</summary>
                <label className="field">
                  <span className="label">Team ID (only for team accounts)</span>
                  <input className="input" value={teamId} onChange={(e) => setTeamId(e.target.value)} placeholder="team_…" />
                </label>
              </details>
            )}
            <div className="secure">
              <ShieldCheck size={14} />
              <span>Your token goes straight from this browser to {info!.name}. Craken has no server and never sees it or your site.</span>
            </div>

            {log.length > 0 && (
              <ol className="pub-log" aria-live="polite">
                {log.map((l, i) => (
                  <li key={i}>
                    {i === log.length - 1 && busy ? <Loader2 size={12} className="spin" /> : <Check size={12} />} {l}
                  </li>
                ))}
              </ol>
            )}
            {error && (
              <p className="pub-error" role="alert">
                {error}
              </p>
            )}
            {result && (
              <div className="pub-result">
                <b>Your site is live.</b>
                <div className="pub-url">
                  <a href={result.url} target="_blank" rel="noreferrer noopener">
                    {result.url}
                  </a>
                  <button className="icon-btn sm" aria-label="Copy link" onClick={() => navigator.clipboard.writeText(result.url).then(() => toast('Link copied', 'ok'))}>
                    <Copy size={12} />
                  </button>
                </div>
                {result.notes.map((n, i) => (
                  <p className="hint" key={i}>
                    {n}
                  </p>
                ))}
                {result.dashboardUrl && (
                  <a className="link" href={result.dashboardUrl} target="_blank" rel="noreferrer noopener">
                    Open {info!.name} dashboard <ExternalLink size={11} />
                  </a>
                )}
              </div>
            )}
            <div className="dlg-foot">
              <button className="btn btn-primary" onClick={run} disabled={busy || !token.trim() || !slug}>
                {busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {result ? 'Publish again' : `Publish to ${info!.name}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ImportButton() {
  return (
    <label className="btn">
      <Upload size={14} /> Open a backup
      <input
        type="file"
        accept=".json,.craken.json,application/json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          try {
            const p = migrate(JSON.parse(await f.text()))
            p.id = `${p.id}-${Date.now().toString(36)}`
            p.name = `${p.name} (imported)`
            await saveProject(p)
            location.hash = `#/p/${p.id}`
            useUI.getState().set({ dialog: null })
          } catch (err) {
            toast(err instanceof Error ? err.message : 'Could not open that file', 'error')
          }
        }}
      />
    </label>
  )
}

function TriangleMark() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3 22 20H2z" fill="currentColor" />
    </svg>
  )
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
