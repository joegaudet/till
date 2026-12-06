import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts', 'src/test-support.ts'],
  format: ['esm'],
  target: 'es2022',
  sourcemap: true,
  treeshake: true,
  external: ['@ember/service', '@ember/destroyable', '@glimmer/tracking'],
})
