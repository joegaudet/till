import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Provider, Reference } from '@till-ts/core'
import { storeError } from '@till-ts/core'

import type { Deps } from '../src/index.js'
import { HELP, main, markerName, parseDotenv, planSync, redactor } from '../src/index.js'

// The values in the fake stores. A test checks that no output holds one of them.
const SECRETS = {
  'aws-sm://acme/app#database': 'postgres://app:hunter2-long-password@db.internal:5432/app',
  'aws-sm://acme/app#stripe': 'sk_live_51HxQabcdefghijklmnop',
  'aws-sm://acme/app#web': '4',
  'aws-sm://acme/app#mode': 'hosted',
  'op://Dev/App/stripe': 'sk_test_51HxQdevdevdevdevdev',
} as Record<string, string>

const MANIFEST = `version: 1
environments:
  development:
    local: true
  production:
    aws:
      region: us-east-1
keys:
  DATABASE_URL:
    kind: secret
    type: url
    development: literal:postgres://localhost:5432/app_dev
    production: aws-sm://acme/app#database
  STRIPE_SECRET_KEY:
    kind: secret
    development: op://Dev/App/stripe
    production: aws-sm://acme/app#stripe
  WEB_CONCURRENCY:
    kind: server
    type: int
    default: 2
    production: aws-sm://acme/app#web
  CHECKOUT_MODE:
    kind: public
    type: enum
    values: [hosted, embedded]
    default: embedded
    production: aws-sm://acme/app#mode
targets:
  heroku:
    type: heroku
    token: env:HEROKU_API_KEY
    environments:
      production: acme-prod
  fly:
    type: fly
    token: env:FLY_API_TOKEN
    kinds: [secret]
    environments:
      production: acme-fly
gen:
  ts: src/till.gen.ts
  ruby: lib/till.rb
`

function store(scheme: Provider['scheme'], versions: Record<string, string> = {}) {
  const calls = { resolve: 0, describe: 0 }
  const provider: Provider = {
    scheme,
    name: scheme,
    async resolve(refs: Reference[]) {
      calls.resolve++
      return new Map(
        refs.map(r => [
          r.raw,
          r.raw in SECRETS
            ? { ok: true as const, value: SECRETS[r.raw]!, version: versions[r.raw] ?? 'v1' }
            : {
                ok: false as const,
                error: storeError('not_found', `${r.raw} is not in the store`),
              },
        ]),
      )
    },
    async describe(refs: Reference[]) {
      calls.describe++
      return new Map(
        refs.map(r => [r.raw, { ok: true as const, version: versions[r.raw] ?? 'v1' }]),
      )
    },
  }
  return { provider, calls, versions }
}

function memory(isTTY = false) {
  let text = ''
  return {
    writer: { write: (t: string) => void (text += t), isTTY },
    get text() {
      return text
    },
  }
}

interface Fetched {
  url: string
  method: string
  body?: unknown
}

function world(env: Record<string, string> = {}, routes: Record<string, unknown> = {}) {
  const out = memory()
  const err = memory()
  const aws = store('aws-sm')
  const op = store('op')
  const fetched: Fetched[] = []
  const spawned: { command: string; args: string[]; env: Record<string, string | undefined> }[] = []
  const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    fetched.push({ url: String(url), method, body })
    const key = Object.keys(routes).find(k => `${method} ${String(url)}`.startsWith(k))
    const reply = key ? routes[key] : {}
    const value = typeof reply === 'function' ? (reply as (b: unknown) => unknown)(body) : reply
    return new Response(JSON.stringify(value ?? {}), { status: 200 })
  }) as typeof fetch
  const deps: Deps = {
    stdout: out.writer,
    stderr: err.writer,
    cwd: dir,
    env,
    providers: { 'aws-sm': aws.provider, op: op.provider },
    spawn: ((
      command: string,
      args: string[],
      options: { env?: Record<string, string | undefined> },
    ) => {
      spawned.push({ command, args, env: options.env ?? {} })
      const child = new EventEmitter() as EventEmitter & {
        stdout: PassThrough
        stderr: PassThrough
        kill: () => void
      }
      child.stdout = new PassThrough()
      child.stderr = new PassThrough()
      child.kill = () => undefined
      setTimeout(() => {
        child.stdout.end(`connect ${options.env?.DATABASE_URL}\n`)
        child.stderr.end()
        child.emit('exit', 0, null)
      }, 1)
      return child
    }) as unknown as Deps['spawn'],
    fetch: fakeFetch,
    now: () => 0,
    sleep: async () => undefined,
    random: () => 0.5,
  }
  return { deps, out, err, aws, op, fetched, spawned, all: () => out.text + err.text }
}

