import { describe, expect, it } from 'vitest'

import {
  SPEC_VERSION,
  int,
  oneOf,
  parseValue,
  publicConfig,
  publicConfigTag,
  readEnv,
  safeJson,
  typeFor,
} from '../src/index.js'
import type { TypeName } from '../src/index.js'
import {
  errorCodes,
  generatePython,
  generateRuby,
  generateTypeScript,
  parseManifest,
  typedManifest,
} from '../src/manifest/index.js'
import { specFile, vector } from './vectors.js'

describe('the spec', () => {
  it('has the version of the core', () => {
    expect(specFile('VERSION').trim()).toBe(SPEC_VERSION)
  })
})

interface RefCase {
  input: string
  ref?: Record<string, unknown>
  literal?: string
  error?: string
}

describe('references (spec section 7)', () => {
  const { cases } = vector<{ cases: RefCase[] }>('references.json')
  it.each(cases.map(c => [c.input, c] as const))('%s', (_, c) => {
    const parsed = parseValue(c.input)
    if (c.ref) {
      expect(parsed.type).toBe('reference')
      if (parsed.type === 'reference') expect(parsed.reference).toEqual({ ...c.ref, raw: c.input })
    } else if (c.literal !== undefined) {
      expect(parsed).toEqual({ type: 'literal', value: c.literal })
    } else {
      expect(parsed.type).toBe('error')
    }
  })
})

interface CoercionCase {
  type: TypeName
  values?: string[]
  input: string
  value?: unknown
  error?: string
}

describe('coercion (spec section 6)', () => {
  const { cases } = vector<{ cases: CoercionCase[] }>('coercion.json')
  it.each(cases.map(c => [`${c.type} ${JSON.stringify(c.input)}`, c] as const))('%s', (_, c) => {
    const type = typeFor(c.type, c.values)
    if ('value' in c) expect(type.coerce(c.input)).toEqual(c.value)
    else {
      expect(() => type.coerce(c.input)).toThrow(c.error)
      // The message never holds the value.
      try {
        type.coerce(c.input)
      } catch (error) {
        if (c.input.trim().length > 1)
          expect((error as Error).message).not.toContain(c.input.trim())
      }
    }
  })

  it('names the enum values in the message', () => {
    expect(() => oneOf(['a', 'b']).coerce('c')).toThrow('the value is not one of: a, b')
    expect(() => int.coerce('x')).toThrow('the value is not an integer')
  })
})

describe('manifests (spec section 13)', () => {
  const { cases } = vector<{ cases: { name: string; yaml: string; errors: string[] }[] }>(
    'manifests.json',
  )
  it.each(cases.map(c => [c.name, c] as const))('%s', (_, c) => {
    expect(errorCodes(c.yaml)).toEqual(c.errors)
  })
})

describe('the browser config (spec section 10)', () => {
  const { cases } = vector<{
    cases: { name: string; values: Record<string, unknown>; json: string; html: string }[]
  }>('inject.json')
  it.each(cases.map(c => [c.name, c] as const))('%s', (_, c) => {
    expect(safeJson(c.values)).toBe(c.json)
    expect(publicConfigTag(c.values as never)).toBe(c.html)
  })
})

describe('codegen (spec section 9)', () => {
  const parsed = parseManifest(specFile('vectors/codegen/till.yml'))
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  const { manifest } = parsed

  it('writes the TypeScript module', () => {
    expect(generateTypeScript(manifest)).toBe(specFile('vectors/codegen/expected/till.gen.ts'))
  })
  it('writes the Ruby module', () => {
    expect(generateRuby(manifest)).toBe(specFile('vectors/codegen/expected/till.rb'))
  })
  it('writes the Python module', () => {
    expect(generatePython(manifest)).toBe(specFile('vectors/codegen/expected/till_gen.py'))
  })

  const { cases } = vector<{
    cases: {
      name: string
      env: Record<string, string>
      values: Record<string, unknown>
      missing: string[]
      invalid: { key: string; error: string }[]
    }[]
  }>('codegen/env.json')
  const typed = typedManifest(manifest)
  it.each(cases.map(c => [c.name, c] as const))('reads env vars: %s', (_, c) => {
    const result = readEnv(typed, c.env)
    const values = Object.fromEntries(
      Object.entries(result.values).map(([k, v]) => [k, v === undefined ? null : v]),
    )
    expect(values).toEqual(c.values)
    expect(Object.keys(values)).toEqual(Object.keys(c.values))
    expect(result.missing.map(m => m.key)).toEqual(c.missing)
    expect(result.invalid.map(i => ({ key: i.key, error: i.error }))).toEqual(c.invalid)
  })

  it('gives only public keys to the browser', () => {
    const result = readEnv(typed, cases[0]!.env)
    expect(Object.keys(publicConfig(typed, result.values))).toEqual([
      'STRIPE_PUBLISHABLE_KEY',
      'CHECKOUT_MODE',
      'SAMPLE_RATE',
      'SENTRY_DSN',
    ])
  })
})
