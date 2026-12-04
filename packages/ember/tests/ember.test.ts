import { afterEach, describe, expect, it, vi } from 'vitest'

import { defineManifest, int, oneOf, publicKey, secret, string } from '@till-ts/core'

import { parseConfigDocument, readPublicTag, tillService } from '../src/index.js'
import { setTillPublic, setupTill } from '../src/test-support.js'
import { log } from './shims/tracking.js'

const manifest = defineManifest({
  STRIPE_SECRET_KEY: secret(string),
  STRIPE_PUBLISHABLE_KEY: publicKey(string),
  CHECKOUT_MODE: publicKey(oneOf(['hosted', 'embedded']), 'hosted'),
  MAX_ITEMS: publicKey(int, undefined, { optional: true }),
})

const doc = (values: Record<string, unknown>, version = 'abc', id = 'production') => ({
  data: { type: 'till-config', id, attributes: { values, version } },
})

afterEach(() => {
  delete (globalThis as Record<string, unknown>).document
  vi.restoreAllMocks()
})

describe('the till service', () => {
  it('gives the public keys, typed, and no other key', () => {
    const Till = tillService(manifest, {
      STRIPE_PUBLISHABLE_KEY: 'pk_1',
      MAX_ITEMS: 4,
      STRIPE_SECRET_KEY: 'sk_live',
    })
    const till = new Till()
    expect(till.public).toEqual({
      STRIPE_PUBLISHABLE_KEY: 'pk_1',
      CHECKOUT_MODE: 'hosted',
      MAX_ITEMS: 4,
    })
    expect(till.public).not.toHaveProperty('STRIPE_SECRET_KEY')
    expect(Object.isFrozen(till.public)).toBe(true)
  })

  it('reads the till-public tag when no config is given', () => {
    ;(globalThis as Record<string, unknown>).document = {
      getElementById: (id: string) =>
        id === 'till-public'
          ? { textContent: '{"STRIPE_PUBLISHABLE_KEY":"pk_tag","CHECKOUT_MODE":"embedded"}' }
          : null,
    }
    const till = new (tillService(manifest))()
    expect(till.public.CHECKOUT_MODE).toBe('embedded')
    expect(till.public.STRIPE_PUBLISHABLE_KEY).toBe('pk_tag')
  })

  it('takes a live update, and reads it through tracked state', () => {
    const till = new (tillService(manifest, { STRIPE_PUBLISHABLE_KEY: 'pk_1' }))()
    log.length = 0
    expect(till.apply(doc({ STRIPE_PUBLISHABLE_KEY: 'pk_2', CHECKOUT_MODE: 'embedded' }))).toBe(
      true,
    )
    expect(till.public.CHECKOUT_MODE).toBe('embedded')
    expect(till.version).toBe('abc')
    expect(log).toContain('set values')
    expect(log).toContain('get values')
    expect(till.apply({ data: { type: 'till-notice' } })).toBe(false)
  })

  it('keeps out a value that the build does not know, and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const till = new (tillService(manifest, {}))()
    till.apply(doc({ CHECKOUT_MODE: 'popup', STRIPE_PUBLISHABLE_KEY: 'pk' }))
    expect(till.public.CHECKOUT_MODE).toBe('hosted')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('CHECKOUT_MODE not used'))
  })

  it('connects to the room of its environment, and ends at destroy', () => {
    const handlers = new Map<string, (m: unknown) => void>()
    let ended = 0
    const subscribe = (room: string, on: (m: unknown) => void) => {
      handlers.set(room, on)
      return () => void ended++
    }
    const till = new (tillService(manifest, {}))()
    till.connect(subscribe, 'production')
    expect([...handlers.keys()]).toEqual(['till/production'])
    handlers.get('till/production')!(doc({ STRIPE_PUBLISHABLE_KEY: 'pk_live' }))
    expect(till.public.STRIPE_PUBLISHABLE_KEY).toBe('pk_live')
    handlers.get('till/production')!(doc({ STRIPE_PUBLISHABLE_KEY: 'pk_other' }, 'x', 'staging'))
    expect(till.public.STRIPE_PUBLISHABLE_KEY).toBe('pk_live')
    till.willDestroy()
    expect(ended).toBe(1)
  })
})

describe('the helpers', () => {
  it('reads a tag, and a bad tag gives {}', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(readPublicTag({ getElementById: () => ({ textContent: 'not json' }) })).toEqual({})
    expect(readPublicTag({ getElementById: () => null })).toEqual({})
    expect(readPublicTag(undefined)).toEqual({})
  })

  it('parses a till-config document only', () => {
    expect(parseConfigDocument(doc({ A: 1 }))).toEqual({
      values: { A: 1 },
      version: 'abc',
      environment: 'production',
    })
    expect(parseConfigDocument({ data: { type: 'till-config', attributes: {} } })).toBeNull()
    expect(parseConfigDocument(null)).toBeNull()
  })

  it('sets the public config of a test', async () => {
    const till = new (tillService(manifest, {}))()
    const owner = { lookup: (name: string) => (name === 'service:till' ? till : undefined) }
    setTillPublic(owner, { CHECKOUT_MODE: 'embedded' })
    expect(till.public.CHECKOUT_MODE).toBe('embedded')
    expect(() => setTillPublic({ lookup: () => undefined }, {})).toThrow(/tillService/)

    let before: ((this: { owner: typeof owner }) => void) | undefined
    setupTill({ beforeEach: fn => (before = fn) }, { MAX_ITEMS: 9 })
    before!.call({ owner })
    expect(till.public.MAX_ITEMS).toBe(9)
  })
})
