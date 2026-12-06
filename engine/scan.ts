import { existsSync, promises as fs } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, join } from 'node:path'
import type { ComponentEntry, Framework, PackageManager, ScanReport, Styling, SupportLevel } from '../src/source/protocol.ts'
import { readJson, walk } from './fsutil.ts'
import { enclosingComponent, isComponentName, jsxName, parse, walk as walkAst, type Node } from './jsx/ast.ts'

interface Pkg {
  name?: string
  scripts?: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  packageManager?: string
}

const SOURCE = /\.(jsx|tsx|js|mjs|ts|vue|svelte|astro)$/
const STYLE = /\.(css|scss|sass|less)$/
const ASSET = /\.(png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|mov|glb|gltf|woff2?|ttf|otf)$/i
const MAX_PARSE = 512 * 1024

const LABELS: Record<Framework, string> = {
  'vite-react': 'React (Vite)',
  next: 'Next.js',
  remix: 'Remix',
  astro: 'Astro',
  vue: 'Vue',
  nuxt: 'Nuxt',
  svelte: 'Svelte',
  sveltekit: 'SvelteKit',
  angular: 'Angular',
  'react-other': 'React',
  'static-html': 'HTML, CSS and JavaScript',
  unknown: 'Unrecognised project',
}

function detectFramework(deps: Record<string, string>, files: string[]): Framework {
  const has = (d: string) => d in deps
  if (has('next')) return 'next'
  if (has('@remix-run/react') || has('@react-router/dev')) return 'remix'
  if (has('astro')) return 'astro'
  if (has('nuxt')) return 'nuxt'
  if (has('@sveltejs/kit')) return 'sveltekit'
  if (has('svelte')) return 'svelte'
  if (has('@angular/core')) return 'angular'
  if (has('vue')) return 'vue'
  if (has('react') && has('vite')) return 'vite-react'
  if (has('react')) return 'react-other'
  if (files.some((f) => f.endsWith('.html'))) return 'static-html'
  return 'unknown'
}

function detectPackageManager(root: string, pkg: Pkg | null): PackageManager | null {
  const declared = pkg?.packageManager?.split('@')[0]
  if (declared === 'pnpm' || declared === 'yarn' || declared === 'bun' || declared === 'npm') return declared
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return 'pnpm'
  if (existsSync(join(root, 'yarn.lock'))) return 'yarn'
  if (existsSync(join(root, 'bun.lockb')) || existsSync(join(root, 'bun.lock'))) return 'bun'
  if (existsSync(join(root, 'package-lock.json'))) return 'npm'
  return pkg ? 'npm' : null
}

function detectStyling(deps: Record<string, string>, files: string[]): Styling[] {
  const out: Styling[] = []
  if ('tailwindcss' in deps || '@tailwindcss/vite' in deps || files.some((f) => /(^|\/)tailwind\.config\.(js|cjs|mjs|ts)$/.test(f))) out.push('tailwind')
  if (files.some((f) => /\.module\.(css|scss|sass|less)$/.test(f))) out.push('css-modules')
  if ('styled-components' in deps) out.push('styled-components')
  if ('@emotion/react' in deps || '@emotion/styled' in deps) out.push('emotion')
  if ('sass' in deps || files.some((f) => /\.s[ac]ss$/.test(f))) out.push('sass')
  if (files.some((f) => /\.css$/.test(f) && !/\.module\.css$/.test(f))) out.push('vanilla-css')
  return out
}

/** Whether the project's own dependency can be resolved from the project, without installing anything. */
function resolvable(root: string, dep: string): boolean {
  try {
    createRequire(join(root, 'package.json')).resolve(`${dep}/package.json`)
    return true
  } catch {
    try {
      createRequire(join(root, 'package.json')).resolve(dep)
      return true
    } catch {
      return false
    }
  }
}

