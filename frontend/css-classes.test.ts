import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'postcss'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const setByReactRouter = ['active']

const filesIn = (pattern: string): string[] => globSync(pattern, { cwd: import.meta.dirname })
const read = (file: string): string => readFileSync(join(import.meta.dirname, file), 'utf8')
const words = (value: string): string[] => value.split(/\s+/).filter(Boolean)

function combine(left: string[], right: string[]): string[] {
  return left.flatMap((start) => right.map((end) => start + end))
}

function possibleValues(node: ts.Node): string[] {
  if (ts.isStringLiteralLike(node)) {
    return [node.text]
  }
  if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node)) {
    return node.expression ? possibleValues(node.expression) : []
  }
  if (ts.isConditionalExpression(node)) {
    return [...possibleValues(node.whenTrue), ...possibleValues(node.whenFalse)]
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.reduce(
      (values, span) => combine(combine(values, possibleValues(span.expression)), [span.literal.text]),
      [node.head.text],
    )
  }
  if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
    return possibleValues(node.body)
  }
  if (node.getText() === 'undefined') {
    return ['']
  }
  throw new Error(
    `${node.getSourceFile().fileName}: "${node.getText()}" is not a literal class name. Write the full names in the className, so that this test can compare them with the CSS.`,
  )
}

function classNameValue(name: ts.Node): ts.Node | undefined {
  const { parent } = name
  if (ts.isJsxAttribute(parent) || ts.isPropertyAssignment(parent)) {
    return parent.initializer
  }
  return name
}

function classesUsedIn(file: string, text = read(file)): string[] {
  const used: string[] = []

  function visit(node: ts.Node) {
    if ((ts.isIdentifier(node) || ts.isStringLiteral(node)) && /^(className|classList)$/.test(node.text)) {
      const value = classNameValue(node)
      used.push(...(value ? possibleValues(value) : []).flatMap(words))
    }
    ts.forEachChild(node, visit)
  }

  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true))
  return used
}

function classesDefinedIn(css: string): string[] {
  const defined: string[] = []
  parse(css).walkRules(({ selector }) => {
    const withoutAttributes = selector.replaceAll(/\[[^\]]*\]/g, '')
    defined.push(...[...withoutAttributes.matchAll(/\.([a-z_-][\w-]*)/gi)].map(([, name = '']) => name))
  })
  return defined
}

const missingFrom = (names: Set<string>, wanted: Iterable<string>): string[] =>
  [...new Set(wanted)].filter((name) => !names.has(name)).toSorted()

describe('CSS classes', () => {
  const code = filesIn('src/**/*.{ts,tsx}').filter((file) => !/[.]test[.]tsx?$|[.]d[.]ts$/.test(file))
  const used = new Set([...setByReactRouter, ...code.flatMap((file) => classesUsedIn(file))])
  const defined = new Set(filesIn('src/**/*.css').flatMap((file) => classesDefinedIn(read(file))))

  it('are defined in the CSS when the code uses them', () => {
    expect(used.size).toBeGreaterThan(1)
    expect(missingFrom(defined, used), 'fix the className, or add the class to index.css').toEqual([])
  })

  it('are used in the code when the CSS defines them', () => {
    expect(missingFrom(used, defined), 'remove the unused class from the CSS').toEqual([])
  })

  it.each([
    ['<p className="a b" />', ['a', 'b']],
    ["<p className={open ? 'a' : 'b c'} />", ['a', 'b', 'c']],
    ["<p className={`a-${open ? 'b' : 'c'} d`} />", ['a-b', 'd', 'a-c', 'd']],
    ["<NavLink className={({ isActive }) => (isActive ? 'a' : undefined)} />", ['a']],
    ["createElement('p', { className: 'a' })", ['a']],
  ])('finds the classes in %s', (text, classes) => {
    expect(classesUsedIn('example.tsx', text)).toEqual(classes)
  })

  it.each([
    '<p className={name} />',
    '<p className={`a-${name}`} />',
    "<p className={'a' + name} />",
    'const Box = ({ className }) => <p />',
    '<p {...{ className }} />',
    "element.classList.add('a')",
    "element.className = 'a'",
  ])('refuses the class that is not a literal in %s', (text) => {
    expect(() => classesUsedIn('example.tsx', text)).toThrow('is not a literal class name')
  })

  it('finds the classes in selectors', () => {
    const css = '@media print { .a:not(.b) > p.c { margin: 0.5rem } } [href=".pdf"] { color: red }'
    expect(classesDefinedIn(css)).toEqual(['a', 'b', 'c'])
  })
})
