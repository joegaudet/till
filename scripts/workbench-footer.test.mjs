// The copy of the shared Ember Workbench footer kit in scripts/workbench-footer/ has no hand edit
// (its lock matches). This site has no footer targets: scripts/build-site.mjs writes the footer
// of each page, and scripts/site.test.mjs checks that each page is current. To update the kit,
// run `node scripts/workbench-footer/footer.mjs --from <the kit folder or its raw URL>`.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const kit = new URL('./workbench-footer/footer.mjs', import.meta.url)

test('the Ember Workbench footer is current on each page', async () => {
  assert.ok(existsSync(kit), 'scripts/workbench-footer/ is missing')
  const { check } = await import(kit.href)
  assert.deepEqual(check(root), [])
})
