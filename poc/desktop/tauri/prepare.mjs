// Copies the unchanged Craken build, the probe, the unchanged engine and a
// Node runtime into the places tauri.conf.json expects. Node is shipped as a
// sidecar because Tauri's backend is Rust and the engine is Node code.
import { cpSync, rmSync, mkdirSync, copyFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..', '..', '..')
for (const d of ['web', 'engine-bundle', join('src-tauri', 'binaries')]) rmSync(join(here, d), { recursive: true, force: true })
cpSync(join(repo, 'dist'), join(here, 'web'), { recursive: true })
cpSync(join(here, '..', 'probe', 'dist'), join(here, 'web', 'probe'), { recursive: true })
mkdirSync(join(here, 'engine-bundle', 'src', 'source'), { recursive: true })
cpSync(join(repo, 'engine'), join(here, 'engine-bundle', 'engine'), { recursive: true })
cpSync(join(repo, 'src', 'source', 'protocol.ts'), join(here, 'engine-bundle', 'src', 'source', 'protocol.ts'))
// The engine's runtime dependencies (magic-string, parse5, rolldown + its native binding) must ship too.
for (const m of ['magic-string', '@jridgewell/sourcemap-codec', 'parse5', 'entities', 'rolldown', '@rolldown', '@oxc-project'])
  cpSync(join(repo, 'node_modules', m), join(here, 'engine-bundle', 'node_modules', m), { recursive: true })
mkdirSync(join(here, 'src-tauri', 'binaries'), { recursive: true })
// Tauri requires the target triple in a sidecar's file name.
copyFileSync(process.execPath, join(here, 'src-tauri', 'binaries', 'node-x86_64-pc-windows-msvc.exe'))
console.log('prepared web/, engine-bundle/ and the node sidecar')