function routesFor(framework: Framework, files: string[], jsxRoutes: string[]): string[] {
  const routes = new Set<string>()
  if (framework === 'next') {
    for (const f of files) {
      let m = f.match(/^(?:src\/)?app\/(.*?)\/?page\.(tsx|jsx|ts|js|mdx)$/)
      if (m) routes.add('/' + m[1].split('/').filter((p) => !/^\(.*\)$/.test(p) && !p.startsWith('@')).join('/'))
      m = f.match(/^(?:src\/)?pages\/(.*)\.(tsx|jsx|ts|js|mdx)$/)
      if (m && !/^(_app|_document|_error|api\/)/.test(m[1])) routes.add('/' + m[1].replace(/(^|\/)index$/, ''))
    }
  } else if (framework === 'astro') {
    for (const f of files) {
      const m = f.match(/^src\/pages\/(.*)\.(astro|md|mdx)$/)
      if (m) routes.add('/' + m[1].replace(/(^|\/)index$/, ''))
    }
  } else if (framework === 'static-html') {
    for (const f of files) if (f.endsWith('.html')) routes.add('/' + f.replace(/(^|\/)index\.html$/, '$1').replace(/\/$/, ''))
  } else {
    for (const r of jsxRoutes) routes.add(r)
    if (routes.size === 0 && files.some((f) => f === 'index.html')) routes.add('/')
  }
  return [...routes].map((r) => r.replace(/\/+$/, '') || '/').sort()
}

const SUPPORT: Record<Framework, { level: SupportLevel; editable: string[]; limited: string[]; preserved: string[] }> = {
  'vite-react': {
    level: 'full',
    editable: ['Static text inside elements', 'Typography, colour, background, spacing and corner radius', 'Tailwind utilities when the project uses Tailwind, otherwise inline styles'],
    limited: ['Text built from variables or props is shown but not editable', 'Shared components: an edit changes every place that uses them', 'Styles in CSS files and CSS Modules are read through the browser, not yet edited at the rule'],
    preserved: ['Logic, state, data fetching, routing and event handlers', 'styled-components and Emotion styles', 'Third-party components and iframes'],
  },
  'static-html': {
    level: 'full',
    editable: ['Text inside elements', 'Typography, colour, background, spacing and corner radius, written to the element\'s style attribute'],
    limited: ['Elements that mix text and child elements: edit the text pieces individually', 'Rules in linked stylesheets are not yet edited at the rule'],
    preserved: ['Scripts and anything they generate at runtime'],
  },
  next: {
    level: 'partial',
    editable: [],
    limited: ['Pages, components and styling are scanned and listed', 'Live preview with element-to-source mapping needs the Next.js adapter, which is not built yet'],
    preserved: ['Everything: Craken will not modify a Next.js project until its adapter passes its own tests'],
  },
  'react-other': {
    level: 'partial',
    editable: [],
    limited: ['Components are scanned and listed', 'This React toolchain (not Vite) has no preview adapter yet'],
    preserved: ['All source files'],
  },
  remix: { level: 'preserved', editable: [], limited: ['Routes and components are scanned'], preserved: ['All source files: no Remix adapter yet'] },
  astro: { level: 'preserved', editable: [], limited: ['Pages are scanned'], preserved: ['All source files: no Astro adapter yet'] },
  vue: { level: 'preserved', editable: [], limited: ['Files are scanned'], preserved: ['All source files: the Vue adapter is planned'] },
  nuxt: { level: 'preserved', editable: [], limited: ['Files are scanned'], preserved: ['All source files: the Nuxt adapter is planned'] },
  svelte: { level: 'preserved', editable: [], limited: ['Files are scanned'], preserved: ['All source files: the Svelte adapter is planned'] },
  sveltekit: { level: 'preserved', editable: [], limited: ['Files are scanned'], preserved: ['All source files: the SvelteKit adapter is planned'] },
  angular: { level: 'preserved', editable: [], limited: ['Files are scanned'], preserved: ['All source files: the Angular adapter is planned'] },
  unknown: { level: 'preserved', editable: [], limited: [], preserved: ['Craken did not recognise how this project is built, so it changes nothing'] },
}

export interface ScanIndex {
  report: ScanReport
  /** Component name → JSX usage count, for "this change affects N places". */
  uses: Map<string, number>
  tailwind: boolean
}

