# Story 6.2: Define default model routing table

Status: done

## Story

As the system,
I want a default routing table mapping tasks to model capability levels,
so that sensible defaults exist without hardcoding volatile model identifiers.

## Acceptance Criteria

1. The routing table in `model-router.ts` maps `generate` → first model tagged as `large`
2. The routing table maps `review` → first model tagged as `large`
3. The routing table maps `suggest` → first model tagged as `mini`
4. The routing table maps `refine` → first model tagged as `mini` (configurable)
5. The table is exported as `DEFAULT_ROUTING_TABLE` and overridable via a config object passed to `selectModel`
6. All mappings are documented with rationale in code comments

## Tasks / Subtasks

- [x] Task 1: Validate and document `DEFAULT_ROUTING_TABLE` in `src/lib/model-router.ts` (AC: #1–#6)
  - [x] Confirm the routing table created in Story 6.1 matches the ACs exactly:
    - `generate: 'large'` — full app generation needs max capability
    - `review: 'large'` — code review requires strong reasoning
    - `suggest: 'mini'` — suggestion prompts are lightweight, mini model is cost-effective
    - `refine: 'mini'` — incremental refinements are targeted, mini is sufficient
  - [x] Add inline JSDoc comments explaining the rationale for each mapping
  - [x] Verify the table is overridable: `selectModel(task, models, customTable)` works

- [x] Task 2: Add override config tests (AC: #5)
  - [x] Test: passing a custom routing table where `suggest → 'large'` overrides the default
  - [x] Test: verify `DEFAULT_ROUTING_TABLE` is exported as a named export and matches exact AC values

- [x] Task 3: Add integration smoke test for routing table resolution (AC: #1–#4)
  - [x] Given a model catalog with one `large` and one `mini` model:
    - `selectModel('generate', [...])` → returns the `large` model id
    - `selectModel('review', [...])` → returns the `large` model id
    - `selectModel('suggest', [...])` → returns the `mini` model id
    - `selectModel('refine', [...])` → returns the `mini` model id

## Dev Notes

### Dependency on Story 6.1

**Story 6.2 depends on Story 6.1 being complete.** Story 6.1 creates `model-router.ts` with the routing table scaffold. Story 6.2 validates, documents, and tests the routing table values.

**If Story 6.1 is already merged:** This story focuses on:
1. Verifying the `DEFAULT_ROUTING_TABLE` values exactly match ACs
2. Adding missing JSDoc/rationale comments
3. Adding the override config tests and integration smoke tests

**If the routing table values already match ACs from Story 6.1**, the code changes in this story may be minimal (comments + tests only).

### Routing Table Design Rationale

| Task | Tag | Reason |
|------|-----|--------|
| `generate` | `large` | Full app generation requires maximum capability — the quality of the initial generation is the most impactful user-facing output |
| `review` | `large` | Code review requires strong reasoning to detect subtle bugs — false negatives are costly (broken app silently shipped) |
| `suggest` | `mini` | Suggestion prompts are lightweight (file paths only, no content) — a mini model is sufficient and reduces latency/cost |
| `refine` | `mini` | Incremental refinements target specific files — the prompt is compact and the change scope is narrow; `mini` is configurable to `large` if quality is insufficient |

### Key Design Constraint

**Never hardcode model names** (e.g., `'gpt-4.1'`, `'gpt-4o-mini'`). Model names are volatile — GitHub Models catalog changes over time. The routing table uses capability tags (`'large'` / `'mini'`) that are inferred from model IDs at runtime via `inferCapabilityTag()`.

### Example: Custom Routing Table Override

```typescript
// Override: use large model for refinements (if mini quality is insufficient)
const customTable: ModelRoutingTable = {
  ...DEFAULT_ROUTING_TABLE,
  refine: 'large',
}
const modelId = selectModel('refine', availableModels, customTable)
```

### File to Modify

- **MODIFY** `src/lib/model-router.ts` — add/update JSDoc comments on `DEFAULT_ROUTING_TABLE`
- **ADD** tests to `src/lib/__tests__/model-router.test.ts` — Story 6.2 section

### Testing Standards

- Use **Vitest** (`import { describe, it, expect } from 'vitest'`)
- Test file: `src/lib/__tests__/model-router.test.ts` (shared with Story 6.1 tests)
- Run: `npx vitest run src/lib/__tests__/model-router.test.ts`
- All existing tests must still pass: `npx vitest run`

### References

- Epic 6 routing table spec: [Source: _bmad-output/planning-artifacts/epics.md#Story-6.2]
- `DEFAULT_ROUTING_TABLE` scaffold: [Source: src/lib/model-router.ts] (created by Story 6.1)
- `inferCapabilityTag` heuristics: [Source: src/lib/model-router.ts#inferCapabilityTag] (created by Story 6.1)
- `selectModel` signature: [Source: src/lib/model-router.ts#selectModel] (created by Story 6.1)

## Dev Agent Record

### Agent Model Used

claude-sonnet-4.6

### Debug Log References

None.

### Completion Notes List

- Task 1: `DEFAULT_ROUTING_TABLE` in `src/lib/model-router.ts` validated — all 4 mappings match ACs exactly. JSDoc rationale comments were already present from Story 6.1 (no changes required). Override via `selectModel(task, models, customTable)` confirmed working.
- Task 2: Added `describe('Story 6.2 - Routing Table Override & Integration')` block with override tests: `suggest → large` override, `refine → large` override, immutability of `DEFAULT_ROUTING_TABLE` after override call. Also added full AC value assertions and key-set check.
- Task 3: Added 4 integration smoke tests confirming `generate`/`review` → large model id and `suggest`/`refine` → mini model id given a one-large + one-mini catalog.
- Test count: 22 (Story 6.1) + 13 (Story 6.2) = 35 in model-router.test.ts. Full suite: 508 passed.

### File List

- `src/lib/__tests__/model-router.test.ts` — added Story 6.2 describe block (13 new tests)
- `_bmad-output/implementation-artifacts/6-2-define-default-model-routing-table.md` — status updated, tasks marked complete, Dev Agent Record filled

### Change Log

| Date | Version | Description | Author |
|------|---------|-------------|--------|
| 2026-03-10 | 1.1 | Code review completed — M4 fix: `ModelRoutingTable` typed as `Readonly<Record<TaskType, CapabilityTag>>`, `DEFAULT_ROUTING_TABLE` wrapped with `Object.freeze()`; L1 fix: `inferCapabilityTag` now honours `model.tags[0]` before heuristics. All 517 tests passing. Status → done. | claude-sonnet-4.6 |
