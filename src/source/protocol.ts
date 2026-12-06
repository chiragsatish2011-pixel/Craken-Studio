/**
 * The contract between the Craken editor (browser) and the Craken Local
 * Source Engine (Node, on the user's machine). Pure types only, so both
 * sides import this file and can never drift apart.
 *
 * In imported-project mode the user's source files are the source of truth.
 * The engine never stores a second copy of the site: it scans, maps rendered
 * elements back to source, and writes minimal patches into the real files.
 */

export type Framework =
  | 'vite-react'
  | 'next'
  | 'remix'
  | 'astro'
  | 'vue'
  | 'nuxt'
  | 'svelte'
  | 'sveltekit'
  | 'angular'
  | 'react-other'
  | 'static-html'
  | 'unknown'

export type Styling = 'tailwind' | 'css-modules' | 'styled-components' | 'emotion' | 'sass' | 'vanilla-css'

/** How deeply Craken can edit a project today. Never inflated: see engine/scan.ts. */
export type SupportLevel = 'full' | 'partial' | 'preserved'

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun'

export interface ComponentEntry {
  name: string
  file: string
  /** JSX usages of this component found across the project. */
  uses: number
}

export interface ScanReport {
  name: string
  /** Absolute path, shown so the user knows exactly which folder is connected. */
  root: string
  framework: Framework
  frameworkLabel: string
  packageManager: PackageManager | null
  devCommand: string | null
  typescript: boolean
  styling: Styling[]
  counts: { sourceFiles: number; components: number; routes: number; stylesheets: number; assets: number }
  routes: string[]
  components: ComponentEntry[]
  /** The project's own dependencies are present on disk (we never install them silently). */
  depsInstalled: boolean
  support: {
    level: SupportLevel
    summary: string
    editable: string[]
    limited: string[]
    preserved: string[]
  }
  preview: { mode: 'vite' | 'static' | null; blocker: string | null }
  warnings: string[]
  /** Files skipped because the walk hit its safety limit. */
  truncated: boolean
}

export type Fact<T> = { kind: 'static'; value: T } | { kind: 'dynamic'; source: string } | { kind: 'none' }

/** What the engine knows about one rendered element, resolved from its source. */
export interface ElementInfo {
  loc: string
  file: string
  line: number
  column: number
  tag: string
  /** Name of the component whose source contains this element, if any. */
  component: string | null
  /** How many places render that component: >1 means a change is shared. */
  componentUses: number
  text: Fact<string> | { kind: 'mixed'; source: string }
  className: Fact<string>
  /** Static inline style declarations, in CSS (kebab-case) names. */
  style: Record<string, string>
  styleDynamic: boolean
  /** Where a style change will be written. */
  strategy: 'tailwind' | 'inline-style' | 'html-style'
  editable: { text: boolean; style: boolean; reason: string | null }
  hash: string
}

export type EditOp = { kind: 'text'; value: string } | { kind: 'style'; prop: string; value: string | null }

export interface EditRequest {
  loc: string
  /** The file hash the editor last saw. A mismatch means someone else changed the file. */
  hash: string
  op: EditOp
  /** Compute the patch and diff without writing (Review Changes mode). */
  dryRun?: boolean
}

export interface EditResult {
  file: string
  hash: string
  diff: string
  /** What the patch actually did, in plain words ("Added text-[18px], removed text-lg"). */
  summary: string
  revision: number | null
}

export interface HistoryEntry {
  revision: number
  file: string
  summary: string
  time: number
  undone: boolean
}

export interface EngineInfo {
  version: string
  root: string
  name: string
  preview: { url: string | null; status: 'stopped' | 'starting' | 'running' | 'failed'; error: string | null }
}

export type EngineEvent =
  | { type: 'file-changed'; file: string; hash: string | null; byCraken: boolean }
  | { type: 'preview'; status: EngineInfo['preview']['status']; url: string | null; error: string | null }
  | { type: 'log'; line: string }

/** A structured engine refusal. `code` lets the UI react (conflict dialog, etc.). */
export interface EngineError {
  error: string
  code: 'conflict' | 'not-editable' | 'not-found' | 'bad-request' | 'forbidden' | 'internal'
  /** On conflict: the file's current hash, so the user can reload and retry. */
  hash?: string
}

/** Messages between the editor and the inspector script injected into the preview. */
export type BridgeToPreview = { ck: 'mode'; edit: boolean } | { ck: 'select'; loc: string | null }

export interface BridgeSelection {
  ck: 'selected'
  loc: string
  tag: string
  instances: number
  text: string
  computed: Record<string, string>
}

export type BridgeFromPreview = BridgeSelection | { ck: 'ready'; path: string } | { ck: 'deselect' } | { ck: 'lost'; loc: string }

/** Parse "src/Hero.tsx:12:5" (path may itself contain colons on odd systems). */
export function parseLoc(loc: string): { file: string; line: number; column: number } | null {
  const b = loc.lastIndexOf(':')
  const a = loc.lastIndexOf(':', b - 1)
  if (a <= 0 || b <= a) return null
  const line = Number(loc.slice(a + 1, b))
  const column = Number(loc.slice(b + 1))
  if (!Number.isInteger(line) || !Number.isInteger(column) || line < 1 || column < 1) return null
  return { file: loc.slice(0, a), line, column }
}
