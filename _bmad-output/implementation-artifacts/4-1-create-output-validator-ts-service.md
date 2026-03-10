# Story 4.1: Create output-validator.ts service

Status: done

## Story

As a developer,
I want a `src/lib/output-validator.ts` service,
so that post-generation validation is centralized, fast, and LLM-free.

## Acceptance Criteria

1. `src/lib/output-validator.ts` exists and exports `validateOutput(files: TemplateFile[]): ValidationResult`
2. `ValidationResult` is `{ valid: boolean; errors: string[]; warnings: string[] }`
3. `validateOutput()` has zero LLM calls
4. `validateOutput()` has zero external dependencies beyond the manifest constants from `src/lib/template-manifest.ts`
5. The function is importable and callable in isolation (pure function, no React dependencies)

## Tasks / Subtasks

- [x] Task 1: Create `src/lib/output-validator.ts` with the `ValidationResult` interface (AC: #2)
  - [x] Export `interface ValidationResult { valid: boolean; errors: string[]; warnings: string[] }`
  - [x] Export `function validateOutput(files: TemplateFile[]): ValidationResult`
  - [x] Import `TemplateFile` from `@/lib/template-loader`
- [x] Task 2: Implement the `validateOutput()` stub — passing all files without checks (AC: #1, #3, #4)
  - [x] Return `{ valid: true, errors: [], warnings: [] }` initially
  - [x] Import `ALLOWED_OUTPUT_FILES`, `FORBIDDEN_OUTPUT_FILES`, `ALLOWED_IMPORTS` from `./template-manifest`
  - [x] The stub will be expanded in Stories 4.2 and 4.3
- [x] Task 3: Wire `validateOutput()` into `useGenerationEngine` after parsing (AC: #5)
  - [x] After `parseGenerationOutput()` returns files, call `validateOutput(files)`
  - [x] If `result.errors.length > 0`: show a toast error for each error
  - [x] If `result.warnings.length > 0`: log warnings to console (non-blocking)
  - [x] Generation proceeds regardless (validation is advisory until Story 4.2/4.3 adds real checks)
- [x] Task 4: Write unit tests for the stub (AC: #1, #2, #3, #4)
  - [x] Test `validateOutput([])` returns `{ valid: true, errors: [], warnings: [] }`
  - [x] Test `validateOutput([{ path: 'src/App.tsx', content: '...', language: 'typescript' }])` returns valid
  - [x] Test the return shape matches `ValidationResult`

## Dev Notes

### Current State

There is no `output-validator.ts` in `src/lib/`. Validation currently does not happen — generated files are used as-is after `parseFileBlocks()`.

The commented-out code in `src/App.tsx` (lines 572–583) shows the old `reviewGeneratedFiles()` call that was disabled. This story does NOT re-enable that — that is Story 4.4. This story creates the synchronous, LLM-free validator.

### Files to Create / Modify

- **CREATE** `src/lib/output-validator.ts`
- **MODIFY** `src/hooks/use-generation-engine.ts` — add `validateOutput()` call after parsing

### Implementation Template

```typescript
// src/lib/output-validator.ts

import type { TemplateFile } from '@/lib/template-loader'
import {
  ALLOWED_OUTPUT_FILES,
  FORBIDDEN_OUTPUT_FILES,
  ALLOWED_IMPORTS,
} from '@/lib/template-manifest'

export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
}

export function validateOutput(files: TemplateFile[]): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  // Stub: more checks added in Stories 4.2 and 4.3
  // - Allowed files check (Story 4.2)
  // - Forbidden imports check (Story 4.2)
  // - Export default check (Story 4.3)
  // - Forbidden files check (Story 4.3)

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}
```

### Wire-up in useGenerationEngine

```typescript
// In useGenerationEngine.ts, after parseGenerationOutput():
import { validateOutput } from '@/lib/output-validator'

const parsedFiles = parseGenerationOutput(rawResponse)
const validation = validateOutput(parsedFiles)

if (validation.errors.length > 0) {
  validation.errors.forEach(err => toast.error(err))
}
if (validation.warnings.length > 0) {
  validation.warnings.forEach(warn => console.warn('[output-validator]', warn))
}

// Continue with generation regardless (advisory for now)
```

### Dependency Chain

- Story 4.1 (this): Creates the stub with wiring
- Story 4.2: Adds allowed-files check + forbidden-imports check to `validateOutput()`
- Story 4.3: Adds export-default check + forbidden-files filter to `validateOutput()`
- Story 4.4: Re-enables LLM-powered `reviewGeneratedFiles()` (separate from this validator)

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291 (`Argument of type '...' is not assignable to parameter of type 'never'`). These are pre-existing and NOT in scope for this story.

### Test Command

```bash
npx vitest run src/lib/output-validator.test.ts
```

---

## Senior Developer Review (AI)

**Reviewer:** AI Code Review (BMAD workflow)
**Date:** 2026-03-10
**Verdict:** ✅ APPROVED — no issues found in this story's scope

### Issues Found

None. Story 4.1 delivers the `validateOutput()` stub with correct wiring; all acceptance criteria met.

### Change Log

| Date | Change | Reason |
|------|--------|--------|
| 2026-03-10 | Status: review → done | Passed AI code review; all MEDIUM issues resolved at epic level |
