import { client, unwrap, type Schemas } from '../client'

type GetAppInfoResponse = Schemas['GetAppInfoResponse']

export async function getAppInfo(): Promise<GetAppInfoResponse> {
  return unwrap(await client.GET('/api/app-info'))
}
