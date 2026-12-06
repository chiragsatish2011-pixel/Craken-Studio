/** Subsequence match with bonuses for word starts and consecutive letters. Returns -1 when it doesn't match. */
export function fuzzyScore(label: string, q: string): number {
  if (!q) return 0
  const l = label.toLowerCase()
  let s = 0
  let li = 0
  let run = 0
  for (const ch of q.toLowerCase()) {
    if (ch === ' ') continue
    const at = l.indexOf(ch, li)
    if (at < 0) return -1
    const wordStart = at === 0 || /[\s/:(-]/.test(l[at - 1])
    run = at === li ? run + 1 : 0
    s += 1 + (wordStart ? 6 : 0) + run * 2 - Math.min(at - li, 6) * 0.3
    li = at + 1
  }
  return s
}
