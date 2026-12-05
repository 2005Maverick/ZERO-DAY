import fs from 'node:fs'
import path from 'node:path'
import { createGroqCaller } from '@/lib/agents/model'
import { withRetry } from '@/lib/agents/retry'
import { StageError } from './llm'
import { runFactory, type FactoryInput } from './pipeline'
import { isoDate, type FetchLike } from './yahoo'
import { renderManifest, renderReview, writeScenario, type FactoryMeta } from './writer'

// ============================================================================
// `npm run factory -- "<event name>" [--date YYYY-MM-DD] [--id BRX-16]
//                    [--dry-run] [--out DIR] [--force] [--no-register]`
// Runs the scenario factory (ADR-016). --dry-run runs every stage (live model and
// Yahoo) but writes nothing into the app; with --out it writes the four files
// there for inspection. Exit codes: 0 ok, 1 a stage failed, 2 validation failed,
// 64 bad usage. Written by Claude (2026-12-04).
// ============================================================================

export interface CliArgs extends FactoryInput { dryRun: boolean; out?: string; force: boolean; register: boolean }

export const USAGE = 'usage: npm run factory -- "<event name>" [--date YYYY-MM-DD] [--id ABC-16] [--dry-run] [--out DIR] [--force] [--no-register]'

export function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { eventName: '', dryRun: false, force: false, register: true }
  const rest: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const value = () => {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`)
      return v
    }
    if (a === '--date') args.date = value()
    else if (a === '--id') args.id = value()
    else if (a === '--out') args.out = value()
    else if (a === '--dry-run') args.dryRun = true
    else if (a === '--force') args.force = true
    else if (a === '--no-register') args.register = false
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`)
    else rest.push(a)
  }
  args.eventName = rest.join(' ').trim()
  if (!args.eventName) throw new Error('give an event name')
  if (args.date !== undefined && !isoDate(args.date)) throw new Error(`--date "${args.date}" is not YYYY-MM-DD`)
  return args
}

/** GROQ_API_KEY_1, _2, … in order; values are never printed. */
export function groqKeys(env: NodeJS.ProcessEnv): string[] {
  return Object.keys(env).filter(k => /^GROQ_API_KEY_\d+$/.test(k))
    .sort((a, b) => Number(a.split('_').pop()) - Number(b.split('_').pop()))
    .map(k => env[k] ?? '').filter(Boolean)
}

export async function main(argv: string[], root = process.cwd()): Promise<number> {
  let args: CliArgs
  try { args = parseArgs(argv) } catch (err) {
    console.error(`${err instanceof Error ? err.message : String(err)}\n${USAGE}`)
    return 64
  }
  const envFile = path.join(root, '.env.local')
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile)
  const keys = groqKeys(process.env)
  if (keys.length === 0) { console.error('No GROQ_API_KEY_<n> in the environment or .env.local'); return 1 }

  const now = new Date()
  try {
    // An offline tool can wait out the free tier's per-minute token limit (429 + retry-after).
    const model = withRetry(createGroqCaller({ keys }), { maxRetries: 4, baseDelayMs: 2000, maxDelayMs: 30_000, maxRetryAfterMs: 30_000 }, {
      onRetry: ({ retry, delayMs, error }) => console.log(`    retry ${retry} in ${Math.round(delayMs / 1000)} s (${error.kind})`),
    })
    const result = await runFactory(args, { model, fetchImpl: fetch as unknown as FetchLike, now, log: l => console.log(l) })
    const { draft, validation, modelId } = result
    const meta: FactoryMeta = { eventName: args.eventName, modelId, generatedOn: now.toISOString().slice(0, 10) }
    for (const w of validation.warnings) console.log(`  warning: ${w}`)
    for (const e of validation.errors) console.error(`  ERROR: ${e}`)
    console.log(`\n${draft.manifest.id} · ${draft.manifest.label}\n${draft.manifest.news.map(n => `  ${n.fireAt}m ${n.headline} [${n.source}]`).join('\n')}`)

    if (args.dryRun) {
      if (args.out) {
        fs.mkdirSync(args.out, { recursive: true })
        fs.writeFileSync(path.join(args.out, 'manifest.ts'), renderManifest(draft.manifest, meta))
        fs.writeFileSync(path.join(args.out, 'daily.json'), JSON.stringify(draft.daily, null, 2) + '\n')
        fs.writeFileSync(path.join(args.out, 'volatility.json'), JSON.stringify(draft.vol, null, 2) + '\n')
        fs.writeFileSync(path.join(args.out, 'REVIEW.md'), renderReview(draft, validation, meta))
        console.log(`dry run: wrote the draft to ${args.out}`)
      } else console.log('dry run: nothing written')
      return validation.errors.length ? 2 : 0
    }
    if (validation.errors.length) { console.error('validation failed: nothing written'); return 2 }
    const written = writeScenario(draft, validation, meta, { root, force: args.force, register: args.register })
    console.log(`wrote ${written.files.join(', ')}${written.registered ? '; registered in lib/engine/scenarios.ts' : ''}`)
    console.log('Next: review REVIEW.md, then run npx vitest run lib/data/scenarios')
    return 0
  } catch (err) {
    console.error(err instanceof StageError ? `stage failed: ${err.message}` : `failed: ${err instanceof Error ? err.message : String(err)}`)
    return 1
  }
}
