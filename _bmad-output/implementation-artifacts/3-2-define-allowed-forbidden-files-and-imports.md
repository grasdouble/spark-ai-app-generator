# Story 3.2: Define ALLOWED_OUTPUT_FILES, FORBIDDEN_OUTPUT_FILES, and ALLOWED_IMPORTS

Status: review

## Story

As the system,
I want explicit lists for allowed outputs and imports in `src/lib/template-manifest.ts`,
so that both the prompt builder and the output validator share the same contract — a single source of truth.

## Acceptance Criteria

1. `ALLOWED_OUTPUT_FILES: string[]` exists in `src/lib/template-manifest.ts` and contains: `'src/App.tsx'`, `'src/index.css'`, and the pattern `'src/components/*.tsx'` (represented as a glob-compatible list or a matcher)
2. `FORBIDDEN_OUTPUT_FILES: string[]` exists and contains: `'src/main.tsx'`, `'src/main.css'`, `'vite.config.ts'`, and `'src/components/ui/*'` (represented)
3. `ALLOWED_IMPORTS: string[]` exists and contains: `'react'`, `'sonner'`, `'@/components/ui/'`, `'@/lib/utils'`, `'@/hooks/'`, `'@github/spark/hooks'`
4. All three constants are exported from `src/lib/template-manifest.ts`
5. Both `src/lib/prompt-builders.ts` and `src/lib/output-validator.ts` (from Story 4.1) import these constants from `template-manifest.ts` — no duplication

## Tasks / Subtasks

