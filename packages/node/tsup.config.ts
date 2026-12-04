import { defineConfig } from 'tsup'

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/express.ts',
    'src/fastify.ts',
    'src/hono.ts',
    'src/nestjs.ts',
    'src/react-router.ts',
  ],
  format: ['esm'],
  target: 'es2022',
  sourcemap: true,
  treeshake: true,
})
