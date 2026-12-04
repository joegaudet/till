import { describe, expect, it } from 'vitest'

import type { Reference } from '@till-ts/core'
import { parseReference } from '@till-ts/core'

import { azureKeyVault } from '../src/index.js'

const refs = (...raws: string[]): Reference[] => raws.map(parseReference)
const ctx = { environment: 'production', env: {} }
const KV = 'https://acme-prod.vault.azure.net/secrets'

function fakeFetch(routes: Record<string, { status?: number; body?: unknown }>) {
  const calls: string[] = []
  const fetch = (async (url: string) => {
    calls.push(url)
    const route = routes[url] ?? { status: 404 }
    return new Response(JSON.stringify(route.body ?? {}), { status: route.status ?? 200 })
  }) as typeof globalThis.fetch
  return { fetch, calls }
}

describe('the Azure Key Vault provider', () => {
  it('reads the current or the pinned version', async () => {
    const http = fakeFetch({
      [`${KV}/stripe-key/?api-version=7.5`]: {
        body: { value: 'sk_live_a', id: `${KV}/stripe-key/aaa111` },
      },
      [`${KV}/stripe-key/bbb222?api-version=7.5`]: {
        body: { value: 'sk_live_b', id: `${KV}/stripe-key/bbb222` },
      },
      [`${KV}/denied/?api-version=7.5`]: { status: 403 },
    })
    const p = azureKeyVault({ fetch: http.fetch, getToken: async () => 't' })
    const result = await p.resolve(
      refs(
        'azure-kv://acme-prod/stripe-key',
        'azure-kv://acme-prod/stripe-key@bbb222',
        'azure-kv://acme-prod/denied',
      ),
      ctx,
    )
    expect(result.get('azure-kv://acme-prod/stripe-key')).toEqual({
      ok: true,
      value: 'sk_live_a',
      version: 'aaa111',
    })
    expect(result.get('azure-kv://acme-prod/stripe-key@bbb222')).toEqual({
      ok: true,
      value: 'sk_live_b',
      version: 'bbb222',
    })
    expect(result.get('azure-kv://acme-prod/denied')).toMatchObject({
      ok: false,
      error: { code: 'access_denied' },
    })
  })

  it('describes with the newest enabled version, over pages, with no value', async () => {
    const http = fakeFetch({
      [`${KV}/stripe-key/versions?api-version=7.5&maxresults=25`]: {
        body: {
          value: [{ id: `${KV}/stripe-key/old`, attributes: { enabled: true, created: 1 } }],
          nextLink: `${KV}/stripe-key/versions?page=2`,
        },
      },
      [`${KV}/stripe-key/versions?page=2`]: {
        body: {
          value: [
            { id: `${KV}/stripe-key/new`, attributes: { enabled: true, created: 3 } },
            { id: `${KV}/stripe-key/off`, attributes: { enabled: false, created: 9 } },
          ],
        },
      },
    })
    const result = await azureKeyVault({ fetch: http.fetch, getToken: async () => 't' }).describe(
      refs('azure-kv://acme-prod/stripe-key'),
      ctx,
    )
    expect(result.get('azure-kv://acme-prod/stripe-key')).toEqual({ ok: true, version: 'new' })
  })

  it('has no method that writes', () => {
    expect(Object.keys(azureKeyVault()).sort()).toEqual([
      'describe',
      'doctor',
      'name',
      'resolve',
      'scheme',
    ])
  })
})
