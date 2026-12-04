// `till status`, `till get` and `till doctor`: read-only views. No value is printed, except
// `till get --reveal` (a secret only in a local environment).
import { existsSync, readFileSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'

import type { Scheme } from '@till-ts/core'
import { STORE_NAMES, shortReference } from '@till-ts/core'
import { GENERATORS, resolveEnvironment, sourceOf } from '@till-ts/core/manifest'
import type { Language } from '@till-ts/core/manifest'

import type { Deps } from '../context.js'
import {
  UsageError,
  VERSION,
  chooseEnv,
  findManifest,
  loadManifest,
  parseArgs,
  plural,
  style,
  table,
} from '../context.js'
import { header } from './report.js'

const label = (scheme: string) => scheme

export async function status(argv: string[], deps: Deps): Promise<number> {
  const args = parseArgs(argv, {
    flags: ['versions'],
    values: ['env', 'manifest'],
    aliases: { e: 'env', f: 'manifest' },
  })
  const loaded = loadManifest(deps, args.values.get('manifest'))
  const { manifest } = loaded
  const s = style(deps.stdout, deps.env)
  const out = (line = '') => deps.stdout.write(`${line}\n`)
  out(
    `till ${VERSION} · ${loaded.path} · ${plural(manifest.environments.length, 'environment')} · ${plural(manifest.keys.length, 'key')} · ${plural(manifest.targets.length, 'target')}`,
  )
  out()
  const envs = manifest.environments.map(e => e.name + (e.local ? '*' : ''))
  const rows = [['KEY', 'KIND', 'TYPE', ...envs]]
  for (const key of manifest.keys)
    rows.push([
      key.name,
      key.kind,
      key.type,
      ...manifest.environments.map(e => {
        const source = sourceOf(key, e.name)
        return source.type === 'reference'
          ? label(source.reference.scheme)
          : source.type === 'none'
            ? key.optional
              ? '·'
              : '—'
            : source.type
      }),
    ])
  for (const line of table(rows, '  ')) out(line)
  out(
    s.dim(
      '  * local: literal secrets are permitted. · optional, no value. — no value: `till check` fails.',
    ),
  )
  if (manifest.targets.length > 0) {
    out()
    out('Targets')
    for (const line of table(
      manifest.targets.map(t => [
        t.name,
        t.type,
        Object.entries(t.environments)
          .map(([a, b]) => `${a} → ${b}`)
          .join(', '),
        `kinds: ${t.kinds.join(', ')}`,
      ]),
      '  ',
    ))
      out(line)
  }
  if (manifest.live) {
    out()
    out(
      `Live: ${manifest.live.publish} · ${manifest.live.url} · every ${manifest.live.interval / 1000} s${manifest.live.events ? ` · events: ${manifest.live.events}` : ''}`,
    )
  }
  const gen = Object.entries(manifest.gen) as [Language, string][]
  if (gen.length > 0) {
    out()
    out('Generated code')
    for (const [lang, path] of gen) {
      const file = resolvePath(loaded.dir, path)
      const current = existsSync(file) && readFileSync(file, 'utf8') === GENERATORS[lang](manifest)
      out(
        `  ${current ? s.ok : s.warn} ${lang.padEnd(6)} ${path}${current ? '' : '  (not current: run `till gen`)'}`,
      )
    }
  }
  if (args.flags.has('versions')) {
    const chosen = chooseEnv(deps, loaded, args.values.get('env'))
    const result = await resolveEnvironment(
      manifest,
      chosen.environment,
      deps.providers,
      chosen.context,
      { describeOnly: true },
    )
    out()
    out(`Versions in ${chosen.environment.name} (no value is read)`)
    for (const line of table(
      result.keys.map(r => [
        r.status === 'error' ? s.bad : s.ok,
        r.key.name,
        r.version ?? r.error?.message ?? '',
      ]),
      '  ',
    ))
      out(line)
  }
  return 0
}

export async function get(argv: string[], deps: Deps): Promise<number> {
  const args = parseArgs(argv, {
    flags: ['reveal'],
    values: ['env', 'manifest'],
    aliases: { e: 'env', f: 'manifest' },
  })
  const name = args.positionals[0]
  if (!name) throw new UsageError('till get needs a key: till get KEY')
  const chosen = chooseEnv(
    deps,
    loadManifest(deps, args.values.get('manifest')),
    args.values.get('env'),
  )
  const key = chosen.manifest.keys.find(k => k.name === name)
  if (!key) throw new UsageError(`${name} is not a key of the manifest`, 1)
  const reveal = args.flags.has('reveal')
  if (reveal && key.kind === 'secret' && !chosen.environment.local)
    throw new UsageError(
      `${name} is a secret, and ${chosen.environment.name} is not local. Till prints a secret only in a local environment.`,
      1,
    )
  const result = await resolveEnvironment(
    chosen.manifest,
    chosen.environment,
    deps.providers,
    chosen.context,
    {
      keys: [name],
      describeOnly: !reveal,
    },
  )
  const r = result.keys[0]!
  if (reveal) {
    if (r.status !== 'ok' || r.raw === undefined) {
      deps.stderr.write(`${name}: ${r.error?.message ?? r.invalid ?? 'no value'}\n`)
      return 1
    }
    deps.stdout.write(`${r.raw}\n`)
    return 0
  }
  const source = r.source
  const where =
    source.type === 'reference'
      ? `${source.reference.scheme}  ${shortReference(source.reference)}`
      : source.type === 'default' && key.kind !== 'secret'
        ? `default  ${source.value}`
        : source.type
  const rows = [
    ['source', where],
    ['version', r.version ?? r.error?.message ?? '—'],
    [
      'value',
      key.kind === 'secret' && !chosen.environment.local
        ? 'hidden'
        : 'hidden: use --reveal to print it',
    ],
  ]
  deps.stdout.write(`${name} · ${key.kind} · ${key.type} · ${chosen.environment.name}\n`)
  if (key.description) deps.stdout.write(`  ${key.description}\n`)
  for (const line of table(rows, '  ')) deps.stdout.write(`${line}\n`)
  return r.status === 'error' ? 1 : 0
}

export async function doctor(argv: string[], deps: Deps): Promise<number> {
  const args = parseArgs(argv, {
    flags: [],
    values: ['env', 'manifest'],
    aliases: { e: 'env', f: 'manifest' },
  })
  const s = style(deps.stdout, deps.env)
  const out = (ok: boolean, text: string, hint?: string) => {
    deps.stdout.write(`  ${ok ? s.ok : s.bad} ${text}\n`)
    if (!ok && hint) deps.stdout.write(`      ${hint}\n`)
  }
  let failed = false
  deps.stdout.write(`till ${VERSION} · doctor\n`)
  const major = Number(process.versions.node.split('.')[0])
  out(
    major >= 22,
    `Node ${process.versions.node}`,
    'Till needs Node 22.12 or later, or the standalone binary',
  )
  let path: string
  try {
    path = findManifest(deps.cwd, args.values.get('manifest'), deps.env)
  } catch (error) {
    out(false, 'till.yml', (error as Error).message)
    return 1
  }
  let loaded
  try {
    loaded = loadManifest(deps, path)
    out(true, `${path}: valid, ${plural(loaded.manifest.keys.length, 'key')}`)
  } catch (error) {
    out(false, `${path}: not valid`, (error as Error).message.split('\n').slice(1).join('\n      '))
    return 1
  }
  let chosen
  try {
    chosen = chooseEnv(deps, loaded, args.values.get('env'))
    out(true, header(chosen).replace(/^till [^ ]+ · /, ''))
  } catch (error) {
    out(false, 'environment', (error as Error).message)
    return 1
  }
  const schemes = new Set<Scheme>()
  for (const key of loaded.manifest.keys) {
    const source = sourceOf(key, chosen.environment.name)
    if (source.type === 'reference') schemes.add(source.reference.scheme)
  }
  const doctors = new Set<unknown>()
  for (const scheme of schemes) {
    const provider = deps.providers[scheme]
    if (!provider) {
      out(false, STORE_NAMES[scheme], `no provider for ${scheme}://`)
      failed = true
      continue
    }
    // AWS Secrets Manager and SSM share one check of the credentials.
    if (!provider.doctor || doctors.has(provider.doctor.toString() + scheme.slice(0, 3))) continue
    doctors.add(provider.doctor.toString() + scheme.slice(0, 3))
    for (const check of await provider.doctor(chosen.context)) {
      out(check.ok, check.label, check.hint)
      if (!check.ok) failed = true
    }
  }
  for (const [lang, file] of Object.entries(loaded.manifest.gen) as [Language, string][]) {
    const full = resolvePath(loaded.dir, file)
    const current =
      existsSync(full) && readFileSync(full, 'utf8') === GENERATORS[lang](loaded.manifest)
    out(current, `${file} is ${current ? 'current' : 'not current'}`, 'Run `till gen`')
    if (!current) failed = true
  }
  return failed ? 1 : 0
}
