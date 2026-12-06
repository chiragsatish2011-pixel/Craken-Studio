import { describe, expect, it } from 'vitest'
import { notesFromChangelog, parseRelease } from '../src/updates/feed'
import { UpdateManager, VerificationError } from '../src/updates/manager'
import { channelOf, compareVersions, decide, rolloutBucket } from '../src/updates/policy'
import type { BuildIdentity, ReleaseInfo, UpdateProvider } from '../src/updates/types'

const current: BuildIdentity = { app: 'craken-studio', version: '1.4.2', build: 'aaa111', channel: 'stable', builtAt: '2026-12-01T00:00:00Z' }
const release = (p: Partial<ReleaseInfo> = {}): ReleaseInfo => ({
  ...current,
  version: '1.5.0',
  build: 'bbb222',
  builtAt: '2026-12-05T00:00:00Z',
  notes: { features: [], improvements: [], fixes: [], security: [], knownIssues: [] },
  rollout: 100,
  withdrawn: false,
  security: false,
  expiresAt: null,
  ...p,
})
const ctx = { installId: 'install-1', channel: 'stable' as const, now: Date.parse('2026-12-06T00:00:00Z') }

describe('versions and channels', () => {
  it('orders versions by SemVer precedence', () => {
    const sorted = ['1.0.0', '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '0.9.9', '1.0.1']
    sorted.sort(compareVersions)
    expect(sorted).toEqual(['0.9.9', '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '1.0.1'])
    expect(compareVersions('v2.0.0+build.5', '2.0.0')).toBe(0)
  })
  it('maps versions to channels', () => {
    expect(channelOf('1.5.0')).toBe('stable')
    expect(channelOf('1.5.0-beta.1')).toBe('beta')
    expect(channelOf('1.5.0-rc.2')).toBe('beta')
    expect(channelOf('1.5.0-nightly.20261206')).toBe('nightly')
  })
})

describe('update decision', () => {
  it('offers a newer stable release', () => {
    expect(decide(current, release(), ctx)).toEqual({ offer: true, reason: 'newer-version' })
  })
  it('offers a redeploy of the same version (the hosted editor ships often)', () => {
    expect(decide(current, release({ version: '1.4.2' }), ctx)).toEqual({ offer: true, reason: 'new-build' })
  })
  it('never offers a downgrade, its own build, another app or a withdrawn release', () => {
    expect(decide(current, release({ version: '1.4.1' }), ctx).reason).toBe('older-version')
    expect(decide(current, release({ build: 'aaa111' }), ctx).reason).toBe('same-build')
    expect(decide(current, release({ app: 'some-fork' }), ctx).reason).toBe('other-app')
    expect(decide(current, release({ withdrawn: true }), ctx).reason).toBe('withdrawn')
  })
  it('keeps stable installs off pre-releases, but beta sees beta', () => {
    expect(decide(current, release({ version: '1.5.0-beta.1' }), ctx).reason).toBe('other-channel')
    expect(decide(current, release({ version: '1.5.0-beta.1' }), { ...ctx, channel: 'beta' }).offer).toBe(true)
    expect(decide(current, release({ version: '1.5.0-nightly.1' }), { ...ctx, channel: 'beta' }).reason).toBe('other-channel')
  })
  it('rejects expired feed metadata', () => {
    expect(decide(current, release({ expiresAt: '2026-12-05T00:00:00Z' }), ctx).reason).toBe('expired')
  })
  it('rolls out to a stable, roughly proportional cohort', () => {
    const r = release({ rollout: 20 })
    const ids = Array.from({ length: 2000 }, (_, i) => `install-${i}`)
    const offered = ids.filter((id) => decide(current, r, { ...ctx, installId: id }).offer).length
    expect(offered / ids.length).toBeGreaterThan(0.16)
    expect(offered / ids.length).toBeLessThan(0.24)
    // the same install always gets the same answer
    for (const id of ids.slice(0, 50)) expect(rolloutBucket(id, r)).toBe(rolloutBucket(id, r))
    expect(decide(current, release({ rollout: 0 }), ctx).reason).toBe('not-in-rollout')
  })
})

describe('release feed', () => {
  it('parses a valid feed and fills defaults', () => {
    const r = parseRelease({ app: 'craken-studio', version: '1.5.0', build: 'x', channel: 'stable', builtAt: '2026-12-05T00:00:00Z', notes: { fixes: ['a', 3] } })
    expect(r.rollout).toBe(100)
    expect(r.notes.fixes).toEqual(['a'])
    expect(r.withdrawn).toBe(false)
  })
  it('rejects malformed feeds instead of guessing', () => {
    expect(() => parseRelease(null)).toThrow()
    expect(() => parseRelease({ app: 'craken-studio', version: 'latest', build: 'x', channel: 'stable', builtAt: '2026-12-05' })).toThrow(/not a version/)
    expect(() => parseRelease({ app: 'craken-studio', version: '1.0.0', build: 'x', channel: 'canary', builtAt: '2026-12-05' })).toThrow(/channel/)
    expect(() => parseRelease({ app: 'craken-studio', version: '1.0.0', build: 'x', channel: 'stable', builtAt: 'soon' })).toThrow(/date/)
  })
  it('reads one version of the changelog', () => {
    const md = '# Changelog\n\n## 1.5.0\n\n### Features\n\n- Canvas\n- Motion\n\n### Known issues\n\n- Slow on Safari\n\n## 1.4.2\n\n### Fixes\n\n- Old fix\n'
    const n = notesFromChangelog(md, '1.5.0')
    expect(n.features).toEqual(['Canvas', 'Motion'])
    expect(n.knownIssues).toEqual(['Slow on Safari'])
    expect(n.fixes).toEqual([])
  })
})

function harness(provider: Partial<UpdateProvider>, blockers: string[] = []) {
  const installs: string[] = []
  const p: UpdateProvider = {
    kind: 'desktop',
    fetchRelease: async () => release(),
    install: async (r) => void installs.push(r.build),
    ...provider,
  }
  const m = new UpdateManager({ provider: p, current, context: () => ctx, blockers: () => blockers })
  return { m, installs }
}

describe('update manager', () => {
  it('walks check → download → verify → stage → install and records every step', async () => {
    const { m, installs } = harness({ download: async (_r, progress) => progress(0.5) })
    await m.check()
    expect(m.snapshot.state).toBe('available')
    await m.download()
    expect(m.snapshot.state).toBe('staged')
    expect(await m.install()).toEqual([])
    expect(installs).toEqual(['bbb222'])
    expect(m.snapshot.history.map((h) => h.to)).toEqual(['checking', 'available', 'downloading', 'verifying', 'staged', 'installing'])
  })
  it('keeps failure kinds apart', async () => {
    const offline = harness({ fetchRelease: async () => Promise.reject(new Error('offline')) })
    await offline.m.check()
    expect(offline.m.snapshot.failure).toEqual({ kind: 'check', message: 'offline' })

    const tampered = harness({ download: async () => Promise.reject(new VerificationError('bad signature')) })
    await tampered.m.check()
    await tampered.m.download()
    expect(tampered.m.snapshot.failure?.kind).toBe('verification')
  })
  it('reports a cancelled download as cancelled, not failed', async () => {
    const { m } = harness({
      download: (_r, _p, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
    })
    await m.check()
    const pending = m.download()
    m.cancel()
    await pending
    expect(m.snapshot.state).toBe('available')
    expect(m.snapshot.history.at(-1)?.detail).toBe('download cancelled')
  })
  it('refuses to install while work is in flight, and says what', async () => {
    const { m, installs } = harness({}, ['Unsaved changes in Portfolio'])
    await m.check()
    await m.download()
    expect(await m.install()).toEqual(['Unsaved changes in Portfolio'])
    expect(installs).toEqual([])
    expect(m.snapshot.state).toBe('staged')
  })
  it('ignores a second check while one is running', async () => {
    let calls = 0
    const { m } = harness({ fetchRelease: async () => (calls++, release()) })
    await Promise.all([m.check(), m.check(), m.check()])
    expect(calls).toBe(1)
  })
  it('says up to date, and why, when the release is not offered', async () => {
    const { m } = harness({ fetchRelease: async () => release({ version: '1.4.0' }) })
    await m.check()
    expect(m.snapshot.state).toBe('up-to-date')
    expect(m.snapshot.decision?.reason).toBe('older-version')
  })
})

describe('project compatibility', async () => {
  const { compatibility } = await import('../src/model/compat')
  const { migrate } = await import('../src/model/migrate')
  const { createProject } = await import('../src/model/factory')
  const { DOC_VERSION } = await import('../src/model/types')

  it('classifies project formats', () => {
    expect(compatibility({ version: DOC_VERSION }).status).toBe('current')
    expect(compatibility({ version: DOC_VERSION + 1 }).status).toBe('newer')
    expect(compatibility({ version: 0 }, 1)).toEqual({ status: 'needs-migration', from: 0, to: 1 })
    expect(compatibility({} as never).status).toBe('unknown')
  })
  it('refuses to migrate a project saved by a newer Craken, instead of dropping its data', () => {
    const p = { ...createProject('Future'), version: DOC_VERSION + 1 }
    expect(() => migrate(p)).toThrow(/newer Craken/)
  })
})

describe('launch record', async () => {
  const { recordLaunch, CURRENT } = await import('../src/updates/store')
  it('records each build once and notices a reload that missed the new build', () => {
    localStorage.clear()
    expect(recordLaunch().launch.kind).toBe('first-run')
    expect(recordLaunch().launch.kind).toBe('same')
    localStorage.setItem('craken.updates.pending', 'some-other-build')
    expect(recordLaunch().launch).toEqual({ kind: 'missed', expected: 'some-other-build' })
    localStorage.setItem('craken.updates.versions', JSON.stringify([{ version: '0.0.9', build: 'old', firstRunAt: 1 }]))
    const r = recordLaunch()
    expect(r.launch.kind).toBe('updated')
    expect(r.versions.at(-1)?.build).toBe(CURRENT.build)
  })
})
