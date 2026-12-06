// A stand-in for @glimmer/tracking that counts the reads and writes of tracked fields.
export const log: string[] = []
export function tracked(_target: object, key: string, descriptor: { initializer?: () => unknown }) {
  const store = new WeakMap<object, unknown>()
  return {
    enumerable: true,
    configurable: true,
    get(this: object) {
      log.push(`get ${key}`)
      if (!store.has(this)) store.set(this, descriptor.initializer?.())
      return store.get(this)
    },
    set(this: object, value: unknown) {
      log.push(`set ${key}`)
      store.set(this, value)
    },
  }
}
