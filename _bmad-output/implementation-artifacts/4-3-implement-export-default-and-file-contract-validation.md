# Story 4.3: Implement export default check and file contract validation

Status: done

## Story

As the system,
I want `src/App.tsx` validated for the presence of `export default` and the absence of modifications to forbidden files,
so that the preview iframe never silently fails due to a missing export.

## Acceptance Criteria

1. If the LLM returns `src/App.tsx` without `export default`, `validateOutput()` adds error: `"App.tsx is missing export default — preview will not work"`
2. If `src/App.tsx` is not present at all in the generated files, `validateOutput()` adds error: `"App.tsx is missing from generated files — generation failed"`
3. If the LLM attempts to return `src/main.tsx` or `vite.config.ts`, those files are stripped (warnings added) — already handled by Story 4.2's file filter, but the error message must be specific
4. A toast error is shown to the user when App.tsx is missing or lacks `export default`
5. The validation errors do NOT prevent the generation from being saved — they are warnings that inform the user

## Tasks / Subtasks

- [x] Task 1: Implement `checkAppTsxContract(files: TemplateFile[]): string[]` (AC: #1, #2)
  - [x] Add to `src/lib/output-validator.ts` (internal helper)
  - [x] Find the file with `path === 'src/App.tsx'`
  - [x] If not found: add error `"App.tsx is missing from generated files — generation failed"`
  - [x] If found but content does not contain `export default `: add error `"App.tsx is missing export default — preview will not work"`
  - [x] Return `string[]` of errors
- [x] Task 2: Implement `checkForbiddenFiles(files: TemplateFile[]): string[]` (AC: #3)
  - [x] Add to `src/lib/output-validator.ts` (internal helper)
  - [x] For each file in `FORBIDDEN_OUTPUT_FILES` exact matches: if found in files, add warning `"Forbidden file '${path}' was returned by LLM — stripped"`
  - [x] Note: the actual stripping is done by `checkAllowedFiles()` from Story 4.2 — this check is just for specific, named forbidden files with targeted error messages
- [x] Task 3: Integrate both helpers into `validateOutput()` (AC: #1, #2, #3)
  - [x] Call `checkAppTsxContract(filteredFiles)` (after allowed-files filter from Story 4.2)
  - [x] Call `checkForbiddenFiles(files)` (on the original, unfiltered files)
  - [x] Add results to `errors` and `warnings` respectively
- [x] Task 4: Show toast errors in `useGenerationEngine` for App.tsx contract violations (AC: #4, #5)
  - [x] The existing wiring from Story 4.1 already shows toast errors — verify it still works
  - [x] The generation should be saved even if App.tsx is missing export default (user can see the error and the files)
- [x] Task 5: Write unit tests (AC: #1, #2, #3)
  - [x] Test: files with valid `export default function App()` → no error
  - [x] Test: files with `export default App` → no error
  - [x] Test: App.tsx missing `export default` → error added
  - [x] Test: App.tsx not present in files → error added
  - [x] Test: `src/main.tsx` in files → warning added (file is forbidden)
  - [x] Test: `vite.config.ts` in files → warning added (file is forbidden)

## Dev Notes

### Current State

This story builds on Story 4.1 (stub) and Story 4.2 (file/import checks). After 4.3, the validator will have all three check layers:
1. ✅ Allowed files check (4.2) — strips unknown files
2. ✅ Forbidden imports check (4.2) — errors for bad imports
3. ✅ App.tsx contract check (4.3) — errors for missing export default
4. ✅ Forbidden files specific messages (4.3) — targeted warnings for known forbidden files

### Files to Modify

- **MODIFY** `src/lib/output-validator.ts` — add `checkAppTsxContract()` and `checkForbiddenFiles()`, integrate into `validateOutput()`

### Export Default Detection

The check should handle common forms of `export default`:

```typescript
function hasExportDefault(content: string): boolean {
  return (
    /export\s+default\s+function/.test(content) ||    // export default function App()
    /export\s+default\s+class/.test(content) ||        // export default class App
    /export\s+default\s+\w+/.test(content)             // export default App (named)
  )
}
```

Be careful not to false-positive on `// export default` (comments). A simple line-by-line check or ignoring comment lines is sufficient.

### Preview Failure Context

When `export default` is missing from `src/App.tsx`, the preview iframe (in `src/components/LivePreview.tsx`) will silently fail — the component mounts but nothing renders. This is a silent UX failure that is hard to debug. The validator catches it early and informs the user.

### App.tsx Template Content

The template `src/App.tsx` (from `spark-template-main-70614e8/src/App.tsx`) has a placeholder `export default function App()`. The LLM should always include it. If it doesn't, it means the LLM truncated the file or made an error.

### Complete `validateOutput()` after this story

```typescript
export function validateOutput(files: TemplateFile[]): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  // Step 1: Filter forbidden files + collect warnings
  const { valid: allowedFiles, warnings: fileWarnings } = checkAllowedFiles(files)
  warnings.push(...fileWarnings)

  // Step 2: Check forbidden imports
  const importErrors = checkForbiddenImports(allowedFiles)
  errors.push(...importErrors)

  // Step 3: Check App.tsx contract (on filtered files)
  const contractErrors = checkAppTsxContract(allowedFiles)
  errors.push(...contractErrors)

  // Step 4: Check for specific forbidden files in original list
  const forbiddenWarnings = checkForbiddenFiles(files)
  warnings.push(...forbiddenWarnings)

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    filteredFiles: allowedFiles,
  }
}
```

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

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

None. Story 4.3 correctly adds the `export default` check and the `checkForbiddenFiles` filter step to `validateOutput()`; all acceptance criteria met.

### Change Log

| Date | Change | Reason |
|------|--------|--------|
| 2026-03-10 | Status: review → done | Passed AI code review; all MEDIUM issues resolved at epic level |
