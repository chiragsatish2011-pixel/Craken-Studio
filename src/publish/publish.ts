import { toBase64, zipSite, type SiteFiles } from '../export/exportSite'
import { slugify } from '../lib/id'

/**
 * One-click publishing straight from the browser. Vercel, Netlify and GitHub
 * all answer CORS preflights with `Access-Control-Allow-Origin: *`, so no
 * Craken server ever sees the user's token or site. Tokens live in memory
 * (or sessionStorage if the user opts in) and are never written into exports.
 */

export type Provider = 'vercel' | 'netlify' | 'github'

export interface PublishRequest {
  provider: Provider
  token: string
  siteName: string
  customDomain?: string
  teamId?: string // vercel teams
}

export interface PublishResult {
  url: string
  dashboardUrl?: string
  notes: string[]
}

export type Progress = (msg: string) => void

export class PublishError extends Error {
  status: number
  constructor(message: string, status = 0) {
    super(message)
    this.status = status
  }
}

async function call<T>(url: string, init: RequestInit, label: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    throw new PublishError(`${label}: network error — check your connection.`)
  }
  const text = await res.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const j = json as { error?: { message?: string } | string; message?: string } | null
    const msg = (typeof j?.error === 'object' ? j?.error?.message : j?.error) || j?.message || text.slice(0, 200) || res.statusText
    const hint = res.status === 401 || res.status === 403 ? ' (check that the token is valid and has the required permissions)' : ''
    throw new PublishError(`${label} failed (${res.status}): ${msg}${hint}`, res.status)
  }
  return json as T
}

export function projectSlug(name: string) {
  return slugify(name) || 'craken-site'
}

// ------------------------------------------------------------------ Vercel

export async function publishVercel(files: SiteFiles, req: PublishRequest, progress: Progress): Promise<PublishResult> {
  const name = projectSlug(req.siteName)
  const q = req.teamId ? `?teamId=${encodeURIComponent(req.teamId)}&skipAutoDetectionConfirmation=1` : '?skipAutoDetectionConfirmation=1'
  const headers = { Authorization: `Bearer ${req.token}`, 'Content-Type': 'application/json' }
  progress('Uploading files to Vercel…')
  const body = {
    name,
    project: name,
    target: 'production',
    files: [...files].map(([file, data]) => ({ file, data: toBase64(data), encoding: 'base64' })),
    projectSettings: { framework: null, buildCommand: null, installCommand: null, outputDirectory: null },
  }
  const dep = await call<{ id: string; url: string; alias?: string[]; readyState?: string }>(
    `https://api.vercel.com/v13/deployments${q}`,
    { method: 'POST', headers, body: JSON.stringify(body) },
    'Vercel deployment',
  )
  progress('Waiting for Vercel to go live…')
  let state = dep.readyState
  for (let i = 0; i < 60 && state !== 'READY' && state !== 'ERROR' && state !== 'CANCELED'; i++) {
    await sleep(2000)
    const s = await call<{ readyState: string }>(
      `https://api.vercel.com/v13/deployments/${dep.id}${req.teamId ? `?teamId=${encodeURIComponent(req.teamId)}` : ''}`,
      { headers },
      'Vercel status',
    )
    state = s.readyState
  }
  if (state === 'ERROR' || state === 'CANCELED') throw new PublishError(`Vercel reported the deployment as ${state}.`)
  const notes: string[] = []
  if (req.customDomain) {
    progress('Adding your domain…')
    try {
      await call(
        `https://api.vercel.com/v10/projects/${name}/domains${req.teamId ? `?teamId=${encodeURIComponent(req.teamId)}` : ''}`,
        { method: 'POST', headers, body: JSON.stringify({ name: req.customDomain }) },
        'Vercel domain',
      )
      notes.push(`Point ${req.customDomain} at Vercel (A record 76.76.21.21, or CNAME cname.vercel-dns.com for subdomains).`)
    } catch (e) {
      notes.push(e instanceof Error ? e.message : String(e))
    }
  }
  return {
    url: `https://${name}.vercel.app`,
    dashboardUrl: `https://vercel.com/dashboard`,
    notes: [`Deployment URL: https://${dep.url}`, ...notes],
  }
}

