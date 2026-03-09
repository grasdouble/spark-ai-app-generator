# Story 3.1: Define the Template Manifest with dynamic component and utility listing

Status: review

## Story

As a developer,
I want a `TEMPLATE_MANIFEST` constant in `src/lib/template-manifest.ts` and an updated `template-loader.ts` that produces a structured manifest at runtime,
so that the LLM receives a compact, declarative description of the template — including the list of available components and utilities — instead of 50+ raw file contents.

## Acceptance Criteria

1. `src/lib/template-manifest.ts` exists and exports `TEMPLATE_MANIFEST` — a plain human-readable string describing: stack, main app file, CSS file, components folder, persistence method
2. `loadTemplateManifest()` is added to `src/lib/template-loader.ts` and returns `{ availableComponents: string[], availableUtilities: string[], allowedImports: string[], manifest: string }`
3. `availableComponents` is dynamically derived from the list of filenames in `src/components/ui/`
4. `availableUtilities` is derived from filenames in `src/lib/`
5. `allowedImports` is the `ALLOWED_IMPORTS` constant from `template-manifest.ts`
6. `buildSystemPrompt()` in `src/lib/prompt-builders.ts` accepts and uses the manifest result instead of raw file contents
7. `template-loader.ts` no longer serializes full file contents into the prompt context

## Tasks / Subtasks

