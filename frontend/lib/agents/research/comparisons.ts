// ============================================================================
// Direction check for explicit numeric comparisons (2026-12-05, ADR-017 follow-up).
// Grounding (grounding.ts) checks where a number came from, not what is said about
// it. Seen live: "the price of 1137.64 is below the 20-minute SMA of 1137.08":
// both numbers real, the claim false. This finds "A <comparator> B" where both
// sides are plain numbers and the stated direction contradicts them.
//
// Deliberately conservative: it only reads forms it can parse reliably, and skips
//   - percentages on either side ("0.9% below the SMA" is a distance, not a comparison);
//   - a number that is a window length ("the 20-minute SMA": 20 is not the value);
//   - equal values, and anything with other numbers between A and the comparator.
// A miss is acceptable; a false rejection costs a repair, so the forms are narrow.
// Written by Claude (2026-12-05).
// ============================================================================

const NUM = String.raw`\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?|\d+(?:\.\d+)?`
const DASH_CHARS = String.raw`\-‐‑‒–`
const DASH = `[${DASH_CHARS}]`
const UNIT = String.raw`(?:minute|min|hour|hr|day|week|month|bar|period|session)s?`
const LINK = String.raw`(?:is|are|was|were|sits|stays|remains|trades|trading|closed|now|still|just|slightly|currently|well|only|right)`
const BELOW = ['below', 'under', 'lower than', 'less than']
const ABOVE = ['above', 'over', 'higher than', 'greater than', 'more than']

// A [,]  [link words]  comparator  [the/its]  [up to 5 words, window lengths allowed]  [of|at]  B
const PATTERN = new RegExp(
  String.raw`(?<![\d.,])(${NUM})(?!\s*%|${DASH}|\s+${UNIT}\b|[\d.,]*\d)` +
  String.raw`,?\s+(?:${LINK}\s+){0,3}` +
  String.raw`(${[...BELOW, ...ABOVE].map(c => c.replace(' ', String.raw`\s+`)).join('|')})\s+` +
  String.raw`(?:(?:the|its|their|a|an)\s+)?` +
  String.raw`(?:(?:\d+\s*${DASH}?\s*${UNIT}|[A-Za-z][\w'${DASH_CHARS}]*)\s+){0,5}?` +
  String.raw`(?:(?:of|at)\s+)?` +
  String.raw`(?:[₹$]\s?)?(${NUM})(?!\s*%|${DASH}|\s+${UNIT}\b|[\d]|\.\d)`,
  'gi',
)

const toNumber = (raw: string) => Number(raw.replace(/,/g, ''))

/** Explicit comparisons whose direction is wrong, as written (e.g. "1137.64 is below … 1137.08"). */
export function wrongComparisons(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(PATTERN)) {
    const [whole, rawA, comparator, rawB] = m
    const a = toNumber(rawA)
    const b = toNumber(rawB)
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) continue
    const word = comparator.toLowerCase().replace(/\s+/g, ' ')
    const saysBelow = BELOW.includes(word)
    if (saysBelow ? a > b : a < b) out.push(whole.replace(/\s+/g, ' ').trim())
  }
  return out
}

/** A message the model can act on, or null. */
export function comparisonProblem(text: string): string | null {
  const wrong = wrongComparisons(text)
  return wrong.length
    ? `These comparisons have the wrong direction: ${wrong.map(w => `"${w}"`).join('; ')}. Check which number is larger before writing above/below.`
    : null
}
