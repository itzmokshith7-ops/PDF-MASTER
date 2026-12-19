export const endpoint = '/api/v1/health'

export interface Health {
  status: 'ok'
  service: 'pdf-master-api'
  version: string
}

function isHealth(value: unknown): value is Health {
  return typeof value === 'object' && value !== null &&
    'status' in value && value.status === 'ok' &&
    'service' in value && value.service === 'pdf-master-api' &&
    'version' in value && typeof value.version === 'string' && value.version.length > 0
}

export async function readHealth(signal: AbortSignal): Promise<Health> {
  const response = await fetch(endpoint, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`The health request returned HTTP ${response.status}.`)
  const data: unknown = await response.json().catch(() => null)
  if (!isHealth(data)) throw new Error('The response did not match the PDF MASTER health format.')
  return data
}
