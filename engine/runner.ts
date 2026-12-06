/**
 * Preview runner: started by the engine as a separate Node process, only
 * after the user agreed to run the project. It loads the project's OWN Vite
 * (its version, its config, its plugins) and adds one Craken plugin on top,
 * in memory: nothing is written to the project's config.
 *
 * Running a project means running its code (vite.config, plugins). Keeping
 * that in a child process, without the engine's session token in its
 * environment, means the project can never use the engine's write access.
 *
 * Usage: node engine/runner.ts <projectRoot> <editorOriginsJson>
 */
import { createRequire } from 'node:module'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { toPosix } from './fsutil.ts'
import { inspectorScript } from './inspector.ts'
import { instrumentJsx } from './jsx/instrument.ts'

const [root, originsJson] = process.argv.slice(2)
const origins: string[] = JSON.parse(originsJson || '[]')

interface VitePlugin {
  name: string
  enforce?: 'pre' | 'post'
  apply?: 'serve' | 'build'
  transform?: (code: string, id: string) => { code: string; map: unknown } | null
  transformIndexHtml?: (html: string) => string
}

function crakenPlugin(): VitePlugin {
  return {
    name: 'craken:source-map',
    enforce: 'pre', // see the developer's raw JSX, before React's own transform
    apply: 'serve',
    transform(code, id) {
      const file = id.split('?')[0]
      if (file.includes('/node_modules/') || !/\.(jsx|tsx|js|mjs)$/.test(file)) return null
      const rel = toPosix(relative(root, file))
      if (rel.startsWith('..')) return null // linked packages outside the project stay untouched
      return instrumentJsx(code, rel)
    },
    transformIndexHtml(html) {
      return html.replace(/<\/body\s*>/i, `${inspectorScript(origins)}</body>`)
    },
  }
}

async function main() {
  const req = createRequire(join(root, 'package.json'))
  const vitePath = req.resolve('vite')
  const vite = (await import(pathToFileURL(vitePath).href)) as {
    createServer: (c: Record<string, unknown>) => Promise<{ listen: () => Promise<unknown>; resolvedUrls?: { local: string[] }; close: () => Promise<void> }>
  }
  const server = await vite.createServer({
    root,
    plugins: [crakenPlugin()],
    // Loopback only, and a fresh port so an already-running dev server is left alone.
    server: { host: '127.0.0.1', port: 5800, strictPort: false, open: false, hmr: { overlay: true } },
    clearScreen: false,
    logLevel: 'info',
  })
  await server.listen()
  const url = server.resolvedUrls?.local[0]
  if (!url) throw new Error('Vite started but reported no local URL')
  process.stdout.write(`\nCRAKEN_READY ${url}\n`)
  const stop = async () => {
    await server.close().catch(() => {})
    process.exit(0)
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
  process.on('disconnect', stop)
}

main().catch((e) => {
  process.stderr.write(`CRAKEN_FAILED ${e instanceof Error ? e.message : String(e)}\n`)
  process.exit(1)
})