const noValueIn = (text: string) => {
  for (const value of Object.values(SECRETS).filter(v => v.length >= 8))
    expect(text).not.toContain(value)
}

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'till-cli-'))
  writeFileSync(join(dir, 'till.yml'), MANIFEST)
})
afterEach(() => undefined)

describe('till', () => {
  it('prints help and the version', async () => {
    const w = world()
    expect(await main(['help'], w.deps)).toBe(0)
    expect(w.out.text).toBe(HELP)
    expect(await main(['--version'], w.deps)).toBe(0)
    // The version of package.json, which the release changes, not a copy of it.
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string
    }
    expect(w.out.text).toContain(pkg.version)
    expect(await main(['nope'], w.deps)).toBe(2)
    expect(w.err.text).toContain('unknown command')
  })

  it('says when no manifest is found', async () => {
    const w = world()
    w.deps.cwd = mkdtempSync(join(tmpdir(), 'till-empty-'))
    expect(await main(['check'], w.deps)).toBe(2)
    expect(w.err.text).toContain('Run `till init`')
  })
})

describe('till check', () => {
  it('passes for production and prints no value', async () => {
    const w = world()
    expect(await main(['check', '-e', 'production'], w.deps)).toBe(0)
    expect(w.out.text).toContain('production')
    noValueIn(w.all())
  })

  it('fails with a list of problems, and no value', async () => {
    const w = world()
    delete SECRETS['aws-sm://acme/app#stripe']
    try {
      expect(await main(['check', '-e', 'production'], w.deps)).toBe(1)
      expect(w.all()).toContain('STRIPE_SECRET_KEY')
      expect(w.all()).toContain('No value was printed')
      noValueIn(w.all())
    } finally {
      SECRETS['aws-sm://acme/app#stripe'] = 'sk_live_51HxQabcdefghijklmnop'
    }
  })

  it('gives JSON with --json', async () => {
    const w = world()
    expect(await main(['check', '-e', 'production', '--json'], w.deps)).toBe(0)
    const report = JSON.parse(w.out.text) as { ok: boolean }
    expect(report.ok).toBe(true)
    noValueIn(w.out.text)
  })

  it('uses only describe with --refs-only', async () => {
    const w = world()
    expect(await main(['check', '-e', 'production', '--refs-only'], w.deps)).toBe(0)
    expect(w.aws.calls.resolve).toBe(0)
    expect(w.aws.calls.describe).toBeGreaterThan(0)
  })
})

