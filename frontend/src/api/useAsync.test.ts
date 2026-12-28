import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useAsync } from './useAsync'

const fast = () => Promise.resolve('second answer')
const pending = () => new Promise<string>(() => {})

describe('useAsync', () => {
  it('ignores the late answer of a previous load', async () => {
    const answers: ((text: string) => void)[] = []
    const slow = () =>
      new Promise<string>((resolve) => {
        answers.push(resolve)
      })
    const { result, rerender } = renderHook(({ load }) => useAsync(load), { initialProps: { load: slow } })

    rerender({ load: fast })
    expect(result.current).toMatchObject({ data: undefined, loading: true })
    await waitFor(() => expect(result.current).toMatchObject({ data: 'second answer', loading: false }))

    await act(async () => {
      answers.pop()?.('first answer')
      await Promise.resolve()
    })
    expect(result.current.data).toBe('second answer')
  })

  it('ignores the late error of a previous load', async () => {
    const failures: ((error: Error) => void)[] = []
    const slow = () =>
      new Promise<string>((_, reject) => {
        failures.push(reject)
      })
    const { result, rerender } = renderHook(({ load }) => useAsync(load), { initialProps: { load: slow } })

    rerender({ load: fast })
    await waitFor(() => expect(result.current.data).toBe('second answer'))

    await act(async () => {
      failures.pop()?.(new Error('Too late'))
      await Promise.resolve()
    })
    expect(result.current).toMatchObject({ data: 'second answer', error: undefined })
  })
  it('forgets the data of the previous load', async () => {
    const { result, rerender } = renderHook(({ load }) => useAsync(load), { initialProps: { load: fast } })
    await waitFor(() => expect(result.current.data).toBe('second answer'))

    rerender({ load: pending })

    expect(result.current).toMatchObject({ data: undefined, loading: true })
  })
})
