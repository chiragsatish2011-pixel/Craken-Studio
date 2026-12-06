import MagicString from 'magic-string'
import type { ElementInfo, EditOp, Fact } from '../../src/source/protocol.ts'
import { LineIndex } from '../fsutil.ts'
import { applyTailwind, tailwindSupports } from '../tailwind.ts'
import { attr, enclosingComponent, isHostName, jsxName, parse, walk, type Node } from './ast.ts'

/** Thrown when an edit would need Craken to guess at code it doesn't understand. */
export class NotEditable extends Error {}

interface Located {
  element: Node // JSXElement
  opening: Node // JSXOpeningElement
  parents: Node[]
}

function locate(program: Node, offset: number): Located | null {
  let found: Located | null = null
  walk(program, (node, parents) => {
    if (found) return false
    if (node.start > offset || node.end <= offset) return false
    if (node.type === 'JSXElement' && (node.openingElement as Node).start === offset) {
      found = { element: node, opening: node.openingElement as Node, parents: [...parents] }
      return false
    }
  })
  return found
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/^ms-/, '-ms-')
const camel = (s: string) => s.replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())

/** JSX collapses whitespace in text the same way for display; mirror it. */
const displayText = (raw: string) => raw.replace(/\s+/g, ' ').trim()

function textFact(element: Node, code: string): ElementInfo['text'] {
  const children = (element.children as Node[]).filter((c) => !(c.type === 'JSXText' && !(c.value as string).trim()))
  if (children.length === 0) return { kind: 'none' }
  if (children.length === 1 && children[0].type === 'JSXText') return { kind: 'static', value: displayText(children[0].value as string) }
  if (children.length === 1 && children[0].type === 'JSXExpressionContainer') {
    const e = children[0].expression as Node
    if (e.type === 'Literal' && typeof e.value === 'string') return { kind: 'static', value: e.value }
    return { kind: 'dynamic', source: code.slice(e.start, e.end) }
  }
  return { kind: 'mixed', source: code.slice(children[0].start, children[children.length - 1].end).slice(0, 160) }
}

function classFact(opening: Node, code: string): Fact<string> {
  const a = attr(opening, 'className') ?? attr(opening, 'class')
  if (!a) return { kind: 'none' }
  const v = a.value as Node | null
  if (!v) return { kind: 'none' }
  if (v.type === 'Literal') return { kind: 'static', value: v.value as string }
  if (v.type === 'JSXExpressionContainer') {
    const e = v.expression as Node
    if (e.type === 'Literal' && typeof e.value === 'string') return { kind: 'static', value: e.value }
    if (e.type === 'TemplateLiteral' && (e.expressions as Node[]).length === 0) {
      return { kind: 'static', value: ((e.quasis as Node[])[0].value as { cooked: string }).cooked }
    }
    return { kind: 'dynamic', source: code.slice(e.start, e.end) }
  }
  return { kind: 'dynamic', source: code.slice(v.start, v.end) }
}

function styleObject(opening: Node): { obj: Node | null; present: boolean; dynamic: boolean } {
  const a = attr(opening, 'style')
  if (!a) return { obj: null, present: false, dynamic: false }
  const v = a.value as Node | null
  if (v?.type === 'JSXExpressionContainer' && (v.expression as Node).type === 'ObjectExpression') {
    const obj = v.expression as Node
    const dynamic = (obj.properties as Node[]).some((p) => p.type !== 'Property' || (p.computed as boolean))
    return { obj, present: true, dynamic }
  }
  return { obj: null, present: true, dynamic: true }
}

const propKey = (p: Node): string | null => {
  const k = p.key as Node
  if (k.type === 'Identifier') return k.name as string
  if (k.type === 'Literal' && typeof k.value === 'string') return k.value
  return null
}

function staticStyle(obj: Node | null): Record<string, string> {
  const out: Record<string, string> = {}
  if (!obj) return out
  for (const p of obj.properties as Node[]) {
    if (p.type !== 'Property') continue
    const key = propKey(p)
    const v = p.value as Node
    if (key && v.type === 'Literal' && (typeof v.value === 'string' || typeof v.value === 'number')) {
      out[kebab(key)] = String(v.value)
    }
  }
  return out
}

export interface JsxContext {
  file: string
  line: number
  column: number
  tailwind: boolean
  componentUses: (name: string) => number
}