describe('till run', () => {
  it('starts the command with the values in its env', async () => {
    const w = world({ PATH: '/bin' })
    expect(await main(['run', '-e', 'production', '--', 'node', 'server.js'], w.deps)).toBe(0)
    expect(w.spawned).toHaveLength(1)
    const child = w.spawned[0]!
    expect(child.command).toBe('node')
    expect(child.args).toEqual(['server.js'])
    expect(child.env.DATABASE_URL).toBe(SECRETS['aws-sm://acme/app#database'])
    expect(child.env.WEB_CONCURRENCY).toBe('4')
    expect(child.env.TILL_ENV).toBe('production')
    expect(child.env.TILL_RUN).toBe('1')
    expect(child.env.PATH).toBe('/bin')
    expect(w.err.text).toContain('No file written')
    noValueIn(w.err.text)
  })

  it('masks secret values in the output with --redact', async () => {
    const w = world()
    expect(await main(['run', '-e', 'production', '--redact', '--', 'node'], w.deps)).toBe(0)
    await new Promise(r => setTimeout(r, 10))
    expect(w.out.text).toContain('connect [till:DATABASE_URL]')
    noValueIn(w.all())
  })

  it('does not start the command when a key fails', async () => {
    const w = world()
    w.deps.providers = { 'aws-sm': store('aws-sm').provider }
    expect(await main(['run', '-e', 'development', '--', 'node'], w.deps)).toBe(1)
    expect(w.spawned).toHaveLength(0)
    expect(w.err.text).toContain('did not start')
  })

  it('needs a command', async () => {
    const w = world()
    expect(await main(['run'], w.deps)).toBe(2)
  })
})

describe('till get and status', () => {
  it('gives the source and version, and not the value', async () => {
    const w = world()
    expect(await main(['get', 'STRIPE_SECRET_KEY', '-e', 'production'], w.deps)).toBe(0)
    expect(w.out.text).toContain('aws-sm')
    expect(w.out.text).toContain('hidden')
    noValueIn(w.out.text)
  })

  it('refuses --reveal of a secret in an environment that is not local', async () => {
    const w = world()
    expect(
      await main(['get', 'STRIPE_SECRET_KEY', '-e', 'production', '--reveal'], w.deps),
    ).not.toBe(0)
    noValueIn(w.all())
  })

  it('reveals a secret of a local environment, alone on stdout', async () => {
    const w = world()
    expect(await main(['get', 'STRIPE_SECRET_KEY', '-e', 'development', '--reveal'], w.deps)).toBe(
      0,
    )
    expect(w.out.text).toBe(`${SECRETS['op://Dev/App/stripe']}\n`)
  })

  it('shows the keys, environments and targets', async () => {
    const w = world()
    expect(await main(['status'], w.deps)).toBe(0)
    for (const word of [
      'DATABASE_URL',
      'CHECKOUT_MODE',
      'production',
      'development',
      'heroku',
      'fly',
    ])
      expect(w.out.text).toContain(word)
    noValueIn(w.out.text)
  })
})

describe('till gen', () => {
  it('writes the typed modules, then --check passes', async () => {
    const w = world()
    expect(await main(['gen'], w.deps)).toBe(0)
    expect(existsSync(join(dir, 'src/till.gen.ts'))).toBe(true)
    expect(readFileSync(join(dir, 'lib/till.rb'), 'utf8')).toContain('Till.define')
    const again = world()
    expect(await main(['gen', '--check'], again.deps)).toBe(0)
  })

  it('fails --check when a file is out of date', async () => {
    const w = world()
    expect(await main(['gen', '--check'], w.deps)).toBe(1)
  })
})

describe('till scan', () => {
  it('finds a secret value in a build, and prints the key, not the value', async () => {
    const build = join(dir, 'dist')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(build)
    writeFileSync(join(build, 'app.js'), `const k = "${SECRETS['aws-sm://acme/app#stripe']}"`)
    writeFileSync(join(build, 'ok.js'), 'const mode = "hosted"')
    const w = world()
    expect(await main(['scan', 'dist', '-e', 'production'], w.deps)).toBe(1)
    expect(w.all()).toContain('STRIPE_SECRET_KEY')
    expect(w.all()).toContain('app.js')
    noValueIn(w.all())
  })

  it('passes on a clean build', async () => {
    const { mkdirSync } = await import('node:fs')
    mkdirSync(join(dir, 'dist'))
    writeFileSync(join(dir, 'dist', 'ok.js'), 'const mode = "hosted"')
    const w = world()
    expect(await main(['scan', 'dist', '-e', 'production'], w.deps)).toBe(0)
  })
})

