import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const json = (schema?: object) => ({ 'application/json': schema ? { schema } : {} })
const problem = (schema: object = ref('Problem')) => ({ 'application/problem+json': { schema } })
const object = (properties: object = { id: { type: 'string' } }) => ({ type: 'object', properties })

function operation(operationId: string, name: string, responses: object, request?: object) {
  return {
    tags: [name],
    operationId,
    summary: `Test ${name}`,
    ...(request ? { requestBody: { required: true, content: request } } : {}),
    responses,
  }
}

function validParts() {
  return {
    tags: ['ListCarts', 'AddCart', 'ClearCarts'].map((name) => ({ name })),
    list: operation('listCarts', 'ListCarts', {
      '200': { description: 'The carts', content: json(ref('ListCartsResponse')) },
      default: { $ref: '#/components/responses/Failed' },
    }),
    add: operation(
      'addCart',
      'AddCart',
      {
        '201': { description: 'Added', content: json(ref('AddCartResponse')) },
        '400': { description: 'Invalid', content: problem() },
      },
      json(ref('AddCartRequest')),
    ),
    clear: operation('clearCarts', 'ClearCarts', { '204': { description: 'Cleared' } }),
    responses: { Failed: { description: 'Failed', content: problem() } },
    schemas: {
      ListCartsResponse: object({ carts: { type: 'array', items: ref('ListCartsItem') } }),
      ListCartsItem: object({ id: { type: 'string' }, status: ref('CartStatus') }),
      AddCartRequest: object({ status: ref('CartStatus'), address: ref('AddCartAddress') }),
      AddCartAddress: object({ street: { type: 'string' } }),
      AddCartResponse: object(),
      CartStatus: { type: 'string', enum: ['OPEN', 'PAID'] },
      Problem: object({ title: { type: 'string' } }),
    } as Record<string, object>,
  }
}

type Parts = ReturnType<typeof validParts>

function contract(change: (parts: Parts) => void): object {
  const parts = validParts()
  change(parts)
  const { tags, list, add, clear, responses, schemas } = parts
  return {
    openapi: '3.0.3',
    info: { title: 'Carts', version: '1.0.0' },
    servers: [{ url: '/' }],
    tags,
    paths: { '/api/carts': { get: list, post: add, delete: clear } },
    components: { responses, schemas },
  }
}

const tag = 'contract/operation-tag'
const schemas = 'contract/own-schemas'
const errors = 'contract/problem-errors'

