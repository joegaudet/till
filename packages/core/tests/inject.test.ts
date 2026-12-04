import { describe, expect, it } from 'vitest'

import {
  defineManifest,
  injectPublicHtml,
  int,
  json,
  oneOf,
  publicConfig,
  publicKey,
  readPublicConfig,
  secret,
  string,
} from '../src/index.js'

const manifest = defineManifest({
  STRIPE_SECRET_KEY: secret(string),
  STRIPE_PUBLISHABLE_KEY: publicKey(string),
  CHECKOUT_MODE: publicKey(oneOf(['hosted', 'embedded']), 'hosted'),
  MAX_ITEMS: publicKey(int, undefined, { optional: true }),
  LIMITS: publicKey(json, undefined, { optional: true }),
})

describe('injectPublicHtml', () => {
  const config = { STRIPE_PUBLISHABLE_KEY: 'pk_</script><b>', CHECKOUT_MODE: 'hosted' }

  it('fills the empty tag, with attributes in any order', () => {
    for (const tag of [
      '<script type="application/json" id="till-public"></script>',
      "<script id='till-public' type='application/json'>\n</script>",
    ]) {
      const html = injectPublicHtml(`<html><head>${tag}</head><body></body></html>`, config)
      expect(html).toContain(
        '<script type="application/json" id="till-public">{"STRIPE_PUBLISHABLE_KEY":"pk_\\u003c/script\\u003e',
      )
      expect(html.match(/till-public/g)).toHaveLength(1)
    }
  })

  it('puts the tag before </head> when the page has none', () => {
    expect(injectPublicHtml('<html><head><title>x</title></head></html>', {})).toBe(
      '<html><head><title>x</title><script type="application/json" id="till-public">{}</script></head></html>',
    )
  })

  it('takes no $ pattern from a value', () => {
    const html = injectPublicHtml('<script type="application/json" id="till-public"></script>', {
      A: "$& $' $`",
    })
    expect(html).toContain('"A":"$\\u0026 $\' $`"')
  })
})

describe('readPublicConfig', () => {
  it('reads the typed public values', () => {
    const read = readPublicConfig(manifest, {
      STRIPE_PUBLISHABLE_KEY: 'pk',
      CHECKOUT_MODE: 'embedded',
      MAX_ITEMS: 4,
      LIMITS: { a: 1 },
    })
    expect(read.values).toEqual({
      STRIPE_PUBLISHABLE_KEY: 'pk',
      CHECKOUT_MODE: 'embedded',
      MAX_ITEMS: 4,
      LIMITS: { a: 1 },
    })
    expect(read.rejected).toEqual([])
  })

  it('keeps out a value with the wrong type, and uses the default', () => {
    const read = readPublicConfig(manifest, { CHECKOUT_MODE: 'popup', MAX_ITEMS: 'many' })
    expect(read.values.CHECKOUT_MODE).toBe('hosted')
    expect('MAX_ITEMS' in read.values).toBe(false)
    expect(read.rejected).toEqual(['CHECKOUT_MODE', 'MAX_ITEMS'])
  })

  it('never reads a key that is not public', () => {
    const read = readPublicConfig(manifest, { STRIPE_SECRET_KEY: 'sk_live', OTHER: 1 })
    expect(read.values).not.toHaveProperty('STRIPE_SECRET_KEY')
    expect(read.unknown).toEqual(['STRIPE_SECRET_KEY', 'OTHER'])
  })

  it('reads back what publicConfig writes', () => {
    const values = {
      STRIPE_SECRET_KEY: 'sk',
      STRIPE_PUBLISHABLE_KEY: 'pk',
      CHECKOUT_MODE: 'embedded',
      MAX_ITEMS: 7,
    }
    expect(
      readPublicConfig(manifest, JSON.parse(JSON.stringify(publicConfig(manifest, values)))).values,
    ).toEqual({
      STRIPE_PUBLISHABLE_KEY: 'pk',
      CHECKOUT_MODE: 'embedded',
      MAX_ITEMS: 7,
    })
  })
})
