import { defineConfig } from 'tsup'

// JS only: `tsc --build` writes the declarations next to it.
export default defineConfig({
  entry: ['src/index.ts', 'src/manifest/index.ts'],
  format: ['esm'],
  target: 'es2022',
  sourcemap: true,
  treeshake: true,
})
