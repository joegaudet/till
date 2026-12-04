// `till run [-e ENV] [--redact] [--watch] [--on-change CMD] -- CMD`: resolve the environment,
// then start the command with each value in its env. No file is written. Till's own lines go to
// stderr; stdout belongs to the command.
import type { ChildProcess } from 'node:child_process'

import type { ResolveResult } from '@till-ts/core/manifest'
import { resolveEnvironment } from '@till-ts/core/manifest'

import type { Chosen, Deps } from '../context.js'
import {
  UsageError,
  chooseEnv,
  loadManifest,
  parseArgs,
  parseInterval,
  plural,
  seconds,
  style,
  table,
} from '../context.js'
import { header, keyLines, sourceGroups, summary } from './report.js'

/** Masks the secret values in a stream of text, line by line. */
export function redactor(secrets: { key: string; value: string }[]) {
  const targets = secrets
    .filter(s => s.value.length >= 4)
    .sort((a, b) => b.value.length - a.value.length)
  let carry = ''
  const mask = (text: string) =>
    targets.reduce((t, s) => t.split(s.value).join(`[till:${s.key}]`), text)
  return {
    push(chunk: string): string {
      const text = carry + chunk
      const cut = text.lastIndexOf('\n')
      if (cut < 0) {
        carry = text
        return ''
      }
      carry = text.slice(cut + 1)
      return mask(text.slice(0, cut + 1))
    },
    end(): string {
      const rest = mask(carry)
      carry = ''
      return rest
    },
  }
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

export async function run(argv: string[], deps: Deps): Promise<number> {
  const args = parseArgs(argv, {
    flags: ['redact', 'no-redact', 'watch', 'quiet'],
    values: ['env', 'manifest', 'on-change', 'interval', 'restart-delay'],
    aliases: { e: 'env', f: 'manifest', q: 'quiet' },
  })
  const command = args.rest ?? args.positionals
  if (command.length === 0) throw new UsageError('till run needs a command: till run -- <command>')
  const chosen = chooseEnv(
    deps,
    loadManifest(deps, args.values.get('manifest')),
    args.values.get('env'),
  )
  const s = style(deps.stderr, deps.env)
  const say = (text: string) => {
    if (!args.flags.has('quiet')) deps.stderr.write(`${text}\n`)
  }

  const started = deps.now()
  let result = await resolveEnvironment(
    chosen.manifest,
    chosen.environment,
    deps.providers,
    chosen.context,
  )
  if (!result.ok) {
    deps.stderr.write(`${header(chosen)}\n`)
    for (const line of keyLines(result, s)) deps.stderr.write(`${line}\n`)
    deps.stderr.write(`\n${summary(result)} ${command[0]} did not start. No value was printed.\n`)
    return 1
  }
  say(header(chosen))
  for (const line of table(
    sourceGroups(result).map(([label, n]) => [s.ok, label, plural(n, 'key')]),
    '  ',
  ))
    say(line)
  say(
    `  ${s.ok} ${result.keys.length} of ${plural(result.keys.length, 'key')} resolved, types valid · ${seconds(deps.now() - started)}`,
  )
  say(
    `Start ${command.join(' ')} with ${plural(Object.keys(result.envVars).length, 'env var')}. No file written.`,
  )

  const redact =
    args.flags.has('redact') || (deps.env.CI === 'true' && !args.flags.has('no-redact'))
  const childEnv = (r: ResolveResult) => ({
    ...deps.env,
    ...r.envVars,
    TILL_ENV: chosen.environment.name,
    TILL_RUN: '1',
  })
  const secretsOf = (r: ResolveResult) =>
    r.keys
      .filter(k => k.key.kind === 'secret' && k.raw !== undefined)
      .map(k => ({ key: k.key.name, value: k.raw! }))

  const start = (r: ResolveResult): ChildProcess => {
    const child = deps.spawn(command[0]!, command.slice(1), {
      env: childEnv(r),
      stdio: redact ? ['inherit', 'pipe', 'pipe'] : 'inherit',
      shell: process.platform === 'win32',
    })
    if (redact) {
      for (const [from, to] of [
        [child.stdout, deps.stdout],
        [child.stderr, deps.stderr],
      ] as const) {
        const mask = redactor(secretsOf(r))
        from?.setEncoding('utf8')
        from?.on('data', (chunk: string) => to.write(mask.push(chunk)))
        from?.on('end', () => to.write(mask.end()))
      }
    }
    return child
  }

  let child = start(result)
  let restarting = false
  const forward = (signal: NodeJS.Signals) => () => child.kill(signal)
  const handlers = SIGNALS.map(signal => [signal, forward(signal)] as const)
  for (const [signal, handler] of handlers) process.on(signal, handler)

  const exited = (c: ChildProcess) =>
    new Promise<number>(resolve =>
      c.on('exit', (code, signal) =>
        resolve(code ?? (signal ? 128 + (signalNumber(signal) ?? 1) : 1)),
      ),
    )

  let stop = false
  if (args.flags.has('watch')) void watch()

  async function watch() {
    const interval =
      parseInterval(args.values.get('interval') ?? '') ?? chosen.manifest.live?.interval ?? 60_000
    const maxDelay = parseInterval(args.values.get('restart-delay') ?? '') ?? 30_000
    let versions = versionsOf(await describe(chosen))
    while (!stop) {
      await deps.sleep(interval)
      if (stop) return
      let next: Map<string, string>
      try {
        next = versionsOf(await describe(chosen))
      } catch {
        continue
      }
      const changed = [...next].filter(([k, v]) => versions.get(k) !== v).map(([k]) => k)
      if (changed.length === 0) continue
      versions = next
      const fresh = await resolveEnvironment(
        chosen.manifest,
        chosen.environment,
        deps.providers,
        chosen.context,
      )
      if (!fresh.ok) {
        say(
          `Till: ${changed.join(', ')} changed, but ${summary(fresh)} The command keeps the old values.`,
        )
        continue
      }
      result = fresh
      const onChange = args.values.get('on-change')
      if (onChange) {
        say(`Till: ${changed.join(', ')} changed. Run ${onChange}.`)
        const hook = deps.spawn(onChange, [], {
          env: childEnv(result),
          stdio: 'inherit',
          shell: true,
        })
        await exited(hook)
        continue
      }
      const delay = Math.round(deps.random() * maxDelay)
      say(`Till: ${changed.join(', ')} changed. Restart ${command[0]} in ${seconds(delay)}.`)
      await deps.sleep(delay)
      if (stop) return
      restarting = true
      const old = child
      const done = exited(old)
      old.kill('SIGTERM')
      await done
      child = start(result)
      restarting = false
      void follow(child)
    }
  }

  async function describe(c: Chosen) {
    return resolveEnvironment(c.manifest, c.environment, deps.providers, c.context, {
      describeOnly: true,
    })
  }

  let finish: (code: number) => void
  const finished = new Promise<number>(resolve => (finish = resolve))
  async function follow(c: ChildProcess) {
    const code = await exited(c)
    if (restarting || c !== child) return
    stop = true
    finish(code)
  }
  void follow(child)

  const code = await finished
  for (const [signal, handler] of handlers) process.off(signal, handler)
  return code
}

function versionsOf(result: ResolveResult): Map<string, string> {
  return new Map(result.keys.filter(k => k.version).map(k => [k.key.name, k.version!]))
}

function signalNumber(signal: NodeJS.Signals): number | undefined {
  return { SIGHUP: 1, SIGINT: 2, SIGKILL: 9, SIGTERM: 15 }[signal as string]
}
