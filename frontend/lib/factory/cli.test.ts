import { describe, it, expect } from 'vitest'
import { groqKeys, parseArgs } from './cli'

describe('factory CLI arguments', () => {
  it('parses an event name with options', () => {
    expect(parseArgs(['Brexit', 'referendum', '--date', '2016-06-24', '--id', 'BRX-16', '--dry-run'])).toEqual({
      eventName: 'Brexit referendum', date: '2016-06-24', id: 'BRX-16', dryRun: true, force: false, register: true,
    })
  })
  it.each([
    [[], /event name/],
    [['x', '--date'], /needs a value/],
    [['x', '--date', '24/06/2016'], /YYYY-MM-DD/],
    [['x', '--bogus'], /unknown option/],
  ])('rejects %j', (argv, problem) => {
    expect(() => parseArgs(argv)).toThrow(problem)
  })
  it('reads GROQ_API_KEY_<n> in numeric order', () => {
    expect(groqKeys({ NODE_ENV: 'test', GROQ_API_KEY_10: 'c', GROQ_API_KEY_2: 'b', GROQ_API_KEY_1: 'a', GROQ_API_KEY: 'x', OTHER: 'y' })).toEqual(['a', 'b', 'c'])
  })
})
