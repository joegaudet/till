// @till-ts/node/hono: fill the public config of the Ember app in each HTML response that has the
// till-public tag (inject mode).
//
//   app.use(tillPublic(env))
import { injectPublicResponse } from './index.js'

interface Context {
  res: Response
}

/** Hono middleware. */
export function tillPublic(env: object) {
  return async (c: Context, next: () => Promise<void>) => {
    await next()
    c.res = await injectPublicResponse(c.res, env)
  }
}
