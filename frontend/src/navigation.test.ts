import { describe, expect, it } from 'vitest'
import { isJustCreated } from './navigation'

describe('isJustCreated', () => {
  it('recognises the state of a new product', () => {
    expect(isJustCreated({ justCreated: true })).toBe(true)
  })

  it.each([[null], [undefined], ['justCreated'], [{}], [{ justCreated: false }], [{ justCreated: 'yes' }]])(
    'rejects %j',
    (state) => {
      expect(isJustCreated(state)).toBe(false)
    },
  )
})
