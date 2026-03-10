# Story 5.1: Create observability logger

Status: done

## Story

As a developer,
I want a `src/lib/observability.ts` logger,
so that every LLM call emits structured metrics I can use to diagnose failures and optimize costs.

## Acceptance Criteria

1. `src/lib/observability.ts` exists and exports `logLLMCall(event: LLMCallEvent): void`
2. `LLMCallEvent` has: `{ model: string; task: string; promptLengthChars: number; responseLengthChars: number; durationMs: number; filesGenerated?: number; error?: string }`
3. Logs are emitted via `console.debug` (non-intrusive in production)
4. Token estimate is included in the log: `Math.ceil(promptLengthChars / 4)` for prompt tokens, same for response
5. The function is a pure side-effect (no return value, no throws)

## Tasks / Subtasks

- [x] Task 1: Create `src/lib/observability.ts` with `LLMCallEvent` interface and `logLLMCall()` (AC: #1, #2)
  - [x] Export `interface LLMCallEvent { model: string; task: string; promptLengthChars: number; responseLengthChars: number; durationMs: number; filesGenerated?: number; error?: string }`
  - [x] Export `function logLLMCall(event: LLMCallEvent): void`
- [x] Task 2: Implement the log output (AC: #3, #4, #5)
  - [x] Calculate `promptTokensEst = Math.ceil(event.promptLengthChars / 4)`
  - [x] Calculate `responseTokensEst = Math.ceil(event.responseLengthChars / 4)`
  - [x] Emit via `console.debug('[spark:llm]', { ...event, promptTokensEst, responseTokensEst })`
  - [x] Never throw — wrap in try/catch if needed
- [x] Task 3: Export a `measureLLMCall()` helper for timing (convenience) (AC: #2)
  - [x] `function measureLLMCall(): () => number` — returns a `stop()` function that returns elapsed ms
  - [x] Implementation: `const start = performance.now(); return () => Math.round(performance.now() - start)`
- [x] Task 4: Write unit tests (AC: #1, #2, #3, #4)
  - [x] Test: `logLLMCall({ model: 'gpt-4o', task: 'generate', promptLengthChars: 1000, responseLengthChars: 2000, durationMs: 500 })` emits via `console.debug`
  - [x] Test: token estimates are correct (`promptTokensEst = 250`, `responseTokensEst = 500`)
  - [x] Test: optional `filesGenerated` and `error` fields are included when provided
  - [x] Test: `measureLLMCall()` returns a function that returns a number > 0

## Dev Notes

### Current State

No observability exists in the codebase. The only logging is:
- `console.log(\`Loaded ${files.length} template files\`)` in `src/App.tsx` line 111
- `console.log(\`Starting review pass ${passNumber}/${maxPasses}\`)` in `src/lib/code-reviewer.ts` line 254
- Various `console.error` / `console.warn` scattered in `callLLM` and error handlers

The goal is structured, filterable observability per LLM call.

### Files to Create

- **CREATE** `src/lib/observability.ts`

### Complete Implementation

```typescript
// src/lib/observability.ts

export interface LLMCallEvent {
  model: string
  task: string
  promptLengthChars: number
  responseLengthChars: number
  durationMs: number
  filesGenerated?: number
  error?: string
}

export function logLLMCall(event: LLMCallEvent): void {
  try {
    const promptTokensEst = Math.ceil(event.promptLengthChars / 4)
    const responseTokensEst = Math.ceil(event.responseLengthChars / 4)
    console.debug('[spark:llm]', {
      ...event,
      promptTokensEst,
      responseTokensEst,
    })
  } catch {
    // Observability must never throw
  }
}

/**
 * Returns a stop() function. Call stop() to get elapsed milliseconds.
 * Usage:
 *   const stop = measureLLMCall()
 *   const durationMs = stop()
 */
export function measureLLMCall(): () => number {
  const start = performance.now()
  return () => Math.round(performance.now() - start)
}
```

### Log Format

In browser DevTools (with verbose/debug level enabled), logs appear as:

```
[spark:llm] {
  model: "gpt-4o-mini",
  task: "generate",
  promptLengthChars: 12450,
  responseLengthChars: 8320,
  durationMs: 3241,
  filesGenerated: 3,
  promptTokensEst: 3113,
  responseTokensEst: 2080
}
```

To see these in Chrome DevTools: open Console, enable "Verbose" level.

### Note on Story 5.2

This story only creates the logger. Story 5.2 wires it into `callLLM()`. Keeping them separate allows the dev agent to work on this story independently without touching `callLLM`.

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

### Test Command

```bash
npx vitest run src/lib/observability.test.ts
```

## Dev Agent Record

### Implementation Summary

- `src/lib/observability.ts` created with exact implementation from Dev Notes
- `src/lib/observability.test.ts` created with 9 unit tests covering all 4 AC test cases

### Test Results

- **9/9 tests passed** — `npx vitest run src/lib/observability.test.ts`
- Tests cover: `console.debug` emission, token estimate correctness (promptTokensEst=250, responseTokensEst=500), optional fields (`filesGenerated`, `error`), no-throw guarantee, void return, `measureLLMCall()` timing accuracy, integer output, elapsed time growth

### File List

- **CREATED** `src/lib/observability.ts`
- **CREATED** `src/lib/observability.test.ts`
- **MODIFIED** `_bmad-output/implementation-artifacts/5-1-create-observability-logger.md`
- **MODIFIED** `_bmad-output/implementation-artifacts/sprint-status.yaml`

### Decisions

- No deviations from Dev Notes implementation — exact code copied verbatim as instructed
- Pre-existing LSP errors in `code-reviewer.ts`, `__tests__/response-parser.test.ts`, etc. are out of scope (noted in Dev Notes)

## Senior Developer Review (AI)

**Reviewer:** Senior Developer (AI) — code-review workflow  
**Date:** 2026-03-10  
**Outcome:** ✅ PASSED — no issues found in this story

### Review Summary

All 5 ACs verified against `src/lib/observability.ts` and `src/lib/observability.test.ts`. Implementation is clean, minimal, and correct.

- `LLMCallEvent` interface exports all required fields with correct types (AC #1, #2) ✅
- `logLLMCall()` uses `console.debug` (non-intrusive) with try/catch guard (AC #3, #5) ✅
- Token estimates use `Math.ceil(chars / 4)` for both prompt and response (AC #4) ✅
- `measureLLMCall()` helper is a correct high-resolution timer using `performance.now()` ✅
- 9 tests — all pass, all meaningful, no tautological assertions ✅

No issues raised. Story closes clean.

## Change Log

| Date | Change | Author |
|------|--------|--------|
| 2026-03-10 | Story 5.1 implemented: created observability.ts + observability.test.ts. 9/9 tests passing. | Dev Agent |
| 2026-03-10 | Code review passed. No issues. Status → done. | Senior Developer (AI) |