export function describeJsx(code: string, ctx: JsxContext, hash: string): ElementInfo {
  const program = parse(code, ctx.file)
  const offset = new LineIndex(code).offset(ctx.line, ctx.column)
  const hit = offset >= 0 ? locate(program, offset) : null
  if (!hit) throw new NotEditable('That element is no longer at this place in the file. It may have been edited elsewhere.')
  const { element, opening, parents } = hit
  const tag = jsxName(opening.name as Node)
  const component = enclosingComponent(parents)
  const text = textFact(element, code)
  const className = classFact(opening, code)
  const style = styleObject(opening)
  const host = isHostName(tag)
  const reason = !host
    ? `<${tag}> is a component. Edit the elements inside its own file, or its props in code.`
    : style.dynamic
      ? 'Its style comes from an expression, so Craken edits classes only.'
      : null
  return {
    loc: `${ctx.file}:${ctx.line}:${ctx.column}`,
    file: ctx.file,
    line: ctx.line,
    column: ctx.column,
    tag,
    component,
    componentUses: component ? ctx.componentUses(component) : 0,
    text,
    className,
    style: staticStyle(style.obj),
    styleDynamic: style.dynamic,
    strategy: chooseStrategy(ctx.tailwind, className),
    editable: {
      text: host && (text.kind === 'static' || text.kind === 'none') && !(opening.selfClosing && VOID.has(tag)),
      style: host,
      reason,
    },
    hash,
  }
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])

/**
 * Decide where a style edit lands. Defaults to the project's convention:
 * Tailwind utilities when the project uses Tailwind and the class list is a
 * plain string Craken can rewrite safely; otherwise an inline style.
 */
export function chooseStrategy(tailwind: boolean, className: Fact<string>): 'tailwind' | 'inline-style' {
  if (!tailwind) return 'inline-style'
  return className.kind === 'dynamic' ? 'inline-style' : 'tailwind'
}

/** JSX text can't contain these raw; fall back to a string expression when it does. */
function jsxText(value: string) {
  return /[{}<>&]/.test(value) || value !== value.trim() ? `{${JSON.stringify(value)}}` : value
}

export interface PatchOutcome {
  code: string
  summary: string
}

/** Apply one visual edit as the smallest possible source change. */
export function patchJsx(code: string, ctx: JsxContext, op: EditOp): PatchOutcome {
  const program = parse(code, ctx.file)
  const offset = new LineIndex(code).offset(ctx.line, ctx.column)
  const hit = offset >= 0 ? locate(program, offset) : null
  if (!hit) throw new NotEditable('That element is no longer at this place in the file.')
  const { element, opening } = hit
  const tag = jsxName(opening.name as Node)
  if (!isHostName(tag)) throw new NotEditable(`<${tag}> is a component; Craken edits the elements it renders, in its own file.`)
  const s = new MagicString(code)
  let summary: string

  if (op.kind === 'text') {
    const text = textFact(element, code)
    if (text.kind === 'dynamic' || text.kind === 'mixed') {
      throw new NotEditable(`This text comes from code (${text.source.slice(0, 60)}), so it can't be edited visually.`)
    }
    if (opening.selfClosing) {
      if (VOID.has(tag)) throw new NotEditable(`<${tag}> can't contain text.`)
      const inner = code.slice(opening.start, opening.end).replace(/\s*\/>$/, '>')
      s.overwrite(opening.start, opening.end, `${inner}${jsxText(op.value)}</${tag}>`)
    } else {
      const kids = element.children as Node[]
      const real = kids.filter((c) => !(c.type === 'JSXText' && !(c.value as string).trim()))
      if (real.length === 0) {
        const close = element.closingElement as Node
        s.overwrite(opening.end, close.start, jsxText(op.value))
      } else {
        const node = real[0]
        if (node.type === 'JSXText') {
          // Keep the developer's surrounding whitespace and indentation.
          const raw = node.value as string
          const lead = raw.match(/^\s*/)![0].length
          const trail = raw.match(/\s*$/)![0].length
          s.overwrite(node.start + lead, node.end - trail, jsxText(op.value))
        } else {
          s.overwrite(node.start, node.end, jsxText(op.value))
        }
      }
    }
    summary = `Changed text of <${tag}>`
  } else {
    summary = patchStyle(s, code, opening, tag, op.prop, op.value, chooseStrategy(ctx.tailwind, classFact(opening, code)))
  }

  const out = s.toString()
  try {
    parse(out, ctx.file) // never write a file Craken itself would fail to parse
  } catch {
    throw new NotEditable('That change would leave the file unparsable, so it was not applied.')
  }
  return { code: out, summary }
}

