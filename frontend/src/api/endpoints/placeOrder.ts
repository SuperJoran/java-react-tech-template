import { client, unwrap, type Schemas } from '../client'

export type PlaceOrderRequest = Schemas['PlaceOrderRequest']
export type PlaceOrderResponse = Schemas['PlaceOrderResponse']

export async function placeOrder(request: PlaceOrderRequest): Promise<PlaceOrderResponse> {
  return unwrap(await client.POST('/api/orders', { body: request }))
}
