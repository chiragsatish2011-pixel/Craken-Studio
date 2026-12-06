import MagicString from 'magic-string'
import { parse } from 'parse5'
import type { DefaultTreeAdapterMap } from 'parse5'
import type { EditOp, ElementInfo } from '../src/source/protocol.ts'
import { LineIndex } from './fsutil.ts'
import { LOC_ATTR } from './jsx/instrument.ts'
import { NotEditable, type PatchOutcome } from './jsx/patch.ts'

/**
 * Plain HTML/CSS adapter. parse5 reports exact source offsets for every tag
 * and attribute, so edits land precisely without re-serialising the document
 * (which would reformat the developer's markup).
 */

type El = DefaultTreeAdapterMap['element']
type ChildNode = DefaultTreeAdapterMap['childNode']

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const SKIP = new Set(['html', 'head', 'meta', 'link', 'script', 'style', 'title', 'base', 'noscript', 'template'])

function elements(html: string): El[] {
  const doc = parse(html, { sourceCodeLocationInfo: true })
  const out: El[] = []
  const visit = (n: { childNodes?: ChildNode[] }) => {
    for (const c of n.childNodes ?? []) {
      if ('tagName' in c) {
        out.push(c)
        visit(c)
        if (c.tagName === 'template') visit((c as unknown as { content: { childNodes: ChildNode[] } }).content)
      }
    }
  }
  visit(doc)
  return out
}

/** Tag every authored element with its source location; only in the served copy, never on disk. */
export function instrumentHtml(html: string, file: string, inject: string): string {
  const lines = new LineIndex(html)
  const s = new MagicString(html)
  for (const el of elements(html)) {
    const loc = el.sourceCodeLocation
    if (!loc?.startTag || SKIP.has(el.tagName)) continue
    const { line, column } = lines.pos(loc.startTag.startOffset)
    s.appendLeft(loc.startTag.startOffset + 1 + el.tagName.length, ` ${LOC_ATTR}="${file}:${line}:${column}"`)
  }
  const out = s.toString()
  const at = out.search(/<\/body\s*>/i)
  return at >= 0 ? out.slice(0, at) + inject + out.slice(at) : out + inject
}

function find(html: string, line: number, column: number): El {
  const offset = new LineIndex(html).offset(line, column)
  const el = elements(html).find((e) => e.sourceCodeLocation?.startTag?.startOffset === offset)
  if (!el || !el.sourceCodeLocation?.startTag) throw new NotEditable('That element is no longer at this place in the file. It may have been edited elsewhere.')
  return el
}

const escapeHtml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

function parseStyle(v: string): [string, string][] {
  return v
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => {
      const i = d.indexOf(':')
      return [d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()] as [string, string]
    })
    .filter(([k]) => k)
}

function textOf(el: El): ElementInfo['text'] {
  const kids = el.childNodes.filter((c) => !('value' in c && c.nodeName === '#text' && !c.value.trim()) && c.nodeName !== '#comment')
  if (kids.length === 0) return { kind: 'none' }
  if (kids.length === 1 && kids[0].nodeName === '#text') return { kind: 'static', value: (kids[0] as { value: string }).value.replace(/\s+/g, ' ').trim() }
  return { kind: 'mixed', source: 'Contains other elements' }
}

export function describeHtml(html: string, file: string, line: number, column: number, hash: string): ElementInfo {
  const el = find(html, line, column)
  const style = el.attrs.find((a) => a.name === 'style')
  const cls = el.attrs.find((a) => a.name === 'class')
  const text = textOf(el)
  return {
    loc: `${file}:${line}:${column}`,
    file,
    line,
    column,
    tag: el.tagName,
    component: null,
    componentUses: 0,
    text,
    className: cls ? { kind: 'static', value: cls.value } : { kind: 'none' },
    style: Object.fromEntries(parseStyle(style?.value ?? '')),
    styleDynamic: false,
    strategy: 'html-style',
    editable: { text: (text.kind === 'static' || text.kind === 'none') && !VOID.has(el.tagName), style: true, reason: null },
    hash,
  }
}

export function patchHtml(html: string, line: number, column: number, op: EditOp): PatchOutcome {
  const el = find(html, line, column)
  const loc = el.sourceCodeLocation!
  const start = loc.startTag!
  const s = new MagicString(html)
  if (op.kind === 'text') {
    const text = textOf(el)
    if (text.kind === 'mixed' || VOID.has(el.tagName)) throw new NotEditable('This element contains other elements; select the text itself.')
    const kids = el.childNodes.filter((c) => c.nodeName === '#text' && (c as { value: string }).value.trim())
    if (kids.length === 1) {
      const t = kids[0].sourceCodeLocation!
      const raw = html.slice(t.startOffset, t.endOffset)
      const lead = raw.match(/^\s*/)![0].length
      const trail = raw.match(/\s*$/)![0].length
      s.overwrite(t.startOffset + lead, t.endOffset - trail, escapeHtml(op.value))
    } else if (loc.endTag) {
      s.overwrite(start.endOffset, loc.endTag.startOffset, escapeHtml(op.value))
    } else throw new NotEditable('This element has no closing tag to put text in.')
    return { code: s.toString(), summary: `Changed text of <${el.tagName}>` }
  }
  if (!/^-?[a-z][a-z-]*$/.test(op.prop)) throw new NotEditable(`"${op.prop}" is not a CSS property name.`)
  if (op.value !== null && /[;{}<>"]|\/\*/.test(op.value)) throw new NotEditable('That value contains characters that are not allowed in a style.')
  const style = el.attrs.find((a) => a.name === 'style')
  const decls = parseStyle(style?.value ?? '').filter(([k]) => k !== op.prop)
  if (op.value !== null) decls.push([op.prop, op.value])
  const value = decls.map(([k, v]) => `${k}: ${v}`).join('; ')
  const attrLoc = start.attrs?.style
  if (attrLoc) {
    if (value) s.overwrite(attrLoc.startOffset, attrLoc.endOffset, `style="${escapeAttr(value)}"`)
    else s.remove(attrLoc.startOffset - (html[attrLoc.startOffset - 1] === ' ' ? 1 : 0), attrLoc.endOffset)
  } else if (value) {
    const tagEnd = html.slice(start.startOffset, start.endOffset).match(/\s*\/?>$/)!
    s.appendLeft(start.endOffset - tagEnd[0].length, ` style="${escapeAttr(value)}"`)
  }
  return { code: s.toString(), summary: op.value === null ? `Removed ${op.prop} from <${el.tagName}>` : `Set ${op.prop}: ${op.value} on <${el.tagName}>` }
}
