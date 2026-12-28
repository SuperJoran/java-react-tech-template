import { existsSync, globSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const generated = new Set(['node_modules', 'dist', 'coverage', 'playwright-report', 'test-results', 'schema.d.ts'])

function filesIn(directory: string, extensions: string[]): string[] {
  const names = extensions.flatMap((extension) => [`**/*.${extension}`, `**/.*.${extension}`])
  return globSync(names, { cwd: join(root, directory), exclude: (path) => generated.has(basename(path)) }).map((file) =>
    join(directory, file),
  )
}

const read = (file: string): string => readFileSync(join(root, file), 'utf8')

function parse(file: string, text = read(file)): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
}

function descendants(node: ts.Node, source = node.getSourceFile()): ts.Node[] {
  return node
    .getChildren(source)
    .filter((child) => !ts.isJSDoc(child))
    .flatMap((child) => [child, ...descendants(child, source)])
}

const lineOf = (text: string, position: number): number => text.slice(0, position).split('\n').length

function commentsInCode(file: string, text = read(file)): string[] {
  const source = parse(file, text)
  const tokens = descendants(source).filter(
    (node) => node.kind !== ts.SyntaxKind.JsxText && node.getChildren(source).every(ts.isJSDoc),
  )
  return tokens.flatMap((token) => {
    const beforeToken = text.slice(token.pos, token.getStart(source, false))
    const comment = beforeToken.search(/\S/)
    return comment < 0 ? [] : [`${file}:${lineOf(text, token.pos + comment)}`]
  })
}

function commentsInCss(file: string, text = read(file)): string[] {
  const stringsUrlsAndComments = /"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|url\([^)]*\)|\/\*[^]*?(?:\*\/|$)/g
  return [...text.matchAll(stringsUrlsAndComments)]
    .filter(([match]) => match.startsWith('/*'))
    .map(({ index }) => `${file}:${lineOf(text, index)}`)
}

const switchesOffTest = new Set(['skip', 'skipIf', 'runIf', 'only', 'todo', 'fixme', 'fails'])

function switchedOffTests(file: string, text = read(file)): string[] {
  const source = parse(file, text)
  return descendants(source)
    .filter((node) => ts.isPropertyAccessExpression(node) || ts.isPropertyAssignment(node))
    .filter((node) => switchesOffTest.has(node.name.getText(source)))
    .map((node) => `${file}:${lineOf(text, node.name.getStart(source))}`)
}

function contractOperations(): string[] {
  const paths = parse('frontend/src/api/schema.d.ts').statements.find(
    (statement) => ts.isInterfaceDeclaration(statement) && statement.name.text === 'paths',
  )
  if (!paths) {
    throw new Error('src/api/schema.d.ts has no paths: run `npm run generate`')
  }
  return descendants(paths)
    .filter(ts.isPropertySignature)
    .flatMap((member) => {
      const operationId = /^operations\["(.+)"\]$/.exec(member.type?.getText() ?? '')?.[1]
      const path = member.parent.parent
      return operationId && ts.isPropertySignature(path) && ts.isStringLiteral(path.name)
        ? [`${operationId}: ${member.name.getText().toUpperCase()} ${path.name.text}`]
        : []
    })
}

function operationsCalledIn(file: string): string[] {
  const source = parse(file)
  const calls = descendants(source)
    .filter(ts.isCallExpression)
    .flatMap(({ expression, arguments: [path] }) =>
      ts.isPropertyAccessExpression(expression) &&
      expression.expression.getText() === 'client' &&
      path &&
      ts.isStringLiteral(path)
        ? [`${expression.name.text} ${path.text}`]
        : [],
    )
  const functions = source.statements
    .filter(ts.isFunctionDeclaration)
    .filter((statement) => statement.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword))
    .map((statement) => statement.name?.text)
  return [`${functions.join(', ')}: ${calls.join(', ')}`]
}

const scripts = ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs']

const endpoints = globSync('src/api/endpoints/*.ts', { cwd: import.meta.dirname }).filter(
  (file) => !file.endsWith('.test.ts'),
)

