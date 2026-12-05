import { describe, it, expect } from 'vitest'
import { wrongComparisons } from './comparisons'

// The direction check (2026-12-05). Written by Claude (2026-12-05).

describe('wrongComparisons', () => {
  it.each([
    ['the price of 1137.64 is below the 20‑minute SMA of 1137.08', 1],         // the live case (non-breaking hyphen)
    ['the price of 1137.64 is below the 20-minute SMA of 1137.08', 1],
    ['1,148.37 is lower than 1,142.98', 1],
    ['RSI of 20.46 is above 30', 1],
    ['1137.64, below the VWAP of 1136.10', 1],
    ['the price 1137.64 is still under its day low of 1134.48', 1],
    ['1134.48 is greater than 1137.64', 1],
  ])('flags: %s', (text, n) => expect(wrongComparisons(text)).toHaveLength(n))

  it.each([
    'the price of 1137.64 is below the 60-minute SMA of 1147.95',              // correct
    'RSI of 20.46 is below 30, which is oversold',                             // correct
    'the price is 0.9% below its 60-minute SMA of 1147.95',                    // a percentage distance: skipped
    'the day high of 1188.8 is 4.3% above the current price of 1137.64',       // percentage: skipped
    'NIFTY is down 7.11% vs the previous close of 10451.45',                   // "vs": no direction stated
    'it is below the 20-minute SMA',                                            // only a window length
    '1137.64 is below 20 minutes ago',                                          // B is a time span
    'a 1137.64 close, the same as 1137.64 earlier',                             // no comparator
    'the price of 1137.64 equals 1137.64, neither above nor below',            // equal / no B
    'cash is 80,660.12, well above the 10,000 needed',                          // correct, with separators
  ])('passes: %s', text => expect(wrongComparisons(text)).toEqual([]))
})
