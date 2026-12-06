// Print an updater report's events compactly: progress events are counted, not listed.
import { readFileSync } from 'node:fs'
for (const f of process.argv.slice(2)) {
  const r = JSON.parse(readFileSync(f, 'utf8'))
  const t0 = r.events[0]?.t ?? 0
  const prog = r.events.filter((e) => e.event === 'download-progress')
  console.log(`== ${f}`)
  for (const e of r.events) {
    if (e.event === 'download-progress') continue
    console.log(`+${e.t - t0}ms ${e.event} ${JSON.stringify(e.data ?? null).slice(0, 260)}`)
  }
  if (prog.length) console.log(`download-progress x${prog.length}: first ${JSON.stringify(prog[0].data)} last ${JSON.stringify(prog.at(-1).data)}`)
}
