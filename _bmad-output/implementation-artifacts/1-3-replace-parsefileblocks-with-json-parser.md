# Story 1.3: Replace parseFileBlocks() with a JSON response parser

Status: ready-for-dev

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

- [ ] Task 1: Create `parseGenerationOutput` function (AC: #1, #2, #3, #4)
  - [ ] Create `src/lib/response-parser.ts` (or add to existing lib)
  - [ ] Implement `parseGenerationOutput(raw: string): TemplateFile[]`
  - [ ] Call `extractJSON(raw)` first to strip optional markdown fences
  - [ ] Call `JSON.parse()` on the cleaned string
  - [ ] Validate that `data.files` is a non-empty array
  - [ ] Throw `Error('LLM returned no files: ...')` with descriptive message if invalid
  - [ ] Apply `.ts` → `.tsx` normalization for JSX-containing files (copy logic from `parseFileBlocks`)
  - [ ] Derive `language` from file extension (copy `ext2lang` logic from `parseFileBlocks`)
- [ ] Task 2: Update `App.tsx` to use `parseGenerationOutput` (AC: #5)
  - [ ] Import `parseGenerationOutput` from `src/lib/response-parser.ts`
  - [ ] Replace `parseFileBlocks(result)` call in `handleGenerate` with `parseGenerationOutput(result)`
  - [ ] Move `extractJSON` helper from App.tsx to `response-parser.ts` (or keep in App.tsx temporarily)
  - [ ] Delete `parseFileBlocks` function from `App.tsx`
- [ ] Task 3: Update `handleApplySuggestion` and `handleRefine` to use appropriate parser (AC: #1, #2)
  - [ ] For refinements that use `{ "changes": [...] }` format: use `parseRefinementOutput` (stub or implement)
  - [ ] If `parseRefinementOutput` not yet ready, use `parseGenerationOutput` with a fallback
- [ ] Task 4: Write unit tests for `parseGenerationOutput` (AC: #1, #2, #3, #4)
  - [ ] Test: valid JSON `{ files: [...] }` → returns `TemplateFile[]`
  - [ ] Test: JSON wrapped in markdown fences → still parsed correctly
  - [ ] Test: missing `files` key → throws descriptive error
  - [ ] Test: empty `files` array → throws descriptive error
  - [ ] Test: `.ts` file with JSX content → normalized to `.tsx`
  - [ ] Test: CSS file → language set to `'css'`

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

### Completion Notes List

### File List

### Change Log
