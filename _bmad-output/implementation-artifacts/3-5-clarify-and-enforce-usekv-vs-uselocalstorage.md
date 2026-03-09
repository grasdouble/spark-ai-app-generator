# Story 3.5: Clarify and enforce useKV vs useLocalStorage usage

Status: ready-for-dev

## Story

As a developer,
I want clear documentation and enforcement of the persistence boundary,
so that generated apps use useKV and the builder tool uses useLocalStorage — with no cross-contamination.

## Acceptance Criteria

1. Prompts built for app generation explicitly say: "Use `useKV` from `@github/spark/hooks` for data persistence in the generated app"
2. Prompts built for app generation explicitly say: "NEVER use `useLocalStorage` in generated apps"
3. `useLocalStorage` is used for `spark-generations` history and session state in the builder tool's own code
4. No `useKV` calls exist in the builder tool's own code (`src/App.tsx`, `src/hooks/*.ts` excluding generated content)
5. `ALLOWED_IMPORTS` in `template-manifest.ts` includes `@github/spark/hooks`
6. `FORBIDDEN_OUTPUT_FILES` approach prevents the validator from flagging legitimate `useKV` usage in generated apps

## Tasks / Subtasks

- [ ] Task 1: Audit existing prompt builders for persistence instructions (AC: #1, #2)
  - [ ] Check `buildSystemPrompt()` for `useKV` vs `useLocalStorage` instructions
  - [ ] Check `buildGeneratePrompt()` and `buildRefinePrompt()` for persistence rules
  - [ ] If missing: add to the system prompt in `buildSystemPrompt()`
- [ ] Task 2: Add persistence rules to `buildSystemPrompt()` (AC: #1, #2)
  - [ ] Add a PERSISTENCE section to the system prompt string:
    ```
    PERSISTENCE RULES:
    - Use useKV from '@github/spark/hooks' for ALL data persistence in the generated app
    - Import: import { useKV } from '@github/spark/hooks'
    - NEVER use useLocalStorage in generated app code — it is reserved for the Spark builder tool itself
    - NEVER use localStorage directly (window.localStorage or localStorage.setItem)
    ```
- [ ] Task 3: Verify builder tool uses `useLocalStorage` correctly (AC: #3, #4)
  - [ ] Confirm `src/App.tsx` line 85: `const [generations, setGenerations] = useLocalStorage<Generation[]>('spark-generations', [])` is correct
  - [ ] Confirm no `useKV` import exists in `src/App.tsx`
  - [ ] Confirm no `useKV` import exists in builder hooks (`src/hooks/use-local-storage.ts`, `src/hooks/use-mobile.ts`)
  - [ ] Document this boundary in a code comment at the top of `src/App.tsx`
- [ ] Task 4: Ensure `ALLOWED_IMPORTS` includes `@github/spark/hooks` (AC: #5)
  - [ ] Check `src/lib/template-manifest.ts` (from Story 3.1) — `ALLOWED_IMPORTS` must include `'@github/spark/hooks'`
  - [ ] If missing: add it
- [ ] Task 5: Write a unit test for the persistence instructions (AC: #1, #2)
  - [ ] Test that `buildSystemPrompt()` output includes the string `'useKV'`
  - [ ] Test that `buildSystemPrompt()` output includes the string `'NEVER use useLocalStorage'`

## Dev Notes

### Current State

In `src/App.tsx`:
- **Line 85**: `const [generations, setGenerations] = useLocalStorage<Generation[]>('spark-generations', [])` — ✅ correct (builder tool state)
- **Line 12**: `import { useLocalStorage } from '@/hooks/use-local-storage'` — ✅ correct

Looking at the current inline generation prompt in `src/App.tsx` (around line 400–425), the system prompt mentions:
```
⚠️ PERSISTENCE: Use useKV from '@github/spark/hooks' for ALL data persistence
import { useKV } from '@github/spark/hooks'
NEVER use useLocalStorage - this is reserved for the Spark builder itself.
```

This text exists in the inline prompt but needs to be preserved in the new `buildSystemPrompt()`. This story ensures it is not lost during the refactor to prompt-builders.ts.

### Files to Modify

- **MODIFY** `src/lib/prompt-builders.ts` — ensure `buildSystemPrompt()` has the persistence rules section
- **MODIFY** `src/lib/template-manifest.ts` — verify `ALLOWED_IMPORTS` includes `@github/spark/hooks`
- **MODIFY** `src/App.tsx` — add a code comment documenting the persistence boundary (builder uses `useLocalStorage`)

### Inline Prompt Reference (App.tsx ~line 400-425)

The current inline system prompt that must be preserved in `buildSystemPrompt()`:

```
⚠️ PERSISTENCE: Use useKV from '@github/spark/hooks' for ALL data persistence
import { useKV } from '@github/spark/hooks'

Example:
const [todos, setTodos] = useKV<Todo[]>('todos', [])

NEVER use useLocalStorage - this is reserved for the Spark builder itself.
NEVER use localStorage directly.
```

### Boundary Documentation Comment

Add to top of `src/App.tsx` (below imports, before PAT helpers):

```typescript
// ── Persistence boundary ─────────────────────────────────────────────────────
// Builder tool state (history, session): useLocalStorage from '@/hooks/use-local-storage'
// Generated app state: useKV from '@github/spark/hooks' (injected into generated code via prompts)
// These two must NEVER cross — useKV in builder code would conflict with the generated app runtime.
```

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

### Test Command

```bash
npx vitest run src/lib/prompt-builders.test.ts
```
