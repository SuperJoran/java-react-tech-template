import { useCallback, useEffect, useState } from 'react'

export interface AsyncState<T> {
  data: T | undefined
  error: unknown
  loading: boolean
  reload: () => void
}

interface Settled<T> {
  load: () => Promise<T>
  version: number
  data?: T
  error?: unknown
}

export function useAsync<T>(load: () => Promise<T>): AsyncState<T> {
  const [version, setVersion] = useState(0)
  const [settled, setSettled] = useState<Settled<T>>()

  useEffect(() => {
    let cancelled = false
    load().then(
      (data) => !cancelled && setSettled({ load, version, data }),
      (error: unknown) => !cancelled && setSettled({ load, version, error }),
    )
    return () => {
      cancelled = true
    }
  }, [load, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const current = settled?.load === load ? settled : undefined

  return {
    data: current?.data,
    error: current?.error,
    loading: current?.version !== version,
    reload,
  }
}
