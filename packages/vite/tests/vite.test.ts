import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { build, createServer } from 'vite'
import { describe, expect, it } from 'vitest'

import { findEnvReads, till } from '../src/index.js'

const YAML = `version: 1
environments:
  development: { local: true }
keys:
  STRIPE_SECRET_KEY:
    kind: secret
    development: literal:sk_test_local_value
  STRIPE_PUBLISHABLE_KEY:
    kind: public
    development: pk_test_local
  CHECKOUT_MODE:
    kind: public
    type: enum
    values: [hosted, embedded]
    default: hosted
  MAX_ITEMS:
    kind: public
    type: int
    optional: true
  WEB_CONCURRENCY:
    kind: server
    type: int
    default: 2
`

const SOURCE = {
  STRIPE_SECRET_KEY: 'sk_live_abcdefghijkl',
  STRIPE_PUBLISHABLE_KEY: 'pk_live_123',
  MAX_ITEMS: '4',
}

function app(main: string) {
  const root = mkdtempSync(join(tmpdir(), 'till-vite-'))
  writeFileSync(join(root, 'till.yml'), YAML)
  writeFileSync(
    join(root, 'index.html'),
    '<!doctype html><html><head><title>t</title></head><body><script type="module" src="/main.js"></script></body></html>',
  )
  writeFileSync(join(root, 'main.js'), main)
  return root
}

const run = (root: string, plugin: ReturnType<typeof till>) =>
  build({
    root,
    logLevel: 'silent',
    configFile: false,
    plugins: [plugin],
    build: { outDir: 'dist', minify: false },
  })

const output = (root: string) => {
  const assets = join(root, 'dist', 'assets')
  return {
    html: readFileSync(join(root, 'dist', 'index.html'), 'utf8'),
    js: readdirSync(assets)
      .map(f => readFileSync(join(assets, f), 'utf8'))
      .join('\n'),
  }
}

describe('bake mode', () => {
  it('puts the public keys in the bundle, and no other key', async () => {
    const root = app(
      `import config from 'virtual:till/public'\ndocument.title = JSON.stringify(config)\n`,
    )
    await run(root, till({ mode: 'bake', source: SOURCE }))
    const { js } = output(root)
    expect(js).toMatch(
      /"STRIPE_PUBLISHABLE_KEY": "pk_live_123",\s+"CHECKOUT_MODE": "hosted",\s+"MAX_ITEMS": 4/,
    )
    expect(js).not.toContain('sk_live')
    expect(js).not.toContain('WEB_CONCURRENCY')
  })

  it('fails the build when a public key is missing', async () => {
    const root = app(`import config from 'virtual:till/public'\nconsole.log(config)\n`)
    await expect(run(root, till({ mode: 'bake', source: {} }))).rejects.toThrow(
      /STRIPE_PUBLISHABLE_KEY is missing/,
    )
  })
})

describe('inject mode', () => {
  it('builds one empty tag, and code that reads it', async () => {
    const root = app(
      `import config from 'virtual:till/public'\nconsole.log(config.CHECKOUT_MODE)\n`,
    )
    await run(root, till({ source: SOURCE }))
    const { html, js } = output(root)
    expect(html).toContain('<script type="application/json" id="till-public"></script>')
    expect(html).not.toContain('pk_live_123')
    expect(js).toContain('getElementById("till-public")')
    expect(js).not.toContain('pk_live_123')
  })

  it('fills the tag in the dev server', async () => {
    const root = app(`import config from 'virtual:till/public'\n`)
    const server = await createServer({
      root,
      logLevel: 'silent',
      configFile: false,
      plugins: [till({ source: SOURCE })],
      server: { middlewareMode: true },
    })
    try {
      const html = await server.transformIndexHtml(
        '/',
        readFileSync(join(root, 'index.html'), 'utf8'),
      )
      expect(html).toContain(
        'id="till-public">{"STRIPE_PUBLISHABLE_KEY":"pk_live_123","CHECKOUT_MODE":"hosted","MAX_ITEMS":4}</script>',
      )
      expect(html).not.toContain('sk_live')
    } finally {
      await server.close()
    }
  })
})

describe('guard 2: the build', () => {
  it('fails on import.meta.env or process.env of a secret or server key', async () => {
    const root = app(
      `console.log(import.meta.env.MODE)\nconst k = import.meta.env.STRIPE_SECRET_KEY\n`,
    )
    await expect(run(root, till({ source: SOURCE }))).rejects.toThrow(
      /main\.js:2:11\n {2}import\.meta\.env\.STRIPE_SECRET_KEY is kind "secret"\.\n {2}Browser code can read only public keys\./,
    )
  })

  it('finds each form of a read', () => {
    const kinds = new Map([
      ['STRIPE_SECRET_KEY', 'secret'],
      ['WEB_CONCURRENCY', 'server'],
      ['STRIPE_PUBLISHABLE_KEY', 'public'],
    ])
    const reads = findEnvReads(
      `a = process.env.WEB_CONCURRENCY\nb = import.meta.env["STRIPE_SECRET_KEY"]\nc = import.meta.env.STRIPE_PUBLISHABLE_KEY\nd = process.env.OTHER`,
      kinds,
    )
    expect(reads.map(r => [r.expression, r.kind, r.line, r.column])).toEqual([
      ['process.env.WEB_CONCURRENCY', 'server', 1, 5],
      ['import.meta.env.STRIPE_SECRET_KEY', 'secret', 2, 5],
    ])
  })

  it('does not look in node_modules', async () => {
    const root = app(`import { read } from 'lib'\nconsole.log(read())\n`)
    mkdirSync(join(root, 'node_modules', 'lib'), { recursive: true })
    writeFileSync(
      join(root, 'node_modules', 'lib', 'package.json'),
      '{"name":"lib","type":"module","main":"index.js"}',
    )
    writeFileSync(
      join(root, 'node_modules', 'lib', 'index.js'),
      'export const read = () => process.env.WEB_CONCURRENCY',
    )
    await expect(run(root, till({ source: SOURCE }))).resolves.toBeDefined()
  })
})

describe('guard 3: the scan', () => {
  it('fails when a secret value is in the output, and names the key, not the value', async () => {
    const root = app(`console.log(${JSON.stringify(btoa('sk_live_abcdefghijkl'))})\n`)
    const error = await run(root, till({ source: SOURCE })).then(
      () => undefined,
      (e: unknown) => e as Error,
    )
    expect(error).toBeInstanceOf(Error)
    expect(error!.message).toMatch(
      /\[till\] scan of dist\/: 1 secret value found\n {2}STRIPE_SECRET_KEY \(secret\) in dist\/assets\/index-.*\.js, base64/,
    )
    expect(error!.message).not.toContain('sk_live')
  })

  it('passes a clean build, and can be turned off', async () => {
    const root = app(`console.log('ok')\n`)
    await expect(run(root, till({ source: SOURCE }))).resolves.toBeDefined()
    const leak = app(`console.log('sk_live_abcdefghijkl')\n`)
    await expect(run(leak, till({ source: SOURCE, scan: false }))).resolves.toBeDefined()
  })
})
