# Story 2.4: Replace all inline prompts in App.tsx with builder calls

Status: ready-for-dev

## Story

As a developer,
I want all inline prompt template strings removed from App.tsx,
so that App.tsx contains zero prompt logic and becomes a pure UI orchestrator.

## Acceptance Criteria

1. No inline multi-line template literal prompt strings remain in App.tsx
2. `handleGenerate` calls `buildGeneratePrompt()`
3. `handleRefine` calls `buildRefinePrompt()`
4. `handleApplySuggestion` calls `buildRefinePrompt()` with suggestion context
5. `generateSuggestions` calls `buildSuggestionPrompt()`
6. `code-reviewer.ts` uses `buildReviewPrompt()` (via callback or direct import)

## Tasks / Subtasks

- [ ] Task 1: Wire `buildSystemPrompt` into `callLLM` / generation flows (AC: #1)
  - [ ] Import `buildSystemPrompt`, `buildGeneratePrompt`, `buildRefinePrompt`, `buildSuggestionPrompt` from `@/lib/prompt-builders`
  - [ ] Update `callLLM` to accept `messages` array (already done in Story 1.4) with a system message slot
  - [ ] Pass `buildSystemPrompt({})` as the system message in generation calls
- [ ] Task 2: Replace `handleGenerate` inline prompt with `buildGeneratePrompt()` (AC: #1, #2)
  - [ ] Delete `generationPromptText` template literal in `handleGenerate`
  - [ ] Build `coreFilesContext` string (from template files), pass to `buildGeneratePrompt`
  - [ ] Pass `buildSystemPrompt({})` as system message and `buildGeneratePrompt({ userRequest: prompt, coreFilesContext })` as user message
- [ ] Task 3: Replace `handleRefine` inline prompt with `buildRefinePrompt()` (AC: #1, #3)
  - [ ] Delete `refinePromptText` template literal in `handleRefine`
  - [ ] Call `buildRefinePrompt({ originalPrompt: currentGeneration.prompt, refinement, currentFiles: currentGeneration.files })`
- [ ] Task 4: Replace `handleApplySuggestion` inline prompt with `buildRefinePrompt()` (AC: #1, #4)
  - [ ] Delete `generationPromptText` template literal in `handleApplySuggestion`
  - [ ] Build refinement string: `${suggestion.title} - ${suggestion.description}`
  - [ ] Call `buildRefinePrompt({ originalPrompt: currentGeneration.prompt, refinement: ..., currentFiles: currentGeneration.files })`
- [ ] Task 5: Replace `generateSuggestions` inline prompt with `buildSuggestionPrompt()` (AC: #1, #5)
  - [ ] Delete suggestion `promptText` template literal
  - [ ] Call `buildSuggestionPrompt({ originalPrompt: generation.prompt, fileList: generation.files.map(f => f.path) })`
- [ ] Task 6: Update `code-reviewer.ts` to use `buildReviewPrompt()` (AC: #6)
  - [ ] Import `buildReviewPrompt` from `@/lib/prompt-builders`
  - [ ] Replace inline `reviewPrompt` template literal in `reviewCodeWithLLM` with `buildReviewPrompt({ code, filePath })`
- [ ] Task 7: Run full regression test (AC: #1–6)
  - [ ] Verify App.tsx has zero template literal strings containing LLM instructions
  - [ ] Run all tests
  - [ ] Smoke test: generation, refinement, suggestions all still functional

## Dev Notes

### Current Prompt Strings to Delete

1. **`handleGenerate`**: `generationPromptText` (lines ~419–554) — ~135 lines of prompt
2. **`handleApplySuggestion`**: `generationPromptText` (lines ~645–761) — ~116 lines
3. **`handleRefine`**: `refinePromptText` (lines ~835–868) — ~33 lines
4. **`generateSuggestions`**: `promptText` (lines ~344–363) — ~20 lines
5. **`code-reviewer.ts`**: `reviewPrompt` (lines ~115–218) — ~103 lines

**Total: ~407 lines of inline prompt to remove from App.tsx and code-reviewer.ts**

### System Message Integration

After Story 1.4, `callLLM` accepts `{ mode, messages }`. The `messages` array supports multiple messages including a `system` role message. Update `handleGenerate` to:
```typescript
const result = await callLLM({
  mode: 'streaming',
  messages: [
    { role: 'system', content: buildSystemPrompt({}) },
    { role: 'user', content: buildGeneratePrompt({ userRequest: prompt, coreFilesContext }) }
  ],
  onChunk
})
```

### Regression Risk

This is the highest-risk story in Epic 2. The prompt content must be **functionally identical** to what was inline before — just extracted to builder functions. Test carefully:
1. Generate an app with a simple prompt → verify files are returned and preview works
2. Apply a refinement → verify only modified files returned
3. Generate suggestions → verify 3 suggestions returned
4. Apply a suggestion → verify works as refinement

### Dependency Notes

- **Requires Stories 2.1, 2.2, and 2.3** (all builder functions must be implemented)
- **Requires Story 1.4** (callLLM must accept messages array with system role)
- Story 2.5 will then move `handleGenerate`, `handleRefine`, `handleApplySuggestion` into `useGenerationEngine` hook

### Project Structure Notes

- Modified: `src/App.tsx` — all inline prompts deleted, builder imports added
- Modified: `src/lib/code-reviewer.ts` — `reviewPrompt` deleted, `buildReviewPrompt` imported
- No new files

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-2.4]
- [Source: src/App.tsx#handleGenerate lines ~386–622]
- [Source: src/App.tsx#handleApplySuggestion lines ~624–814]
- [Source: src/App.tsx#handleRefine lines ~816–910]
- [Source: src/App.tsx#generateSuggestions lines ~339–384]
- [Source: src/lib/code-reviewer.ts#reviewCodeWithLLM lines ~109–236]

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

### Completion Notes List

### File List

### Change Log
