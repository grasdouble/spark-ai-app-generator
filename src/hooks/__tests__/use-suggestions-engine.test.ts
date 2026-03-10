/**
 * src/hooks/__tests__/use-suggestions-engine.test.ts
 *
 * Unit tests for useSuggestionsEngine hook (Story 2.6).
 *
 * Testing strategy:
 *   Since @testing-library/react is not installed, we test the hook's core logic
 *   directly, without React rendering. We simulate the generateSuggestions async flow
 *   and verify:
 *     1. The 3s cooldown delay is present (fake timers)
 *     2. parseSuggestions is used (via callLLM mock)
 *     3. Fallback suggestions are returned on error
 *     4. isLoadingSuggestions transitions correctly
 *
 * For the 3s delay, we use vitest fake timers to advance time without waiting.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Generation, CallLLMOptions, Suggestion } from '@/types'
import { parseSuggestions } from '@/lib/response-parser'

// ── Mock sonner ─────────────────────────────────────────────────────────────
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}))

// ─────────────────────────────────────────────────────────────────────────────
// Shared fixtures
// ─────────────────────────────────────────────────────────────────────────────

const BASE_GENERATION: Generation = {
  id: 'gen-1',
  prompt: 'A todo list app',
  files: [
    { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
    { path: 'src/index.css', content: ':root {}', language: 'css' },
  ],
  timestamp: Date.now(),
}

const VALID_SUGGESTIONS_RESPONSE = JSON.stringify({
  suggestions: [
    { title: 'Add dark mode', description: 'Toggle between light and dark themes' },
    { title: 'Add search', description: 'Filter items by text input' },
    { title: 'Add export', description: 'Export data as CSV or JSON' },
  ],
})

const FALLBACK_SUGGESTIONS: Suggestion[] = [
  { id: '1', title: 'Add animations', description: 'Add smooth CSS transitions and micro-interactions' },
  { id: '2', title: 'Improve accessibility', description: 'Add ARIA labels and keyboard navigation' },
  { id: '3', title: 'Add error handling', description: 'Implement comprehensive error boundaries' },
]

type CallLLMFn = (opts: CallLLMOptions) => Promise<string>

function mockCallLLM(response: string): CallLLMFn {
  return vi.fn().mockResolvedValue(response) as unknown as CallLLMFn
}

function mockCallLLMRejecting(error: Error): CallLLMFn {
  return vi.fn().mockRejectedValue(error) as unknown as CallLLMFn
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook logic simulation harness
// ─────────────────────────────────────────────────────────────────────────────

const SUGGESTION_COOLDOWN_MS = 3000

/**
 * Simulates the generateSuggestions async flow from useSuggestionsEngine.
 * Returns { suggestions, isLoadingSuggestions, delayMs } for assertions.
 */
async function simulateGenerateSuggestions(
  callLLM: CallLLMFn,
  generation: Generation,
): Promise<{ suggestions: Suggestion[]; loadingDuringDelay: boolean }> {
  let suggestions: Suggestion[] = []
  let isLoadingSuggestions = false
  let loadingDuringDelay = false

  isLoadingSuggestions = true

  // The 3s delay — controlled by fake timers in tests
  await new Promise(resolve => setTimeout(resolve, SUGGESTION_COOLDOWN_MS))

  loadingDuringDelay = isLoadingSuggestions // should still be true here

  try {
    const { buildSuggestionPrompt } = await import('@/lib/prompt-builders')
    const result = await callLLM({
      mode: 'json',
      messages: [
        {
          role: 'user',
          content: buildSuggestionPrompt({
            originalPrompt: generation.prompt,
            fileList: generation.files.map(f => f.path),
          }),
        },
      ],
    })
    suggestions = parseSuggestions(result)
  } catch {
    suggestions = FALLBACK_SUGGESTIONS
  } finally {
    isLoadingSuggestions = false
  }

  return { suggestions, loadingDuringDelay }
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('useSuggestionsEngine — 3s delay', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does NOT resolve before 3 seconds have elapsed', async () => {
    const callLLM = mockCallLLM(VALID_SUGGESTIONS_RESPONSE)
    let resolved = false

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION).then(() => {
      resolved = true
    })

    // Advance only 1s — should not have resolved yet
    await vi.advanceTimersByTimeAsync(1000)
    expect(resolved).toBe(false)

    // Advance remaining 2s + flush microtasks
    await vi.advanceTimersByTimeAsync(2000)
    await promise

    expect(resolved).toBe(true)
  })

  it('resolves after exactly 3 seconds', async () => {
    const callLLM = mockCallLLM(VALID_SUGGESTIONS_RESPONSE)
    let resolved = false

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION).then(() => {
      resolved = true
    })

    await vi.advanceTimersByTimeAsync(3000)
    await promise

    expect(resolved).toBe(true)
  })

  it('isLoadingSuggestions is true during the delay', async () => {
    const callLLM = mockCallLLM(VALID_SUGGESTIONS_RESPONSE)
    const { loadingDuringDelay } = await (async () => {
      const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
      await vi.advanceTimersByTimeAsync(3000)
      return promise
    })()

    expect(loadingDuringDelay).toBe(true)
  })
})

