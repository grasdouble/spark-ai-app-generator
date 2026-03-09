# Story 2.3: Implement task prompt builders

Status: review

## Story

As the system,
I want dedicated builder functions for each task type,
so that each prompt contains only the minimal context needed for its specific task.

## Acceptance Criteria

1. `buildGeneratePrompt({ userRequest, coreFilesContext })` returns a prompt with user request and minimal context only, does NOT repeat rule blocks already in system prompt
2. `buildRefinePrompt({ originalPrompt, refinement, currentFiles })` returns a prompt with original context, refinement request, and JSON output instruction for ONLY modified files
3. `buildSuggestionPrompt({ originalPrompt, fileList })` returns a prompt requesting exactly 3 suggestions in JSON format, does NOT include file contents
4. `buildReviewPrompt({ code, filePath })` returns a prompt with code to review and a validation checklist

## Tasks / Subtasks

- [x] Task 1: Implement `buildGeneratePrompt` (AC: #1)
  - [x] Include user request
  - [x] Include `coreFilesContext` if provided (current App.tsx + index.css contents for context)
  - [x] Include JSON output format instruction: `{ "files": [...] }`
  - [x] Do NOT repeat CODEGEN_RULES, JSX_RULES (those are in system prompt)
  - [x] Do NOT include available libraries (those are in system prompt)
- [x] Task 2: Implement `buildRefinePrompt` (AC: #2)
  - [x] Include original prompt for context
  - [x] Include refinement request
  - [x] Include current relevant files context (App.tsx, index.css, custom components)
  - [x] Specify: "Return ONLY the files you are modifying"
  - [x] Include JSON output format instruction: `{ "changes": [...] }`
- [x] Task 3: Implement `buildSuggestionPrompt` (AC: #3)
  - [x] Include original prompt for context
  - [x] Include file list (paths only, no content)
  - [x] Request exactly 3 suggestions
  - [x] Specify: `{ "suggestions": [{ "title": "...", "description": "..." }] }` format
  - [x] Do NOT include file contents
- [x] Task 4: Implement `buildReviewPrompt` (AC: #4)
  - [x] Include the code to review
  - [x] Include file path
  - [x] Include validation checklist (extracted from current `reviewCodeWithLLM` in `code-reviewer.ts`)
  - [x] Request JSON response: `{ "hasErrors": bool, "issues": [...], "fixedCode": "..." }`
- [x] Task 5: Write unit tests for all 4 builders (AC: #1, #2, #3, #4)
  - [x] `buildGeneratePrompt`: result contains user request, contains JSON format instruction, does NOT contain CODEGEN_RULES verbatim
  - [x] `buildRefinePrompt`: result contains refinement text, contains "changes" key instruction, contains file paths
  - [x] `buildSuggestionPrompt`: result contains "3 suggestions", contains "suggestions" key, does NOT include file contents
  - [x] `buildReviewPrompt`: result contains code snippet, contains "hasErrors" format instruction

## Dev Notes

### Design Principles

These functions return ONLY the task-specific part of the message. They assume `buildSystemPrompt` output is used as the `system` message. Therefore:
- NO rule repetition (CODEGEN_RULES, JSX_RULES are in system prompt)
- NO library lists (in system prompt)
- NO template contract (in system prompt)
- YES: user-specific context, user request, minimal file context

### Implementation Sketches

```typescript
export function buildGeneratePrompt({ userRequest, coreFilesContext }: BuildGeneratePromptOptions): string {
  return `USER REQUEST: "${userRequest}"

${coreFilesContext ? `CURRENT APP FILES:\n${coreFilesContext}\n` : ''}

YOUR TASK:
1. Create a NEW src/App.tsx implementing the user's request
2. Create a NEW src/index.css with appropriate theme colors (oklch format)
3. Optionally create additional component files in src/components/ (NOT ui/)

${OUTPUT_FORMAT_RULES}`
}

export function buildRefinePrompt({ originalPrompt, refinement, currentFiles }: BuildRefinePromptOptions): string {
  const filesContext = currentFiles
    .filter(f => f.path === 'src/App.tsx' || f.path === 'src/index.css' || (f.path.startsWith('src/components/') && !f.path.startsWith('src/components/ui/')))
    .map(f => `File: ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
    .join('\n\n')

  return `ORIGINAL APP: "${originalPrompt}"
USER REFINEMENT: "${refinement}"

CURRENT FILES:
${filesContext}

Apply the refinement. Return ONLY the files you are modifying.

Return ONLY a valid JSON object:
{
  "changes": [
    { "path": "src/App.tsx", "content": "full updated content" }
  ]
}
Return ONLY modified files. Do NOT wrap in markdown. Return raw JSON only.`
}

export function buildSuggestionPrompt({ originalPrompt, fileList }: BuildSuggestionPromptOptions): string {
  return `CONTEXT: An app was just generated with prompt: "${originalPrompt}"
FILES: ${fileList.join(', ')}

Generate exactly 3 actionable improvement suggestions. Each should be specific and implementable.

Return ONLY a valid JSON object:
{
  "suggestions": [
    { "title": "...", "description": "..." },
    { "title": "...", "description": "..." },
    { "title": "...", "description": "..." }
  ]
}`
}

export function buildReviewPrompt({ code, filePath }: BuildReviewPromptOptions): string {
  return `Review and fix this file: ${filePath}

\`\`\`typescript
${code}
\`\`\`

Find and fix ALL syntax errors. Return ONLY a valid JSON object:
{
  "hasErrors": true/false,
  "issues": [{ "line": N, "severity": "error", "message": "...", "suggestion": "..." }],
  "fixedCode": "COMPLETE corrected code or null if no errors"
}`
}
```

### Dependency Notes

- **Requires Stories 2.1 and 2.2** (constants and interfaces must exist)
- Story 2.4 wires these into App.tsx (replaces inline prompt strings)
- Story 3.3 updates `buildSystemPrompt` and `buildGeneratePrompt` to use Template Manifest instead of `coreFilesContext`

### Project Structure Notes

- Modifies `src/lib/prompt-builders.ts` only (fills in function bodies from Story 2.1 stubs)
- No changes to App.tsx or code-reviewer.ts in this story

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-2.3]
- [Source: src/App.tsx#generateSuggestions lines ~344–364] — suggestion prompt extracted from here
- [Source: src/App.tsx#handleGenerate lines ~419–554] — generate prompt
- [Source: src/App.tsx#handleRefine lines ~835–868] — refine prompt
- [Source: src/lib/code-reviewer.ts#reviewCodeWithLLM lines ~115–218] — review prompt

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

### Completion Notes List

### File List

- `src/lib/prompt-builders.ts` (modifié)
- `src/lib/__tests__/prompt-builders-tasks.test.ts` (nouveau)

### Change Log

2026-03-09 — Story 2.3: implemented buildGeneratePrompt, buildRefinePrompt, buildSuggestionPrompt, buildReviewPrompt
