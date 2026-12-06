// Write an electron-builder style latest.yml for a stand-in artifact.
//   node scripts/make-electron-feed.mjs <feedDir> <artifact> <version> [stagingPercentage] [sha512Override]
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [dir, artifact, version, staging, override] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const name = `Craken-PoC-Electron-Setup-${version}.exe`
copyFileSync(artifact, join(dir, name))
const sha512 = override || createHash('sha512').update(readFileSync(artifact)).digest('base64')
const yml = [`version: ${version}`, 'files:', `  - url: ${name}`, `    sha512: ${sha512}`, `    size: ${statSync(artifact).size}`, `path: ${name}`, `sha512: ${sha512}`, `releaseDate: '${new Date().toISOString()}'`]
if (staging) yml.push(`stagingPercentage: ${staging}`)
writeFileSync(join(dir, 'latest.yml'), yml.join('\n') + '\n')
console.log(yml.join('\n'))