describe('architecture', () => {
  it('has one endpoint function for every operation in the contract', () => {
    expect(
      endpoints.flatMap((file) => operationsCalledIn(join('frontend', file))).toSorted(),
      'src/api/endpoints/<operationId>.ts exports one function <operationId>, which calls only that operation',
    ).toEqual(contractOperations().toSorted())
  })

  it('names each endpoint file after its function and exports it from src/api', () => {
    const exported = parse('frontend/src/api/index.ts')
      .statements.filter(ts.isExportDeclaration)
      .map((statement) => statement.moduleSpecifier?.getText().slice(1, -1) ?? '')
      .filter((module) => module.startsWith('./endpoints/'))

    expect(
      exported.toSorted(),
      "src/api/index.ts has one line export * from './endpoints/<operationId>' per operation",
    ).toEqual(
      contractOperations()
        .map((operation) => `./endpoints/${operation.split(':')[0]}`)
        .toSorted(),
    )
  })

  it('has a test next to every component', () => {
    const components = globSync('src/components/**/*.tsx', { cwd: import.meta.dirname }).filter(
      (file) => !file.endsWith('.test.tsx'),
    )

    expect(components.length).toBeGreaterThan(0)
    expect(
      components.filter((file) => !existsSync(join(import.meta.dirname, file.replace(/tsx$/, 'test.tsx')))),
      'add <Component>.test.tsx next to the component',
    ).toEqual([])
  })
})

describe('guardrails', () => {
  const code = [...filesIn('frontend', scripts), ...filesIn('e2e', scripts)]
  const styles = filesIn('frontend', ['css'])

  it('covers the code, the styles and the configuration', () => {
    expect([...code, ...styles]).toEqual(
      expect.arrayContaining([
        'frontend/.dependency-cruiser.mjs',
        'frontend/architecture.test.ts',
        'frontend/src/App.tsx',
        'frontend/src/index.css',
        'e2e/playwright.config.ts',
        'e2e/tests/accessibility.spec.ts',
      ]),
    )
  })

  it('has no comments', () => {
    expect(
      [...code.flatMap((file) => commentsInCode(file)), ...styles.flatMap((file) => commentsInCss(file))],
      'use clear names and put the rationale in CODING_STANDARDS.md; never switch off a check with a comment',
    ).toEqual([])
  })

  it('does not switch off a test', () => {
    const tests = code.filter((file) => /[.](test|spec)[.]tsx?$/.test(file))

    expect(tests.length).toBeGreaterThan(0)
    expect(
      tests.flatMap((file) => switchedOffTests(file)),
      'fix the test or the code instead of skipping the test',
    ).toEqual([])
  })

  it.each([
    ['const a = 1 // note', 1],
    ['/** note */\nfunction a() {}', 1],
    ['const a = 1\n/** note at the end */', 1],
    ['/** @param a note */\nfunction b(a: string) {}', 1],
    ['const a = <p>{/* note */}</p>', 1],
    ['const a = 1\n// @ts-expect-error', 1],
    ["const a = 'https://example.com/*'", 0],
    ['const a = `https://example.com/${1}/*`', 0],
    ['const a = <p>https://example.com /* text */</p>', 0],
    ['const a = /[/*]\\/\\//', 0],
  ])('finds the comments in %j', (text, count) => {
    expect(commentsInCode('example.tsx', text)).toHaveLength(count)
  })

  it.each([
    ['a { color: red } /* note */', 1],
    ["a::after { content: '/* text */' }", 0],
    ['a { background: url(https://example.com/*.png) }', 0],
  ])('finds the comments in the CSS %j', (text, count) => {
    expect(commentsInCss('example.css', text)).toHaveLength(count)
  })

  it.each([
    ["it.skip('a', () => {})", 1],
    ["test.describe.only('a', () => {})", 1],
    ["it('a', { skip: true }, () => {})", 1],
    ["it('does not skip', () => {})", 0],
  ])('finds the switched-off tests in %j', (text, count) => {
    expect(switchedOffTests('example.test.ts', text)).toHaveLength(count)
  })
})
