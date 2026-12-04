// Launcher for the scenario factory CLI (lib/factory/cli.ts, ADR-016).
//   npm run factory -- "<event name>" [--date YYYY-MM-DD] [--id ABC-16] [--dry-run] [--out DIR]
// The library is TypeScript with the app's "@/" imports, so it is loaded through jiti
// (a TypeScript loader) with the same aliases as vitest.config.ts. `server-only` is
// stubbed: this is an offline developer tool, not the Next.js client bundle.
// Written by Claude (2026-12-04).
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const jiti = createJiti(import.meta.url, {
  alias: { '@': root.replace(/[\/]$/, ''), 'server-only': fileURLToPath(new URL('../test/server-only-stub.ts', import.meta.url)) },
})
const { main } = await jiti.import('../lib/factory/cli.ts')
process.exitCode = await main(process.argv.slice(2), process.cwd())