export async function scanProject(root: string): Promise<ScanIndex> {
  const pkg = await readJson<Pkg>(join(root, 'package.json'))
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies }
  const { files, truncated } = await walk(root)
  const framework = detectFramework(deps, files)
  const styling = detectStyling(deps, files)
  const warnings: string[] = []

  // One parse per source file: collect component definitions, usages and <Route path>.
  const defs: { name: string; file: string }[] = []
  const uses = new Map<string, number>()
  const jsxRoutes: string[] = []
  const jsxFiles = files.filter((f) => /\.(jsx|tsx|js|mjs)$/.test(f) && !/(^|\/)(vite|next|tailwind|postcss|eslint|astro|svelte)\.config\./.test(f) && !/\.(test|spec|d)\./.test(f))
  let unparsed = 0
  for (const f of jsxFiles) {
    let code: string
    try {
      const stat = await fs.stat(join(root, f))
      if (stat.size > MAX_PARSE) continue
      code = await fs.readFile(join(root, f), 'utf8')
    } catch {
      continue
    }
    if (!code.includes('<')) continue
    let program: Node
    try {
      program = parse(code, f)
    } catch {
      unparsed++
      continue
    }
    const seen = new Set<string>()
    walkAst(program, (node, parents) => {
      if (node.type === 'JSXOpeningElement') {
        const n = jsxName(node.name as Node)
        if (isComponentName(n)) uses.set(n, (uses.get(n) ?? 0) + 1)
        if (n === 'Route') {
          const p = (node.attributes as Node[]).find((a) => a.type === 'JSXAttribute' && (a.name as Node).name === 'path')
          const v = p?.value as Node | undefined
          if (v?.type === 'Literal' && typeof v.value === 'string') jsxRoutes.push(v.value.startsWith('/') ? v.value : `/${v.value}`)
        }
        const owner = enclosingComponent(parents)
        if (owner && !seen.has(owner)) {
          seen.add(owner)
          defs.push({ name: owner, file: f })
        }
      }
    })
  }
  if (unparsed) warnings.push(`${unparsed} file${unparsed === 1 ? '' : 's'} could not be parsed and will be left untouched.`)
  if (truncated) warnings.push('This folder has more files than Craken scans at once; counts below are partial.')

  const components: ComponentEntry[] = defs
    .map((d) => ({ ...d, uses: uses.get(d.name) ?? 0 }))
    .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name))
  const routes = routesFor(framework, files, jsxRoutes)
  const support = SUPPORT[framework]
  const packageManager = detectPackageManager(root, pkg)
  const devScript = pkg?.scripts?.dev ? 'dev' : pkg?.scripts?.start ? 'start' : null
  const devCommand = devScript ? `${packageManager ?? 'npm'} run ${devScript}` : null

  let preview: ScanReport['preview'] = { mode: null, blocker: null }
  let depsInstalled = true
  if (framework === 'vite-react') {
    depsInstalled = resolvable(root, 'vite') && resolvable(root, 'react')
    preview = depsInstalled
      ? { mode: 'vite', blocker: null }
      : { mode: null, blocker: `The project's packages aren't installed. Run "${packageManager ?? 'npm'} install" in the project folder, then reconnect. Craken never installs packages without you.` }
  } else if (framework === 'static-html') {
    preview = { mode: 'static', blocker: null }
  } else {
    preview = { mode: null, blocker: `Live editing for ${LABELS[framework]} needs an adapter that isn't built yet.` }
  }

  const counts = {
    sourceFiles: files.filter((f) => SOURCE.test(f) || f.endsWith('.html')).length,
    components: components.length,
    routes: routes.length,
    stylesheets: files.filter((f) => STYLE.test(f)).length,
    assets: files.filter((f) => ASSET.test(f)).length,
  }

  const report: ScanReport = {
    name: pkg?.name || basename(root),
    root,
    framework,
    frameworkLabel: LABELS[framework],
    packageManager,
    devCommand,
    typescript: files.some((f) => /\.tsx?$/.test(f)) || 'typescript' in deps,
    styling,
    counts,
    routes: routes.slice(0, 200),
    components: components.slice(0, 200),
    depsInstalled,
    support: { ...support, summary: summarize(LABELS[framework], counts, styling, support.level) },
    preview,
    warnings,
    truncated,
  }
  return { report, uses, tailwind: styling.includes('tailwind') }
}

/** A plain-language summary built only from what the scan actually counted. */
function summarize(label: string, c: ScanReport['counts'], styling: Styling[], level: SupportLevel): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
  const style = styling.includes('tailwind') ? ', Tailwind styling' : styling.includes('css-modules') ? ', CSS Modules' : ''
  const found = `We found a ${label} website with ${plural(c.routes, 'page')}, ${plural(c.components, 'component')}${style} and ${plural(c.assets, 'media file')}.`
  const what =
    level === 'full'
      ? ' Text and visual styles of its elements can be edited, and changes are written back into its files.'
      : level === 'partial'
        ? ' Craken can read it, but cannot edit it visually yet.'
        : ' Craken will leave every file untouched.'
  return found + what
}