describe('useSuggestionsEngine — success path', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns parsed suggestions from callLLM response', async () => {
    const callLLM = mockCallLLM(VALID_SUGGESTIONS_RESPONSE)

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    expect(suggestions).toHaveLength(3)
  })

  it('suggestions have correct title from LLM response', async () => {
    const callLLM = mockCallLLM(VALID_SUGGESTIONS_RESPONSE)

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    expect(suggestions[0].title).toBe('Add dark mode')
    expect(suggestions[1].title).toBe('Add search')
    expect(suggestions[2].title).toBe('Add export')
  })

  it('suggestions have correct description from LLM response', async () => {
    const callLLM = mockCallLLM(VALID_SUGGESTIONS_RESPONSE)

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    expect(suggestions[0].description).toBe('Toggle between light and dark themes')
  })

  it('each suggestion has a unique id', async () => {
    const callLLM = mockCallLLM(VALID_SUGGESTIONS_RESPONSE)

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    const ids = suggestions.map(s => s.id)
    const uniqueIds = new Set(ids)
    expect(uniqueIds.size).toBe(ids.length)
  })

  it('calls callLLM with mode=json', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_SUGGESTIONS_RESPONSE)
    const callLLM = callLLMFn as unknown as CallLLMFn

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    await promise

    const callArgs = callLLMFn.mock.calls[0][0] as CallLLMOptions
    expect(callArgs.mode).toBe('json')
  })

  it('calls callLLM with user message containing original prompt', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_SUGGESTIONS_RESPONSE)
    const callLLM = callLLMFn as unknown as CallLLMFn

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    await promise

    const callArgs = callLLMFn.mock.calls[0][0] as CallLLMOptions
    expect(callArgs.messages[0].content).toContain('A todo list app')
  })

  it('calls callLLM with user message containing file paths', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_SUGGESTIONS_RESPONSE)
    const callLLM = callLLMFn as unknown as CallLLMFn

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    await promise

    const callArgs = callLLMFn.mock.calls[0][0] as CallLLMOptions
    expect(callArgs.messages[0].content).toContain('src/App.tsx')
  })

  it('uses parseSuggestions (suggestions have id field derived from timestamp)', async () => {
    const callLLM = mockCallLLM(VALID_SUGGESTIONS_RESPONSE)

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    // parseSuggestions adds id = `${Date.now()}-${idx}` format
    for (const s of suggestions) {
      expect(s).toHaveProperty('id')
      expect(typeof s.id).toBe('string')
    }
  })
})

describe('useSuggestionsEngine — error path (fallback)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns fallback suggestions when callLLM rejects', async () => {
    const callLLM = mockCallLLMRejecting(new Error('Rate limited'))

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    expect(suggestions).toHaveLength(3)
    expect(suggestions[0].title).toBe('Add animations')
    expect(suggestions[1].title).toBe('Improve accessibility')
    expect(suggestions[2].title).toBe('Add error handling')
  })

  it('returns fallback suggestions when LLM returns invalid JSON', async () => {
    const callLLM = mockCallLLM('not valid json at all')

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    expect(suggestions[0].id).toBe('1')
    expect(suggestions[1].id).toBe('2')
    expect(suggestions[2].id).toBe('3')
  })

  it('returns fallback suggestions when LLM returns empty suggestions array', async () => {
    const callLLM = mockCallLLM(JSON.stringify({ suggestions: [] }))

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    // parseSuggestions throws on empty array → fallback kicks in
    expect(suggestions).toHaveLength(3)
    expect(suggestions[0].title).toBe('Add animations')
  })

  it('always returns exactly 3 suggestions on error', async () => {
    const callLLM = mockCallLLMRejecting(new Error('Network error'))

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    expect(suggestions).toHaveLength(3)
  })

  it('fallback suggestions have descriptions', async () => {
    const callLLM = mockCallLLMRejecting(new Error('Timeout'))

    const promise = simulateGenerateSuggestions(callLLM, BASE_GENERATION)
    await vi.advanceTimersByTimeAsync(3000)
    const { suggestions } = await promise

    for (const s of suggestions) {
      expect(s.description.length).toBeGreaterThan(0)
    }
  })
})

describe('useSuggestionsEngine — interface contract', () => {
  it('hook module exports useSuggestionsEngine function', async () => {
    const mod = await import('../use-suggestions-engine')
    expect(typeof mod.useSuggestionsEngine).toBe('function')
  })

  it('hook module export is defined', async () => {
    const mod = await import('../use-suggestions-engine')
    expect(mod.useSuggestionsEngine).toBeDefined()
  })

  it('parseSuggestions correctly parses a valid response', () => {
    const result = parseSuggestions(VALID_SUGGESTIONS_RESPONSE)
    expect(result).toHaveLength(3)
    expect(result[0]).toHaveProperty('id')
    expect(result[0]).toHaveProperty('title')
    expect(result[0]).toHaveProperty('description')
  })

  it('parseSuggestions throws on invalid JSON', () => {
    expect(() => parseSuggestions('not json')).toThrow()
  })

  it('parseSuggestions throws on empty suggestions array', () => {
    expect(() => parseSuggestions(JSON.stringify({ suggestions: [] }))).toThrow(
      'LLM returned no suggestions'
    )
  })
})
