// Copies the unchanged Craken build, the unchanged engine source and a test
// fixture into app/, which is what electron-builder packages.
import { cpSync, rmSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..', '..', '..')
const app = join(here, 'app')
rmSync(app, { recursive: true, force: true })
mkdirSync(join(app, 'src', 'source'), { recursive: true })
cpSync(join(repo, 'dist'), join(app, 'web'), { recursive: true })
cpSync(join(here, '..', 'probe', 'dist'), join(app, 'web', 'probe'), { recursive: true })
cpSync(join(repo, 'engine'), join(app, 'engine'), { recursive: true })
// engine/*.ts imports ../src/source/protocol.ts, so keep the same relative layout.
cpSync(join(repo, 'src', 'source', 'protocol.ts'), join(app, 'src', 'source', 'protocol.ts'))
cpSync(join(repo, 'tests', 'fixtures'), join(app, 'fixtures'), { recursive: true })
console.log('app/ prepared')
