# Story 3.4: Implement context levels for LLM calls (minimal / standard / full)

Status: ready-for-dev

## Story

As the system,
I want a context level selector that determines how much context is sent per task type,
so that token usage is proportional to task complexity.

## Acceptance Criteria

1. `selectContextLevel('suggest')` returns `'minimal'` — only app summary, no file contents
2. `selectContextLevel('refine')` returns `'standard'` — App.tsx + index.css + modified components
3. `selectContextLevel('generate')` returns `'full'` — complete custom file context
4. The function is exported from `src/lib/prompt-builders.ts` (or a new `src/lib/context-selector.ts`)
5. `useGenerationEngine` uses `selectContextLevel()` to determine which files to include in task prompt builders
6. `buildGeneratePrompt()`, `buildRefinePrompt()`, `buildSuggestionPrompt()` each accept a `contextLevel` parameter and include/exclude file contents accordingly

## Tasks / Subtasks

- [ ] Task 1: Implement `selectContextLevel(task: string): 'minimal' | 'standard' | 'full'` (AC: #1, #2, #3, #4)
  - [ ] Add to `src/lib/prompt-builders.ts` (or create `src/lib/context-selector.ts` if cleaner)
  - [ ] `'suggest'` → `'minimal'`
  - [ ] `'refine'` → `'standard'`
  - [ ] `'generate'` → `'full'`
  - [ ] Default/unknown → `'standard'`
  - [ ] Export the function and the `ContextLevel` type
- [ ] Task 2: Update `buildGeneratePrompt()` to handle `'full'` context level (AC: #6)
  - [ ] Accept `contextLevel: ContextLevel` parameter (can default to `'full'`)
  - [ ] For `'full'`: include the current generation's App.tsx + index.css content in the prompt
  - [ ] For `'standard'`: include only App.tsx + index.css
  - [ ] For `'minimal'`: include only a brief app summary (no file contents)
- [ ] Task 3: Update `buildRefinePrompt()` to handle `'standard'` context level (AC: #6)
  - [ ] Accept `contextLevel: ContextLevel` parameter (default `'standard'`)
  - [ ] For `'standard'`: include App.tsx + index.css content
  - [ ] For `'full'`: include all custom files
  - [ ] For `'minimal'`: include only app prompt + description
- [ ] Task 4: Update `buildSuggestionPrompt()` to handle `'minimal'` context level (AC: #6)
  - [ ] Accept `contextLevel: ContextLevel` parameter (default `'minimal'`)
  - [ ] For `'minimal'`: include only app name/description + list of file paths (no content)
- [ ] Task 5: Wire `selectContextLevel()` into `useGenerationEngine` hook (AC: #5)
  - [ ] Call `selectContextLevel(task)` at the start of each generation/refinement/suggestion call
  - [ ] Pass the result to the appropriate prompt builder
- [ ] Task 6: Write unit tests (AC: #1, #2, #3)
  - [ ] Test `selectContextLevel` for all 3 task types
  - [ ] Test prompt builders include/exclude content based on context level

## Dev Notes

### Current State

All three task handlers in `App.tsx` (`handleGenerate`, `handleRefinement`, `handleApplySuggestion`) send the full template context regardless of task type. Looking at `src/App.tsx`:

- `handleGenerate` (line ~380): sends the full template description + all file contents
- `handleApplySuggestion` (line ~624): re-runs the full generate flow (same large context)
- `handleRefinement` (line ~670): also sends large context for a simple refinement

The hooks created in Story 2.5 and 2.6 will handle these flows. This story wires context levels into those hooks.

### Files to Modify

- **MODIFY** `src/lib/prompt-builders.ts` — add `selectContextLevel()`, update prompt builder signatures
- **MODIFY** `src/hooks/use-generation-engine.ts` — use `selectContextLevel()` in generation/refinement flows
- **MODIFY** `src/hooks/use-suggestions-engine.ts` — use `selectContextLevel('suggest')`

### Context Level Definitions

```typescript
export type ContextLevel = 'minimal' | 'standard' | 'full'

export function selectContextLevel(task: 'generate' | 'refine' | 'suggest' | string): ContextLevel {
  switch (task) {
    case 'suggest': return 'minimal'
    case 'refine': return 'standard'
    case 'generate': return 'full'
    default: return 'standard'
  }
}
```

### Context Level — What to Include

| Level | Content sent to LLM |
|-------|---------------------|
| `minimal` | App prompt/description only (no file contents). File path list optional. |
| `standard` | App.tsx + index.css full content. Custom component paths (no content). |
| `full` | All custom files (App.tsx, index.css, custom components) with full content. |

### Integration with Prompt Builders

The task prompt builders from Story 2.3 accept `currentFiles` as context. This story adds a filtering step:

```typescript
// In useGenerationEngine:
const contextLevel = selectContextLevel(task)
const contextFiles = selectContextFiles(contextLevel, currentGeneration?.files ?? [])
const prompt = buildRefinePrompt({ refinementInput, contextFiles, contextLevel })
```

Where `selectContextFiles()` filters the files array based on level:

```typescript
function selectContextFiles(level: ContextLevel, files: TemplateFile[]): TemplateFile[] {
  if (level === 'minimal') return []
  if (level === 'standard') return files.filter(f => 
    f.path === 'src/App.tsx' || f.path === 'src/index.css'
  )
  return files.filter(f => !f.path.startsWith('src/components/ui/'))
}
```

### Existing bugs to be aware of

`src/lib/code-reviewer.ts` has TypeScript errors at lines 275, 283, 288, 291. Pre-existing, not in scope.

### Test Command

```bash
npx vitest run src/lib/prompt-builders.test.ts
npx vitest run src/hooks/use-generation-engine.test.ts
```
