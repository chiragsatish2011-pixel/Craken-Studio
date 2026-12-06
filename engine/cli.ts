#!/usr/bin/env node
/**
 * Craken Local Source Engine.
 *
 *   npm run engine -- <project-folder> [--port 4477] [--editor http://localhost:5173]
 *
 * Connects one folder on this computer to the Craken editor. Source code is
 * never uploaded anywhere: the editor talks to this process over loopback,
 * and visual edits are written straight into the folder's own files.
 */
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { ENGINE_VERSION } from './engine.ts'
import { startEngineServer } from './server.ts'

function args(argv: string[]) {
  const out: { folder?: string; port?: number; editors: string[] } = { editors: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--port') out.port = Number(argv[++i])
    else if (a === '--editor') out.editors.push(argv[++i])
    else if (a === '--help' || a === '-h') {
      console.log('Usage: npm run engine -- <project-folder> [--port 4477] [--editor http://localhost:5173]')
      process.exit(0)
    } else if (!a.startsWith('-')) out.folder = a
  }
  return out
}

const opts = args(process.argv.slice(2))
if (!opts.folder) {
  console.error('Tell the engine which website folder to open:\n  npm run engine -- C:\\path\\to\\your-site')
  process.exit(1)
}
const root = resolve(opts.folder)
if (!existsSync(root) || !statSync(root).isDirectory()) {
  console.error(`Not a folder: ${root}`)
  process.exit(1)
}
const editors = (opts.editors.length ? opts.editors : ['http://localhost:5173', 'http://127.0.0.1:5173']).map((e) => {
  try {
    return new URL(e).origin
  } catch {
    console.error(`Not a URL: ${e}`)
    process.exit(1)
  }
})

const s = await startEngineServer({ root, port: opts.port ?? 4477, editorOrigins: editors })
const engineUrl = `http://127.0.0.1:${s.port}`
const link = `${editors[0]}/#/source?engine=${encodeURIComponent(engineUrl)}&token=${encodeURIComponent(s.token)}`
console.log(`
  Craken Local Source Engine ${ENGINE_VERSION}
  Project  ${root}
  Engine   ${engineUrl} (this computer only)

  Open this link to edit the project in Craken:
  ${link}

  The link contains this session's key. Don't share it. Press Ctrl+C to stop.
`)
s.engine.on((e) => {
  if (e.type === 'log') console.log(`  [preview] ${e.line}`)
  if (e.type === 'file-changed' && !e.byCraken) console.log(`  changed outside Craken: ${e.file}`)
})
const stop = async () => {
  await s.close()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
