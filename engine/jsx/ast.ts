import { parseAst } from 'rolldown/parseAst'

/**
 * A deliberately small view of the ESTree nodes the oxc parser (via rolldown)
 * returns. Offsets are UTF-16, the same units as JS strings and magic-string.
 */
export interface Node {
  type: string
  start: number
  end: number
  [key: string]: unknown
}

export const JSX_EXT = /\.(jsx|tsx|js|mjs|ts)$/

export function langFor(file: string): 'js' | 'jsx' | 'ts' | 'tsx' {
  if (file.endsWith('.tsx')) return 'tsx'
  if (file.endsWith('.ts')) return 'ts'
  return 'jsx' // .js/.jsx/.mjs: JSX in .js files is common in React projects
}

export function parse(code: string, file: string): Node {
  return parseAst(code, { lang: langFor(file) }) as unknown as Node
}

export const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && typeof (v as Node).type === 'string'

/** Depth-first walk with an ancestor stack. Return false from `enter` to skip a subtree. */
export function walk(root: Node, enter: (node: Node, parents: Node[]) => boolean | void) {
  const parents: Node[] = []
  const visit = (node: Node) => {
    if (enter(node, parents) === false) return
    parents.push(node)
    for (const key in node) {
      if (key === 'start' || key === 'end' || key === 'type') continue
      const v = node[key]
      if (Array.isArray(v)) {
        for (const c of v) if (isNode(c)) visit(c)
      } else if (isNode(v)) visit(v)
    }
    parents.pop()
  }
  visit(root)
}

/** "div", "motion.div", "Foo" for a JSX element name node. */
export function jsxName(name: Node | undefined): string {
  if (!name) return ''
  if (name.type === 'JSXIdentifier') return name.name as string
  if (name.type === 'JSXMemberExpression') return `${jsxName(name.object as Node)}.${jsxName(name.property as Node)}`
  if (name.type === 'JSXNamespacedName') return `${jsxName(name.namespace as Node)}:${jsxName(name.name as Node)}`
  return ''
}

/** Host elements (div, h1, svg) render real DOM nodes; components may not forward attributes. */
export const isHostName = (n: string) => /^[a-z][\w-]*$/.test(n)
export const isComponentName = (n: string) => /^[A-Z][A-Za-z0-9_]*$/.test(n)

export function attr(opening: Node, name: string): Node | undefined {
  return (opening.attributes as Node[]).find(
    (a) => a.type === 'JSXAttribute' && (a.name as Node).type === 'JSXIdentifier' && (a.name as Node).name === name,
  )
}

/** The function name that owns a node: `function Hero()`, `const Hero = () =>`, `export default function Hero`. */
export function enclosingComponent(parents: Node[]): string | null {
  for (let i = parents.length - 1; i >= 0; i--) {
    const p = parents[i]
    if ((p.type === 'FunctionDeclaration' || p.type === 'FunctionExpression') && isNode(p.id)) {
      const n = p.id.name as string
      if (isComponentName(n)) return n
    }
    if (p.type === 'VariableDeclarator' && isNode(p.id) && p.id.type === 'Identifier') {
      const init = p.init as Node | null
      if (init && /Function|Call/.test(init.type)) {
        const n = p.id.name as string
        if (isComponentName(n)) return n
      }
    }
  }
  return null
}
