# Story 1.2: Update all generation prompts to request JSON output

Status: done

## Story

As the system,
I want all LLM generation prompts to instruct the model to return a JSON object,
so that file extraction is deterministic and does not rely on markdown heuristics.

## Acceptance Criteria

1. **Given** a generation call is made **When** the prompt is sent to the LLM **Then** the prompt instructs the model to return `{ "files": [...] }` format
2. **Given** a refinement call is made **When** the prompt is sent to the LLM **Then** the prompt instructs the model to return `{ "changes": [...] }` format
3. **Given** a suggestion call is made **When** the prompt is sent to the LLM **Then** the prompt instructs the model to return `{ "suggestions": [...] }` format (already partially done)
4. `response_format: { type: 'json_object' }` is set when the model publisher supports it
5. No markdown file block format instruction (`### File: \`path\``) remains in any prompt after this story

## Tasks / Subtasks

- [x] Task 1: Update `handleGenerate` prompt in `App.tsx` to request JSON output (AC: #1, #5)
  - [x] Replace the markdown "### File: `path`" output instruction with JSON format instruction
  - [x] Ensure the prompt says: "Return a JSON object: `{ \"files\": [{ \"path\": \"...\", \"content\": \"...\" }] }`"
  - [x] Remove all markdown code fence format examples from the prompt
  - [x] Ensure `response_format: { type: 'json_object' }` is passed when supportsJsonFormat is true
- [x] Task 2: Update `handleApplySuggestion` prompt in `App.tsx` to request JSON output (AC: #2, #5)
  - [x] Replace markdown output format with: "Return ONLY modified files as: `{ \"changes\": [{ \"path\": \"...\", \"content\": \"...\" }] }`"
  - [x] Remove markdown file block format instructions from this prompt
- [x] Task 3: Update `handleRefine` prompt in `App.tsx` to request JSON output (AC: #2, #5)
  - [x] Replace markdown output format with `{ "changes": [...] }` instruction
  - [x] Remove `### File: \`path\`` examples from this prompt
- [x] Task 4: Verify suggestion prompt already uses JSON (AC: #3)
  - [x] Confirm `generateSuggestions` prompt already requests JSON (it does — verify no regression)
- [x] Task 5: Write integration tests verifying no markdown instructions remain (AC: #5)
  - [x] Check that prompt strings contain no `### File:` patterns

## Dev Notes

### Current State Analysis

**`App.tsx` currently has 3 major prompt blocks that use markdown file format:**

1. **`handleGenerate` (lines ~419–554):** Ends with:
   ```
   Output each file as a markdown section. Use this EXACT format:
   ### File: `src/App.tsx`
   ```typescript
   <full file content here>
   ```
   ```
   This must be replaced with JSON instruction.

2. **`handleApplySuggestion` (lines ~645–761):** Ends with:
   ```
   Output each modified file as a markdown section:
   ### File: `src/App.tsx`
   ```
   This must be replaced.

3. **`handleRefine` (lines ~835–868):** Ends with:
   ```
   Output each modified file as a markdown section:
   ### File: `src/App.tsx`
   ```
   This must be replaced.

4. **`generateSuggestions` (lines ~344–383):** Already uses JSON format — `Return a JSON object with a single property "suggestions"`. No change needed.

### JSON Output Format Instructions to Use

**For generation (full files):**
```
Return ONLY a valid JSON object with this exact structure:
{
  "files": [
    { "path": "src/App.tsx", "content": "full file content here" },
    { "path": "src/index.css", "content": "full CSS content here" }
  ]
}
Do NOT wrap in markdown code fences. Return raw JSON only.
```

**For refinements/suggestions (incremental changes):**
```
Return ONLY a valid JSON object with this exact structure:
{
  "changes": [
    { "path": "src/App.tsx", "content": "full updated file content here" }
  ]
}
Return ONLY the files you are modifying. Do NOT wrap in markdown code fences. Return raw JSON only.
```

### Critical Guard Rails

- **Do NOT remove** the CRITICAL RULES about TypeScript syntax, JSX nesting, etc. — those remain in the prompts as code quality guidance.
- **Do NOT remove** the available libraries section.
- **Only replace** the output format instruction at the bottom of each prompt.
- The `supportsJsonFormat` check in `callLLM` is already wired to set `response_format: { type: 'json_object' }` when `mode` is non-streaming and publisher is OpenAI — this story ensures the prompt text is also consistent.
- After this story, `parseFileBlocks()` in App.tsx will temporarily still exist (it will be removed in Story 1.3 once we confirm JSON parsing works). However, `parseFileBlocks` will not be called on JSON responses — Story 1.3 introduces `parseGenerationOutput`.

### Dependency Notes

- This story is a **prerequisite** for Story 1.3 (JSON parser replaces parseFileBlocks).
- Story 2.1–2.4 will later extract these prompts into `prompt-builders.ts` — for now, we modify them in-place in App.tsx.
- The `extractJSON` helper already exists in App.tsx (strips markdown fences) — it will remain useful as a safety net when models wrap JSON in fences despite instructions.

### Project Structure Notes

- Only `App.tsx` is modified in this story (3 prompt blocks updated).
- No new files created.
- No changes to `callLLM`, `template-loader.ts`, or `types/index.ts`.

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-1.2]
- [Source: src/App.tsx#handleGenerate lines ~419–560]
- [Source: src/App.tsx#handleApplySuggestion lines ~624–814]
- [Source: src/App.tsx#handleRefine lines ~816–910]
- [Source: src/App.tsx#generateSuggestions lines ~339–384] — already JSON, verify no regression

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

None.

### Completion Notes List

- Replaced markdown `### File: \`path\`` format instruction in `handleGenerate` with JSON `{ "files": [...] }` format
- Replaced markdown format in `handleApplySuggestion` with JSON `{ "changes": [...] }` format
- Replaced markdown format in `handleRefine` with JSON `{ "changes": [...] }` format
- `generateSuggestions` already uses JSON — no change needed (AC #3 verified)
- All CRITICAL RULES (import syntax, TS event handler syntax, JSX rules) preserved
- Note: `response_format: { type: 'json_object' }` was already wired in `callLLM` for non-streaming mode — no additional change needed for AC #4
- Note: `parseFileBlocks` still exists in App.tsx — will be removed in Story 1.3
- Test: `src/__tests__/app-prompts.test.ts` created with 5 tests (all pass)

### File List

- `src/App.tsx` — modified (3 prompt blocks updated: handleGenerate, handleApplySuggestion, handleRefine)
- `src/__tests__/app-prompts.test.ts` — created (5 integration tests)

### Change Log

- 2026-03-09: Replaced all markdown file-block prompt instructions with JSON format in App.tsx; created integration tests

## Senior Developer Review (AI)

**Reviewer:** claude-sonnet-4.6 (adversarial code review pass)
**Date:** 2026-03-09
**Verdict:** APPROVED WITH FIXES

### Issues Found

- **[C1 — CRITICAL]** Misleading `toast.info('Reviewing generated code for errors...')` fired in `handleGenerate` even though the code reviewer call was entirely commented out. The UI was lying to the user.
- **[M1 — MEDIUM]** Dead `detectedFiles` UI branch in the streaming card: `detectedFiles` used a `useMemo` that scanned for markdown headings (`### File: \`path\``), but prompts now return JSON — so the array would always be empty. The branch, the `useMemo`, and the `useMemo`/`CheckIcon` imports all constituted dead code.

### Issues Fixed

- **C1** — Removed the misleading toast; replaced the commented-out reviewer block with an explanatory comment pointing to Story 4.4.
- **M1** — Deleted the `detectedFiles` `useMemo` (lines 111–119), the JSX branch (lines 1115–1123), and removed the now-unused `useMemo` and `CheckIcon` imports.

### Post-Review Test Count

40/40 passing (suite-wide)
