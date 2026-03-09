# Story 5.4: Implement incremental JSON change format for refinements

Status: ready-for-dev

## Story

As the system,
I want refinement calls to use an incremental `{ "changes": [...] }` format,
so that only modified files are returned and response tokens are minimized.

## Acceptance Criteria

1. `buildRefinePrompt()` requests `{ "changes": [{ "path": "...", "content": "..." }] }` format
2. The prompt explicitly states: "Return ONLY the files you are modifying"
3. `parseRefinementOutput(raw)` handles the `{ "changes": [...] }` format and returns `TemplateFile[]`
4. `mergeTemplate(baseFiles, changedFiles)` merges only the changed files into the existing generation
5. Falls back to full `{ "files": [...] }` format if `changes` key is absent in the response

## Tasks / Subtasks

- [ ] Task 1: Update `buildRefinePrompt()` in `src/lib/prompt-builders.ts` to request incremental format (AC: #1, #2)
  - [ ] Change the output format instructions from "Return all files" to: "Return ONLY the files you are modifying"
  - [ ] Change the requested JSON format to:
    ```json
    {
      "changes": [
        { "path": "src/App.tsx", "content": "...full updated file content..." }
      ]
    }
    ```
  - [ ] Keep the full JSON format as the fallback instruction: "If you must return all files, use the `files` key instead of `changes`"
- [ ] Task 2: Update `parseRefinementOutput()` in `src/lib/response-parser.ts` to handle `{ "changes": [...] }` (AC: #3, #5)
  - [ ] Parse the JSON from the raw LLM response (use `extractJSON()`)
  - [ ] If the parsed object has a `changes` key: use it as the file list
  - [ ] If the parsed object has a `files` key (fallback): use it instead
  - [ ] If neither: throw `new Error('Refinement response has neither changes nor files key')`
  - [ ] Normalize `.ts` files with JSX to `.tsx` (same as in `parseGenerationOutput`)
- [ ] Task 3: Verify `mergeTemplate()` in `src/lib/generation-pipeline.ts` handles partial updates (AC: #4)
  - [ ] The existing `mergeTemplate(baseFiles, changedFiles)` logic already handles this — it takes the changed files and overlays them on the base
  - [ ] Write a test to verify: base has 5 files, changedFiles has 1 → result has 5 files with 1 updated
- [ ] Task 4: Update `buildSuggestionApplyPrompt()` (the prompt used in `handleApplySuggestion`) to also use incremental format (AC: #1)
  - [ ] The suggestion apply flow in `src/App.tsx` (lines 631–761) uses the same refinement-style prompt
  - [ ] `buildRefinePrompt()` should be reused for suggestion application with the incremental format
- [ ] Task 5: Write comprehensive unit tests (AC: #1, #2, #3, #4, #5)
  - [ ] `parseRefinementOutput`: valid `{ "changes": [...] }` → `TemplateFile[]`
  - [ ] `parseRefinementOutput`: valid `{ "files": [...] }` (fallback) → `TemplateFile[]`
  - [ ] `parseRefinementOutput`: neither key → throws error
  - [ ] `parseRefinementOutput`: empty `changes` array → throws error
  - [ ] `buildRefinePrompt()` output includes "Return ONLY the files you are modifying"
  - [ ] `buildRefinePrompt()` output includes `"changes"` format example

## Dev Notes

### Current State

The current `handleApplySuggestion` and `handleRefinement` in `src/App.tsx` (lines ~624–850) use a markdown-based output format:

```
Output each modified file as a markdown section:
### File: `src/App.tsx`
```typescript
<updated content here>
```
Only include the files you modified.
```

And the suggestion apply (line 761): `Only include the files you modified.` — already asks for partial files, but the format is markdown, not JSON.

After Story 1.2 (update generation prompts to JSON) and Story 2.3 (implement task prompt builders), these inline prompts are replaced by `buildRefinePrompt()`. This story ensures `buildRefinePrompt()` uses the structured `{ "changes": [...] }` format.

### Files to Modify

- **MODIFY** `src/lib/prompt-builders.ts` — update `buildRefinePrompt()` output format instructions
- **MODIFY** `src/lib/response-parser.ts` — update `parseRefinementOutput()` to handle both `changes` and `files` keys
- **MODIFY** `src/lib/generation-pipeline.ts` — verify `mergeTemplate()` handles partial updates (from Story 5.3)

### parseRefinementOutput Implementation

```typescript
// src/lib/response-parser.ts

export function parseRefinementOutput(raw: string): TemplateFile[] {
  const json = extractJSON(raw)
  const parsed = JSON.parse(json) as Record<string, unknown>
  
  // Primary format: { "changes": [...] }
  let fileList: unknown[]
  if (Array.isArray(parsed.changes) && parsed.changes.length > 0) {
    fileList = parsed.changes
  }
  // Fallback format: { "files": [...] }
  else if (Array.isArray(parsed.files) && parsed.files.length > 0) {
    fileList = parsed.files
  }
  else {
    throw new Error('Refinement response has neither changes nor files key, or they are empty')
  }
  
  return fileList.map((f: { path: string; content: string }) => ({
    path: f.path.endsWith('.ts') && !f.path.endsWith('.tsx') && /<[A-Za-z]/.test(f.content)
      ? f.path + 'x'
      : f.path,
    content: f.content,
    language: f.path.endsWith('.css') ? 'css' : 'typescript',
  }))
}
```

### buildRefinePrompt Output Format Instructions

The prompt should include:

```
Return ONLY the files you are modifying. Do not return unchanged files.

Return valid JSON with this structure:
{
  "changes": [
    { "path": "src/App.tsx", "content": "...complete updated file content..." },
    { "path": "src/index.css", "content": "...complete updated CSS content..." }
  ]
}

IMPORTANT: Each file in "changes" must contain the COMPLETE file content, not a diff.
If you must return all files, use the key "files" instead of "changes".
```

### Merge Logic — Already Correct

The `mergeTemplate()` from Story 5.3 already handles partial updates:
```typescript
const allFiles = baseFiles.map(templateFile => {
  const generatedFile = generatedFiles.find(f => f.path === templateFile.path)
  return generatedFile || templateFile  // Changed file wins, unchanged base file kept
})
```

This correctly merges a 1-file `changes` response over a 50-file existing generation.

### Note on Story 2.7

Story 2.7 created `parseRefinementOutput()` as a stub. This story implements it for real with the `changes` key support. If Story 2.7 already partially implemented it, verify and extend it.

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

### Test Command

```bash
npx vitest run src/lib/response-parser.test.ts
npx vitest run src/lib/prompt-builders.test.ts
npx vitest run src/lib/generation-pipeline.test.ts
```