- [x] Task 1: Create `src/lib/template-manifest.ts` with `TEMPLATE_MANIFEST` string constant (AC: #1)
  - [x] Write a compact, human-readable string covering: stack, App.tsx entry, index.css, components/ui folder, persistence (useKV for generated apps)
  - [x] Export `TEMPLATE_MANIFEST` as a named constant
- [x] Task 2: Add `ALLOWED_IMPORTS` constant to `src/lib/template-manifest.ts` (AC: #5, #3.2 dependency prep)
  - [x] Define `ALLOWED_IMPORTS: string[]` with: `'react'`, `'sonner'`, `'@/components/ui/'`, `'@/lib/utils'`, `'@/hooks/'`, `'@github/spark/hooks'`
  - [x] Export `ALLOWED_IMPORTS`
- [x] Task 3: Add `loadTemplateManifest()` to `src/lib/template-loader.ts` (AC: #2, #3, #4)
  - [x] Define a static `COMPONENT_FILES` list (already known from `TEMPLATE_FILES`) → `availableComponents`
  - [x] Define a static `UTILITY_FILES` list (utils.ts, use-mobile.ts) → `availableUtilities`
  - [x] Return `{ availableComponents, availableUtilities, allowedImports: ALLOWED_IMPORTS, manifest: TEMPLATE_MANIFEST }`
  - [x] Keep `loadTemplateFiles()` intact (used by `useTemplateFiles` hook for template merge)
- [x] Task 4: Update `buildSystemPrompt()` in `src/lib/prompt-builders.ts` to accept manifest (AC: #6)
  - [x] Change signature to accept `manifest: { availableComponents: string[]; availableUtilities: string[]; allowedImports: string[]; manifest: string }` instead of `templateFiles: TemplateFile[]`
  - [x] Replace the full-file-content injection with the manifest string + component list injection
- [x] Task 5: Update `useTemplateFiles` hook to also call `loadTemplateManifest()` and expose it (AC: #7)
  - [x] The hook should expose both `templateFiles` (for template merge) and `templateManifest` (for prompt building)
  - [x] Pass `templateManifest` to `useGenerationEngine` so it can pass it to `buildSystemPrompt()`
- [x] Task 6: Write unit tests (AC: #2, #3, #4)
  - [x] Test `loadTemplateManifest()` returns the correct shape
  - [x] Test `TEMPLATE_MANIFEST` is a non-empty string
  - [x] Test `availableComponents` contains expected shadcn/ui names

## Dev Notes

### Current State

`src/lib/template-loader.ts` (132 lines) fetches **55 files** at runtime (all shadcn/ui components, config files, App.tsx, etc.) and serializes them as a giant `getTemplateStructureDescription()` string injected into prompts. This causes:
- Very large system prompts (~50k+ chars)
- High token cost on every generation call
- Slow startup (55 network fetches)

The `TEMPLATE_FILES` array in `template-loader.ts` already defines the complete list of 55 files — use it as the source of truth for `availableComponents` and `availableUtilities`.

### Files to Create / Modify

- **CREATE** `src/lib/template-manifest.ts` — new file with `TEMPLATE_MANIFEST` and `ALLOWED_IMPORTS`
- **MODIFY** `src/lib/template-loader.ts` — add `loadTemplateManifest()`, keep `loadTemplateFiles()` intact
- **MODIFY** `src/lib/prompt-builders.ts` — update `buildSystemPrompt()` signature (from Story 2.2)
- **MODIFY** `src/hooks/use-template-files.ts` — expose `templateManifest` (from Story 2.6)

### TEMPLATE_MANIFEST string content

The manifest should be a compact, LLM-friendly string. Example content:

```
SPARK TEMPLATE MANIFEST
=======================
Stack: React 18 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui v4

Entry Points:
- src/App.tsx — Main component (MUST have `export default`, MUST NOT mount itself)
- src/index.css — Theme variables and custom styles (Tailwind base)

Pre-installed UI Components (src/components/ui/):
accordion, alert, alert-dialog, aspect-ratio, avatar, badge, breadcrumb, button,
calendar, card, carousel, chart, checkbox, collapsible, command, context-menu,
dialog, drawer, dropdown-menu, form, hover-card, input, input-otp, label,
menubar, navigation-menu, pagination, popover, progress, radio-group, resizable,
scroll-area, select, separator, sheet, sidebar, skeleton, slider, sonner, switch,
table, tabs, textarea, toggle, toggle-group, tooltip

Available Utilities (src/lib/):
utils.ts (cn helper), code-formatter.ts, export.ts, syntax-highlighter.ts

Persistence:
- useKV from '@github/spark/hooks' — for data in the generated app
- NEVER use useLocalStorage in generated app code

Allowed Imports:
- react, sonner
- @/components/ui/*
- @/lib/utils
- @/hooks/*
- @github/spark/hooks

Forbidden:
- NO external CDN links
- NO icon libraries (use emoji/Unicode only)
- NO modifications to src/main.tsx, vite.config.ts, src/components/ui/*
```

### `loadTemplateManifest()` Implementation

```typescript
// src/lib/template-loader.ts (addition)
import { TEMPLATE_MANIFEST, ALLOWED_IMPORTS } from './template-manifest'

export interface TemplateManifest {
  availableComponents: string[]
  availableUtilities: string[]
  allowedImports: string[]
  manifest: string
}

const COMPONENT_FILES = [
  'accordion', 'alert', 'alert-dialog', 'aspect-ratio', 'avatar', 'badge',
  'breadcrumb', 'button', 'calendar', 'card', 'carousel', 'chart', 'checkbox',
  'collapsible', 'command', 'context-menu', 'dialog', 'drawer', 'dropdown-menu',
  'form', 'hover-card', 'input', 'input-otp', 'label', 'menubar',
  'navigation-menu', 'pagination', 'popover', 'progress', 'radio-group',
  'resizable', 'scroll-area', 'select', 'separator', 'sheet', 'sidebar',
  'skeleton', 'slider', 'sonner', 'switch', 'table', 'tabs', 'textarea',
  'toggle', 'toggle-group', 'tooltip'
]

const UTILITY_FILES = ['utils', 'code-formatter', 'export', 'syntax-highlighter']

export function loadTemplateManifest(): TemplateManifest {
  return {
    availableComponents: COMPONENT_FILES,
    availableUtilities: UTILITY_FILES,
    allowedImports: ALLOWED_IMPORTS,
    manifest: TEMPLATE_MANIFEST
  }
}
```

### `buildSystemPrompt()` updated signature

Story 2.2 created `buildSystemPrompt(templateFiles: TemplateFile[]): string`. This story changes the signature:

```typescript
// Before (Story 2.2):
export function buildSystemPrompt(templateFiles: TemplateFile[]): string

// After (this story):
export function buildSystemPrompt(manifest: TemplateManifest): string
```

The prompt body replaces raw file content injection with the manifest string.

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291 (`Argument of type '...' is not assignable to parameter of type 'never'`). These are pre-existing and NOT in scope for this story — do not attempt to fix them.

### Test Command

```bash
npx vitest run src/lib/template-manifest.test.ts
npx vitest run src/lib/template-loader.test.ts
```

## Dev Agent Record

- **Agent:** claude-sonnet-4.6 (github-copilot/claude-sonnet-4.6)
- **Date:** 2026-03-10
- **Implementation approach:** Red-green-refactor. Tests written first for `template-manifest.ts` and `loadTemplateManifest()`, then implementation, then full suite validated (178 tests, 0 failures).
- **TemplateManifest interface:** Defined in `template-loader.ts` as single source of truth; re-exported from `prompt-builders.ts` for downstream consumers.
- **COMPONENT_FILES count:** 46 components (accordion through tooltip including all shadcn/ui v4 set).
- **Pre-existing TS errors confirmed:** `code-reviewer.ts` (4 errors), `code-formatter.ts` (5 errors) — not touched.

## File List

### Created
- `src/lib/template-manifest.ts` — `TEMPLATE_MANIFEST` string + `ALLOWED_IMPORTS` constant
- `src/lib/__tests__/template-manifest.test.ts` — 15 unit tests for `TEMPLATE_MANIFEST` and `ALLOWED_IMPORTS`
- `src/lib/__tests__/template-loader-manifest.test.ts` — 15 unit tests for `loadTemplateManifest()`

### Modified
- `src/lib/template-loader.ts` — Added `TemplateManifest` interface, `COMPONENT_FILES`, `UTILITY_FILES`, `loadTemplateManifest()`; kept `loadTemplateFiles()` intact
- `src/lib/prompt-builders.ts` — Removed inline `TemplateManifest` definition; now imports and re-exports from `template-loader.ts`
- `src/hooks/use-template-files.ts` — Exposes `templateManifest` via `loadTemplateManifest()` (synchronous, no new async)
- `src/hooks/use-generation-engine.ts` — Accepts optional `templateManifest` in options; passes it to all three `buildSystemPrompt()` calls

## Change Log

| Date       | Change                                                                              |
|------------|-------------------------------------------------------------------------------------|
| 2026-03-10 | Created `src/lib/template-manifest.ts` with `TEMPLATE_MANIFEST` and `ALLOWED_IMPORTS` |
| 2026-03-10 | Added `loadTemplateManifest()` + `TemplateManifest` interface to `template-loader.ts` |
| 2026-03-10 | Updated `prompt-builders.ts` to import `TemplateManifest` from `template-loader.ts`  |
| 2026-03-10 | Updated `use-template-files.ts` to expose `templateManifest`                         |
| 2026-03-10 | Updated `use-generation-engine.ts` to accept and forward `templateManifest`           |
| 2026-03-10 | Added 30 unit tests across 2 new test files; full suite 178/178 passing               |
