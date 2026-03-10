/**
 * src/lib/__tests__/token-estimator.test.ts
 *
 * Unit tests for the proactive token estimation utility.
 * Covers all exported functions and edge cases.
 */

import { describe, it, expect } from 'vitest'
import {
  CHARS_PER_TOKEN,
  estimateTokens,
  estimateMessagesTokens,
  chooseContextLevel,
} from '../token-estimator'

// ─────────────────────────────────────────────────────────────────────────────
// estimateTokens
// ─────────────────────────────────────────────────────────────────────────────

describe('estimateTokens', () => {
  it('returns 0 for an empty string', () => {
    expect(estimateTokens('')).toBe(0)
  })

  it('returns ceil(length / CHARS_PER_TOKEN) for a simple string', () => {
    // 4 chars → exactly 1 token
    expect(estimateTokens('abcd')).toBe(1)
    // 5 chars → ceil(5/4) = 2
    expect(estimateTokens('abcde')).toBe(2)
    // 8 chars → 2 tokens
    expect(estimateTokens('abcdefgh')).toBe(2)
    // 9 chars → ceil(9/4) = 3
    expect(estimateTokens('abcdefghi')).toBe(3)
  })

  it('CHARS_PER_TOKEN constant is 4', () => {
    expect(CHARS_PER_TOKEN).toBe(4)
  })

  it('handles a longer realistic prompt', () => {
    const text = 'Hello, I want to build a todo app with React and TypeScript.'
    expect(estimateTokens(text)).toBe(Math.ceil(text.length / 4))
  })

  it('handles a single character', () => {
    expect(estimateTokens('x')).toBe(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// estimateMessagesTokens
// ─────────────────────────────────────────────────────────────────────────────

describe('estimateMessagesTokens', () => {
  it('returns 0 for an empty messages array', () => {
    expect(estimateMessagesTokens([])).toBe(0)
  })

  it('returns 0 for messages with no content', () => {
    expect(estimateMessagesTokens([{ role: 'system' }, { role: 'user' }])).toBe(0)
  })

  it('sums token estimates across multiple messages', () => {
    const messages = [
      { role: 'system', content: 'abcd' },     // 1 token
      { role: 'user',   content: 'abcdefgh' }, // 2 tokens
    ]
    expect(estimateMessagesTokens(messages)).toBe(3)
  })

  it('handles messages with empty string content', () => {
    const messages = [
      { role: 'system', content: '' },
      { role: 'user',   content: 'hello' }, // ceil(5/4) = 2
    ]
    expect(estimateMessagesTokens(messages)).toBe(2)
  })

  it('handles messages with undefined content via fallback', () => {
    const messages = [
      { role: 'system' },
      { role: 'user', content: 'test' }, // ceil(4/4) = 1
    ]
    expect(estimateMessagesTokens(messages)).toBe(1)
  })

  it('accumulates tokens across many messages', () => {
    // 3 messages × 4 chars = 3 messages × 1 token = 3 total
    const messages = [
      { role: 'system', content: 'abcd' },
      { role: 'user',   content: 'efgh' },
      { role: 'assistant', content: 'ijkl' },
    ]
    expect(estimateMessagesTokens(messages)).toBe(3)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// chooseContextLevel
// ─────────────────────────────────────────────────────────────────────────────

describe('chooseContextLevel', () => {
  const limit = 8000
  const safeLimit = Math.floor(limit * 0.8) // 6400

  it("returns 'full' when estimated tokens are well within the safe limit", () => {
    expect(chooseContextLevel(1000, limit)).toBe('full')
  })

  it("returns 'full' when estimated tokens exactly equal the safe limit", () => {
    expect(chooseContextLevel(safeLimit, limit)).toBe('full')
  })

  it("returns 'standard' when estimated tokens are just above the safe limit", () => {
    expect(chooseContextLevel(safeLimit + 1, limit)).toBe('standard')
  })

  it("returns 'standard' when estimated tokens are between safe limit and model limit", () => {
    expect(chooseContextLevel(7000, limit)).toBe('standard')
  })

  it("returns 'standard' when estimated tokens exactly equal the model limit", () => {
    expect(chooseContextLevel(limit, limit)).toBe('standard')
  })

  it("returns 'minimal' when estimated tokens exceed the model limit", () => {
    expect(chooseContextLevel(limit + 1, limit)).toBe('minimal')
  })

  it("returns 'minimal' when estimated tokens are far above the model limit", () => {
    expect(chooseContextLevel(20000, limit)).toBe('minimal')
  })

  it('handles a limit of 0 gracefully — everything is over limit', () => {
    // safeLimit = floor(0 * 0.8) = 0; any positive count > 0 → 'minimal'
    expect(chooseContextLevel(0, 0)).toBe('full')   // 0 <= 0
    expect(chooseContextLevel(1, 0)).toBe('minimal') // 1 > 0
  })

  it('correctly applies 80% safety margin with a custom limit', () => {
    // limit = 10000 → safeLimit = 8000
    expect(chooseContextLevel(7999, 10000)).toBe('full')
    expect(chooseContextLevel(8000, 10000)).toBe('full')
    expect(chooseContextLevel(8001, 10000)).toBe('standard')
    expect(chooseContextLevel(9999, 10000)).toBe('standard')
    expect(chooseContextLevel(10000, 10000)).toBe('standard')
    expect(chooseContextLevel(10001, 10000)).toBe('minimal')
  })
})
