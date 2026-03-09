# Story 4.2: Implement allowed files check and forbidden imports check

Status: ready-for-dev

## Story

As the system,
I want generated files validated against the allowed list and scanned for forbidden imports,
so that the LLM cannot write forbidden files or import forbidden packages.

## Acceptance Criteria

1. A file not in `ALLOWED_OUTPUT_FILES` (and not starting with `src/components/`) is filtered out and a warning is logged: `"File ${path} is not in allowed output files — skipped"`
2. A generated file containing `import ... from '@phosphor-icons/react'` (or any import not in `ALLOWED_IMPORTS`) triggers: error `"Forbidden import '@phosphor-icons/react' found in ${path}"`
3. A toast warning is shown to the user for each forbidden import error
4. Filtered files do NOT appear in the generation result
5. Allowed custom component files (under `src/components/` but NOT `src/components/ui/`) pass through

## Tasks / Subtasks

- [ ] Task 1: Implement `checkAllowedFiles(files: TemplateFile[]): { valid: TemplateFile[]; warnings: string[] }` (AC: #1, #4, #5)
  - [ ] Add to `src/lib/output-validator.ts` (internal helper, not exported)
  - [ ] For each file: check if `file.path === 'src/App.tsx'` or `file.path === 'src/index.css'` or `file.path.startsWith('src/components/') && !file.path.startsWith('src/components/ui/')`
  - [ ] If not allowed: add to warnings array and exclude from valid files
  - [ ] Return `{ valid: TemplateFile[], warnings: string[] }`
- [ ] Task 2: Implement `checkForbiddenImports(files: TemplateFile[]): string[]` (AC: #2)
  - [ ] Add to `src/lib/output-validator.ts` (internal helper)
  - [ ] For each TypeScript/TSX file: scan content for `import` statements
  - [ ] Extract the module specifier from each import
  - [ ] Check if the module matches any of `ALLOWED_IMPORTS` (prefix match for paths like `@/components/ui/`)
  - [ ] If NOT matching: add error `"Forbidden import '${module}' found in ${path}"`
  - [ ] Return `string[]` of error messages
- [ ] Task 3: Integrate helpers into `validateOutput()` (AC: #1, #2, #3, #4)
  - [ ] Call `checkAllowedFiles()` first — update the files list
  - [ ] Call `checkForbiddenImports()` on the valid files
  - [ ] Populate `result.warnings` with file-filter warnings
  - [ ] Populate `result.errors` with forbidden import errors
  - [ ] Return the filtered `files` as a new property: extend `ValidationResult` to include `filteredFiles?: TemplateFile[]`
- [ ] Task 4: Update `useGenerationEngine` to use `filteredFiles` from validation result (AC: #4)
  - [ ] After `validateOutput()`, use `result.filteredFiles ?? parsedFiles` as the final file list
  - [ ] Show toast warnings for each `result.warnings` entry
  - [ ] Show toast errors for each `result.errors` entry
- [ ] Task 5: Write comprehensive unit tests (AC: #1, #2, #3, #4, #5)
  - [ ] Test file `src/main.tsx` → warning + excluded from output
  - [ ] Test file `src/components/MyButton.tsx` → allowed (custom component)
  - [ ] Test file `src/components/ui/button.tsx` → warning + excluded
  - [ ] Test import `@phosphor-icons/react` → forbidden import error
  - [ ] Test import `react` → allowed
  - [ ] Test import `@/components/ui/button` → allowed
  - [ ] Test import `@/lib/utils` → allowed
  - [ ] Test import `lodash` → forbidden import error

## Dev Notes

### Current State

`src/lib/output-validator.ts` exists as a stub from Story 4.1 — this story fills it in.

The forbidden imports context comes from the current inline prompt in `src/App.tsx` (lines ~380–440):
```
NO external APIs or CDN links
DO NOT import any icon libraries - use text/emoji for visual elements
```

And from `src/lib/code-reviewer.ts` (lines 176–180):
```
If code uses Input, Button, Card, etc. → MUST import from '@/components/ui/...'
If code uses useKV → MUST import from '@github/spark/hooks'
```

### Files to Modify

- **MODIFY** `src/lib/output-validator.ts` — implement the two helpers and wire into `validateOutput()`
- **MODIFY** `src/hooks/use-generation-engine.ts` — use `filteredFiles` from validation

### Import Checking Logic

```typescript
// Simple heuristic: extract from `import ... from 'module'` statements
function extractImports(content: string): string[] {
  const importRegex = /from\s+['"]([^'"]+)['"]/g
  const imports: string[] = []
  let match
  while ((match = importRegex.exec(content)) !== null) {
    imports.push(match[1])
  }
  return imports
}

function isAllowedImport(module: string, allowedImports: string[]): boolean {
  return allowedImports.some(allowed => 
    module === allowed ||           // exact match: 'react', 'sonner'
    module.startsWith(allowed)      // prefix match: '@/components/ui/', '@/hooks/'
  )
}
```

### Updated ValidationResult

```typescript
export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
  filteredFiles: TemplateFile[]  // files after filtering out forbidden ones
}
```

### Known Edge Cases

- `@phosphor-icons/react` is used in `src/App.tsx` (the builder tool itself, line 11). The validator only runs on **generated** files (output of LLM), NOT on the builder's own source files. Make sure the hook passes only the LLM-generated files to `validateOutput()`, not all files.
- Files with `.css` extension don't have TypeScript imports — skip import checking for non-TS/TSX files.

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

### Test Command

```bash
npx vitest run src/lib/output-validator.test.ts
```