describe('till init', () => {
  it('writes a manifest from a .env, with references for secrets', async () => {
    const fresh = mkdtempSync(join(tmpdir(), 'till-init-'))
    writeFileSync(
      join(fresh, '.env'),
      'DATABASE_URL=postgres://x:y@h/db\nSTRIPE_SECRET_KEY=sk_test_123456789\nPORT=3000\nNEXT_PUBLIC_MODE=hosted\n',
    )
    const w = world()
    w.deps.cwd = fresh
    expect(await main(['init', '--from', '.env', '--vault', 'Dev'], w.deps)).toBe(0)
    const text = readFileSync(join(fresh, 'till.yml'), 'utf8')
    expect(text).toContain('STRIPE_SECRET_KEY')
    expect(text).toContain('op://Dev/')
    expect(text).not.toContain('sk_test_123456789')
    expect(text).toContain('kind: public')
    expect(await main(['init', '--from', '.env'], w.deps)).not.toBe(0)
  })

  it('reads a .env', () => {
    expect(
      Object.fromEntries(parseDotenv('# c\nA=1\nexport B="two words"\nC=\'x#y\'\nD=z # note\n')),
    ).toEqual({ A: '1', B: 'two words', C: 'x#y', D: 'z' })
  })
})

describe('till sync', () => {
  const heroku = 'https://api.heroku.com/apps/acme-prod/config-vars'

  it('plans, then writes, then has nothing to do', async () => {
    let config: Record<string, string> = { OTHER: 'x' }
    const routes = {
      [`GET ${heroku}`]: () => config,
      [`PATCH ${heroku}`]: (body: Record<string, string | null>) => {
        config = { ...config, ...(body as Record<string, string>) }
        return config
      },
    }
    const plan = world({ HEROKU_API_KEY: 'hk' }, routes)
    expect(await main(['sync', 'heroku', '-e', 'production', '--plan'], plan.deps)).toBe(0)
    expect(plan.out.text).toMatch(/\+ {2}DATABASE_URL +secret {2}new/)
    expect(plan.out.text).toContain('nothing was written')
    expect(plan.fetched.some(f => f.method !== 'GET')).toBe(false)
    noValueIn(plan.all())

    const write = world({ HEROKU_API_KEY: 'hk' }, routes)
    expect(await main(['sync', 'heroku', '-e', 'production'], write.deps)).toBe(0)
    expect(config.DATABASE_URL).toBe(SECRETS['aws-sm://acme/app#database'])
    expect(JSON.parse(config.TILL_SYNC!)).toMatchObject({ v: 1, env: 'production' })
    expect(config.OTHER).toBe('x')
    noValueIn(write.all())

    const again = world({ HEROKU_API_KEY: 'hk' }, routes)
    expect(await main(['sync', 'heroku', '-e', 'production'], again.deps)).toBe(0)
    expect(again.out.text).toContain('in sync')
    expect(again.fetched.filter(f => f.method === 'PATCH')).toHaveLength(0)
  })

  it('sends the token of the target', async () => {
    const w = world({ HEROKU_API_KEY: 'hk-token' }, { [`GET ${heroku}`]: {} })
    let auth = ''
    const inner = w.deps.fetch
    w.deps.fetch = (async (url: string, init?: RequestInit) => {
      auth = String((init?.headers as Record<string, string>).Authorization)
      return inner(url, init)
    }) as typeof fetch
    await main(['sync', 'heroku', '-e', 'production', '--plan'], w.deps)
    expect(auth).toBe('Bearer hk-token')
  })

  it('needs the token env var', async () => {
    const w = world()
    expect(await main(['sync', 'heroku', '-e', 'production'], w.deps)).toBe(1)
    expect(w.err.text).toContain('HEROKU_API_KEY')
  })

  it('uses a marker on Fly, and only the kinds of the target', async () => {
    let names: string[] = []
    const routes = {
      'POST https://api.fly.io/graphql': (body: {
        query: string
        variables: { input?: { secrets?: { key: string }[]; keys?: string[] } }
      }) => {
        if (body.query.startsWith('query'))
          return { data: { app: { secrets: names.map(name => ({ name })) } } }
        if (body.query.includes('setSecrets'))
          names = [...new Set([...names, ...body.variables.input!.secrets!.map(s => s.key)])]
        if (body.query.includes('unsetSecrets'))
          names = names.filter(n => !body.variables.input!.keys!.includes(n))
        return { data: {} }
      },
    }
    const w = world({ FLY_API_TOKEN: 'fly' }, routes)
    expect(await main(['sync', 'fly', '-e', 'production'], w.deps)).toBe(0)
    expect(names).toContain('DATABASE_URL')
    expect(names).not.toContain('WEB_CONCURRENCY')
    expect(names.filter(n => n.startsWith('TILL_SYNC_'))).toHaveLength(1)
    noValueIn(w.all())

    const again = world({ FLY_API_TOKEN: 'fly' }, routes)
    expect(await main(['sync', 'fly', '-e', 'production'], again.deps)).toBe(0)
    expect(again.out.text).toContain('in sync')
  })

  it('does not write when a key fails', async () => {
    const w = world({ HEROKU_API_KEY: 'hk' }, { [`GET ${heroku}`]: {} })
    w.deps.providers = { 'aws-sm': store('aws-sm').provider, op: store('op').provider }
    delete SECRETS['aws-sm://acme/app#web']
    try {
      expect(await main(['sync', 'heroku', '-e', 'production'], w.deps)).toBe(1)
      expect(w.out.text).toContain('Nothing was written')
      expect(w.fetched).toHaveLength(0)
    } finally {
      SECRETS['aws-sm://acme/app#web'] = '4'
    }
  })
})

