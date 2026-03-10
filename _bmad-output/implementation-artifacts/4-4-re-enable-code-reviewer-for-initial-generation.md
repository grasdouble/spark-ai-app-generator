# Story 4.4: Re-enable code reviewer for initial generation

Status: done

## Story

As the system,
I want the LLM-powered `reviewGeneratedFiles()` to run after initial generation,
so that syntax errors are caught and fixed before the preview is shown.

## Acceptance Criteria

1. The commented-out `reviewGeneratedFiles()` block in `handleGenerate` (or `useGenerationEngine`) is re-enabled
2. If no issues are found: no toast is shown (silent pass)
3. If issues are fixed: toast shows `"Fixed N syntax issue(s) in M file(s)"`
4. The review does not block the success toast — it runs inline before setting generation state
5. The review uses the refactored `callLLM()` from Story 1.4 (not the old `callLLM(prompt, large)` signature)

## Tasks / Subtasks

- [x] Task 1: Fix the TypeScript errors in `src/lib/code-reviewer.ts` (pre-existing bug — prerequisite) (AC: #5)
  - [x] Lines 275, 283, 288, 291: `Argument of type '{ content: string; path: string; language: string; }' is not assignable to parameter of type 'never'`
  - [x] Root cause: `reviewedFiles` is inferred as `never[]` because it's initialized with `[]` and TypeScript cannot infer the type without a type annotation
  - [x] Fix: change `const reviewedFiles = []` to `const reviewedFiles: Array<{ path: string; content: string; language: string }> = []`
  - [x] Verify: `npx tsc --noEmit` passes after the fix
- [x] Task 2: Update `reviewGeneratedFiles()` signature to use the new `callLLM` API (AC: #5)
  - [x] Current signature in `code-reviewer.ts` line 238: `callLLM: (prompt: string, large: boolean) => Promise<string>`
  - [x] New signature from Story 1.4: `callLLM(options: CallLLMOptions): Promise<string>` where `options` has `{ messages, mode, task?, model? }`
  - [x] Update the `reviewCodeWithLLM()` internal call at line 220 to use the new API
  - [x] Adapt the `callLLM` wrapper passed to `reviewGeneratedFiles()` in `useGenerationEngine`
- [x] Task 3: Re-enable `reviewGeneratedFiles()` in `useGenerationEngine` (AC: #1, #4)
  - [x] Remove the comment block that disables the review (App.tsx lines 572–583 or the equivalent in `useGenerationEngine`)
  - [x] Call `reviewGeneratedFiles(generatedFiles, callLLMWrapper, 3)` after `validateOutput()`
  - [x] Use the filtered files from `validateOutput().filteredFiles` as input to the reviewer
  - [x] Set `const reviewedFiles = reviewResult.files`
- [x] Task 4: Update toast logic (AC: #2, #3, #4)
  - [x] Remove the existing `toast.info('Reviewing generated code for errors...')` that was left when the review was commented out (App.tsx line 572)
  - [x] After review completes: if `reviewResult.totalIssues > 0`, show `toast.success(\`Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)\`)`
  - [x] If `reviewResult.totalIssues === 0`: no toast (silent pass)
  - [x] The success toast `"Application generated successfully!"` still fires after the review
- [x] Task 5: Write integration test (AC: #1, #2, #3)
  - [x] Test: files with no issues → `reviewResult.totalIssues === 0`, no toast
  - [x] Test: files with `onClick={() = doSomething()}` → auto-fixed, `totalIssues === 1`

## Dev Notes

### Current State

In `src/App.tsx` (lines 572–583):
```typescript
toast.info('Reviewing generated code for errors...')
// const reviewResult = await reviewGeneratedFiles(generatedFiles, callLLM, 3)
// 
// if (reviewResult.totalIssues > 0) {
//   if (reviewResult.passes > 1) {
//     toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) across ${reviewResult.passes} review pass(es) in ${reviewResult.fixedFiles.length} file(s)`)
//   } else {
//     toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`)
//   }
// } else {
//   toast.success('Code review complete - no issues found!')
// }
//
const reviewedFiles = generatedFiles  // <-- this is the fallback when review is disabled
```

The review was commented out — presumably because of performance or the TypeScript errors in `code-reviewer.ts`. This story re-enables it after fixing the TS errors.

### Files to Modify

- **MODIFY** `src/lib/code-reviewer.ts` — fix TypeScript errors (lines 275, 283, 288, 291) + update `callLLM` adapter signature
- **MODIFY** `src/hooks/use-generation-engine.ts` — re-enable the review block, pass correct `callLLM` wrapper

### TypeScript Fix for code-reviewer.ts

The pre-existing bug (lines 253–293):

```typescript
// BEFORE (broken — reviewedFiles inferred as never[]):
const reviewedFiles = []

// AFTER (fixed):
const reviewedFiles: Array<{ path: string; content: string; language: string }> = []
```

This is the only change needed to resolve all 4 TS errors (lines 275, 283, 288, 291).

### callLLM Adapter

Story 1.4 refactors `callLLM` to accept `CallLLMOptions`. The `reviewCodeWithLLM` function in `code-reviewer.ts` calls `callLLM(reviewPrompt, false)` (old API). 

Update `reviewGeneratedFiles()` to accept the new API, or create an adapter wrapper in `useGenerationEngine`:

```typescript
// In useGenerationEngine.ts:
const callLLMForReview = async (prompt: string, _large: boolean): Promise<string> => {
  return callLLM({
    messages: [{ role: 'user', content: prompt }],
    mode: 'json',
    task: 'review',
  })
}

const reviewResult = await reviewGeneratedFiles(
  validatedFiles,
  callLLMForReview,
  3
)
```

This approach keeps `code-reviewer.ts` backward-compatible while using the new `callLLM` API.

### Toast Simplification

The original commented code had a multi-pass message (`"across N passes"`). Simplify for now:

```typescript
if (reviewResult.totalIssues > 0) {
  toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`)
}
// No toast if no issues (silent pass)
```

Remove the `toast.info('Reviewing generated code for errors...')` on line 572 — it's misleading when the review was disabled.

### Test Command

```bash
npx tsc --noEmit  # Must pass after the TS fix
npx vitest run src/lib/code-reviewer.test.ts
npx vitest run src/hooks/use-generation-engine.test.ts
```

---

## Senior Developer Review (AI)

**Reviewer:** AI Code Review (BMAD workflow)
**Date:** 2026-03-10
**Verdict:** ✅ APPROVED — 4 MEDIUM + 3 LOW issues found and fixed

### Issues Found & Fixed

| ID | Severity | Description | Fix Applied |
|----|----------|-------------|-------------|
| MEDIUM-1 | MEDIUM | `toast.info('Reviewing refined/improved code...')` in `refine()` and `applySuggestion()` violated AC #2 (silent pass) | Removed both `toast.info` calls |
| MEDIUM-2 | MEDIUM | `validateOutput()` only called in `generate()`, not in `refine()` or `applySuggestion()` — refinement outputs never validated | Added `validateOutput()` + `filteredFiles` wiring in both `refine()` and `applySuggestion()` |
| MEDIUM-3 | MEDIUM | `npx tsc --noEmit` not clean: `const hooks = []` inferred as `never[]` in `code-formatter.ts`; two test files using deprecated `outputFormat: 'streaming'` | Fixed type annotation; updated `'streaming'` → `'none'` in two test files |
| MEDIUM-4 | MEDIUM | `use-generation-engine.test.ts` had no coverage of the new 4.1/4.4 pipeline wiring (`validateOutput → filteredFiles → reviewGeneratedFiles`) | Added two new `describe` blocks (3 integration tests) covering the full pipeline contract |
| LOW-2 | LOW | `ALLOWED_IMPORTS` only allowed `@/lib/utils` (exact) — sub-path imports like `@/lib/utils/cn` or `@/lib/code-formatter` would be flagged as forbidden | Changed to `@/lib/` prefix in `template-manifest.ts`; updated tests |
| LOW-3 | LOW | `src/main.tsx` produced two warnings: one generic ("not in allowed files") + one targeted ("Forbidden file... was returned by LLM") | Deduplicated in `validateOutput()`: exact-forbidden files now emit only the targeted warning |
| LOW-4 | LOW | `passes` counter in `code-reviewer.ts` returned `maxPasses + 1` when loop was exhausted (for-loop over-increment) | Clamped with `Math.min(passNumber, maxPasses)`; added regression test |

### Change Log

| Date | Change | Reason |
|------|--------|--------|
| 2026-03-10 | Removed `toast.info` in `refine()` + `applySuggestion()` | MEDIUM-1: AC #2 silent-pass compliance |
| 2026-03-10 | Added `validateOutput()` wiring in `refine()` + `applySuggestion()` | MEDIUM-2: complete pipeline coverage |
| 2026-03-10 | Fixed TypeScript errors in `code-formatter.ts` + two test files | MEDIUM-3: `tsc --noEmit` now zero errors |
| 2026-03-10 | Added integration tests for validate→filter→review pipeline | MEDIUM-4: 383 tests passing, 32 in this file |
| 2026-03-10 | Status: review → done | Passed AI code review |
| 2026-03-10 | `ALLOWED_IMPORTS`: `@/lib/utils` → `@/lib/` prefix in `template-manifest.ts` | LOW-2: sub-path imports no longer false-positive |
| 2026-03-10 | Deduplicated warnings in `validateOutput()` for exact-forbidden files | LOW-3: `src/main.tsx` now emits 1 warning instead of 2 |
| 2026-03-10 | Clamped `passes` with `Math.min(passNumber, maxPasses)` in `code-reviewer.ts` | LOW-4: off-by-one fixed; 386 tests passing |
