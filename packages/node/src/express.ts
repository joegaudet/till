// @till-ts/node/express: fill the public config of the Ember app in the index.html that Express
// sends (inject mode).
//
//   app.use(tillPublic(env))                          // res.send of a page with the tag
//   app.get('*', sendIndex(env, 'dist/index.html'))   // the index.html of the Ember build
import { readFile, stat } from 'node:fs/promises'

import { hasPublicTag, injectPublic } from './index.js'

export interface ExpressResponse {
  send(body?: unknown): unknown
  setHeader(name: string, value: string): unknown
  type?(type: string): unknown
}
type Next = (error?: unknown) => void

/** Middleware: a string body of `res.send` that has the till-public tag gets the public config. */
export function tillPublic(env: object) {
  return (_request: unknown, response: ExpressResponse, next: Next) => {
    const send = response.send.bind(response)
    response.send = (body?: unknown) =>
      send(typeof body === 'string' && hasPublicTag(body) ? injectPublic(body, env) : body)
    next()
  }
}

/**
 * A handler that sends index.html with the public config in it. It reads the file again when
 * it changes, and it reads the values at each request, so a live update shows at once.
 */
export function sendIndex(env: object, file: string) {
  let cache: { mtime: number; html: string } | undefined
  return async (_request: unknown, response: ExpressResponse, next: Next) => {
    try {
      const { mtimeMs } = await stat(file)
      if (!cache || cache.mtime !== mtimeMs)
        cache = { mtime: mtimeMs, html: await readFile(file, 'utf8') }
      response.setHeader('Content-Type', 'text/html; charset=utf-8')
      response.setHeader('Cache-Control', 'no-cache')
      response.send(injectPublic(cache.html, env))
    } catch (error) {
      next(error)
    }
  }
}
