import { describe, expect, it } from 'vitest'
import { formatDateTime, formatPrice } from './format'

describe('formatPrice', () => {
  it.each([
    [0, '0.00'],
    [12.5, '12.50'],
    [59.999, '60.00'],
    [1234567.891, '1,234,567.89'],
  ])('formats %d as %s', (value, text) => {
    expect(formatPrice(value)).toBe(text)
  })
})

describe('formatDateTime', () => {
  it.each([
    ['in winter', '2026-12-22T10:15:00Z', '22 Dec 2026, 11:15'],
    ['in summer', '2026-07-01T22:30:00Z', '2 Jul 2026, 00:30'],
  ])('shows the local date and time %s', (_, iso, text) => {
    expect(formatDateTime(iso)).toBe(text)
  })

  it('shows a value that is not a date as it is', () => {
    expect(formatDateTime('soon')).toBe('soon')
  })
})
