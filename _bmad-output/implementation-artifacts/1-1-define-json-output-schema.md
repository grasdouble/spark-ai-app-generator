# Story 1.1: Define the JSON output schema for file generation

Status: done

## Story

As a developer,
I want a clear TypeScript interface for the LLM JSON output,
so that the parser has a well-defined contract and generated files are consistently structured.

## Acceptance Criteria

1. **Given** the project has a `src/types/index.ts` file **When** I look for LLM output types **Then** I find a `GenerationOutput` type: `{ files: Array<{ path: string; content: string }> }`
2. **Given** the project has a `src/types/index.ts` file **When** I look for LLM output types **Then** I find a `RefinementOutput` type: `{ changes: Array<{ path: string; content: string }> }`
3. Both `GenerationOutput` and `RefinementOutput` are exported from `src/types/index.ts`

## Tasks / Subtasks

- [x] Task 1: Add `GenerationOutput` type to `src/types/index.ts` (AC: #1)
  - [x] Define `GenerationOutput` interface: `{ files: Array<{ path: string; content: string }> }`
  - [x] Export it from `src/types/index.ts`
- [x] Task 2: Add `RefinementOutput` type to `src/types/index.ts` (AC: #2)
  - [x] Define `RefinementOutput` interface: `{ changes: Array<{ path: string; content: string }> }`
  - [x] Export it from `src/types/index.ts`
- [x] Task 3: Write unit tests for the new types (AC: #1, #2, #3)
  - [x] Create `src/types/__tests__/index.test.ts`
  - [x] Verify shape assignability (TypeScript compile-time check + runtime shape tests)

## Dev Notes

### Current State Analysis

**`src/types/index.ts` (current content):**
```typescript
export interface GitHubUser { login, avatar_url, name, email?, pat }
export interface GeneratedFile { path, content, language }
export interface Generation { id, prompt, files: GeneratedFile[], timestamp, suggestions? }
export interface Suggestion { id, title, description }
```

The file already exists. This story adds two new exported types. No existing types are removed or modified.

### Key Technical Points

- **`GenerationOutput`** — The shape the LLM must return for full file generation: `{ files: Array<{ path: string; content: string }> }`. Note: `content` is raw string (no `language` field — that is derived at parse time, not produced by the LLM).
- **`RefinementOutput`** — The shape for incremental changes: `{ changes: Array<{ path: string; content: string }> }`. Used by Story 1.3's parser and Story 5.4's incremental format.
- These types are **pure TypeScript interfaces** — no runtime overhead, no new files to create, no new dependencies.
- Story 1.3 (`parseGenerationOutput`) will consume `GenerationOutput`.
- Story 5.4 (`mergeTemplate`) will consume `RefinementOutput`.

### Project Structure Notes

- Only `src/types/index.ts` is modified.
- No changes to `App.tsx`, `template-loader.ts`, or any service files in this story.
- The `language` field present in `GeneratedFile` (the builder's own type) is intentionally absent from `GenerationOutput.files` — the LLM does NOT return a language field; language is derived from file extension by the parser (Story 1.3).

### Testing Approach

Since these are TypeScript interfaces (no runtime logic), tests serve two purposes:
1. **Structural/assignability tests** — Use object literals that satisfy the interface to ensure TypeScript is happy at compile time.
2. **Runtime shape validation** — Create helper functions or use `typeof` checks in tests to verify that a mocked LLM response object has the expected shape.

Recommended test framework: **Vitest** (already in the project stack with Vite). Check `package.json` for the test script.

```bash
# Run tests
npm test
# or
npx vitest run
```

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-1.1]
- [Source: src/types/index.ts] — existing types, do not break
- [Source: src/lib/template-loader.ts] — `TemplateFile` interface used by current code; `GenerationOutput.files` items map to `TemplateFile` minus the `language` field

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

None — implementation straightforward.

### Completion Notes List

- Added `GenerationOutput` interface (files array without language field — derived at parse time per Story 1.3)
- Added `RefinementOutput` interface (changes array for incremental refinements per Story 5.4)
- Installed `vitest` as dev dependency (was missing from project)
- Created `src/types/__tests__/index.test.ts` with 7 tests covering shape assignability, empty arrays, string types, and absence of `language` field
- All 7 tests pass (RED → GREEN cycle followed)
- No existing types modified

### File List

- `src/types/index.ts` — modified (added `GenerationOutput`, `RefinementOutput`)
- `src/types/__tests__/index.test.ts` — created (7 unit tests)
- `package.json` — modified (added `vitest` dev dependency)
- `pnpm-lock.yaml` — modified (lockfile updated for vitest)

### Change Log

- 2026-03-09: Added `GenerationOutput` and `RefinementOutput` interfaces to `src/types/index.ts`; created unit tests; installed vitest

## Senior Developer Review (AI)

**Reviewer:** claude-sonnet-4.6 (adversarial code review pass)
**Date:** 2026-03-09
**Verdict:** APPROVED — no issues found in this story's scope

### Issues Found

No issues attributable to Story 1.1. The types file and tests are correct:
- `GenerationOutput` and `RefinementOutput` are properly typed and exported
- Tests cover shape assignability, empty arrays, string types, and absence of `language`
- The deferred `language` field (derived at parse time in Story 1.3) is documented

### Issues Fixed

None required.

### Post-Review Test Count

40/40 passing (suite-wide)
