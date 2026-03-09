# Story 1.3: Replace parseFileBlocks() with a JSON response parser

Status: done

## Story

As a developer,
I want `parseFileBlocks()` removed and replaced with a JSON parser,
so that file extraction has zero regex heuristics and fails clearly when the LLM response is malformed.

## Acceptance Criteria

1. **Given** an LLM response is received **When** `parseGenerationOutput(raw)` is called **Then** it calls `JSON.parse()` on the response (after stripping optional markdown fences via `extractJSON()`)
2. `parseGenerationOutput(raw)` returns a `TemplateFile[]` array
3. It throws a descriptive error if `files` is missing or empty
4. It auto-normalizes `.ts` files containing JSX to `.tsx` (preserving existing logic)
5. The old `parseFileBlocks()` function is deleted from `App.tsx`

## Tasks / Subtasks

- [x] Task 1: Create `parseGenerationOutput` function (AC: #1, #2, #3, #4)
  - [x] Create `src/lib/response-parser.ts` (or add to existing lib)
  - [x] Implement `parseGenerationOutput(raw: string): TemplateFile[]`
  - [x] Call `extractJSON(raw)` first to strip optional markdown fences
  - [x] Call `JSON.parse()` on the cleaned string
  - [x] Validate that `data.files` is a non-empty array
  - [x] Throw `Error('LLM returned no files: ...')` with descriptive message if invalid
  - [x] Apply `.ts` → `.tsx` normalization for JSX-containing files (copy logic from `parseFileBlocks`)
  - [x] Derive `language` from file extension (copy `ext2lang` logic from `parseFileBlocks`)
- [x] Task 2: Update `App.tsx` to use `parseGenerationOutput` (AC: #5)
  - [x] Import `parseGenerationOutput` from `src/lib/response-parser.ts`
  - [x] Replace `parseFileBlocks(result)` call in `handleGenerate` with `parseGenerationOutput(result)`
  - [x] Move `extractJSON` helper from App.tsx to `response-parser.ts` (or keep in App.tsx temporarily)
  - [x] Delete `parseFileBlocks` function from `App.tsx`
- [x] Task 3: Update `handleApplySuggestion` and `handleRefine` to use appropriate parser (AC: #1, #2)
  - [x] For refinements that use `{ "changes": [...] }` format: use `parseRefinementOutput` (stub or implement)
  - [x] If `parseRefinementOutput` not yet ready, use `parseGenerationOutput` with a fallback
- [x] Task 4: Write unit tests for `parseGenerationOutput` (AC: #1, #2, #3, #4)
  - [x] Test: valid JSON `{ files: [...] }` → returns `TemplateFile[]`
  - [x] Test: JSON wrapped in markdown fences → still parsed correctly
  - [x] Test: missing `files` key → throws descriptive error
  - [x] Test: empty `files` array → throws descriptive error
  - [x] Test: `.ts` file with JSX content → normalized to `.tsx`
  - [x] Test: CSS file → language set to `'css'`

## Dev Notes

### Current State Analysis

**`parseFileBlocks` in `App.tsx` (lines ~196–243):** Complex regex-based parser for markdown file blocks. Will be fully deleted after this story.

**`extractJSON` in `App.tsx` (lines ~187–190):**
```typescript
const extractJSON = (raw: string): string => {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
  return fenced ? fenced[1].trim() : raw.trim()
}
```
This must be either moved to `response-parser.ts` or kept in App.tsx and imported. Recommended: move to `response-parser.ts` and export it for reuse.

**`ext2lang` logic (inside `parseFileBlocks`):**
```typescript
const ext2lang = (p: string) => {
  const ext = p.split('.').pop() ?? ''
  return ['tsx', 'ts'].includes(ext) ? 'typescript' : ext === 'css' ? 'css' : ext === 'html' ? 'html' : 'text'
}
```
Move this to `response-parser.ts`.

**JSX normalization logic (inside `parseFileBlocks`):**
```typescript
const hasJSX = /<[A-Za-z][A-Za-z0-9.]*[\s/>]/.test(content)
const normalizedPath = path.endsWith('.ts') && !path.endsWith('.tsx') && hasJSX
  ? path + 'x'
  : path
```
Preserve this in `parseGenerationOutput`.

### Implementation Plan

```typescript
// src/lib/response-parser.ts

import type { TemplateFile } from '@/lib/template-loader'
import type { GenerationOutput } from '@/types'

export function extractJSON(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
  return fenced ? fenced[1].trim() : raw.trim()
}

function ext2lang(p: string): string {
  const ext = p.split('.').pop() ?? ''
  return ['tsx', 'ts'].includes(ext) ? 'typescript' : ext === 'css' ? 'css' : ext === 'html' ? 'html' : 'text'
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
    const hasJSX = /<[A-Za-z][A-Za-z0-9.]*[\s/>]/.test(content)
    const normalizedPath = path.endsWith('.ts') && !path.endsWith('.tsx') && hasJSX ? path + 'x' : path
    return { path: normalizedPath, content, language: ext2lang(normalizedPath) }
  })
}
```

### Dependency Notes

- **Requires Story 1.1** to be done first (so `GenerationOutput` type is available).
- **Requires Story 1.2** to be done first (so LLM responses actually return JSON, not markdown blocks).
- Story 2.7 will create a more comprehensive `response-parser.ts` with `parseRefinementOutput` and `parseSuggestions` — this story is the first step; it creates the file and the core function.
- `handleApplySuggestion` and `handleRefine` in App.tsx currently call `parseFileBlocks` — after Story 1.2 updates them to request `{ "changes": [...] }` format, those calls should use a `parseRefinementOutput` function. For now, implement a basic `parseRefinementOutput` in this story to avoid breaking those flows.

### Project Structure Notes

- New file created: `src/lib/response-parser.ts`
- Modified: `src/App.tsx` — delete `parseFileBlocks`, delete `extractJSON`, import from `response-parser.ts`
- The `detectedFiles` useMemo in App.tsx (lines ~96–104) that scans `streamingContent` for markdown headers will become unused after Story 7.1 (streaming removal) but can remain temporarily.

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-1.3]
- [Source: src/App.tsx#parseFileBlocks lines ~196–243]
- [Source: src/App.tsx#extractJSON lines ~187–190]
- [Source: src/types/index.ts] — `GenerationOutput` added by Story 1.1

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

None.

### Completion Notes List

- Created `src/lib/response-parser.ts` with 3 exported functions: `extractJSON`, `parseGenerationOutput`, `parseRefinementOutput`
- `extractJSON` moved from App.tsx into response-parser.ts (used by generateSuggestions still via import)
- `parseFileBlocks` fully deleted from App.tsx (AC #5)
- `handleGenerate` now uses `parseGenerationOutput(result)` — throws on malformed JSON
- `handleApplySuggestion` and `handleRefine` now use `parseRefinementOutput(result)` for `{ "changes": [...] }` format
- `generateSuggestions` uses `extractJSON` directly (already used JSON.parse — no change needed)
- 15 unit tests in `src/lib/__tests__/response-parser.test.ts` covering all ACs
- All 27 tests pass (no regressions)

### File List

- `src/lib/response-parser.ts` — created (extractJSON, parseGenerationOutput, parseRefinementOutput)
- `src/lib/__tests__/response-parser.test.ts` — created (15 unit tests)
- `src/App.tsx` — modified (removed parseFileBlocks, removed extractJSON, added import, updated 3 call sites)

### Change Log

- 2026-03-09: Created response-parser.ts; deleted parseFileBlocks from App.tsx; replaced all 3 call sites with JSON parsers

## Senior Developer Review (AI)

**Reviewer:** claude-sonnet-4.6 (adversarial code review pass)
**Date:** 2026-03-09
**Verdict:** APPROVED WITH FIXES

### Issues Found

- **[C2 — CRITICAL]** `extractJSON` used a non-greedy regex `[\s\S]*?` that would truncate JSON whenever the LLM wrapped its output in markdown fences containing nested triple-backtick strings (e.g. file content with code examples). The last ` ``` ` in the document would be matched instead of the outer closing fence.
- **[H3 — HIGH]** `JSON.parse(...) as GenerationOutput` was an unsafe type cast. Individual file items with wrong runtime types (e.g. `path: 123`, `content: null`) would pass the array-level check (`Array.isArray`) and cause confusing `TypeError`s downstream when the code tried to use `.language`, `.content`, etc.
- **[M4 — MEDIUM — deferred]** `callllm-options.test.ts` only tests TypeScript type contracts, not actual `callLLM` behavioral branching. Deferred — extracting `callLLM` from the React closure is outside this story's scope.

### Issues Fixed

- **C2** — Rewrote `extractJSON` regex from non-greedy `/```(?:json)?\s*([\s\S]*?)```/` to greedy anchor-based `/^```(?:json)?\s*([\s\S]*)```\s*$/m`; added 1 regression test for nested-backtick input → 16 passing in suite.
- **H3** — Added `assertFileItemShape()` helper in `response-parser.ts`; called it after the array-level check in both `parseGenerationOutput` and `parseRefinementOutput`; added 2 new tests (`path: 123`, `content: null`) → 18 passing in suite.

### Post-Review Test Count

40/40 passing (suite-wide)