// ------------------------------------------------------------------ Netlify

export async function publishNetlify(files: SiteFiles, req: PublishRequest, progress: Progress): Promise<PublishResult> {
  const name = projectSlug(req.siteName)
  const auth = { Authorization: `Bearer ${req.token}` }
  progress('Finding or creating your Netlify site…')
  type Site = { id: string; name: string; ssl_url?: string; url: string; admin_url: string }
  const sites = await call<Site[]>(`https://api.netlify.com/api/v1/sites?name=${encodeURIComponent(name)}&filter=all`, { headers: auth }, 'Netlify lookup')
  let site = sites.find((s) => s.name === name)
  if (!site) {
    site = await call<Site>(
      'https://api.netlify.com/api/v1/sites',
      { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ name, ...(req.customDomain ? { custom_domain: req.customDomain } : {}) }) },
      'Netlify site creation',
    )
  } else if (req.customDomain) {
    await call(
      `https://api.netlify.com/api/v1/sites/${site.id}`,
      { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ custom_domain: req.customDomain }) },
      'Netlify domain',
    )
  }
  progress('Zipping and uploading…')
  const zip = await zipSite(files)
  type Deploy = { id: string; state: string; ssl_url?: string; deploy_ssl_url?: string; error_message?: string }
  let dep = await call<Deploy>(
    `https://api.netlify.com/api/v1/sites/${site.id}/deploys`,
    { method: 'POST', headers: { ...auth, 'Content-Type': 'application/zip' }, body: zip },
    'Netlify deploy',
  )
  progress('Waiting for Netlify to go live…')
  for (let i = 0; i < 60 && dep.state !== 'ready' && dep.state !== 'error'; i++) {
    await sleep(2000)
    dep = await call<Deploy>(`https://api.netlify.com/api/v1/deploys/${dep.id}`, { headers: auth }, 'Netlify status')
  }
  if (dep.state === 'error') throw new PublishError(`Netlify deploy failed: ${dep.error_message ?? 'unknown error'}`)
  const notes: string[] = []
  if (req.customDomain) notes.push(`Point ${req.customDomain} at Netlify (CNAME to ${site.name}.netlify.app, or use Netlify DNS).`)
  return { url: site.ssl_url || `https://${site.name}.netlify.app`, dashboardUrl: site.admin_url, notes }
}

// ------------------------------------------------------------------ GitHub Pages

