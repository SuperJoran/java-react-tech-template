import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

/**
 * Browsers resolve relative request URLs against the page location; Node's Request
 * (used under jsdom) does not. The API client uses baseUrl '' (same origin), so mimic
 * the browser here instead of changing production code.
 */
const NodeRequest = globalThis.Request
globalThis.Request = class extends NodeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(typeof input === 'string' ? new URL(input, window.location.href) : input, init)
  }
}

// Without this flag React does not report updates outside act().
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let unexpected: string[] = []

beforeEach(() => {
  unexpected = []
  for (const level of ['error', 'warn'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      unexpected.push(`console.${level}: ${args.map(String).join(' ')}`)
    })
  }
})

afterEach(() => {
  cleanup()
  if (unexpected.length > 0) {
    throw new Error(
      `Fix the cause, or spy on console in the test when the output is expected.\n${unexpected.join('\n')}`,
    )
  }
})
