import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useAsync } from './useAsync'

const fast = () => Promise.resolve('second product')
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
    await waitFor(() => expect(result.current).toMatchObject({ data: 'second product', loading: false }))

    await act(async () => {
      answers.pop()?.('first product')
      await Promise.resolve()
    })
    expect(result.current.data).toBe('second product')
  })

  it('ignores the late error of a previous load', async () => {
    const failures: ((error: Error) => void)[] = []
    const slow = () =>
      new Promise<string>((_, reject) => {
        failures.push(reject)
      })
    const { result, rerender } = renderHook(({ load }) => useAsync(load), { initialProps: { load: slow } })

    rerender({ load: fast })
    await waitFor(() => expect(result.current.data).toBe('second product'))

    await act(async () => {
      failures.pop()?.(new Error('Too late'))
      await Promise.resolve()
    })
    expect(result.current).toMatchObject({ data: 'second product', error: undefined })
  })
  it('forgets the data of the previous load', async () => {
    const { result, rerender } = renderHook(({ load }) => useAsync(load), { initialProps: { load: fast } })
    await waitFor(() => expect(result.current.data).toBe('second product'))

    rerender({ load: pending })

    expect(result.current).toMatchObject({ data: undefined, loading: true })
  })
})
