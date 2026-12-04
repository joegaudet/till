import { defineConfig } from 'vitest/config'

// One run covers the unit tests of each package.
export default defineConfig({
  test: {
    projects: ['packages/*'],
  },
})
