# Story 5.2: Wire observability to all callLLM() calls

Status: ready-for-dev

## Story

As the system,
I want all LLM calls to emit observability events automatically,
so that no call goes untracked.

## Acceptance Criteria

1. Every call to `callLLM()` (in `src/hooks/use-generation-engine.ts`) emits `logLLMCall()` on completion (success or error)
2. Duration is measured with `performance.now()` (or the `measureLLMCall()` helper from Story 5.1)
3. File count is included in the log event for generation task calls (`filesGenerated`)
4. Errors are captured and included in the log event's `error` field
5. Prompts and responses are measured by character length (not byte length) for the token estimate

## Tasks / Subtasks

- [ ] Task 1: Import `logLLMCall` and `measureLLMCall` in `src/lib/prompt-builders.ts` or `src/hooks/use-generation-engine.ts` (AC: #1)
  - [ ] Determine where `callLLM()` is called after Story 1.4's refactor — it should be in `useGenerationEngine`
  - [ ] Import `{ logLLMCall, measureLLMCall }` from `@/lib/observability`
- [ ] Task 2: Wrap each `callLLM()` call in the generation engine with timing + logging (AC: #1, #2, #4)
  - [ ] Before the call: `const stop = measureLLMCall()`
  - [ ] In the finally block (or after success+error): `const durationMs = stop()`
  - [ ] Call `logLLMCall({ model, task, promptLengthChars, responseLengthChars, durationMs, filesGenerated?, error? })`
  - [ ] Measure `promptLengthChars` from the serialized messages (sum of all message content lengths)
  - [ ] Measure `responseLengthChars` from the raw response string
- [ ] Task 3: Add observability to the `callLLM()` wrapper inside `use-generation-engine.ts` for generation (AC: #3)
  - [ ] After `parseGenerationOutput()` returns files: log `filesGenerated: files.length`
- [ ] Task 4: Add observability to suggestion calls in `use-suggestions-engine.ts` (AC: #1)
  - [ ] Same pattern: `measureLLMCall()` before, `logLLMCall()` after
  - [ ] Task: `'suggest'`, no `filesGenerated`
- [ ] Task 5: Verify in browser DevTools that logs appear with verbose/debug level (AC: #1, #2, #5)
  - [ ] Manual test: trigger a generation and check DevTools Console (verbose level)
  - [ ] Verify log shape matches `LLMCallEvent`
- [ ] Task 6: Write unit tests (AC: #1, #2, #4)
  - [ ] Mock `logLLMCall` and verify it is called after a successful `callLLM()` call
  - [ ] Mock `logLLMCall` and verify it is called with `error` field on a failed `callLLM()` call

## Dev Notes

### Current callLLM in App.tsx (lines 275–337)

The current `callLLM` in `src/App.tsx` (lines 275–337) has this shape:
- Takes `(prompt: string, _large = false, onChunk?: (partial: string) => void)`
- Makes a `fetch` to `https://models.github.ai/inference/chat/completions`
- Returns `Promise<string>`
- Has a recursive 429 retry (fixed in Story 1.5 to use iterative backoff)

After Story 1.4's refactor, `callLLM` should be in `src/hooks/use-generation-engine.ts` or a standalone service. This story adds observability to that refactored version.

### Where to Add Observability

The right place is in the `callLLM()` implementation from Story 1.4. It should be a cross-cutting concern added to the function body:

```typescript
// In the refactored callLLM() (from Story 1.4):
import { logLLMCall, measureLLMCall } from '@/lib/observability'

export async function callLLM(options: CallLLMOptions): Promise<string> {
  const stop = measureLLMCall()
  const promptLength = options.messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0)
  let response = ''
  let errorMsg: string | undefined

  try {
    response = await _doFetch(options) // the actual fetch logic
    return response
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : String(err)
    throw err
  } finally {
    logLLMCall({
      model: options.model ?? 'unknown',
      task: options.task ?? 'unknown',
      promptLengthChars: promptLength,
      responseLengthChars: response.length,
      durationMs: stop(),
      error: errorMsg,
    })
  }
}
```

### filesGenerated — Post-parse Logging

`filesGenerated` is only known after `parseGenerationOutput()` runs. Add a second log event or extend the generation call to include it:

```typescript
// In useGenerationEngine, after parsing:
const files = parseGenerationOutput(rawResponse)
// filesGenerated is now known — add it to an observability update
// (simplest: log a second event or use a mutable ref to track)
```

The simplest approach: log `filesGenerated` in a second `logLLMCall` call in the generation hook (not inside `callLLM` itself):

```typescript
logLLMCall({
  model: resolvedModel,
  task: 'generate',
  promptLengthChars: 0,    // already logged in callLLM
  responseLengthChars: 0,  // already logged in callLLM
  durationMs: 0,           // already logged
  filesGenerated: files.length,
})
```

Or, more cleanly: pass `onComplete?: (filesGenerated: number) => void` to the generation call.

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

### Test Command

```bash
npx vitest run src/hooks/use-generation-engine.test.ts
npx vitest run src/hooks/use-suggestions-engine.test.ts
```