describe('the sync plan', () => {
  const desired = [
    { key: 'A', kind: 'secret' as const, value: 'a', version: 'v2' },
    { key: 'B', kind: 'server' as const, value: 'b', version: 'v1' },
  ]

  it('adds, changes, keeps and prunes from the record', async () => {
    const state = {
      names: new Set(['A', 'B', 'OLD', 'MINE', 'TILL_SYNC']),
      record: { v: 1 as const, env: 'p', keys: { A: 'v1', B: 'v1', OLD: 'v1' } },
    }
    const plan = await planSync('p', desired, state, { readsRecord: true, prune: true })
    expect(plan.change.map(d => d.key)).toEqual(['A'])
    expect(plan.same.map(d => d.key)).toEqual(['B'])
    expect(plan.remove).toEqual(['OLD'])
  })

  it('never removes a variable that sync did not write', async () => {
    const state = { names: new Set(['A', 'MINE']), record: null }
    const plan = await planSync('p', desired, state, { readsRecord: true, prune: true })
    expect(plan.remove).toEqual([])
    expect(plan.add.map(d => d.key)).toEqual(['A', 'B'])
  })

  it('makes a marker of 16 hex digits from the record', async () => {
    const name = await markerName({ v: 1, env: 'p', keys: { A: 'v2' } })
    expect(name).toMatch(/^TILL_SYNC_[0-9A-F]{16}$/)
  })
})

describe('the redactor', () => {
  it('masks values across chunks', () => {
    const mask = redactor([{ key: 'K', value: 'abcdefgh' }])
    expect(mask.push('one abcd')).toBe('')
    expect(mask.push('efgh two\nthree ')).toBe('one [till:K] two\n')
    expect(mask.end()).toBe('three ')
  })

  it('leaves short values alone', () => {
    const mask = redactor([{ key: 'K', value: 'abc' }])
    expect(mask.push('abc\n')).toBe('abc\n')
  })
})
