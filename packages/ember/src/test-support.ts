// @till-ts/ember/test-support: set the public config of a test. The helpers take the owner of
// the test, so they work with Harnessed, ember-qunit and the like.
//
//   setupTill(hooks, { CHECKOUT_MODE: 'embedded' })
//   setTillPublic(this.owner, { CHECKOUT_MODE: 'hosted' })
interface Owner {
  lookup(name: string): unknown
}
interface Hooks {
  beforeEach(callback: (this: { owner: Owner }) => void | Promise<void>): void
}

/** Sets the public config of the till service (JSON values, typed as the manifest says). */
export function setTillPublic(
  owner: Owner,
  config: Record<string, unknown>,
  service = 'service:till',
): void {
  const till = owner.lookup(service) as { setConfig?(config: unknown): void } | undefined
  if (!till?.setConfig)
    throw new Error(
      `Till: ${service} is not a till service. Define app/services/till.ts with tillService().`,
    )
  till.setConfig(config)
}

/** Sets the public config before each test of a module. */
export function setupTill(
  hooks: Hooks,
  config: Record<string, unknown>,
  service = 'service:till',
): void {
  hooks.beforeEach(function () {
    setTillPublic(this.owner, config, service)
  })
}
