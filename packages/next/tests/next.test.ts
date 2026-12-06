import { describe, expect, it } from 'vitest'

import {
  TillMissingKeysError,
  defineManifest,
  int,
  oneOf,
  publicKey,
  secret,
  server,
  string,
} from '@till-ts/core'

import { CONFIG_NAME, TillLeakError, nextPublicEnv, withTill } from '../src/index.js'
import { tillPublic } from '../src/client.js'

const manifest = defineManifest({
  STRIPE_SECRET_KEY: secret(string),
  STRIPE_PUBLISHABLE_KEY: publicKey(string),
  CHECKOUT_MODE: publicKey(oneOf(['hosted', 'embedded']), 'hosted'),
  MAX_ITEMS: publicKey(int, undefined, { optional: true }),
  WEB_CONCURRENCY: server(int, 2),
})

const source = {
  STRIPE_SECRET_KEY: 'sk_live_abcdefghijk',
  STRIPE_PUBLISHABLE_KEY: 'pk_live_1',
  MAX_ITEMS: '4',
  WEB_CONCURRENCY: '8',
}

describe('withTill', () => {
  it('gives each public key a NEXT_PUBLIC_ name, and no other key', () => {
    const config = withTill({ reactStrictMode: true, env: { OTHER: 'x' } }, { manifest, source })
    expect(config.reactStrictMode).toBe(true)
    expect(config.env).toEqual({
      OTHER: 'x',
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_live_1',
      NEXT_PUBLIC_CHECKOUT_MODE: 'hosted',
      NEXT_PUBLIC_MAX_ITEMS: '4',
      [CONFIG_NAME]:
        '{"STRIPE_PUBLISHABLE_KEY":"pk_live_1","CHECKOUT_MODE":"hosted","MAX_ITEMS":4}',
    })
    expect(JSON.stringify(config)).not.toContain('sk_live')
    expect(JSON.stringify(config)).not.toContain('WEB_CONCURRENCY')
  })

  it('fails when a secret has a NEXT_PUBLIC_ name', () => {
    expect(() =>
      nextPublicEnv(manifest, { ...source, NEXT_PUBLIC_STRIPE_SECRET_KEY: 'sk_live_abcdefghijk' }),
    ).toThrow(TillLeakError)
    expect(() => withTill({ env: { WEB_CONCURRENCY: '8' } }, { manifest, source })).toThrow(
      /server key/,
    )
  })

  it('fails when a public key is missing or bad, with no value', () => {
    const error = (() => {
      try {
        nextPublicEnv(manifest, { MAX_ITEMS: 'many', STRIPE_SECRET_KEY: 'sk_live_abcdefghijk' })
      } catch (e) {
        return e as Error
      }
    })()
    expect(error).toBeInstanceOf(TillMissingKeysError)
    expect(error!.message).toContain('STRIPE_PUBLISHABLE_KEY')
    expect(error!.message).toContain('MAX_ITEMS')
    expect(error!.message).not.toContain('sk_live')
  })
})

describe('tillPublic', () => {
  it('reads the inlined JSON, typed', () => {
    const json = withTill({ env: {} }, { manifest, source }).env[CONFIG_NAME]
    expect(tillPublic(manifest, json)).toEqual({
      STRIPE_PUBLISHABLE_KEY: 'pk_live_1',
      CHECKOUT_MODE: 'hosted',
      MAX_ITEMS: 4,
    })
  })

  it('keeps out a value of the wrong type', () => {
    expect(tillPublic(manifest, '{"CHECKOUT_MODE":"popup","STRIPE_SECRET_KEY":"sk"}')).toEqual({
      CHECKOUT_MODE: 'hosted',
    })
  })
})
