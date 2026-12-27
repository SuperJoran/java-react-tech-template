import { describe, expect, it } from 'vitest'
import { ApiError, unwrap } from './client'

const response = (status: number) => new Response(null, { status })

describe('unwrap', () => {
  it('returns the data of a successful response', () => {
    expect(unwrap({ data: { id: 1 }, response: response(200) })).toEqual({ id: 1 })
  })

  it('throws the problem that the backend sent', () => {
    const problem = { status: 409, title: 'Conflict', detail: 'Not enough stock' }

    expect(() => unwrap({ error: problem, response: response(409) })).toThrow(
      expect.objectContaining({ name: 'ApiError', status: 409, problem, message: 'Not enough stock' }),
    )
  })

  it.each([
    ['a text, for example from a proxy', { error: '<h1>Bad gateway</h1>' }],
    ['null', { error: null }],
    ['nothing', {}],
  ])('describes the status when the error is %s', (_, result) => {
    expect(() => unwrap({ ...result, response: response(502) })).toThrow(
      expect.objectContaining({
        status: 502,
        message: 'Request failed with status 502',
        problem: { status: 502, title: 'Request failed with status 502' },
      }),
    )
  })
})

describe('ApiError', () => {
  it('uses the title when the problem has no detail', () => {
    expect(new ApiError(404, { title: 'Not Found' }).message).toBe('Not Found')
  })
})
