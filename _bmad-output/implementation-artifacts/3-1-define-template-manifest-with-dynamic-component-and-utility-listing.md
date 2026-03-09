# Story 3.1: Define the Template Manifest with dynamic component and utility listing

Status: ready-for-dev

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

- [ ] Task 1: Create `src/lib/template-manifest.ts` with `TEMPLATE_MANIFEST` string constant (AC: #1)
  - [ ] Write a compact, human-readable string covering: stack, App.tsx entry, index.css, components/ui folder, persistence (useKV for generated apps)
  - [ ] Export `TEMPLATE_MANIFEST` as a named constant
- [ ] Task 2: Add `ALLOWED_IMPORTS` constant to `src/lib/template-manifest.ts` (AC: #5, #3.2 dependency prep)
  - [ ] Define `ALLOWED_IMPORTS: string[]` with: `'react'`, `'sonner'`, `'@/components/ui/'`, `'@/lib/utils'`, `'@/hooks/'`, `'@github/spark/hooks'`
  - [ ] Export `ALLOWED_IMPORTS`
- [ ] Task 3: Add `loadTemplateManifest()` to `src/lib/template-loader.ts` (AC: #2, #3, #4)
  - [ ] Define a static `COMPONENT_FILES` list (already known from `TEMPLATE_FILES`) → `availableComponents`
  - [ ] Define a static `UTILITY_FILES` list (utils.ts, use-mobile.ts) → `availableUtilities`
  - [ ] Return `{ availableComponents, availableUtilities, allowedImports: ALLOWED_IMPORTS, manifest: TEMPLATE_MANIFEST }`
  - [ ] Keep `loadTemplateFiles()` intact (used by `useTemplateFiles` hook for template merge)
- [ ] Task 4: Update `buildSystemPrompt()` in `src/lib/prompt-builders.ts` to accept manifest (AC: #6)
  - [ ] Change signature to accept `manifest: { availableComponents: string[]; availableUtilities: string[]; allowedImports: string[]; manifest: string }` instead of `templateFiles: TemplateFile[]`
  - [ ] Replace the full-file-content injection with the manifest string + component list injection
- [ ] Task 5: Update `useTemplateFiles` hook to also call `loadTemplateManifest()` and expose it (AC: #7)
  - [ ] The hook should expose both `templateFiles` (for template merge) and `templateManifest` (for prompt building)
  - [ ] Pass `templateManifest` to `useGenerationEngine` so it can pass it to `buildSystemPrompt()`
- [ ] Task 6: Write unit tests (AC: #2, #3, #4)
  - [ ] Test `loadTemplateManifest()` returns the correct shape
  - [ ] Test `TEMPLATE_MANIFEST` is a non-empty string
  - [ ] Test `availableComponents` contains expected shadcn/ui names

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
