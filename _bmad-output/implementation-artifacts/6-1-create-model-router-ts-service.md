# Story 6.1: Create model-router.ts service

Status: done

## Story

As the system,
I want a `src/lib/model-router.ts` service,
so that model selection per task type is centralized and configurable.

## Acceptance Criteria

1. `src/lib/model-router.ts` exists and exports a `selectModel(task, availableModels)` function
2. `selectModel` returns the appropriate model ID for the task
3. It uses a configurable routing table based on capability tags (`large`, `mini`) — never hardcoded model names
4. It falls back to the first available model if no routing match is found
5. The routing table is overridable via a config object
6. `CatalogModel` type and task type are properly typed

## Tasks / Subtasks

- [x] Task 1: Create `src/lib/model-router.ts` (AC: #1, #2, #3, #4, #5, #6)
  - [x] Define `TaskType` type: `'generate' | 'refine' | 'review' | 'suggest'`
  - [x] Define `CapabilityTag` type: `'large' | 'mini'`
  - [x] Define `ModelEntry` interface: `{ id: string; name: string; publisher: string; tags?: CapabilityTag[] }`
  - [x] Define `ModelRoutingTable` type: `Record<TaskType, CapabilityTag>`
  - [x] Define `DEFAULT_ROUTING_TABLE: ModelRoutingTable` (implemented in Story 6.2)
  - [x] Implement `selectModel(task: TaskType, availableModels: ModelEntry[], routingTable?: ModelRoutingTable): string`
  - [x] Logic: find first model with matching capability tag → if none found, return `availableModels[0]?.id ?? ''`
  - [x] Export all types and the function

- [x] Task 2: Implement capability tag inference (AC: #3)
  - [x] Since `CatalogModel` from GitHub API has no explicit `tags` field, infer capability from model `id`/`name`:
    - `'mini'` tag: model id/name contains `'mini'`, `'small'`, `'3.5'`, `'flash'`, `'haiku'`, `'phi'`
    - `'large'` tag: everything else (default)
  - [x] Create `inferCapabilityTag(model: ModelEntry): CapabilityTag` helper function (exported for testing)

- [x] Task 3: Write unit tests for `model-router.ts` (AC: #1–#6)
  - [x] `selectModel` returns `large` model for `'generate'` task
  - [x] `selectModel` returns `mini` model for `'suggest'` task
  - [x] `selectModel` falls back to `availableModels[0]` when no match found
  - [x] `selectModel` falls back to `''` when `availableModels` is empty
  - [x] `selectModel` respects override routing table
  - [x] `inferCapabilityTag` returns `'mini'` for known mini model IDs
  - [x] `inferCapabilityTag` returns `'large'` for unknown/generic model IDs

## Dev Notes

### Architecture Context

This is a **pure service module** — no React, no UI imports. It must be importable in Vitest without any mocking.

**File location:** `src/lib/model-router.ts`

**Current model situation:** `App.tsx` manages a `models: CatalogModel[]` state array fetched from GitHub Models catalog API (`/github-models-proxy/catalog/models`). The `CatalogModel` interface in App.tsx is:
```typescript
interface CatalogModel {
  id: string
  name: string
  publisher: string
}
```
Note: the GitHub Models API response **does NOT** include capability tags. The `inferCapabilityTag()` function must derive them from model id/name heuristics.

**Current callLLM behaviour (App.tsx lines 209–294):**
```typescript
const callLLM = async ({ mode, messages, onChunk }: CallLLMOptions): Promise<string> => {
  const resolvedId = selectedModel === 'custom'
    ? customModelId.trim()
    : selectedModel
  if (!resolvedId) throw new Error('Please select a model')
  const modelDef = models.find(m => m.id === resolvedId)
  // ... uses resolvedId as model name in the API call
}
```
The `selectedModel` is a **user-override** — this must remain the final override mechanism (see Story 6.3).

**TODO(epic-6) markers to resolve (Story 6.3 — NOT this story):**
- `src/hooks/use-generation-engine.ts` lines 115, 149, 257, 373: `model: 'unknown'` in `logLLMCall`
- `src/hooks/use-suggestions-engine.ts` line 76: `model: 'unknown'` in `logLLMCall`

### Capability Tag Heuristics

Based on analysis of GitHub Models catalog (`gpt-4.1-mini`, `gpt-4.1`, `gpt-4o`, `gpt-4o-mini`, `Phi-3.5-mini`, etc.):

| Keyword in id/name | Tag |
|--------------------|-----|
| `mini`, `small`, `3.5`, `flash`, `haiku`, `phi`, `nano` | `mini` |
| everything else | `large` |

**Important:** Case-insensitive matching. Use `model.id.toLowerCase()` and `model.name.toLowerCase()`.

### DEFAULT_ROUTING_TABLE (Story 6.2 implements the values)

This story only creates the service structure. The actual default values (`generate → large`, etc.) are defined in Story 6.2. For Story 6.1, define the routing table with placeholder values that will be confirmed in 6.2:

```typescript
export const DEFAULT_ROUTING_TABLE: ModelRoutingTable = {
  generate: 'large',
  review: 'large',
  suggest: 'mini',
  refine: 'mini',
}
```

Story 6.2 will validate and document this table — no structural change expected.

### selectModel Implementation Sketch

```typescript
export function selectModel(
  task: TaskType,
  availableModels: ModelEntry[],
  routingTable: ModelRoutingTable = DEFAULT_ROUTING_TABLE,
): string {
  const desiredTag = routingTable[task]
  const match = availableModels.find(m => inferCapabilityTag(m) === desiredTag)
  return match?.id ?? availableModels[0]?.id ?? ''
}
```

### File Structure

```
src/lib/
  model-router.ts          ← NEW (this story)
  model-router.test.ts     ← NEW (this story) — or src/lib/__tests__/model-router.test.ts
```

Follow the **existing test co-location pattern**: some tests are in `src/lib/*.test.ts`, others in `src/lib/__tests__/*.test.ts`. Prefer `src/lib/__tests__/model-router.test.ts` to match most recent stories (observability.test.ts is in `src/lib/`, but newer tests go in `__tests__/`).

### Testing Standards

- Use **Vitest** (`import { describe, it, expect } from 'vitest'`)
- No mocking needed — pure function with plain array inputs
- Run: `npx vitest run src/lib/__tests__/model-router.test.ts`
- All existing 473 tests must still pass: `npx vitest run`

### References

- Epic 6 requirements: [Source: _bmad-output/planning-artifacts/epics.md#Epic-6]
- `CatalogModel` interface: [Source: src/App.tsx#L31-35]
- `callLLM` current implementation: [Source: src/App.tsx#L209-295]
- `TaskType` usage context: [Source: src/lib/observability.ts] — `task: string` in `LLMCallEvent`
- TODO markers: [Source: src/hooks/use-generation-engine.ts#L115,149,257,373]
- TODO markers: [Source: src/hooks/use-suggestions-engine.ts#L76]

## Dev Agent Record

### Agent Model Used

claude-sonnet-4.6

### Debug Log References

None — pure service module, no runtime dependencies, no mocking required.

### Completion Notes List

- Implemented `src/lib/model-router.ts` as a pure TypeScript service with no UI/React imports.
- Exported `TaskType`, `CapabilityTag`, `ModelEntry`, `ModelRoutingTable`, `DEFAULT_ROUTING_TABLE`, `inferCapabilityTag`, and `selectModel`.
- `inferCapabilityTag` uses case-insensitive keyword matching on `model.id + ' ' + model.name` against `['mini', 'small', '3.5', 'flash', 'haiku', 'phi', 'nano']`; defaults to `'large'`.
- `selectModel` resolves via routing table → capability tag match → fallback to `availableModels[0]?.id ?? ''`.
- `DEFAULT_ROUTING_TABLE` maps `generate/review → 'large'`, `suggest/refine → 'mini'`.
- 22 unit tests written in `src/lib/__tests__/model-router.test.ts` covering all ACs.
- Full suite: **495 tests pass** (473 pre-existing + 22 new). Zero regressions.

### File List

- `src/lib/model-router.ts` — NEW
- `src/lib/__tests__/model-router.test.ts` — NEW
- `_bmad-output/implementation-artifacts/6-1-create-model-router-ts-service.md` — UPDATED (status, tasks, dev record)

## Change Log

| Date | Agent | Change |
|------|-------|--------|
| 2026-03-10 | claude-sonnet-4.6 | Implemented Story 6.1: created model-router.ts service and 22 unit tests; all 495 tests pass; status set to review |
| 2026-03-10 | claude-sonnet-4.6 | Code review fixes: M4 — DEFAULT_ROUTING_TABLE frozen via Object.freeze() + ModelRoutingTable typed as Readonly; L1 — inferCapabilityTag now honours model.tags before heuristics; status set to done |
