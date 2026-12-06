// @till-ts/node/fastify: fill the public config of the Ember app in each HTML reply that has the
// till-public tag (inject mode).
//
//   await app.register(tillPublic(env))
import { hasPublicTag, injectPublic } from './index.js'

interface Reply {
  getHeader(name: string): unknown
  removeHeader?(name: string): unknown
}
interface Instance {
  addHook(
    name: 'onSend',
    hook: (request: unknown, reply: Reply, payload: unknown) => Promise<unknown>,
  ): unknown
}

/** A Fastify plugin. It is not encapsulated, so it applies to each route of the app. */
export function tillPublic(env: object) {
  const plugin = async (fastify: Instance) => {
    fastify.addHook('onSend', async (_request, reply, payload) => {
      if (
        typeof payload !== 'string' ||
        !/text\/html/i.test(String(reply.getHeader('content-type') ?? ''))
      )
        return payload
      if (!hasPublicTag(payload)) return payload
      reply.removeHeader?.('content-length')
      return injectPublic(payload, env)
    })
  }
  // What fastify-plugin does: no encapsulation, so the hook covers the routes of the parent.
  Object.assign(plugin, {
    [Symbol.for('skip-override')]: true,
    [Symbol.for('fastify.display-name')]: 'till-public',
  })
  return plugin
}
