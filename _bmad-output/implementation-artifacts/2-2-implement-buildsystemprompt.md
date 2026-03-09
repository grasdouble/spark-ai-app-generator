# Story 2.2: Implement buildSystemPrompt()

Status: review

## Story

As the system,
I want a `buildSystemPrompt()` function that contains only the role, template contract, and output format,
so that every LLM call shares a consistent system-level context without task-specific content.

## Acceptance Criteria

1. `buildSystemPrompt({ role, templateManifest, outputFormat })` returns a string containing the model's role definition
2. It contains the template contract (stack, allowed/forbidden files, allowed imports)
3. It contains the output format specification
4. It does NOT contain task-specific instructions (those belong in task prompts)

## Tasks / Subtasks

- [x] Task 1: Implement `buildSystemPrompt` function body (AC: #1, #2, #3, #4)
  - [x] Include role definition: "You are an expert React/TypeScript developer building Spark template apps"
  - [x] Include template contract: stack description (React + TypeScript + Vite + Tailwind CSS + shadcn/ui)
  - [x] Include allowed files: `src/App.tsx`, `src/index.css`, `src/components/*.tsx`
  - [x] Include forbidden files: `src/main.tsx`, `src/main.css`, `vite.config.ts`, `src/components/ui/*`
  - [x] Include allowed imports: react, sonner, @/components/ui/, @/lib/utils, @/hooks/, @github/spark/hooks
  - [x] Include `CODEGEN_RULES` and `JSX_RULES` shared constants from Story 2.1
  - [x] Include output format from `OUTPUT_FORMAT_RULES` (or parameter-driven)
  - [x] If `templateManifest` is provided: inject manifest string instead of hardcoded stack description
  - [x] Ensure NO task-specific content (no "generate an app", no "user request:", no refinement instructions)
- [x] Task 2: Write unit tests for `buildSystemPrompt` (AC: #1, #2, #3, #4)
  - [x] Test: result contains role definition string
  - [x] Test: result contains allowed imports list
  - [x] Test: result contains forbidden files list
  - [x] Test: result does NOT contain "user request" or task-specific language
  - [x] Test: with `templateManifest`, result contains manifest string
  - [x] Test: without `templateManifest`, result contains hardcoded stack description

## Dev Notes

### Design

The system prompt establishes the "always-on" context that every call needs:
- Who the model is (role)
- What template contract to follow
- What the output format must be

It does NOT contain:
- The user's specific request
- The current app's files
- Any task-specific refinement or suggestion context

```typescript
export function buildSystemPrompt({ templateManifest, outputFormat = 'json' }: BuildSystemPromptOptions): string {
  const templateSection = templateManifest
    ? `TEMPLATE MANIFEST:\n${templateManifest.manifest}\n\nAVAILABLE COMPONENTS: ${templateManifest.availableComponents.join(', ')}\nALLOWED IMPORTS: ${templateManifest.allowedImports.join(', ')}`
    : `TEMPLATE OVERVIEW:
The Spark template is a React + TypeScript + Vite app with:
- shadcn/ui v4 components (pre-installed in @/components/ui/)
- Tailwind CSS for styling
- @github/spark/hooks for persistence (useKV)

AVAILABLE LIBRARIES (already installed):
- react (useState, useEffect, useRef, etc.)
- shadcn/ui: button, card, input, textarea, select, dialog, tabs, badge, avatar, scroll-area, etc.
- @github/spark/hooks: useKV(key, defaultValue) for persistent storage
- tailwindcss: bg-background, text-foreground, bg-primary, bg-accent, etc.
- sonner: toast.success('Message')

CRITICAL RULES:
- ONLY modify src/App.tsx and src/index.css (and add new components in src/components/ if needed)
- NEVER modify src/main.tsx, src/main.css, vite.config.ts
- DO NOT use @phosphor-icons/react or any icon libraries (use emoji or Unicode symbols instead)
- Use useKV for data persistence
- App.tsx MUST have a default export and NOT mount itself
- NO external APIs or CDN links`

  return `You are an expert React/TypeScript developer specializing in Spark template applications.

${templateSection}

${CODEGEN_RULES}

${JSX_RULES}

${outputFormat === 'json' ? OUTPUT_FORMAT_RULES : ''}`
}
```

### Separation of Concerns

| System Prompt | Task Prompts (2.3) |
|---|---|
| Role definition | User request |
| Template contract | Current file context |
| Codegen rules | Refinement instruction |
| Output format | Suggestion list |
| Allowed/forbidden files | — |

### Dependency Notes

- **Requires Story 2.1** (constants must be defined: `CODEGEN_RULES`, `JSX_RULES`, `OUTPUT_FORMAT_RULES`, and interfaces)
- Story 2.4 will call `buildSystemPrompt` in App.tsx and pass the result as the `system` message in `callLLM`
- Story 3.3 will pass `templateManifest` to reduce prompt size by ~60-70%

### Project Structure Notes

- Modifies `src/lib/prompt-builders.ts` only (fills in the function body created in Story 2.1)
- No changes to App.tsx in this story

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-2.2]
- [Source: src/App.tsx#generationPromptText lines ~419–440] — role + template contract extracted from here
- [Source: src/App.tsx#generationPromptText lines ~437–451] — available libraries section

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

### Completion Notes List

- `buildSystemPrompt()` implemented: role definition, template contract (hardcoded or manifest-driven), CODEGEN_RULES, JSX_RULES, OUTPUT_FORMAT_RULES (conditional on outputFormat)
- 11 unit tests created, all passing
- Full regression: 69/69 tests pass

### File List

- `src/lib/prompt-builders.ts` (modifié)
- `src/lib/__tests__/prompt-builders-system.test.ts` (nouveau)

### Change Log

- 2026-03-09 — Story 2.2 implemented: buildSystemPrompt() body with role, template contract, CODEGEN_RULES, JSX_RULES, OUTPUT_FORMAT_RULES
