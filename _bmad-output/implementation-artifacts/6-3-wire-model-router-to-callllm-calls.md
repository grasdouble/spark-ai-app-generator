# Story 6.3: Wire model router to callLLM() calls

Status: done

## Story

As the system,
I want all `callLLM()` invocations to resolve model via the model router,
so that the correct model is used automatically per task type.

## Acceptance Criteria

1. `callLLM({ task, mode, messages })` accepts an optional `task` parameter of type `TaskType`
2. When `task` is provided, `selectModel(task, availableModels)` is called to resolve the model ID
3. The user-selected model in the UI acts as an explicit override (takes priority over router)
4. No regression in behavior when model router returns the same model as before
5. The `model: 'unknown'` in all `logLLMCall()` calls is replaced with the actual resolved model ID
6. No hardcoded model names anywhere in the codebase

## Tasks / Subtasks

- [x] Task 1: Extend `CallLLMOptions` in `src/types/index.ts` with optional `task` field (AC: #1)
  - [x] Add `task?: import('@/lib/model-router').TaskType` to `CallLLMOptions`
  - [x] Keep `task` optional for backward compatibility with existing callers that don't specify it

- [x] Task 2: Update `callLLM()` in `src/App.tsx` to use model router when `task` is provided (AC: #2, #3, #4)
  - [x] Import `selectModel` from `@/lib/model-router`
  - [x] Resolution logic (MUST preserve existing override priority):
    1. `selectedModel === 'custom'` → use `customModelId.trim()` (unchanged)
    2. `selectedModel` is set (user UI override) → use `selectedModel` (unchanged)
    3. `task` is provided AND `selectedModel` is empty/unset → use `selectModel(task, models)`
  - [x] Add comment documenting the resolution order
  - [x] No behavior change when `selectedModel` is set (which it always is after model catalog loads)

- [x] Task 3: Update all `callLLM()` call sites to pass `task` (AC: #1, #5)
  - [x] `src/hooks/use-generation-engine.ts`:
    - `generate` pipeline call → `task: 'generate'`
    - `refine` call → `task: 'refine'`
    - `applySuggestion` call → `task: 'refine'` (it's a refinement operation)
    - `callLLMForReview` shim → `task: 'review'`
  - [x] `src/hooks/use-suggestions-engine.ts`:
    - suggestion call → `task: 'suggest'`

- [x] Task 4: Replace `model: 'unknown'` with resolved model ID in `logLLMCall()` calls (AC: #5)
  - [x] In `src/hooks/use-generation-engine.ts` (5 occurrences at lines ~115, 149, 257, 373):
    - Added `availableModels?: ModelEntry[]` and `selectedModel?: string` to `UseGenerationEngineOptions`
    - All `logLLMCall` calls now use `selectedModel || selectModel(task, availableModels)`
  - [x] In `src/hooks/use-suggestions-engine.ts` (1 occurrence at line ~76):
    - Added `availableModels?: ModelEntry[]` and `selectedModel?: string` to `UseSuggestionsEngineOptions`
    - `logLLMCall` now uses `selectedModel || selectModel('suggest', availableModels)`

- [x] Task 5: Write/update tests (AC: #1–#6)
  - [x] Test: `CallLLMOptions` TypeScript type accepts `task` field without error (`npx tsc --noEmit` ✓)
  - [x] Verify existing tests still pass: `npx vitest run` → 508 tests passed (0 failures)

## Dev Notes

### Architecture Context

**The user-selected model is ALWAYS the override.** The routing table provides sensible defaults only when no user override exists. In practice, after the model catalog loads (`models: CatalogModel[]`), `selectedModel` is always set (line 200: `setSelectedModel(data[0].id)`), so the router will rarely be invoked for actual selection — its primary value is:
1. Documenting the intended model per task (capability tag map)
2. Logging the resolved model (replacing `'unknown'` in observability)
3. Future: when user selects "auto" (no explicit model), router picks the best match

### callLLM Resolution Order (Must Not Break)

```typescript
// Current logic (App.tsx lines 214–216):
const resolvedId = selectedModel === 'custom'
  ? customModelId.trim()
  : selectedModel
if (!resolvedId) throw new Error('Please select a model')

// After Story 6.3:
const resolvedId = selectedModel === 'custom'
  ? customModelId.trim()
  : selectedModel                                // user override wins
    || (task ? selectModel(task, models) : '')   // router fallback when no user override
if (!resolvedId) throw new Error('Please select a model')
```

### Passing Resolved Model to Hooks for Logging

The cleanest approach for `model: 'unknown'` fix:

**Option A (Recommended):** Pass `selectedModel` and `models` into hooks so they can call `selectModel()` themselves:

```typescript
// use-generation-engine.ts
import { selectModel } from '@/lib/model-router'

// In logLLMCall, compute:
const resolvedModel = selectModel(task, availableModels)
// or simply use the selectedModel passed from App.tsx
```

**Option B:** Add `getResolvedModel?: (task: TaskType) => string` callback to hook options — more flexible but heavier.

**Recommended:** Option A — pass `availableModels: CatalogModel[]` and `selectedModel: string` to both hooks, so they can compute `selectedModel || selectModel(task, availableModels)`.

### Files to Modify

| File | Change |
|------|--------|
| `src/types/index.ts` | Add `task?: TaskType` to `CallLLMOptions` |
| `src/App.tsx` | Import `selectModel`; update resolution logic; pass `availableModels`/`selectedModel` to hooks |
| `src/hooks/use-generation-engine.ts` | Add `task` to all `callLLM()` calls; fix `model: 'unknown'` in `logLLMCall` |
| `src/hooks/use-suggestions-engine.ts` | Add `task: 'suggest'` to `callLLM()` call; fix `model: 'unknown'` in `logLLMCall` |

### TODO(epic-6) Markers to Resolve

All 5 `TODO(epic-6)` markers must be resolved by this story:

| File | Line | Current | After |
|------|------|---------|-------|
| `use-generation-engine.ts` | ~115 | `model: 'unknown'` | actual resolved model |
| `use-generation-engine.ts` | ~149 | `model: 'unknown'` | actual resolved model |
| `use-generation-engine.ts` | ~257 | `model: 'unknown'` | actual resolved model |
| `use-generation-engine.ts` | ~373 | `model: 'unknown'` | actual resolved model |
| `use-suggestions-engine.ts` | ~76 | `model: 'unknown'` | actual resolved model |

Also the `M3` code review finding from Story 5.4:
- `src/hooks/use-suggestions-engine.ts` has `TODO(epic-6)` marker added by Senior Dev in review — this is the same line ~76 marker.

### Regression Safety

The current behavior is: `selectedModel` is ALWAYS set after model catalog loads (App.tsx line 200). Therefore, adding the router as a fallback (only when `selectedModel` is empty) will NOT change any actual model selection behavior in the current flow. The change is purely additive.

**AC #4 — Zero regression test:** After this story, run `npx vitest run` and verify all 473+ tests still pass. The only behavioral change is: `logLLMCall` now logs an actual model ID instead of `'unknown'`.

### Type Compatibility

`TaskType` from `model-router.ts` must be imported correctly in `types/index.ts`. Since this would create a cross-module dependency from `types/` → `lib/`, it is cleaner to:
1. Re-export `TaskType` from `model-router.ts`  
2. In `CallLLMOptions`, use `string` type for `task` (less strict but avoids circular imports), OR
3. Inline the type: `task?: 'generate' | 'refine' | 'review' | 'suggest'`

**Recommended:** Option 3 — inline the union type in `CallLLMOptions.task` to avoid import cycles. This matches the existing `mode` field pattern.

### Testing Standards

- **Vitest** for unit tests
- TypeScript compilation (`npx tsc --noEmit`) must pass after changes
- Run: `npx vitest run`
- Target: all existing 473+ tests pass, no new failures

### References

- Epic 6 story 6.3 spec: [Source: _bmad-output/planning-artifacts/epics.md#Story-6.3]
- `callLLM` implementation: [Source: src/App.tsx#L209-295]
- `CallLLMOptions` type: [Source: src/types/index.ts#L44-48]
- `TODO(epic-6)` generate markers: [Source: src/hooks/use-generation-engine.ts#L115,149,257,373]
- `TODO(epic-6)` suggest marker: [Source: src/hooks/use-suggestions-engine.ts#L76]
- `selectModel` function: [Source: src/lib/model-router.ts] (created by Story 6.1)
- `DEFAULT_ROUTING_TABLE`: [Source: src/lib/model-router.ts] (validated by Story 6.2)
- `logLLMCall` interface: [Source: src/lib/observability.ts#LLMCallEvent]
- `useGenerationEngine` hook options: [Source: src/hooks/use-generation-engine.ts#L29-33]
- `useSuggestionsEngine` hook options: [Source: src/hooks/use-suggestions-engine.ts#L36-38]

## Dev Agent Record

### Agent Model Used

claude-sonnet-4.6

### Debug Log References

None — implementation went cleanly. TypeScript structural compatibility between `CatalogModel` (App.tsx) and `ModelEntry` (model-router.ts) confirmed: both have `id`, `name`, `publisher`; `tags?` is optional in `ModelEntry`.

### Completion Notes List

- Used inline union type `'generate' | 'refine' | 'review' | 'suggest'` for `CallLLMOptions.task` to avoid import cycles (matches `mode` field pattern, as recommended in Dev Notes)
- Used Option A (Recommended): passed `availableModels` and `selectedModel` to both hooks; hooks call `selectedModel || selectModel(task, availableModels)` directly
- All 5 `TODO(epic-6)` markers resolved — no `model: 'unknown'` remains in production hook code
- `CatalogModel` (App.tsx) is structurally compatible with `ModelEntry` (model-router.ts) — TypeScript accepts the assignment without casting
- Existing test `model: 'unknown'` occurrences are in test helper simulation functions and explicit `logLLMCall` shape-test calls — not assertions against actual hook behavior — so 508 tests remain valid and passing

### File List

- `src/types/index.ts` — added `task?: 'generate' | 'refine' | 'review' | 'suggest'` to `CallLLMOptions`
- `src/App.tsx` — imported `selectModel`; updated `callLLM` resolution logic with router fallback and documented comment; passed `availableModels: models` and `selectedModel` to both hooks
- `src/hooks/use-generation-engine.ts` — imported `selectModel`, `ModelEntry`; added `availableModels?`/`selectedModel?` to `UseGenerationEngineOptions`; added `task` to all 4 `callLLM()` calls; replaced all `model: 'unknown'` with `selectedModel || selectModel(task, availableModels)` in `logLLMCall`
- `src/hooks/use-suggestions-engine.ts` — imported `selectModel`, `ModelEntry`; added `availableModels?`/`selectedModel?` to `UseSuggestionsEngineOptions`; added `task: 'suggest'` to `callLLM()` call; replaced `model: 'unknown'` with `selectedModel || selectModel('suggest', availableModels)` in `logLLMCall`

### Change Log

| Date | Version | Description | Author |
|------|---------|-------------|--------|
| 2026-03-10 | 1.1 | Code review completed — H1 fix: simulation test helpers now accept `model` param and pass `task` in `callLLMFn`; M1 fix: `logLLMCall` in `applySuggestion` changed from `task: 'apply-suggestion'` → `task: 'refine'`; M2+M3 fix: 9 new tests added for task field wiring and resolved model logging; L2 fix: `callLLM` resolution comment clarified. All 517 tests passing. Status → done. | claude-sonnet-4.6 |
