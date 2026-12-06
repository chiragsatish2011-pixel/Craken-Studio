// Launch a shell in one measurement mode and print its JSON report.
//   node scripts/run.mjs <mode> <label> <exe> [args...]
// The spawn timestamp is passed in, so the app reports times since process launch.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const [mode, label, exe, ...args] = process.argv.slice(2)
const raw = join(dirname(fileURLToPath(import.meta.url)), '..', 'results', 'raw')
mkdirSync(raw, { recursive: true })
const report = join(raw, `${label}.json`)
rmSync(report, { force: true })
const spawnedAt = Date.now()
const child = spawn(exe, args, { env: { ...process.env, POC_MODE: mode, POC_REPORT: report, POC_SPAWNED_AT: String(spawnedAt) }, stdio: 'inherit' })
const timeout = setTimeout(() => { console.error('timeout'); child.kill() }, Number(process.env.POC_TIMEOUT || 90000))
child.on('exit', (code) => {
  clearTimeout(timeout)
  const exitAfter = Date.now() - spawnedAt
  if (!existsSync(report)) return console.log(JSON.stringify({ label, code, exitAfter, error: 'no report' }))
  const r = JSON.parse(readFileSync(report, 'utf8'))
  if (r.probe?.png) r.probe.png = `${r.probe.png.length} chars`
  console.log(JSON.stringify({ label, code, exitAfter, ...r }, null, 1))
})
