import MagicString from 'magic-string'
import { LineIndex } from '../fsutil.ts'
import { attr, isHostName, jsxName, parse, walk, type Node } from './ast.ts'

export const LOC_ATTR = 'data-ck-loc'

/**
 * Development-time instrumentation: tag every host JSX element with the
 * source location that produced it, so a click in the preview resolves to an
 * exact line in the user's file. Runs only inside the preview dev server, in
 * memory. The user's files on disk are never touched by this step.
 *
 * Components (<Hero />) are not tagged: they may not forward unknown props,
 * and adding one could change behaviour. Their host elements are tagged
 * inside the component's own file instead.
 */
export function instrumentJsx(code: string, file: string): { code: string; map: ReturnType<MagicString['generateMap']> } | null {
  if (!code.includes('<')) return null
  let program: Node
  try {
    program = parse(code, file)
  } catch {
    return null // leave unparsable files to the project's own toolchain to report
  }
  const lines = new LineIndex(code)
  const s = new MagicString(code)
  let changed = false
  walk(program, (node) => {
    if (node.type !== 'JSXOpeningElement') return
    const name = node.name as Node
    if (!isHostName(jsxName(name)) || attr(node, LOC_ATTR)) return
    const { line, column } = lines.pos(node.start)
    s.appendLeft(name.end, ` ${LOC_ATTR}="${escapeAttr(`${file}:${line}:${column}`)}"`)
    changed = true
  })
  if (!changed) return null
  return { code: s.toString(), map: s.generateMap({ hires: 'boundary', source: file, includeContent: true }) }
}

const escapeAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
