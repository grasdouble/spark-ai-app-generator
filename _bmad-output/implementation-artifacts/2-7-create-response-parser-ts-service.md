# Story 2.7: Create response-parser.ts service

Status: review

## Story

As a developer,
I want a `src/lib/response-parser.ts` service,
so that all LLM response parsing is centralized and App.tsx contains zero parsing logic.

## Acceptance Criteria

1. `parseGenerationOutput(raw)` returns a `TemplateFile[]` array parsed from JSON
2. `parseRefinementOutput(raw)` returns only the changed files as a `TemplateFile[]`
3. `parseSuggestions(raw)` returns a `Suggestion[]` array
4. All three parsers are imported by hooks — not by App.tsx directly

## Tasks / Subtasks

- [x] Task 1: Complete `src/lib/response-parser.ts` with all 3 parsers (AC: #1, #2, #3)
  - [x] Ensure `parseGenerationOutput` is complete (may already exist from Story 1.3)
  - [x] Implement `parseRefinementOutput(raw: string): TemplateFile[]` — parses `{ "changes": [...] }` format
  - [x] Implement `parseSuggestions(raw: string): Suggestion[]` — parses `{ "suggestions": [...] }` format
  - [x] Ensure `extractJSON` is exported from this module
  - [x] All three throw descriptive errors on malformed input
- [x] Task 2: Update hooks to use parsers from response-parser.ts (AC: #4)
  - [x] `useGenerationEngine` imports and uses `parseGenerationOutput` and `parseRefinementOutput`
  - [x] `useSuggestionsEngine` imports and uses `parseSuggestions`
  - [x] Verify App.tsx has zero parsing logic (no JSON.parse, no extractJSON calls for LLM responses)
- [x] Task 3: Write comprehensive unit tests for all 3 parsers (AC: #1, #2, #3)
  - [x] `parseGenerationOutput`: valid JSON → TemplateFile[]; missing files → throws; empty files → throws; .ts+JSX → .tsx normalization
  - [x] `parseRefinementOutput`: valid changes JSON → TemplateFile[]; missing changes key → throws; empty changes → throws
  - [x] `parseSuggestions`: valid suggestions JSON → Suggestion[]; missing suggestions → throws; adds id to each suggestion
  - [x] All parsers: JSON wrapped in markdown fences → still parsed correctly

## Dev Notes

### Current State

Story 1.3 may have already created `src/lib/response-parser.ts` with `parseGenerationOutput`. This story completes it with `parseRefinementOutput` and `parseSuggestions`, and ensures all hooks use it.

### Complete Implementation

```typescript
// src/lib/response-parser.ts

import type { TemplateFile } from '@/lib/template-loader'
import type { GenerationOutput, RefinementOutput, Suggestion } from '@/types'

export function extractJSON(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
  return fenced ? fenced[1].trim() : raw.trim()
}

function ext2lang(p: string): string {
  const ext = p.split('.').pop() ?? ''
  return ['tsx', 'ts'].includes(ext) ? 'typescript' : ext === 'css' ? 'css' : ext === 'html' ? 'html' : 'text'
}

function normalizePath(path: string, content: string): string {
  const hasJSX = /<[A-Za-z][A-Za-z0-9.]*[\s/>]/.test(content)
  return path.endsWith('.ts') && !path.endsWith('.tsx') && hasJSX ? path + 'x' : path
}

export function parseGenerationOutput(raw: string): TemplateFile[] {
  const cleaned = extractJSON(raw)
  let data: GenerationOutput
  try {
    data = JSON.parse(cleaned) as GenerationOutput
  } catch (e) {
    throw new Error(`LLM response is not valid JSON: ${(e as Error).message}`)
  }
  if (!data.files || !Array.isArray(data.files) || data.files.length === 0) {
    throw new Error(`LLM returned no files. Response: ${cleaned.slice(0, 200)}`)
  }
  return data.files.map(({ path, content }) => {
    const normalizedPath = normalizePath(path, content)
    return { path: normalizedPath, content, language: ext2lang(normalizedPath) }
  })
}

export function parseRefinementOutput(raw: string): TemplateFile[] {
  const cleaned = extractJSON(raw)
  let data: RefinementOutput
  try {
    data = JSON.parse(cleaned) as RefinementOutput
  } catch (e) {
    throw new Error(`Refinement response is not valid JSON: ${(e as Error).message}`)
  }
  if (!data.changes || !Array.isArray(data.changes) || data.changes.length === 0) {
    throw new Error(`LLM returned no changes. Response: ${cleaned.slice(0, 200)}`)
  }
  return data.changes.map(({ path, content }) => {
    const normalizedPath = normalizePath(path, content)
    return { path: normalizedPath, content, language: ext2lang(normalizedPath) }
  })
}

export function parseSuggestions(raw: string): Suggestion[] {
  const cleaned = extractJSON(raw)
  let data: { suggestions: Array<{ title: string; description: string }> }
  try {
    data = JSON.parse(cleaned)
  } catch (e) {
    throw new Error(`Suggestions response is not valid JSON: ${(e as Error).message}`)
  }
  if (!data.suggestions || !Array.isArray(data.suggestions) || data.suggestions.length === 0) {
    throw new Error('LLM returned no suggestions')
  }
  return data.suggestions.map((s, idx) => ({
    id: `${Date.now()}-${idx}`,
    title: s.title,
    description: s.description
  }))
}
```

### Dependency Notes

- **Requires Story 1.1** (`GenerationOutput`, `RefinementOutput` types)
- **Requires Story 1.3** (partial `response-parser.ts` already created — extend it)
- **Requires Stories 2.5 and 2.6** (hooks must exist to import parsers)
- After this story, `extractJSON` should be removed from App.tsx (it moves here)

### Project Structure Notes

- Modified/completed: `src/lib/response-parser.ts`
- Modified: `src/hooks/use-generation-engine.ts` — imports `parseGenerationOutput`, `parseRefinementOutput`
- Modified: `src/hooks/use-suggestions-engine.ts` — imports `parseSuggestions`
- Modified: `src/App.tsx` — removes any remaining `extractJSON` or JSON.parse calls for LLM responses

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-2.7]
- [Source: src/types/index.ts] — `GenerationOutput`, `RefinementOutput` from Story 1.1
- [Source: src/App.tsx#extractJSON lines ~187–190]
- [Source: src/App.tsx#generateSuggestions JSON.parse line ~367]

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

### Completion Notes List

**Partial implementation — 2026-03-09**
- Task 1 (parseSuggestions) : `parseSuggestions()` ajouté à `src/lib/response-parser.ts`. Import du type `Suggestion` ajouté. Fonctions `parseGenerationOutput`, `parseRefinementOutput`, `extractJSON` non modifiées.
- Task 2 (hooks) : NON implémenté — sera fait en Story 2.6.
- Task 3 (tests parseSuggestions) : 6 tests unitaires créés dans `src/lib/__tests__/response-parser-suggestions.test.ts`, tous passent (6/6).
- Régression complète : 69/69 tests passent, 0 régression.

**Task 2 complétée — 2026-03-10**
- `useGenerationEngine` : import `extractJSON` remplacé par `parseSuggestions`. La méthode interne `generateSuggestions` utilisait `JSON.parse(extractJSON(result))` — remplacé par `parseSuggestions(result)`.
- `useSuggestionsEngine` (Story 2.6) : créé avec import direct de `parseSuggestions` depuis `@/lib/response-parser`.
- `App.tsx` : vérifié — les 2 `JSON.parse` restants concernent (1) le cache models localStorage et (2) le décodage des chunks SSE, ni l'un ni l'autre n'est une réponse LLM. Aucun `extractJSON` en dehors des hooks.

### File List

- `src/lib/response-parser.ts` (modifié — ajout `parseSuggestions`, import `Suggestion`)
- `src/lib/__tests__/response-parser-suggestions.test.ts` (nouveau — 6 tests unitaires)
- `src/hooks/use-generation-engine.ts` (modifié — `JSON.parse(extractJSON(...))` → `parseSuggestions()`)
- `src/hooks/use-suggestions-engine.ts` (nouveau — importe `parseSuggestions`)

### Change Log

2026-03-09 — Partial Story 2.7: added parseSuggestions() to response-parser.ts with unit tests
2026-03-10 — Story 2.7 Task 2: all hooks now use response-parser.ts parsers; no raw JSON.parse for LLM responses anywhere in the hook layer
