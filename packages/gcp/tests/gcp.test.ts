import { describe, expect, it } from 'vitest'

import type { Reference } from '@till-ts/core'
import { parseReference } from '@till-ts/core'

import { gcpSecretManager } from '../src/index.js'

const refs = (...raws: string[]): Reference[] => raws.map(parseReference)
const ctx = { environment: 'production', env: {} }
const API = 'https://secretmanager.googleapis.com/v1/projects/acme-prod/secrets'

function fakeFetch(routes: Record<string, { status?: number; body?: unknown }>) {
  const calls: { url: string; auth: string }[] = []
  const fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: (init?.headers as Record<string, string>).Authorization! })
    const route = routes[url] ?? { status: 404 }
    return new Response(JSON.stringify(route.body ?? {}), { status: route.status ?? 200 })
  }) as typeof globalThis.fetch
  return { fetch, calls }
}

describe('the GCP Secret Manager provider', () => {
  it('accesses the version and decodes the payload', async () => {
    const http = fakeFetch({
      [`${API}/stripe-key/versions/latest:access`]: {
        body: {
          name: 'projects/123/secrets/stripe-key/versions/7',
          payload: { data: btoa('sk_live_ü') },
        },
      },
    })
    const p = gcpSecretManager({ fetch: http.fetch, getToken: async () => 'ya29.token' })
    const result = await p.resolve(
      refs('gcp-sm://acme-prod/stripe-key', 'gcp-sm://acme-prod/gone@3'),
      ctx,
    )
    expect(http.calls[0]!.auth).toBe('Bearer ya29.token')
    // btoa takes Latin-1, so the test value is its UTF-8 bytes in Latin-1.
    expect(result.get('gcp-sm://acme-prod/stripe-key')).toEqual({
      ok: true,
      value: new TextDecoder().decode(Uint8Array.from('sk_live_ü', c => c.charCodeAt(0))),
      version: '7',
    })
    expect(result.get('gcp-sm://acme-prod/gone@3')).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    })
  })

  it('describes with the version metadata, not :access', async () => {
    const http = fakeFetch({
      [`${API}/stripe-key/versions/latest`]: {
        body: { name: 'projects/123/secrets/stripe-key/versions/8', state: 'ENABLED' },
      },
    })
    const result = await gcpSecretManager({
      fetch: http.fetch,
      getToken: async () => 't',
    }).describe(refs('gcp-sm://acme-prod/stripe-key'), ctx)
    expect(http.calls[0]!.url.endsWith(':access')).toBe(false)
    expect(result.get('gcp-sm://acme-prod/stripe-key')).toEqual({ ok: true, version: '8' })
  })

  it('reports missing credentials', async () => {
    const p = gcpSecretManager({
      fetch: fakeFetch({}).fetch,
      getToken: () => Promise.reject(Object.assign(new Error('x'), { name: 'NoToken' })),
    })
    const result = await p.resolve(refs('gcp-sm://acme-prod/a'), ctx)
    expect(result.get('gcp-sm://acme-prod/a')).toMatchObject({
      ok: false,
      error: { code: 'unauthenticated' },
    })
  })

  it('has no method that writes', () => {
    expect(Object.keys(gcpSecretManager()).sort()).toEqual([
      'describe',
      'doctor',
      'name',
      'resolve',
      'scheme',
    ])
  })
})
