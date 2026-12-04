import { describe, expect, it } from 'vitest'

import type { Reference } from '@till-ts/core'
import { parseReference } from '@till-ts/core'

import type { OpRunner, RunResult } from '../src/index.js'
import { onePassword, opError } from '../src/index.js'

const refs = (...raws: string[]): Reference[] => raws.map(parseReference)
const ctx = { environment: 'development', env: {} }

const stripe = {
  id: 'abc',
  version: 4,
  fields: [
    { id: 'secret_key', label: 'secret_key', value: 'sk_test_51abc' },
    {
      id: 'pk',
      label: 'publishable_key',
      value: 'pk_test_51abc',
      section: { id: 's1', label: 'live' },
    },
    {
      id: 'pk2',
      label: 'publishable_key',
      value: 'pk_test_other',
      section: { id: 's2', label: 'test' },
    },
  ],
}

function fakeOp(items: Record<string, unknown>, failures: Record<string, RunResult> = {}) {
  const calls: string[][] = []
  const run: OpRunner = async args => {
    calls.push(args)
    const key = `${args[4]}/${args[2]}`
    if (failures[key]) return failures[key]
    if (key in items) return { code: 0, stdout: JSON.stringify(items[key]), stderr: '' }
    return {
      code: 1,
      stdout: '',
      stderr: `[ERROR] "${args[2]}" isn't an item in the "${args[4]}" vault.`,
    }
  }
  return { run, calls }
}

describe('the 1Password provider', () => {
  it('reads the fields of one item with one op call', async () => {
    const op = fakeOp({ 'Acme Dev/Stripe': stripe })
    const result = await onePassword({ run: op.run }).resolve(
      refs('op://Acme Dev/Stripe/secret_key', 'op://Acme Dev/Stripe/live/publishable_key'),
      ctx,
    )
    expect(op.calls).toEqual([['item', 'get', 'Stripe', '--vault', 'Acme Dev', '--format', 'json']])
    expect(result.get('op://Acme Dev/Stripe/secret_key')).toEqual({
      ok: true,
      value: 'sk_test_51abc',
      version: 'abc@4',
    })
    expect(result.get('op://Acme Dev/Stripe/live/publishable_key')).toMatchObject({
      value: 'pk_test_51abc',
    })
  })

  it('says when a field is not found or is not one field', async () => {
    const op = fakeOp({ 'Acme/Stripe': stripe })
    const result = await onePassword({ run: op.run }).resolve(
      refs('op://Acme/Stripe/nope', 'op://Acme/Stripe/publishable_key'),
      ctx,
    )
    expect(result.get('op://Acme/Stripe/nope')).toEqual({
      ok: false,
      error: { code: 'not_found', message: 'field "nope" of item "Stripe" is not found' },
    })
    expect(result.get('op://Acme/Stripe/publishable_key')).toMatchObject({
      ok: false,
      error: { code: 'invalid' },
    })
  })

  it('maps op errors to store errors, without the text of op', async () => {
    const op = fakeOp({})
    const result = await onePassword({ run: op.run }).resolve(
      refs('op://Acme/Mailgun/api_key'),
      ctx,
    )
    expect(result.get('op://Acme/Mailgun/api_key')).toEqual({
      ok: false,
      error: {
        code: 'not_found',
        message: 'item "Mailgun" in vault "Acme": the item is not found',
      },
    })
    expect(opError({ code: 1, stdout: '', stderr: 'account is not signed in' }, 'x').code).toBe(
      'unauthenticated',
    )
    expect(opError({ code: 1, stdout: '', stderr: 'the 1Password app is locked' }, 'x').code).toBe(
      'locked',
    )
    expect(opError({ code: 127, stdout: '', stderr: 'ENOENT' }, 'x').code).toBe('unavailable')
  })

  it('passes the account of the environment', async () => {
    const op = fakeOp({ 'Acme/Stripe': stripe })
    await onePassword({ run: op.run }).resolve(refs('op://Acme/Stripe/secret_key'), {
      ...ctx,
      op: { account: 'acme.1password.com' },
    })
    expect(op.calls[0]).toContain('--account')
  })

  it('describes with the version only', async () => {
    const op = fakeOp({ 'Acme/Stripe': stripe })
    const result = await onePassword({ run: op.run }).describe(
      refs('op://Acme/Stripe/secret_key'),
      ctx,
    )
    expect(result.get('op://Acme/Stripe/secret_key')).toEqual({ ok: true, version: 'abc@4' })
  })

  it('has no method that writes', () => {
    expect(Object.keys(onePassword()).sort()).toEqual([
      'describe',
      'doctor',
      'name',
      'resolve',
      'scheme',
    ])
  })
})
