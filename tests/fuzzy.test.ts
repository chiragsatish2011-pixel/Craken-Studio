import { describe, expect, it } from 'vitest'
import { fuzzyScore } from '../src/lib/fuzzy'

describe('command palette matching', () => {
  it('rejects labels missing a letter', () => {
    expect(fuzzyScore('Duplicate', 'dz')).toBe(-1)
  })
  it('matches word initials', () => {
    expect(fuzzyScore('Zoom to fit', 'ztf')).toBeGreaterThan(0)
  })
  it('ranks word-start matches above mid-word matches', () => {
    expect(fuzzyScore('Toggle timeline', 'tim')).toBeGreaterThan(fuzzyScore('Optimize', 'tim'))
  })
  it('ignores spaces and case in the query', () => {
    expect(fuzzyScore('Zoom to fit', 'ZOOM FIT')).toBeGreaterThan(0)
  })
})
