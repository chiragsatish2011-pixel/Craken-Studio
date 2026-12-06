// Static update feed on 127.0.0.1 for the updater tests. Throttled so download
// progress events are observable.   node scripts/feed-server.mjs <dir> <port> [bytesPerSec]
import { createServer } from 'node:http'
import { createReadStream, statSync, existsSync } from 'node:fs'
import { join, normalize } from 'node:path'
const [dir, port = '8765', rate = String(40 * 1024 * 1024)] = process.argv.slice(2)
createServer((req, res) => {
  const rel = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[/]+/, '')
  const file = join(dir, rel)
  console.log(new Date().toISOString(), req.method, req.url, req.headers.range ?? '')
  if (!file.startsWith(normalize(dir)) || !existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end('not found')
  const size = statSync(file).size
  res.writeHead(200, { 'content-length': size, 'content-type': file.endsWith('.json') ? 'application/json' : file.endsWith('.yml') ? 'text/yaml' : 'application/octet-stream' })
  if (req.method === 'HEAD') return res.end()
  const s = createReadStream(file, { highWaterMark: 256 * 1024 })
  const perChunkMs = (256 * 1024 * 1000) / Number(rate)
  s.on('data', (c) => { s.pause(); res.write(c); setTimeout(() => s.resume(), perChunkMs) })
  s.on('end', () => res.end())
}).listen(Number(port), '127.0.0.1', () => console.log(`feed ${dir} on http://127.0.0.1:${port}/`))
if (process.env.FEED_TTL) setTimeout(() => process.exit(0), Number(process.env.FEED_TTL))
