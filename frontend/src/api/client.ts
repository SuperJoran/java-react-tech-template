import createClient from 'openapi-fetch'
import type { components, paths } from './schema'

export type { paths as ApiPaths } from './schema'
export type Schemas = components['schemas']
type Problem = Schemas['Problem']

export const client = createClient<paths>({
  baseUrl: '',
  fetch: (request) => globalThis.fetch(request),
})

export class ApiError extends Error {
  readonly status: number
  readonly problem: Problem

  constructor(status: number, problem: Problem | undefined) {
    const fallback = `Request failed with status ${status}`
    super(problem?.detail ?? problem?.title ?? fallback)
    this.name = 'ApiError'
    this.status = status
    this.problem = problem ?? { status, title: fallback }
  }
}

export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.error !== undefined || result.data === undefined) {
    throw new ApiError(result.response.status, asProblem(result.error))
  }
  return result.data
}

function asProblem(error: unknown): Problem | undefined {
  return typeof error === 'object' && error !== null ? error : undefined
}
