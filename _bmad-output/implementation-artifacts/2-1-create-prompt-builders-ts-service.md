# Story 2.1: Create the prompt-builders.ts service

Status: ready-for-dev

## Story

As a developer,
I want a dedicated `src/lib/prompt-builders.ts` file,
so that all prompt construction is centralized and App.tsx contains zero prompt strings.

## Acceptance Criteria

1. `src/lib/prompt-builders.ts` exists with exported functions: `buildSystemPrompt`, `buildGeneratePrompt`, `buildRefinePrompt`, `buildSuggestionPrompt`, `buildReviewPrompt`
2. It defines shared constants: `CODEGEN_RULES`, `JSX_RULES`, `OUTPUT_FORMAT_RULES`
3. The file has zero UI or React imports
4. App.tsx contains zero inline prompt strings after Story 2.4 (this story creates the service; Story 2.4 wires it)

## Tasks / Subtasks

- [ ] Task 1: Create `src/lib/prompt-builders.ts` skeleton (AC: #1, #3)
  - [ ] Create the file with zero React/UI imports
  - [ ] Define all 5 exported function stubs with correct TypeScript signatures
  - [ ] Ensure TypeScript compiles without errors
- [ ] Task 2: Extract and centralize shared constants (AC: #2)
  - [ ] Extract `CODEGEN_RULES` constant — rules about event handler syntax, JSX nesting, self-closing tags, arrow functions (currently copy-pasted 3x in App.tsx)
  - [ ] Extract `JSX_RULES` constant — JSX-specific rules (nesting, attribute spacing, etc.)
  - [ ] Extract `OUTPUT_FORMAT_RULES` constant — JSON output format instructions
  - [ ] Verify constants are exported and will be usable by all builder functions
- [ ] Task 3: Write unit tests verifying structure (AC: #1, #2, #3)
  - [ ] Test: all 5 functions are exported
  - [ ] Test: CODEGEN_RULES, JSX_RULES, OUTPUT_FORMAT_RULES are non-empty strings
  - [ ] Test: no React import appears in the module (static analysis or import check)

## Dev Notes

### Current State Analysis

**App.tsx currently has these prompt blocks copy-pasted 3× or more:**

**Event handler rules (3 occurrences — lines ~471–484, ~685–698, ~855–859):**
```
⚠️ CRITICAL: TYPESCRIPT EVENT HANDLER SYNTAX ⚠️
Event parameters MUST use COLON (:) syntax, NOT angle brackets (<>):
  ❌ WRONG: const handleClick = (e<HTMLButtonElement>) => {...}
  ✅ CORRECT: const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {...}
```

**JSX rules (3 occurrences — lines ~487–531, ~701–745, ~855–868):**
```
⚠️ JSX ATTRIBUTE SYNTAX - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️
⚠️ JSX NESTING RULES - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️
RULE #1: Heading tags...
```

**Import rules (2 occurrences — lines ~454–467, ~668–681):**
```
⚠️ CRITICAL: IMPORT SYNTAX ⚠️
IMPORT statements MUST have correct brace syntax...
```

### Function Signatures

```typescript
// src/lib/prompt-builders.ts

export interface TemplateManifest {
  manifest: string
  availableComponents: string[]
  availableUtilities: string[]
  allowedImports: string[]
}

export interface BuildSystemPromptOptions {
  templateManifest?: TemplateManifest
  outputFormat?: 'json' | 'streaming'
}

export interface BuildGeneratePromptOptions {
  userRequest: string
  coreFilesContext?: string  // raw file contents (deprecated after EP-03)
}

export interface BuildRefinePromptOptions {
  originalPrompt: string
  refinement: string
  currentFiles: Array<{ path: string; content: string; language: string }>
}

export interface BuildSuggestionPromptOptions {
  originalPrompt: string
  fileList: string[]  // paths only, no contents
}

export interface BuildReviewPromptOptions {
  code: string
  filePath: string
}

export function buildSystemPrompt(options: BuildSystemPromptOptions): string
export function buildGeneratePrompt(options: BuildGeneratePromptOptions): string
export function buildRefinePrompt(options: BuildRefinePromptOptions): string
export function buildSuggestionPrompt(options: BuildSuggestionPromptOptions): string
export function buildReviewPrompt(options: BuildReviewPromptOptions): string
```

### Constants Design

```typescript
export const CODEGEN_RULES = `
⚠️ CRITICAL: TYPESCRIPT EVENT HANDLER SYNTAX ⚠️
Event parameters MUST use COLON (:) syntax, NOT angle brackets (<>):
  ❌ WRONG: const handleClick = (e<HTMLButtonElement>) => {...}
  ...
  ✅ CORRECT: const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {...}
`.trim()

export const JSX_RULES = `
⚠️ JSX ATTRIBUTE SYNTAX - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️
RULE #1: Arrow functions in event handlers MUST use => not =
  ...
⚠️ JSX NESTING RULES - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️
  ...
`.trim()

export const OUTPUT_FORMAT_RULES = `
Return ONLY a valid JSON object with this exact structure:
{
  "files": [
    { "path": "src/App.tsx", "content": "full file content here" }
  ]
}
Do NOT wrap in markdown code fences. Return raw JSON only.
`.trim()
```

### Dependency Notes

- **Story 2.1 creates the file.** Stories 2.2 and 2.3 implement the function bodies. Story 2.4 wires them into App.tsx.
- Must have zero React/UI imports — this is a pure string-manipulation service for testability (NFR6).
- The `BuildSystemPromptOptions.templateManifest` field is defined here but will not be fully used until Story 3.3 injects the manifest. For now, stub it as optional.

### Project Structure Notes

- New file: `src/lib/prompt-builders.ts`
- No changes to `App.tsx` in this story (wiring happens in Story 2.4)
- No changes to existing lib files

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-2.1]
- [Source: src/App.tsx#generationPromptText lines ~419–554] — CODEGEN_RULES extracted from here
- [Source: src/App.tsx#refinePromptText lines ~835–868] — condensed version of same rules
- NFR6: All generation logic MUST be testable in isolation

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

### Completion Notes List

### File List

### Change Log
