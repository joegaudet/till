import { afterEach, describe, expect, it } from 'vitest'

import { defineManifest, int, json, oneOf, publicKey, secret, server, string } from '@till-ts/core'

import { TillMissingKeysError, injectPublic, publicValues, tillEnv } from '../src/index.js'

const manifest = defineManifest({
  STRIPE_SECRET_KEY: secret(string),
  STRIPE_PUBLISHABLE_KEY: publicKey(string),
  CHECKOUT_MODE: publicKey(oneOf(['hosted', 'embedded']), 'hosted'),
  LIMITS: server(json, undefined, { optional: true }),
  WEB_CONCURRENCY: server(int, 2),
})

const bindings = () => ({
  STRIPE_SECRET_KEY: 'sk_live_abcdefghijk',
  STRIPE_PUBLISHABLE_KEY: 'pk_live_1',
  LIMITS: { uploads: 10 },
  WEB_CONCURRENCY: 8,
  CACHE: { get: () => undefined },
})

const page = '<html><head><script type="application/json" id="till-public"></script></head></html>'

afterEach(() => {
  delete (globalThis as Record<string, unknown>).HTMLRewriter
})

describe('tillEnv', () => {
  it('reads the bindings, typed, with JSON vars', () => {
    const env = tillEnv(manifest, bindings())
    expect(env.STRIPE_SECRET_KEY).toBe('sk_live_abcdefghijk')
    expect(env.WEB_CONCURRENCY).toBe(8)
    expect(env.LIMITS).toEqual({ uploads: 10 })
    expect(env.CHECKOUT_MODE).toBe('hosted')
    expect(env).not.toHaveProperty('CACHE')
  })

  it('checks one time for each bindings object', () => {
    const b = bindings()
    expect(tillEnv(manifest, b)).toBe(tillEnv(manifest, b))
    expect(tillEnv(manifest, bindings())).not.toBe(tillEnv(manifest, b))
  })

  it('throws TillMissingKeysError, with no value', () => {
    let error: Error | undefined
    try {
      tillEnv(
        manifest,
        { STRIPE_PUBLISHABLE_KEY: 'pk', WEB_CONCURRENCY: 'many' },
        { hint: 'Run `till sync cloudflare-api -e production`.' },
      )
    } catch (e) {
      error = e as Error
    }
    expect(error).toBeInstanceOf(TillMissingKeysError)
    expect(error!.message).toBe(
      '1 key is missing, 1 key is not valid in bindings\n  STRIPE_SECRET_KEY  secret  string\n  WEB_CONCURRENCY    server  int     int: the value is not an integer\nRun `till sync cloudflare-api -e production`.',
    )
  })

  it('reads process.env when no bindings are given', () => {
    const saved = { ...process.env }
    Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_x', STRIPE_PUBLISHABLE_KEY: 'pk_x' })
    try {
      expect(tillEnv(manifest).STRIPE_PUBLISHABLE_KEY).toBe('pk_x')
    } finally {
      for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_PUBLISHABLE_KEY'])
        if (!(k in saved)) delete process.env[k]
    }
  })
})

describe('injectPublic', () => {
  it('fills the tag with a text replace off Workers', async () => {
    const env = tillEnv(manifest, bindings())
    expect(publicValues(manifest, env)).toEqual({
      STRIPE_PUBLISHABLE_KEY: 'pk_live_1',
      CHECKOUT_MODE: 'hosted',
    })
    const response = await injectPublic(
      new Response(page, { headers: { 'content-type': 'text/html' } }),
      manifest,
      env,
    )
    const html = await response.text()
    expect(html).toContain('{"STRIPE_PUBLISHABLE_KEY":"pk_live_1","CHECKOUT_MODE":"hosted"}')
    expect(html).not.toContain('sk_live')
  })

  it('uses HTMLRewriter on Workers', async () => {
    const seen: string[] = []
    ;(globalThis as Record<string, unknown>).HTMLRewriter = class {
      selector = ''
      handler:
        { element(e: { setInnerContent(c: string, o: { html: boolean }): void }): void } | undefined
      on(selector: string, handler: NonNullable<this['handler']>) {
        this.selector = selector
        this.handler = handler
        return this
      }
      transform(response: Response) {
        seen.push(this.selector)
        let content = ''
        this.handler!.element({ setInnerContent: c => (content = c) })
        return new Response(content, response)
      }
    }
    const env = tillEnv(manifest, bindings())
    const response = await injectPublic(
      new Response(page, { headers: { 'content-type': 'text/html' } }),
      manifest,
      env,
    )
    expect(seen).toEqual(['script#till-public'])
    expect(await response.text()).toBe(
      '{"STRIPE_PUBLISHABLE_KEY":"pk_live_1","CHECKOUT_MODE":"hosted"}',
    )
  })

  it('leaves a response that is not HTML', async () => {
    const env = tillEnv(manifest, bindings())
    const original = new Response('{}', { headers: { 'content-type': 'application/json' } })
    expect(await injectPublic(original, manifest, env)).toBe(original)
  })
})
