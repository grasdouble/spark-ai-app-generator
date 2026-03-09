# Story 5.3: Define explicit pipeline interface and intent classification

Status: ready-for-dev

## Story

As a developer,
I want the generation pipeline defined as named, discrete async functions,
so that each step is independently testable and the flow is self-documenting.

## Acceptance Criteria

1. `runGenerationPipeline(input)` exists and executes steps in order: `classifyIntent` → `buildPrompt` → `callLLM` → `parseOutput` → `validateOutput` → `repairIfNeeded` → `mergeTemplate` → `compilePreview`
2. Each step is an independently importable async function
3. `classifyIntent(prompt, hasCurrentGeneration)` returns `'new' | 'refine' | 'suggest'` using rule-based logic (no LLM call)
4. `compilePreview(files)` triggers the preview iframe refresh after template merge
5. If `compilePreview` fails, a toast error is shown but the generated files are still saved

## Tasks / Subtasks

- [ ] Task 1: Create `src/lib/generation-pipeline.ts` with the pipeline types and `classifyIntent()` (AC: #2, #3)
  - [ ] Export `type PipelineIntent = 'new' | 'refine' | 'suggest'`
  - [ ] Export `type PipelineInput = { userPrompt: string; hasCurrentGeneration: boolean; currentFiles?: TemplateFile[]; refinementInput?: string }`
  - [ ] Export `function classifyIntent(prompt: string, hasCurrentGeneration: boolean): PipelineIntent`
  - [ ] Rule: if no current generation → `'new'`; if current generation and prompt is a refinement request → `'refine'`; if asking for suggestions → `'suggest'` (heuristic based on prompt keywords)
- [ ] Task 2: Implement the individual pipeline step functions (AC: #2)
  - [ ] `buildPrompt(intent: PipelineIntent, input: PipelineInput): string[]` — returns messages array (delegates to prompt-builders.ts)
  - [ ] `parseOutput(raw: string, intent: PipelineIntent): TemplateFile[]` — delegates to response-parser.ts
  - [ ] `repairIfNeeded(files: TemplateFile[], validation: ValidationResult): TemplateFile[]` — stub for now (returns files as-is, placeholder for future repair logic)
  - [ ] `mergeTemplate(baseFiles: TemplateFile[], generatedFiles: TemplateFile[]): TemplateFile[]` — merges generated files over base template
  - [ ] `compilePreview(files: TemplateFile[], onPreviewReady: (files: TemplateFile[]) => void): Promise<void>` — calls the callback to trigger preview
- [ ] Task 3: Implement `runGenerationPipeline(input: PipelineInput)` (AC: #1)
  - [ ] Orchestrate all steps in order
  - [ ] Each step receives the output of the previous step
  - [ ] Return `{ intent, files, validation }` result
- [ ] Task 4: Update `useGenerationEngine` to use the pipeline (AC: #1, #4, #5)
  - [ ] Replace the inline generation logic with a call to `runGenerationPipeline()`
  - [ ] Pass `onPreviewReady` callback to trigger React state update
  - [ ] Wrap `compilePreview` in try/catch — on failure: show toast error but still save generation
- [ ] Task 5: Write unit tests for `classifyIntent()` (AC: #3)
  - [ ] `classifyIntent('Todo list app', false)` → `'new'`
  - [ ] `classifyIntent('Add a search bar', true)` → `'refine'`
  - [ ] `classifyIntent('What can I improve?', true)` → `'suggest'`
  - [ ] `classifyIntent('Make it dark mode', true)` → `'refine'`
- [ ] Task 6: Write unit tests for `mergeTemplate()` (AC: #2)
  - [ ] Base template with App.tsx + generated App.tsx → generated file wins
  - [ ] Custom component in generated files → added to merged result
  - [ ] ui component in base template + not in generated → kept from base

## Dev Notes

### Current State

The generation flow in `src/App.tsx` is a monolithic async function (`handleGenerate`, lines ~380–622):
1. Build prompt inline
2. Call `callLLM(prompt, true, onChunk)`
3. Parse with `parseFileBlocks(result)`
4. (Disabled) Review with `reviewGeneratedFiles()`
5. Merge template files
6. Save generation
7. Show toast

After Stories 2.5 and 2.6, these steps live in `useGenerationEngine`. This story formalizes the pipeline as named steps.

### Files to Create / Modify

- **CREATE** `src/lib/generation-pipeline.ts` — pipeline types, step functions, `runGenerationPipeline()`
- **MODIFY** `src/hooks/use-generation-engine.ts` — use `runGenerationPipeline()` instead of inline logic

### `classifyIntent()` Logic

```typescript
export function classifyIntent(
  prompt: string,
  hasCurrentGeneration: boolean
): PipelineIntent {
  if (!hasCurrentGeneration) return 'new'
  
  const lower = prompt.toLowerCase()
  
  // Suggestion keywords
  if (
    lower.includes('suggest') ||
    lower.includes('improve') ||
    lower.includes('what can') ||
    lower.includes('ideas') ||
    lower.includes('recommend')
  ) return 'suggest'
  
  // Default to refine when there's a current generation
  return 'refine'
}
```

### `mergeTemplate()` Logic

```typescript
export function mergeTemplate(
  baseFiles: TemplateFile[],
  generatedFiles: TemplateFile[]
): TemplateFile[] {
  const allFiles = baseFiles.map(templateFile => {
    const generatedFile = generatedFiles.find(f => f.path === templateFile.path)
    return generatedFile || templateFile
  })
  
  // Add custom files not in the base template (e.g. src/components/MyButton.tsx)
  generatedFiles.forEach(genFile => {
    if (!baseFiles.find(tf => tf.path === genFile.path)) {
      allFiles.push(genFile)
    }
  })
  
  return allFiles
}
```

This is equivalent to the existing logic in App.tsx lines 586–595.

### `repairIfNeeded()` — Placeholder

In this story, `repairIfNeeded` is a passthrough stub. Future stories (or Epic 6/7) could add:
- A retry with stricter JSON format
- An LLM repair pass for malformed output

```typescript
export function repairIfNeeded(
  files: TemplateFile[],
  validation: ValidationResult
): TemplateFile[] {
  // Future: trigger repair pass if validation has errors
  return files
}
```

### Pipeline Orchestration

```typescript
export async function runGenerationPipeline(
  input: PipelineInput,
  deps: PipelineDeps // callLLM, templateFiles, onPreviewReady
): Promise<PipelineResult> {
  const intent = classifyIntent(input.userPrompt, input.hasCurrentGeneration)
  const messages = buildPrompt(intent, input)
  const raw = await deps.callLLM({ messages, mode: 'json', task: intent })
  const parsedFiles = parseOutput(raw, intent)
  const validation = validateOutput(parsedFiles)
  const repairedFiles = repairIfNeeded(validation.filteredFiles, validation)
  const mergedFiles = mergeTemplate(deps.templateFiles, repairedFiles)
  
  try {
    await compilePreview(mergedFiles, deps.onPreviewReady)
  } catch (err) {
    toast.error('Preview failed to compile — files are saved')
  }
  
  return { intent, files: mergedFiles, validation }
}
```

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

### Test Command

```bash
npx vitest run src/lib/generation-pipeline.test.ts
npx vitest run src/hooks/use-generation-engine.test.ts
```
