import { describe, expect, it } from 'vitest'

import type { Reference } from '@till-ts/core'
import { parseReference } from '@till-ts/core'

import { vault } from '../src/index.js'

const refs = (...raws: string[]): Reference[] => raws.map(parseReference)

function fakeFetch(routes: Record<string, { status?: number; body?: unknown }>) {
  const calls: { url: string; headers: Record<string, string> }[] = []
  const fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: init?.headers as Record<string, string> })
    const route = routes[url] ?? { status: 404 }
    return new Response(JSON.stringify(route.body ?? {}), { status: route.status ?? 200 })
  }) as typeof globalThis.fetch
  return { fetch, calls }
}

const env = { VAULT_ADDR: 'https://vault.acme.test/', VAULT_TOKEN: 'hvs.token' }
const ctx = { environment: 'production', env }

describe('the Vault provider', () => {
  it('reads each path once, with the token, and gives the version', async () => {
    const http = fakeFetch({
      'https://vault.acme.test/v1/secret/data/acme/production/app': {
        body: { data: { data: { stripe_key: 'sk_live_x', port: 5432 }, metadata: { version: 6 } } },
      },
    })
    const result = await vault({ fetch: http.fetch, readTokenFile: async () => undefined }).resolve(
      refs(
        'vault://secret/acme/production/app#stripe_key',
        'vault://secret/acme/production/app#port',
        'vault://secret/acme/production/app#nope',
      ),
      ctx,
    )
    expect(http.calls).toHaveLength(1)
    expect(http.calls[0]!.headers['X-Vault-Token']).toBe('hvs.token')
    expect(result.get('vault://secret/acme/production/app#stripe_key')).toEqual({
      ok: true,
      value: 'sk_live_x',
      version: '6',
    })
    expect(result.get('vault://secret/acme/production/app#port')).toMatchObject({ value: '5432' })
    expect(result.get('vault://secret/acme/production/app#nope')).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    })
  })

  it('maps 403 and 404, and needs an address and a token', async () => {
    const http = fakeFetch({ 'https://vault.acme.test/v1/kv/data/denied': { status: 403 } })
    const v = vault({ fetch: http.fetch, readTokenFile: async () => undefined })
    const result = await v.resolve(refs('vault://kv/denied#a', 'vault://kv/missing#a'), ctx)
    expect(result.get('vault://kv/denied#a')).toMatchObject({
      ok: false,
      error: { code: 'access_denied' },
    })
    expect(result.get('vault://kv/missing#a')).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    })
    const none = await v.resolve(refs('vault://kv/app#a'), { environment: 'x', env: {} })
    expect(none.get('vault://kv/app#a')).toMatchObject({
      ok: false,
      error: { code: 'unavailable' },
    })
    const noToken = await v.resolve(refs('vault://kv/app#a'), {
      environment: 'x',
      env: { VAULT_ADDR: 'http://v' },
    })
    expect(noToken.get('vault://kv/app#a')).toMatchObject({
      ok: false,
      error: { code: 'unauthenticated' },
    })
  })

  it('uses OpenBao env vars, the namespace and the token file', async () => {
    const http = fakeFetch({
      'http://bao:8200/v1/kv/data/app': {
        body: { data: { data: { a: '1' }, metadata: { version: 1 } } },
      },
    })
    const result = await vault({ fetch: http.fetch, readTokenFile: async () => 's.file' }).resolve(
      refs('vault://kv/app#a'),
      {
        environment: 'x',
        env: { BAO_ADDR: 'http://bao:8200' },
        vault: { namespace: 'acme' },
      },
    )
    expect(result.get('vault://kv/app#a')).toMatchObject({ ok: true, value: '1' })
    expect(http.calls[0]!.headers).toEqual({
      'X-Vault-Token': 's.file',
      'X-Vault-Namespace': 'acme',
    })
  })

  it('describes with the metadata path: no value is read', async () => {
    const http = fakeFetch({
      'https://vault.acme.test/v1/secret/metadata/app': { body: { data: { current_version: 9 } } },
    })
    const result = await vault({
      fetch: http.fetch,
      readTokenFile: async () => undefined,
    }).describe(refs('vault://secret/app#a'), ctx)
    expect(http.calls[0]!.url).toContain('/metadata/')
    expect(result.get('vault://secret/app#a')).toEqual({ ok: true, version: '9' })
  })

  it('has no method that writes', () => {
    expect(Object.keys(vault()).sort()).toEqual(['describe', 'doctor', 'name', 'resolve', 'scheme'])
  })
})
