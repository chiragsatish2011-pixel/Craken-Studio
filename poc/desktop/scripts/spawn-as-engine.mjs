// Reproduce exactly what engine/engine.ts startPreview() does inside a packaged
// app: spawn(process.execPath, [runner.ts, root, origins]) with a minimal env.
import { spawn } from 'node:child_process'
const [exe, runner, root] = process.argv.slice(2)
const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, NODE_ENV: 'development', TEMP: process.env.TEMP, TMP: process.env.TMP, ...(process.env.EXTRA_ENV ? JSON.parse(process.env.EXTRA_ENV) : {}) }
const t0 = Date.now()
const child = spawn(exe, [runner, root, JSON.stringify(['craken://app'])], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
let out = ''
child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d))
const kill = setTimeout(() => { console.log(JSON.stringify({ result: 'still running after 15s, killed', out: out.slice(0, 800) })); child.kill() ; process.exit(0)}, 15000)
child.on('exit', (code) => { clearTimeout(kill); console.log(JSON.stringify({ code, ms: Date.now() - t0, out: out.slice(0, 1200) })) })
