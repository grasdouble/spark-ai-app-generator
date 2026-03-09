# Story 2.7: Create response-parser.ts service

Status: ready-for-dev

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

- [ ] Task 1: Complete `src/lib/response-parser.ts` with all 3 parsers (AC: #1, #2, #3)
  - [ ] Ensure `parseGenerationOutput` is complete (may already exist from Story 1.3)
  - [ ] Implement `parseRefinementOutput(raw: string): TemplateFile[]` — parses `{ "changes": [...] }` format
  - [ ] Implement `parseSuggestions(raw: string): Suggestion[]` — parses `{ "suggestions": [...] }` format
  - [ ] Ensure `extractJSON` is exported from this module
  - [ ] All three throw descriptive errors on malformed input
- [ ] Task 2: Update hooks to use parsers from response-parser.ts (AC: #4)
  - [ ] `useGenerationEngine` imports and uses `parseGenerationOutput` and `parseRefinementOutput`
  - [ ] `useSuggestionsEngine` imports and uses `parseSuggestions`
  - [ ] Verify App.tsx has zero parsing logic (no JSON.parse, no extractJSON calls)
- [ ] Task 3: Write comprehensive unit tests for all 3 parsers (AC: #1, #2, #3)
  - [ ] `parseGenerationOutput`: valid JSON → TemplateFile[]; missing files → throws; empty files → throws; .ts+JSX → .tsx normalization
  - [ ] `parseRefinementOutput`: valid changes JSON → TemplateFile[]; missing changes key → throws; empty changes → throws
  - [ ] `parseSuggestions`: valid suggestions JSON → Suggestion[]; missing suggestions → throws; adds id to each suggestion
  - [ ] All parsers: JSON wrapped in markdown fences → still parsed correctly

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

### File List

### Change Log
