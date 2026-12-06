// The copy of the Ember Workbench release kit and release.yml must match release-kit.json and the
// lock. `release-kit.mjs --check` is the same check. After a change to the kit or to
// release-kit.json, run `node scripts/release-kit/release-kit.mjs` and commit the result.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { check } from './release-kit/release-kit.mjs'

test('the release kit is current', () => {
  assert.deepEqual(check(fileURLToPath(new URL('..', import.meta.url))), [])
})
