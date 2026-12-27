import { ApiError } from './client'

export interface RetryOptions {
  attempts: number
  delayMs: number
}

export async function retryWhileNotFound<T>(load: () => Promise<T>, { attempts, delayMs }: RetryOptions): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await load()
    } catch (error) {
      const notFound = error instanceof ApiError && error.status === 404
      if (!notFound || attempt >= attempts) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }
}
