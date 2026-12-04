import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

const shim = (file: string) => fileURLToPath(new URL(`./tests/shims/${file}`, import.meta.url))

export default defineConfig({
  test: { name: 'ember' },
  resolve: {
    alias: {
      '@ember/service': shim('service.ts'),
      '@glimmer/tracking': shim('tracking.ts'),
    },
  },
})
