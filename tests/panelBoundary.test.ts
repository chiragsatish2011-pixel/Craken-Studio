import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { PanelBoundary } from '../src/lib/PanelBoundary'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Boom({ fail }: { fail: boolean }) {
  if (fail) throw new Error('boom')
  return h('p', null, 'fine')
}

const view = (key: string, fail: boolean) => h(PanelBoundary, { name: 'Panel', resetKey: key }, h(Boom, { fail }))

describe('PanelBoundary', () => {
  it('contains a crash and resets when the key changes', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const host = document.createElement('div')
    const root = createRoot(host)
    act(() => root.render(view('a', true)))
    expect(host.textContent).toContain('Panel hit a problem')
    act(() => root.render(view('b', false)))
    expect(host.textContent).toBe('fine')
    act(() => root.unmount())
    quiet.mockRestore()
  })
})