const cases: [description: string, rules: string[], change: (parts: Parts) => void][] = [
  ['a list, a request with a nested object, an operation without a body and a shared enum', [], () => {}],
  [
    'a file as response',
    [],
    ({ list }) => {
      Object.assign(list.responses, {
        '202': { description: 'A file', content: { 'text/csv': { schema: { type: 'string' } } } },
      })
    },
  ],
  [
    'another tag',
    [tag],
    ({ add }) => {
      add.tags = ['ListCarts']
    },
  ],
  [
    'two tags',
    [tag],
    ({ add }) => {
      add.tags.push('ListCarts')
    },
  ],
  [
    'no tag',
    [tag],
    ({ add }) => {
      add.tags = []
    },
  ],
  [
    'a tag in camelCase',
    ['operation-tag-defined', tag],
    ({ add }) => {
      add.tags = ['addCart']
    },
  ],
  [
    'an operationId in PascalCase',
    [tag],
    ({ add }) => {
      add.operationId = 'AddCart'
    },
  ],
  [
    'no operationId',
    ['operation-operationId'],
    ({ add }) => {
      Reflect.deleteProperty(add, 'operationId')
    },
  ],
  [
    'an operationId used twice',
    ['operation-operationId-unique'],
    ({ clear }) => {
      clear.operationId = 'addCart'
      clear.tags = ['AddCart']
    },
  ],
  [
    'the request schema of another operation',
    [schemas],
    ({ clear }) => {
      Object.assign(clear, { requestBody: { content: json(ref('AddCartRequest')) } })
    },
  ],
  [
    'the response schema of another operation',
    [schemas],
    ({ clear }) => {
      clear.responses = { '200': { description: 'Cleared', content: json(ref('AddCartResponse')) } }
    },
  ],
  [
    'the list entry of another operation',
    [schemas],
    (parts) => {
      parts.schemas.AddCartResponse = object({ carts: { type: 'array', items: ref('ListCartsItem') } })
    },
  ],
  [
    'an inline request',
    [schemas],
    ({ list }) => {
      Object.assign(list, { requestBody: { content: json(object()) } })
    },
  ],
  [
    'an inline response',
    [schemas],
    ({ clear }) => {
      clear.responses = { '200': { description: 'Cleared', content: json(object()) } }
    },
  ],
  [
    'an inline list as response',
    [schemas],
    ({ clear }) => {
      clear.responses = {
        '200': { description: 'Cleared', content: json({ type: 'array', items: { type: 'string' } }) },
      }
    },
  ],
  [
    'an inline list entry',
    [schemas],
    (parts) => {
      parts.schemas.AddCartResponse = object({ lines: { type: 'array', items: object() } })
    },
  ],
  [
    'an inline nested object',
    [schemas],
    (parts) => {
      parts.schemas.AddCartResponse = object({ address: object() })
    },
  ],
  [
    'a list entry without the suffix Item',
    [schemas],
    (parts) => {
      parts.schemas.AddCartResponse = object({ lines: { type: 'array', items: ref('AddCartAddress') } })
    },
  ],
  [
    'a response without a schema',
    [schemas],
    ({ clear }) => {
      clear.responses = { '200': { description: 'Cleared', content: json() } }
    },
  ],
  [
    'an error as application/json',
    [errors],
    ({ add }) => {
      Object.assign(add.responses, { '400': { description: 'Invalid', content: json(ref('Problem')) } })
    },
  ],
  [
    'an error that is not a Problem',
    [errors],
    ({ add }) => {
      Object.assign(add.responses, { '400': { description: 'Invalid', content: problem({ type: 'string' }) } })
    },
  ],
  [
    'an error without a body',
    [errors],
    ({ add }) => {
      Object.assign(add.responses, { '5XX': { description: 'Failed' } })
    },
  ],
  [
    'an error with a second media type',
    [errors],
    ({ add }) => {
      Object.assign(add.responses, {
        '400': { description: 'Invalid', content: { ...problem(), ...json(ref('Problem')) } },
      })
    },
  ],
  [
    'a shared error response that is not a Problem',
    [errors],
    ({ responses }) => {
      responses.Failed.content = problem({ type: 'string' })
    },
  ],
  [
    'a schema that nothing uses',
    ['no-unused-components'],
    (parts) => {
      parts.schemas.Forgotten = object()
    },
  ],
]

interface Report {
  problems: { ruleId: string }[]
}

function lint(contracts: object[]): string[][] {
  const directory = mkdtempSync(join(tmpdir(), 'contract-rules-'))
  try {
    const files = contracts.map((content, index) => {
      const file = join(directory, `${index}.json`)
      writeFileSync(file, JSON.stringify(content))
      return file
    })
    const { stdout } = spawnSync(
      process.execPath,
      ['node_modules/@redocly/cli/bin/cli.js', 'lint', '--config', '../redocly.yaml', '--format', 'json', ...files],
      { cwd: import.meta.dirname, encoding: 'utf8' },
    )
    const oneReportPerFile = stdout.split(/(?<=^\})(?=\{$)/m)
    return oneReportPerFile.map((report) => {
      const { problems }: Report = JSON.parse(report)
      return [...new Set(problems.map(({ ruleId }) => ruleId))].toSorted()
    })
  } finally {
    rmSync(directory, { recursive: true })
  }
}

describe('contract rules', () => {
  let reported: string[][] = []

  beforeAll(() => {
    reported = lint(cases.map(([, , change]) => contract(change)))
  })

  it('has no ignore file', () => {
    expect(existsSync(join(import.meta.dirname, '../.redocly.lint-ignore.yaml')), 'fix the contract instead').toBe(
      false,
    )
  })

  it.each(cases.map(([description, rules], index) => ({ description, rules, index })))(
    'reports $rules for $description',
    ({ rules, index }) => {
      expect(reported).toHaveLength(cases.length)
      expect(reported[index]).toEqual(rules.toSorted())
    },
  )
})