function patchStyle(s: MagicString, code: string, opening: Node, tag: string, prop: string, value: string | null, strategy: 'tailwind' | 'inline-style'): string {
  if (!/^-?[a-z][a-z-]*$/.test(prop)) throw new NotEditable(`"${prop}" is not a CSS property name.`)
  if (value !== null && /[;{}<>]|\/\*/.test(value)) throw new NotEditable('That value contains characters that are not allowed in a style.')

  if (strategy === 'tailwind' && tailwindSupports(prop)) {
    const cls = attr(opening, 'className') ?? attr(opening, 'class')
    const current = classFact(opening, code)
    const edit = applyTailwind(current.kind === 'static' ? current.value : '', prop, value)
    if (edit) {
      // A class utility and an inline style for the same property would fight; drop the inline one.
      removeInlineProp(s, opening, prop)
      const quoted = JSON.stringify(edit.className)
      if (!cls) s.appendLeft(lastAttrEnd(opening), ` className=${quoted}`)
      else s.overwrite((cls.value as Node).start, (cls.value as Node).end, quoted)
      const parts = [edit.added && `added ${edit.added}`, edit.removed.length && `removed ${edit.removed.join(' ')}`].filter(Boolean)
      return `${prop} on <${tag}>: ${parts.join(', ') || 'no change'}`
    }
  }

  const style = styleObject(opening)
  if (style.present && style.dynamic) throw new NotEditable('Its style comes from an expression Craken does not rewrite.')
  const key = camel(prop)
  const literal = /^-?\d+(\.\d+)?$/.test(value ?? '') && UNITLESS.has(key) ? value! : JSON.stringify(value)
  if (!style.obj) {
    if (value === null) return `${prop} was not set inline on <${tag}>`
    s.appendLeft(lastAttrEnd(opening), ` style={{ ${key}: ${literal} }}`)
    return `Set ${prop}: ${value} on <${tag}>`
  }
  const props = style.obj.properties as Node[]
  const existing = props.find((p) => p.type === 'Property' && propKey(p) && camel(kebab(propKey(p)!)) === key)
  if (existing) {
    if (value === null) {
      removeProperty(s, style.obj, existing)
      return `Removed ${prop} from <${tag}>`
    }
    const v = existing.value as Node
    s.overwrite(v.start, v.end, literal)
    return `Set ${prop}: ${value} on <${tag}>`
  }
  if (value === null) return `${prop} was not set inline on <${tag}>`
  if (props.length === 0) s.overwrite(style.obj.start, style.obj.end, `{ ${key}: ${literal} }`)
  else s.appendLeft(props[props.length - 1].end, `, ${key}: ${literal}`)
  return `Set ${prop}: ${value} on <${tag}>`
}

function removeInlineProp(s: MagicString, opening: Node, prop: string) {
  const style = styleObject(opening)
  if (!style.obj || style.dynamic) return
  const key = camel(prop)
  const p = (style.obj.properties as Node[]).find((x) => x.type === 'Property' && propKey(x) && camel(kebab(propKey(x)!)) === key)
  if (p) removeProperty(s, style.obj, p)
}

function removeProperty(s: MagicString, obj: Node, p: Node) {
  const props = obj.properties as Node[]
  const i = props.indexOf(p)
  if (props.length === 1) s.overwrite(obj.start, obj.end, '{}')
  // Remove the property together with exactly one adjacent comma.
  else if (i < props.length - 1) s.remove(p.start, props[i + 1].start)
  else s.remove(props[i - 1].end, p.end)
}

function lastAttrEnd(opening: Node): number {
  const attrs = opening.attributes as Node[]
  return attrs.length ? attrs[attrs.length - 1].end : ((opening.typeArguments as Node | null)?.end ?? (opening.name as Node).end)
}

/** Properties React treats as unitless, so a bare number is written as a number, not a string. */
const UNITLESS = new Set(['opacity', 'zIndex', 'fontWeight', 'lineHeight', 'flexGrow', 'flexShrink', 'order', 'zoom'])
