/**
 * src/hooks/use-suggestions-engine.ts
 *
 * Encapsulates suggestion generation logic (Story 2.6).
 * Previously in useGenerationEngine.generateSuggestions() and App.tsx.
 *
 * Exposes:
 *   - suggestions: Suggestion[]              — current suggestions list
 *   - setSuggestions                         — allows App.tsx to clear suggestions
 *   - generateSuggestions(generation)        — fires LLM call with 3s cooldown
 *   - isLoadingSuggestions: boolean          — true while generating
 *
 * Task 2 (Story 2.7): uses parseSuggestions() from @/lib/response-parser
 * instead of raw JSON.parse(extractJSON(...)).
 */

import { useState } from 'react'
import type { Generation, Suggestion, CallLLMOptions } from '@/types'
import { buildSuggestionPrompt } from '@/lib/prompt-builders'
import { parseSuggestions } from '@/lib/response-parser'
import { logLLMCall, measureLLMCall } from '@/lib/observability'
import type { ModelConfig } from '@/lib/model-router'
import { resolveModelId } from '@/lib/model-router'

// ── Rate-limit cooldown ────────────────────────────────────────────────────────
// Fixed pre-emptive pause between the main generation call and the suggestion
// call, to avoid back-to-back requests hitting the same rate-limit window.
const SUGGESTION_COOLDOWN_MS = 3000

// ── Fallback suggestions ───────────────────────────────────────────────────────
// Shown when the LLM call fails or returns unparseable output.
const FALLBACK_SUGGESTIONS: Suggestion[] = [
  { id: '1', title: 'Add animations', description: 'Add smooth CSS transitions and micro-interactions' },
  { id: '2', title: 'Improve accessibility', description: 'Add ARIA labels and keyboard navigation' },
  { id: '3', title: 'Add error handling', description: 'Implement comprehensive error boundaries' },
]

export interface UseSuggestionsEngineOptions {
  callLLM: (options: CallLLMOptions) => Promise<string>
  modelConfigs?: ModelConfig[]
  selectedConfigId?: string
}

export function useSuggestionsEngine({ callLLM, modelConfigs = [], selectedConfigId = '' }: UseSuggestionsEngineOptions) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false)

  const generateSuggestions = async (generation: Generation): Promise<void> => {
    setIsLoadingSuggestions(true)

    // Rate-limit buffer — wait before firing back-to-back LLM calls
    await new Promise(resolve => setTimeout(resolve, SUGGESTION_COOLDOWN_MS))

    try {
      // Story 3.4: suggestions use 'minimal' context — app summary + file paths only
      const suggestMessages = [
          {
            role: 'user' as const,
            content: buildSuggestionPrompt({
              originalPrompt: generation.prompt,
              fileList: generation.files.map(f => f.path),
            }),
          },
        ]
      const suggestLengthChars = suggestMessages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0)

      const stopSuggest = measureLLMCall()
      let suggestResult = ''
      let suggestError: string | undefined
      try {
        suggestResult = await callLLM({
          mode: 'json',
          messages: suggestMessages,
          task: 'suggest',
        })
      } catch (err) {
        suggestError = err instanceof Error ? err.message : String(err)
        throw err
      } finally {
        logLLMCall({
          model: resolveModelId(modelConfigs, selectedConfigId, 'suggest'),
          task: 'suggest',
          promptLengthChars: suggestLengthChars,
          responseLengthChars: suggestResult.length,
          durationMs: stopSuggest(),
          error: suggestError,
        })
      }

      // Story 2.7 Task 2: use parseSuggestions() from response-parser.ts
      // instead of raw JSON.parse(extractJSON(...))
      const parsed = parseSuggestions(suggestResult)
      setSuggestions(parsed)
    } catch {
      // Non-critical — show fallback suggestions so UI never shows empty list
      setSuggestions(FALLBACK_SUGGESTIONS)
    } finally {
      setIsLoadingSuggestions(false)
    }
  }

  return { suggestions, setSuggestions, generateSuggestions, isLoadingSuggestions }
}
