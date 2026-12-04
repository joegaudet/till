// @till-ts/ember: the till service of an Ember app. It gives the public keys of till.yml, typed,
// and it takes live updates. A secret or server key is not on its type and not in its data.
//
//   // app/services/till.ts
//   import config from 'virtual:till/public'
//   import { tillService } from '@till-ts/ember'
//   import { manifest } from '../till.gen'
//   export default class TillService extends tillService(manifest, config) {}
//
//   // a component
//   @service declare till: TillService
//   get key() { return this.till.public.STRIPE_PUBLISHABLE_KEY }   // string
import Service from '@ember/service'
import { tracked } from '@glimmer/tracking'

import type { TillPublicOf, TypedManifest } from '@till-ts/core'
import { PUBLIC_CONFIG_ID, readPublicConfig } from '@till-ts/core'

/** The JSON of the till-public tag of the page (inject mode), or `{}`. */
export function readPublicTag(
  doc:
    | { getElementById(id: string): { textContent: string | null } | null }
    | undefined = globalThis.document,
): unknown {
  const text = doc?.getElementById(PUBLIC_CONFIG_ID)?.textContent?.trim()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    console.warn('Till: the till-public tag does not hold JSON')
    return {}
  }
}

/** A till-config document of the room `till/<env>` (ADR-0002), or null. */
export function parseConfigDocument(
  message: unknown,
): { values: unknown; version: string | undefined; environment: string | undefined } | null {
  const data = (
    message as {
      data?: { type?: unknown; id?: unknown; attributes?: { values?: unknown; version?: unknown } }
    } | null
  )?.data
  if (
    !data ||
    data.type !== 'till-config' ||
    typeof data.attributes?.values !== 'object' ||
    data.attributes.values === null
  )
    return null
  return {
    values: data.attributes.values,
    version: typeof data.attributes.version === 'string' ? data.attributes.version : undefined,
    environment: typeof data.id === 'string' ? data.id : undefined,
  }
}

/** Subscribes to a Dovetail room. Returns a function that ends the subscription. */
export type Subscribe = (room: string, onMessage: (message: unknown) => void) => () => void

// The tracked state, with no decorator syntax: the call that a `@tracked` field compiles to.
class State {
  declare values: Record<string, unknown>
  declare version: string | undefined
}
for (const [key, initial] of [
  ['values', () => ({})],
  ['version', () => undefined],
] as const)
  Object.defineProperty(
    State.prototype,
    key,
    tracked(State.prototype, key, {
      enumerable: true,
      configurable: true,
      writable: true,
      initializer: initial,
    }),
  )

export interface TillServiceInstance<M extends TypedManifest> {
  readonly manifest: M
  /** The public keys, typed. Tracked: a live update re-renders what reads it. */
  readonly public: TillPublicOf<M>
  /** The version of the config of the last live update, if one came. */
  readonly version: string | undefined
  /** Applies a till-config document. Returns false if the message is not one. */
  apply(message: unknown): boolean
  /** Sets the public config (JSON values). For tests: see @till-ts/ember/test-support. */
  setConfig(config: unknown): void
  /** Takes live updates from the room `till/<environment>`. Ends when the service is destroyed. */
  connect(subscribe: Subscribe, environment: string): () => void
}

/**
 * The class of the till service for a manifest. `config` is the public config: the default
 * export of `virtual:till/public` (@till-ts/vite), or, with no argument, the till-public tag
 * of the page.
 */
export function tillService<M extends TypedManifest>(
  manifest: M,
  config?: unknown,
): TillServiceClass<M> {
  return class TillService extends Service implements TillServiceInstance<M> {
    readonly manifest = manifest
    #state = new State()
    #ends = new Set<() => void>()

    constructor(owner?: unknown) {
      super(owner)
      this.setConfig(config ?? readPublicTag())
    }

    get public(): TillPublicOf<M> {
      return this.#state.values as TillPublicOf<M>
    }

    get version(): string | undefined {
      return this.#state.version
    }

    setConfig(next: unknown): void {
      const read = readPublicConfig(manifest, next)
      if (read.rejected.length > 0)
        console.warn(
          `Till: ${read.rejected.join(', ')} not used: the value does not have the type of this build. Ship the code first, then the value.`,
        )
      this.#state.values = Object.freeze(read.values)
    }

    apply(message: unknown): boolean {
      const doc = parseConfigDocument(message)
      if (!doc) return false
      this.setConfig(doc.values)
      this.#state.version = doc.version
      return true
    }

    connect(subscribe: Subscribe, environment: string): () => void {
      const unsubscribe = subscribe(`till/${environment}`, message => {
        const doc = parseConfigDocument(message)
        if (doc && (doc.environment === undefined || doc.environment === environment))
          this.apply(message)
      })
      const end = () => {
        this.#ends.delete(end)
        unsubscribe()
      }
      this.#ends.add(end)
      return end
    }

    override willDestroy(): void {
      for (const end of [...this.#ends]) end()
      super.willDestroy()
    }
  }
}

/** The class that {@link tillService} gives. An app's service extends it. */
export interface TillServiceClass<M extends TypedManifest> {
  new (owner?: unknown): Service & TillServiceInstance<M>
}

export type TillService<M extends TypedManifest> = Service & TillServiceInstance<M>
