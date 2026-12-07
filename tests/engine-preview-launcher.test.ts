// @vitest-environment node
import { EventEmitter } from 'node:events'
import { resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { Engine, type RunnerLauncher, type RunnerProcess } from '../engine/engine.ts'

const VITE_FIXTURE = resolve(import.meta.dirname, 'fixtures', 'react-vite-portfolio')

/** A runner that prints whatever the test tells it to, and records being killed. */
function fakeRunner() {
  const proc = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), killed: false }) as EventEmitter &
    RunnerProcess & { stdout: PassThrough; killed: boolean }
  proc.kill = () => {
    proc.killed = true
    proc.emit('exit', null)
    return true
  }
  const calls: Parameters<RunnerLauncher>[] = []
  const launch: RunnerLauncher = (...args) => (calls.push(args), proc)
  return { proc, calls, launch }
}

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 10))
}

describe('engine preview launcher', () => {
  it('starts the runner through an injected launcher, with a minimal env and no token', async () => {
    const f = fakeRunner()
    const engine = new Engine(VITE_FIXTURE, ['http://localhost:5173'], { launchRunner: f.launch })
    await engine.startPreview()
    expect(f.calls).toHaveLength(1)
    const [runner, args, opts] = f.calls[0]
    expect(runner).toMatch(/runner\.ts$/)
    expect(args).toEqual([VITE_FIXTURE, JSON.stringify(['http://localhost:5173'])])
    expect(opts.cwd).toBe(VITE_FIXTURE)
    expect(Object.keys(opts.env).sort()).toEqual(['HOME', 'NODE_ENV', 'PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE'].sort())
    f.proc.stdout.write('CRAKEN_READY http://127.0.0.1:5800/\n')
    await until(() => engine.info().preview.status === 'running')
    expect(engine.info().preview).toEqual({ status: 'running', url: 'http://127.0.0.1:5800/', error: null })
    await engine.stopPreview()
  })

  it('reports a runner that never becomes ready as failed, and stops it', async () => {
    const f = fakeRunner()
    const engine = new Engine(VITE_FIXTURE, ['http://localhost:5173'], { launchRunner: f.launch, previewTimeoutMs: 50 })
    await engine.startPreview()
    await until(() => engine.info().preview.status === 'failed')
    expect(engine.info().preview.status).toBe('failed')
    expect(engine.info().preview.error).toMatch(/did not start/)
    expect(f.proc.killed).toBe(true)
  })

  it('does not time out a preview that already reported ready', async () => {
    const f = fakeRunner()
    const engine = new Engine(VITE_FIXTURE, ['http://localhost:5173'], { launchRunner: f.launch, previewTimeoutMs: 50 })
    await engine.startPreview()
    f.proc.stdout.write('CRAKEN_READY http://127.0.0.1:5801/\n')
    await new Promise((r) => setTimeout(r, 120))
    expect(engine.info().preview.status).toBe('running')
    expect(f.proc.killed).toBe(false)
    await engine.stopPreview()
  })
})