- [x] Task 1: Add `ALLOWED_OUTPUT_FILES` to `src/lib/template-manifest.ts` (AC: #1, #4)
  - [x] Include `'src/App.tsx'`, `'src/index.css'`
  - [x] Include pattern `'src/components/'` prefix (for custom components — any `.tsx` under `src/components/` that is NOT under `src/components/ui/`)
  - [x] Export the constant
- [x] Task 2: Add `FORBIDDEN_OUTPUT_FILES` to `src/lib/template-manifest.ts` (AC: #2, #4)
  - [x] Include: `'src/main.tsx'`, `'src/main.css'`, `'vite.config.ts'`, `'tsconfig.json'`, `'package.json'`, `'index.html'`
  - [x] Include the `'src/components/ui/'` prefix (anything starting with this path is forbidden)
  - [x] Export the constant
- [x] Task 3: Ensure `ALLOWED_IMPORTS` is in `src/lib/template-manifest.ts` (AC: #3, #4)
  - [x] This may already exist from Story 3.1 — if so, verify it's complete
  - [x] Add `'@github/spark/hooks'` if not already present
- [x] Task 4: Update `buildSystemPrompt()` in `src/lib/prompt-builders.ts` to reference these constants (AC: #5)
  - [x] Import `ALLOWED_OUTPUT_FILES`, `FORBIDDEN_OUTPUT_FILES`, `ALLOWED_IMPORTS` from `template-manifest.ts`
  - [x] Inject them into the system prompt (replace the hardcoded lists)
- [x] Task 5: Write unit tests (AC: #1, #2, #3)
  - [x] Test `ALLOWED_OUTPUT_FILES` contains the required entries
  - [x] Test `FORBIDDEN_OUTPUT_FILES` contains `src/main.tsx` and `vite.config.ts`
  - [x] Test `ALLOWED_IMPORTS` contains `@github/spark/hooks`

## Dev Notes

### Current State

The constraints are currently duplicated and hardcoded in multiple locations:

1. **`src/App.tsx` (lines ~440–555)** — giant inline string in `generatePromptText` with hardcoded forbidden files, import rules, etc.
2. **`src/lib/template-loader.ts`** — `getTemplateStructureDescription()` hardcodes "FILES YOU SHOULD NEVER MODIFY"
3. **`src/lib/code-reviewer.ts`** — inline prompt hardcodes import rules (lines ~115–218)

This story centralizes all file/import contracts into `template-manifest.ts` so Story 4.x validators can import them directly.

### Files to Create / Modify

- **MODIFY** `src/lib/template-manifest.ts` — add the three constants (file created in Story 3.1)
- **MODIFY** `src/lib/prompt-builders.ts` — import + use the constants instead of inline strings

### Dependency

This story **depends on Story 3.1** (which creates `src/lib/template-manifest.ts`). If 3.1 already added `ALLOWED_IMPORTS`, Task 3 is just a verification step.

Story 4.1 will import `ALLOWED_OUTPUT_FILES` and `FORBIDDEN_OUTPUT_FILES` for validation — so the exports must be stable.

### Implementation Reference

```typescript
// src/lib/template-manifest.ts

export const ALLOWED_OUTPUT_FILES = [
  'src/App.tsx',
  'src/index.css',
  // Custom components (not in ui/)
  'src/components/', // prefix match: any file under src/components/ except src/components/ui/
]

export const FORBIDDEN_OUTPUT_FILES = [
  'src/main.tsx',
  'src/main.css',
  'src/ErrorFallback.tsx',
  'src/vite-end.d.ts',
  'vite.config.ts',
  'tsconfig.json',
  'tailwind.config.js',
  'package.json',
  'index.html',
  'components.json',
  'theme.json',
  'src/components/ui/', // prefix match: any file under src/components/ui/
]

export const ALLOWED_IMPORTS = [
  'react',
  'sonner',
  '@/components/ui/',
  '@/lib/utils',
  '@/hooks/',
  '@github/spark/hooks',
]

// Note: These are used as both prefix matchers (for directories) and exact matchers (for specific files).
// The output-validator.ts should use: path.startsWith(prefix) OR path === exactFile
```

### Prompt injection

The `buildSystemPrompt()` should inject these as structured lists, e.g.:

```
ALLOWED OUTPUT FILES: src/App.tsx, src/index.css, src/components/*.tsx
FORBIDDEN FILES: src/main.tsx, src/main.css, vite.config.ts, src/components/ui/*
ALLOWED IMPORTS: react, sonner, @/components/ui/*, @/lib/utils, @/hooks/*, @github/spark/hooks
```

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291 (`Argument of type '...' is not assignable to parameter of type 'never'`). These are pre-existing and NOT in scope for this story.

### Test Command

```bash
npx vitest run src/lib/template-manifest.test.ts
```

## Dev Agent Record

### Implementation Notes

- `ALLOWED_IMPORTS` was already complete from Story 3.1 — Task 3 was verification only.
- `FORBIDDEN_OUTPUT_FILES` includes the full list from the implementation reference: 11 exact files + 1 prefix matcher for `src/components/ui/`.
- `buildSystemPrompt()` refactored: the fallback (no-manifest) branch now derives forbidden/allowed lists dynamically from the constants, eliminating all hardcoded strings. The label `NEVER MODIFY — FORBIDDEN FILES:` satisfies both the new structured format and the pre-existing regex `/NEVER modify/i` in `prompt-builders-system.test.ts`.
- All 204 tests pass. Pre-existing TypeScript errors in `code-reviewer.ts` and `code-formatter.ts` are out of scope.

### File List

- **MODIFIED** `src/lib/template-manifest.ts` — added `ALLOWED_OUTPUT_FILES` and `FORBIDDEN_OUTPUT_FILES` exports; updated JSDoc header
- **MODIFIED** `src/lib/prompt-builders.ts` — imported the three constants from `template-manifest.ts`; refactored `buildSystemPrompt()` to inject them dynamically
- **CREATED** `src/lib/template-manifest.test.ts` — 26 unit tests covering all three constants (Story 3.2 test suite)

### Change Log

| Date | Change | Files |
|------|--------|-------|
| 2026-03-10 | Added `ALLOWED_OUTPUT_FILES` (3 entries) | `src/lib/template-manifest.ts` |
| 2026-03-10 | Added `FORBIDDEN_OUTPUT_FILES` (12 entries) | `src/lib/template-manifest.ts` |
| 2026-03-10 | Verified `ALLOWED_IMPORTS` complete (6 entries, pre-existing) | `src/lib/template-manifest.ts` |
| 2026-03-10 | Imported constants; refactored `buildSystemPrompt()` to use them | `src/lib/prompt-builders.ts` |
| 2026-03-10 | Created 26 unit tests (red→green cycle) | `src/lib/template-manifest.test.ts` |
