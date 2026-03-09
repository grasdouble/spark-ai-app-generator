# Story 5.1: Create observability logger

Status: ready-for-dev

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

- [ ] Task 1: Create `src/lib/observability.ts` with `LLMCallEvent` interface and `logLLMCall()` (AC: #1, #2)
  - [ ] Export `interface LLMCallEvent { model: string; task: string; promptLengthChars: number; responseLengthChars: number; durationMs: number; filesGenerated?: number; error?: string }`
  - [ ] Export `function logLLMCall(event: LLMCallEvent): void`
- [ ] Task 2: Implement the log output (AC: #3, #4, #5)
  - [ ] Calculate `promptTokensEst = Math.ceil(event.promptLengthChars / 4)`
  - [ ] Calculate `responseTokensEst = Math.ceil(event.responseLengthChars / 4)`
  - [ ] Emit via `console.debug('[spark:llm]', { ...event, promptTokensEst, responseTokensEst })`
  - [ ] Never throw — wrap in try/catch if needed
- [ ] Task 3: Export a `measureLLMCall()` helper for timing (convenience) (AC: #2)
  - [ ] `function measureLLMCall(): () => number` — returns a `stop()` function that returns elapsed ms
  - [ ] Implementation: `const start = performance.now(); return () => Math.round(performance.now() - start)`
- [ ] Task 4: Write unit tests (AC: #1, #2, #3, #4)
  - [ ] Test: `logLLMCall({ model: 'gpt-4o', task: 'generate', promptLengthChars: 1000, responseLengthChars: 2000, durationMs: 500 })` emits via `console.debug`
  - [ ] Test: token estimates are correct (`promptTokensEst = 250`, `responseTokensEst = 500`)
  - [ ] Test: optional `filesGenerated` and `error` fields are included when provided
  - [ ] Test: `measureLLMCall()` returns a function that returns a number > 0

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
