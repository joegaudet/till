// @till-ts/node/nestjs: the middleware for a NestJS app on Express (inject mode). On the Fastify
// adapter, register `tillPublic` from @till-ts/node/fastify instead.
//
//   consumer.apply(TillPublicMiddleware(env)).forRoutes('*')
import { tillPublic } from './express.js'

/** A NestJS middleware class for this env. */
export function TillPublicMiddleware(env: object) {
  const middleware = tillPublic(env)
  return class TillPublic {
    use(
      request: unknown,
      response: Parameters<typeof middleware>[1],
      next: (error?: unknown) => void,
    ) {
      middleware(request, response, next)
    }
  }
}

export { sendIndex, tillPublic } from './express.js'
