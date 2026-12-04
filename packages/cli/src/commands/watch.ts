// `till watch [-e ENV] [--once] [--listen PORT]`: the watcher of live updates (ADR-0002). It
// reads versions at the interval of `live`, and at once when a store event arrives on the
// listen port (EventBridge API destinations, Pub/Sub push, Event Grid webhooks).
import { createServer } from 'node:http'

import { createPublisher, createWatcher } from '@till-ts/dovetail'

import type { Deps } from '../context.js'
import {
  UsageError,
  chooseEnv,
  loadManifest,
  parseArgs,
  parseInterval,
  readToken,
  style,
} from '../context.js'
import { syncTarget } from './sync.js'

export async function watch(argv: string[], deps: Deps): Promise<number> {
  const args = parseArgs(argv, {
    flags: ['once', 'dry-run'],
    values: ['env', 'manifest', 'listen', 'interval'],
    aliases: { e: 'env', f: 'manifest' },
  })
  const chosen = chooseEnv(
    deps,
    loadManifest(deps, args.values.get('manifest')),
    args.values.get('env'),
  )
  const live = chosen.manifest.live
  if (!live && !args.flags.has('dry-run'))
    throw new UsageError(
      'till.yml has no live section. Add one, or use --dry-run to see the changes only.',
      1,
    )
  const s = style(deps.stdout, deps.env)
  const say = (line: string) => deps.stdout.write(`${line}\n`)
  const token = live?.token ? await readToken(deps, chosen, live.token, 'live.token') : undefined
  const publisher =
    live && !args.flags.has('dry-run') ? createPublisher(live, token, deps.fetch) : undefined
  const watcher = createWatcher({
    manifest: chosen.manifest,
    environment: chosen.environment,
    providers: deps.providers,
    context: chosen.context,
    ...(publisher ? { publisher } : {}),
    async onChange(changes) {
      for (const c of changes) say(`  ${s.ok} ${c.key} (${c.kind}) ${c.from ?? '—'} → ${c.to}`)
      for (const target of live?.syncOnChange ?? [])
        await syncTarget(deps, chosen, target, { plan: false, prune: false })
    },
  })

  say(
    `till watch · ${chosen.environment.name} · ${live ? `${live.publish} ${live.url}` : 'dry run'} · versions only, no secret value is read`,
  )
  const poll = async () => {
    try {
      await watcher.poll()
    } catch (error) {
      deps.stderr.write(`  ${s.bad} ${(error as Error).name}: ${(error as Error).message}\n`)
    }
  }
  await poll()
  say(`  ${s.ok} ${watcher.versions().size} versions read. Public config sent.`)
  if (args.flags.has('once')) return 0

  let wake: (() => void) | undefined
  const port = args.values.get('listen')
  if (port) {
    const server = createServer((request, response) => {
      let body = ''
      request.on('data', chunk => (body += chunk))
      request.on('end', () => {
        // Event Grid sends a validation event first: answer with its code.
        try {
          const events = JSON.parse(body || '[]') as {
            eventType?: string
            data?: { validationCode?: string }
          }[]
          const validation =
            Array.isArray(events) &&
            events.find(e => e.eventType === 'Microsoft.EventGrid.SubscriptionValidationEvent')
          if (validation) {
            response
              .writeHead(200, { 'Content-Type': 'application/json' })
              .end(JSON.stringify({ validationResponse: validation.data?.validationCode }))
            return
          }
        } catch {
          // Not JSON: an event all the same.
        }
        response.writeHead(204).end()
        wake?.()
      })
    })
    server.listen(Number(port))
    say(`  listen on :${port} for store events`)
  }
  const interval = parseInterval(args.values.get('interval') ?? '') ?? live?.interval ?? 60_000
  for (;;) {
    await Promise.race([deps.sleep(interval), new Promise<void>(resolve => (wake = resolve))])
    await poll()
  }
}
