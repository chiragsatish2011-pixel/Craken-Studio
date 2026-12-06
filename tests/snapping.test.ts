import { describe, expect, it } from 'vitest'
import { hitByMarquee, neighbourGaps, redlines, rhythmLines, snapBox } from '../src/editor/canvas/snapping'

const b = (x: number, y: number, w: number, h: number) => ({ x, y, w, h })

describe('canvas precision geometry', () => {
  it('redlines measure the horizontal gap between side-by-side boxes', () => {
    const m = redlines(b(0, 0, 100, 50), b(140, 10, 60, 30))
    expect(m).toHaveLength(1)
    expect(m[0].value).toBe(40)
  })

  it('redlines give four inner distances when one box contains the other', () => {
    const m = redlines(b(20, 30, 60, 40), b(0, 0, 100, 100))
    expect(m.map((x) => x.value).sort((p, q) => p - q)).toEqual([20, 20, 30, 30])
  })

  it('neighbour gaps only consider boxes sharing a span', () => {
    const gaps = neighbourGaps(b(100, 0, 50, 50), [b(0, 0, 80, 50), b(0, 500, 80, 50)])
    expect(gaps).toHaveLength(1)
    expect(gaps[0].value).toBe(20)
  })

  it('rhythm lines let a third box snap into an existing equal gap', () => {
    const targets = [b(0, 0, 100, 50), b(124, 0, 100, 50)] // gap 24
    const r = rhythmLines(targets)
    const moving = b(250, 0, 100, 50) // 26 away from the second box
    const snap = snapBox(moving, targets, 6, r)
    expect(moving.x + snap.dx).toBe(248) // 224 + 24
  })

  it('marquee selects anything it touches', () => {
    const ids = hitByMarquee(b(90, 0, 20, 20), [
      { id: 'a', box: b(0, 0, 100, 10) },
      { id: 'b', box: b(200, 0, 10, 10) },
    ])
    expect(ids).toEqual(['a'])
  })
})
