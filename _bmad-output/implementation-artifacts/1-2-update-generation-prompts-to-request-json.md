# Story 1.2: Update all generation prompts to request JSON output

Status: ready-for-dev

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

- [ ] Task 1: Update `handleGenerate` prompt in `App.tsx` to request JSON output (AC: #1, #5)
  - [ ] Replace the markdown "### File: `path`" output instruction with JSON format instruction
  - [ ] Ensure the prompt says: "Return a JSON object: `{ \"files\": [{ \"path\": \"...\", \"content\": \"...\" }] }`"
  - [ ] Remove all markdown code fence format examples from the prompt
  - [ ] Ensure `response_format: { type: 'json_object' }` is passed when supportsJsonFormat is true
- [ ] Task 2: Update `handleApplySuggestion` prompt in `App.tsx` to request JSON output (AC: #2, #5)
  - [ ] Replace markdown output format with: "Return ONLY modified files as: `{ \"changes\": [{ \"path\": \"...\", \"content\": \"...\" }] }`"
  - [ ] Remove markdown file block format instructions from this prompt
- [ ] Task 3: Update `handleRefine` prompt in `App.tsx` to request JSON output (AC: #2, #5)
  - [ ] Replace markdown output format with `{ "changes": [...] }` instruction
  - [ ] Remove `### File: \`path\`` examples from this prompt
- [ ] Task 4: Verify suggestion prompt already uses JSON (AC: #3)
  - [ ] Confirm `generateSuggestions` prompt already requests JSON (it does — verify no regression)
- [ ] Task 5: Write integration tests verifying no markdown instructions remain (AC: #5)
  - [ ] Check that prompt strings contain no `### File:` patterns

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

### Completion Notes List

### File List

### Change Log
