export interface ProductDetailState {
  justCreated: boolean
}

export function isJustCreated(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'justCreated' in state && state.justCreated === true
}
