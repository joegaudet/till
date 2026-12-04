// The spec: till.schema.json accepts each valid manifest of the vectors and rejects the
// structural errors, and the version of the spec is the version of each implementation.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import Ajv2020 from 'ajv/dist/2020.js'
import { parse } from 'yaml'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')
const schema = JSON.parse(read('spec/till.schema.json'))
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema)
const { cases } = JSON.parse(read('spec/vectors/manifests.json'))

// The errors that the schema can see. The others (E025 defaults, E026 literal secrets, E028
// references, E029 sources, an unknown environment in a target) need `till check`.
const STRUCTURAL = new Set([
  'E001',
  'E002',
  'E003',
  'E010',
  'E011',
  'E012',
  'E020',
  'E021',
  'E022',
  'E023',
  'E024',
  'E031',
  'E050',
  'E060',
])

test('the schema accepts each valid manifest of the vectors', () => {
  for (const c of cases.filter(c => c.errors.length === 0))
    assert.ok(validate(parse(c.yaml)), `${c.name}: ${JSON.stringify(validate.errors)}`)
})

test('the schema rejects each structural error of the vectors', () => {
  const seen = new Set()
  for (const c of cases) {
    const codes = c.errors.map(e => e.code ?? e)
    if (!codes.some(code => STRUCTURAL.has(code))) continue
    codes.forEach(code => seen.add(code))
    assert.equal(
      validate(parse(c.yaml)),
      false,
      `${c.name} (${codes.join(', ')}) should not be valid`,
    )
  }
  for (const code of STRUCTURAL) assert.ok(seen.has(code), `no vector for ${code}`)
})

test('the schema accepts the codegen manifest and the targets of each type', () => {
  assert.ok(validate(parse(read('spec/vectors/codegen/till.yml'))), JSON.stringify(validate.errors))
  const manifest = {
    version: 1,
    environments: { production: {} },
    keys: { A: { kind: 'public', default: 'x' } },
    targets: {
      v: {
        type: 'vercel',
        project: 'p',
        token: 'env:T',
        environments: { production: 'production' },
      },
      n: {
        type: 'netlify',
        site: 's',
        account: 'a',
        token: 'env:T',
        environments: { production: 'production' },
      },
      h: { type: 'heroku', token: 'env:T', environments: { production: 'acme' } },
      r: { type: 'render', token: 'env:T', environments: { production: 'srv-1' } },
      f: { type: 'fly', token: 'env:T', kinds: ['secret'], environments: { production: 'acme' } },
      g: { type: 'github', repo: 'o/r', token: 'env:T', environments: { production: 'repo' } },
      c: {
        type: 'cloudflare',
        account: 'a',
        token: 'env:T',
        environments: { production: 'acme-api' },
      },
    },
    live: {
      publish: 'dovetail-server',
      url: 'wss://x/dovetail',
      interval: '60s',
      sync_on_change: ['v'],
    },
    gen: { ts: 'src/till.gen.ts' },
  }
  assert.ok(validate(manifest), JSON.stringify(validate.errors))
  const bad = JSON.parse(JSON.stringify(manifest))
  bad.targets.c.script = 'acme-api'
  delete bad.targets.n.account
  assert.equal(validate(bad), false)
})

test('the version of the spec is the version of each implementation', () => {
  const version = read('spec/VERSION').trim()
  assert.match(read('packages/core/src/index.ts'), new RegExp(`SPEC_VERSION = '${version}'`))
  assert.match(read('ruby/till/lib/till.rb'), new RegExp(`SPEC_VERSION = "${version}"`))
  assert.match(
    read('python/till-core/src/till/__init__.py'),
    new RegExp(`SPEC_VERSION: Final = "${version}"`),
  )
})
