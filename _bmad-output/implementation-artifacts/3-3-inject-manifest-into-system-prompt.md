# Story 3.3: Inject Template Manifest into system prompt (replace full file content injection)

Status: ready-for-dev

## Story

As the system,
I want `buildSystemPrompt()` to use the Template Manifest instead of serialized file contents,
so that prompt size is reduced by ~60-70% for non-refinement calls.

## Acceptance Criteria

1. `buildSystemPrompt()` uses `TEMPLATE_MANIFEST` text — not raw file contents
2. The `coreFilesContext` block (App.tsx + index.css full content) is removed from the system prompt
3. Prompt size is measurably smaller than before (observable via observability logs from Story 5.2)
4. No regression in generation quality (manual smoke test on 3 prompts)
5. The manifest string is injected including `availableComponents`, `availableUtilities`, and `allowedImports`

## Tasks / Subtasks

- [ ] Task 1: Update `buildSystemPrompt()` in `src/lib/prompt-builders.ts` to use manifest (AC: #1, #2, #5)
  - [ ] Replace `templateFiles: TemplateFile[]` parameter with `manifest: TemplateManifest` (from `loadTemplateManifest()`)
  - [ ] Inject `manifest.manifest` (the TEMPLATE_MANIFEST string) into the system prompt
  - [ ] Inject `manifest.availableComponents.join(', ')` as the components list
  - [ ] Inject `manifest.allowedImports.join(', ')` as the allowed imports section
  - [ ] Remove any raw file content injection (no more `files.map(f => f.content)` or `getTemplateStructureDescription()`)
- [ ] Task 2: Remove `getTemplateStructureDescription()` usage from `src/lib/prompt-builders.ts` (AC: #2)
  - [ ] Verify `getTemplateStructureDescription()` is no longer called in prompt-builders.ts
  - [ ] Keep `getTemplateStructureDescription()` in template-loader.ts for now (do not delete it — may be used elsewhere)
- [ ] Task 3: Update callers of `buildSystemPrompt()` to pass manifest (AC: #1)
  - [ ] `useGenerationEngine` hook: pass `templateManifest` from `useTemplateFiles` to `buildSystemPrompt()`
  - [ ] Ensure `useTemplateFiles` exposes `templateManifest` (from Story 3.1)
- [ ] Task 4: Manual smoke test — verify generation works without regression (AC: #4)
  - [ ] Generate a simple app ("Todo list with categories") and confirm files are generated
  - [ ] Generate a second app ("Budget tracker with charts") and confirm
  - [ ] Confirm no "App.tsx is missing" or "No files found" errors

## Dev Notes

### Current State

`buildSystemPrompt()` was created in Story 2.2 with a signature accepting `templateFiles: TemplateFile[]`. It likely injects the full content of all 55 template files into the system prompt via something like `getTemplateStructureDescription(templateFiles)` or a manual serialization.

Looking at `src/App.tsx` (lines 400–554) which is the original inline prompt: the system prompt includes the full template structure description, which can be 30–50k characters. Replacing this with a ~800-char manifest string is the goal.

### Files to Modify

- **MODIFY** `src/lib/prompt-builders.ts` — change `buildSystemPrompt()` signature and body
- **MODIFY** `src/hooks/use-generation-engine.ts` — pass `templateManifest` instead of `templateFiles` to `buildSystemPrompt()`
- **MODIFY** `src/hooks/use-template-files.ts` — expose `templateManifest` (may already be done in Story 3.1)

### Before vs After: buildSystemPrompt

**Before (Story 2.2 implementation):**
```typescript
export function buildSystemPrompt(templateFiles: TemplateFile[]): string {
  const structureDesc = getTemplateStructureDescription(templateFiles)
  return `You are an expert React/TypeScript developer...
  
${structureDesc}

... (rest of rules) ...`
}
```

**After (this story):**
```typescript
import { loadTemplateManifest, type TemplateManifest } from './template-loader'
import { ALLOWED_OUTPUT_FILES, FORBIDDEN_OUTPUT_FILES, ALLOWED_IMPORTS } from './template-manifest'

export function buildSystemPrompt(manifest: TemplateManifest): string {
  return `You are an expert React/TypeScript developer building Spark applications.

${manifest.manifest}

AVAILABLE COMPONENTS (import from @/components/ui/[name]):
${manifest.availableComponents.join(', ')}

ALLOWED IMPORTS: ${manifest.allowedImports.join(', ')}
ALLOWED OUTPUT FILES: ${ALLOWED_OUTPUT_FILES.join(', ')}
FORBIDDEN FILES: ${FORBIDDEN_OUTPUT_FILES.join(', ')}

... (codegen rules, JSX rules, output format instructions) ...`
}
```

### Key Codegen Rules to Keep in System Prompt

The current inline system prompt in App.tsx (lines 400–554) has important rules that must be preserved in the new manifest-based system prompt:
- `export default` required in App.tsx
- No external CDN links or icon libraries
- TypeScript event handler syntax rules (`:` not `<>`)
- JSX attribute spacing rules
- Self-closing tag rules
- JSX nesting rules

These rules should remain in `buildSystemPrompt()` but the template file contents should be replaced with the manifest.

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

### Test Command

```bash
npx vitest run src/lib/prompt-builders.test.ts
```
