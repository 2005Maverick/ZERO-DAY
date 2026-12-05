import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': root,
      // `server-only` throws outside Next's server build; in tests it's a no-op.
      'server-only': fileURLToPath(new URL('./test/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts'],
    // Live tests call real APIs and cost tokens: run them with `npm run test:live`.
    exclude: ['**/node_modules/**', '**/*.live.test.ts'],
    // PGlite (in-memory Postgres) can take >10 s to start when the whole suite runs in parallel.
    hookTimeout: 60_000,
    // Each PGlite database test allocates a large buffer; unbounded parallelism ran a
    // 16 GB laptop out of memory ("Array buffer allocation failed"). CI can raise it.
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS ?? 4),
  },
})
