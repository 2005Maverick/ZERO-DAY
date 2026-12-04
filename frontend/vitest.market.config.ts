import { defineConfig } from 'vitest/config'
import base from './vitest.config'

// The offline market-realism evaluation (ADR-015). Run with `npm run eval:market`.
// Deterministic, no network; writes docs/evidence/market-realism-2026-12-04.{md,json}.
export default defineConfig({
  ...base,
  test: { ...base.test, include: ['lib/**/*.eval.ts'], exclude: ['**/node_modules/**'] },
})
