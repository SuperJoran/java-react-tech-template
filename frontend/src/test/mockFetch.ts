import { vi } from 'vitest'
import type { ApiPaths } from '../api'

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

type Concrete<Path> = Path extends `${infer Start}{${string}}${infer Rest}`
  ? `${Start}${string}${Concrete<Rest>}`
  : Path

type SameSegment<Template, Segment> = Template extends `{${string}}` ? true : Segment extends Template ? true : false

type SamePath<Template, Path> = Template extends `${infer TemplateHead}/${infer TemplateRest}`
  ? Path extends `${infer Head}/${infer Rest}`
    ? SameSegment<TemplateHead, Head> extends true
      ? SamePath<TemplateRest, Rest>
      : false
    : false
  : Path extends `${string}/${string}`
    ? false
    : SameSegment<Template, Path>

type Responses<Path extends keyof ApiPaths, M extends Method> =
  NonNullable<ApiPaths[Path][Lowercase<M>]> extends { responses: infer R } ? R : never

type MethodsOf<Path extends keyof ApiPaths> = {
  [M in Method]: [Responses<Path, M>] extends [never] ? never : M
}[Method]

type Route = { [Path in keyof ApiPaths]: `${MethodsOf<Path>} ${Concrete<Path>}` }[keyof ApiPaths]

type Body<Response> = Response extends { content: infer Content extends object }
  ? { body: Content[keyof Content] }
  : { body?: never }

type ReplyFrom<R> = {
  [Status in keyof R]: { status: Status extends number ? Status : number } & Body<R[Status]>
}[keyof R]

type Reply<R extends Route> = R extends `${infer M extends Method} ${infer RequestPath}`
  ? {
      [Path in keyof ApiPaths]: SamePath<Path, RequestPath> extends true ? ReplyFrom<Responses<Path, M>> : never
    }[keyof ApiPaths]
  : never

interface AnyReply {
  status: number
  body?: unknown
}

interface Stub {
  route: string
  reply: () => AnyReply | Promise<AnyReply>
}

interface RecordedCall {
  method: string
  path: string
  body: unknown
}

export function on<const R extends Route>(route: R, reply: Reply<R> | (() => Reply<R> | Promise<Reply<R>>)): Stub {
  return { route, reply: typeof reply === 'function' ? reply : () => reply }
}

export function mockFetch(...stubs: Stub[]) {
  const calls: RecordedCall[] = []
  const replies = new Map(stubs.map(({ route, reply }) => [route, reply]))

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(String(input), init)
    const path = new URL(request.url, 'http://localhost').pathname
    const text = await request.text()
    calls.push({ method: request.method, path, body: text ? (JSON.parse(text) as unknown) : undefined })

    const route = `${request.method} ${path}`
    const reply = replies.get(route)
    if (!reply) {
      return json(500, { title: 'Unmocked route', detail: route })
    }
    const { status, body } = await reply()
    return json(status, body)
  })
  return { calls }
}

function json(status: number, body: unknown): Response {
  const isProblem = status >= 400
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': isProblem ? 'application/problem+json' : 'application/json' },
  })
}

export const problem = <Status extends number>(status: Status, title: string, detail: string) => ({
  status,
  body: { type: 'about:blank', title, status, detail },
})