export async function publishGitHub(files: SiteFiles, req: PublishRequest, progress: Progress): Promise<PublishResult> {
  const repo = projectSlug(req.siteName)
  const gh = (path: string, init: RequestInit = {}, label = 'GitHub') =>
    call<Record<string, unknown>>(
      `https://api.github.com${path}`,
      {
        ...init,
        headers: {
          Authorization: `Bearer ${req.token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
      },
      label,
    )
  progress('Connecting to GitHub…')
  const user = (await gh('/user', {}, 'GitHub user')) as { login: string }
  const owner = user.login

  let exists = true
  try {
    await gh(`/repos/${owner}/${repo}`, {}, 'GitHub repo lookup')
  } catch (e) {
    if (e instanceof PublishError && e.status === 404) exists = false
    else throw e
  }
  if (!exists) {
    progress(`Creating repository ${owner}/${repo}…`)
    await gh('/user/repos', { method: 'POST', body: JSON.stringify({ name: repo, auto_init: true, description: 'Website made with Craken Studio' }) }, 'GitHub repo creation')
    await sleep(1500)
  }

  const branch = 'main'
  const ref = (await gh(`/repos/${owner}/${repo}/git/ref/heads/${branch}`, {}, 'GitHub branch')) as { object: { sha: string } }
  const parentSha = ref.object.sha

  progress(`Uploading ${files.size} files…`)
  const tree: { path: string; mode: string; type: string; sha: string }[] = []
  let done = 0
  const entries = [...files]
  // upload blobs with limited concurrency
  const worker = async () => {
    while (entries.length) {
      const [path, data] = entries.shift()!
      const blob = (await gh(`/repos/${owner}/${repo}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: toBase64(data), encoding: 'base64' }) }, `GitHub upload ${path}`)) as { sha: string }
      tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha })
      done++
      if (done % 5 === 0) progress(`Uploaded ${done}/${files.size} files…`)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  tree.push({ path: '.nojekyll', mode: '100644', type: 'blob', sha: ((await gh(`/repos/${owner}/${repo}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: '', encoding: 'utf-8' }) })) as { sha: string }).sha })

  progress('Committing…')
  const newTree = (await gh(`/repos/${owner}/${repo}/git/trees`, { method: 'POST', body: JSON.stringify({ tree }) }, 'GitHub tree')) as { sha: string }
  const commit = (await gh(
    `/repos/${owner}/${repo}/git/commits`,
    { method: 'POST', body: JSON.stringify({ message: 'Publish from Craken Studio', tree: newTree.sha, parents: [parentSha] }) },
    'GitHub commit',
  )) as { sha: string }
  await gh(`/repos/${owner}/${repo}/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: true }) }, 'GitHub push')

  progress('Turning on GitHub Pages…')
  try {
    await gh(`/repos/${owner}/${repo}/pages`, { method: 'POST', body: JSON.stringify({ build_type: 'legacy', source: { branch, path: '/' } }) }, 'GitHub Pages')
  } catch (e) {
    if (!(e instanceof PublishError && (e.status === 409 || e.status === 422))) throw e // already enabled
  }
  const notes: string[] = ['GitHub Pages can take a minute or two to publish the first time.']
  if (req.customDomain) {
    try {
      await gh(`/repos/${owner}/${repo}/pages`, { method: 'PUT', body: JSON.stringify({ cname: req.customDomain }) }, 'GitHub custom domain')
      notes.push(`Point ${req.customDomain} at ${owner}.github.io with a CNAME record.`)
    } catch (e) {
      notes.push(e instanceof Error ? e.message : String(e))
    }
  }
  const url = repo.toLowerCase() === `${owner.toLowerCase()}.github.io` ? `https://${owner}.github.io/` : `https://${owner}.github.io/${repo}/`
  return { url, dashboardUrl: `https://github.com/${owner}/${repo}`, notes }
}

export async function publish(files: SiteFiles, req: PublishRequest, progress: Progress): Promise<PublishResult> {
  if (!req.token.trim()) throw new PublishError('Paste an access token first.')
  switch (req.provider) {
    case 'vercel':
      return publishVercel(files, req, progress)
    case 'netlify':
      return publishNetlify(files, req, progress)
    case 'github':
      return publishGitHub(files, req, progress)
  }
}

export const PROVIDERS: Record<Provider, { name: string; tokenUrl: string; tokenHelp: string; domainHelp: string }> = {
  vercel: {
    name: 'Vercel',
    tokenUrl: 'https://vercel.com/account/tokens',
    tokenHelp: 'Create a token with a short expiry. Your site goes live at <name>.vercel.app.',
    domainHelp: 'Optional. Vercel will show the DNS record to add.',
  },
  netlify: {
    name: 'Netlify',
    tokenUrl: 'https://app.netlify.com/user/applications#personal-access-tokens',
    tokenHelp: 'Create a personal access token. Your site goes live at <name>.netlify.app.',
    domainHelp: 'Optional. Set a CNAME to your Netlify subdomain.',
  },
  github: {
    name: 'GitHub Pages',
    tokenUrl: 'https://github.com/settings/personal-access-tokens/new',
    tokenHelp: 'Fine-grained token with Administration, Contents and Pages: read & write. Creates a repo and publishes it.',
    domainHelp: 'Optional. Add a CNAME record pointing to <user>.github.io.',
  },
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
