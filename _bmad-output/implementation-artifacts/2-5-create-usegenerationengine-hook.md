# Story 2.5: Create useGenerationEngine hook

Status: ready-for-dev

## Story

As a developer,
I want a `useGenerationEngine` hook containing all generation/refinement/suggestion orchestration,
so that App.tsx is reduced to UI concerns only.

## Acceptance Criteria

1. `useGenerationEngine()` exposes: `{ generate, refine, applySuggestion, isGenerating, streamingContent, currentGeneration }`
2. It contains all logic from `handleGenerate`, `handleRefine`, `handleApplySuggestion`
3. It uses prompt builders from `prompt-builders.ts`
4. App.tsx does not contain any LLM orchestration logic after this story

## Tasks / Subtasks

- [ ] Task 1: Create `src/hooks/use-generation-engine.ts` (AC: #1, #2, #3)
  - [ ] Create the file with React hook boilerplate
  - [ ] Move `handleGenerate` logic → `generate(prompt: string): Promise<void>`
  - [ ] Move `handleRefine` logic → `refine(refinement: string): Promise<void>`
  - [ ] Move `handleApplySuggestion` logic → `applySuggestion(suggestion: Suggestion): Promise<void>`
  - [ ] Accept `callLLM` and `templateFiles` as parameters OR use them from internal state
  - [ ] Expose `isGenerating`, `streamingContent`, `currentGeneration` as returned state
  - [ ] Handle `setGenerations` (persist to localStorage) — needs `setGenerations` injected or use `useLocalStorage` internally
- [ ] Task 2: Update `App.tsx` to use `useGenerationEngine` (AC: #4)
  - [ ] Import `useGenerationEngine` from `@/hooks/use-generation-engine`
  - [ ] Remove `handleGenerate`, `handleRefine`, `handleApplySuggestion` functions from App.tsx
  - [ ] Remove `isGenerating`, `streamingContent`, `currentGeneration` state from App.tsx (moved to hook)
  - [ ] Wire up returned values to JSX
- [ ] Task 3: Write unit tests for `useGenerationEngine` (AC: #1, #2)
  - [ ] Mock `callLLM` and `templateFiles`
  - [ ] Test: `generate()` calls `callLLM` with correct mode and messages
  - [ ] Test: `generate()` sets `isGenerating = true` during call, `false` after
  - [ ] Test: `generate()` on success → `currentGeneration` is set
  - [ ] Test: `generate()` on failure → `isGenerating = false`, error toast shown

## Dev Notes

### Hook Interface Design

```typescript
// src/hooks/use-generation-engine.ts

export interface UseGenerationEngineOptions {
  callLLM: (options: CallLLMOptions) => Promise<string>
  templateFiles: TemplateFile[]
  onGenerationSaved: (generation: Generation) => void
}

export interface UseGenerationEngineReturn {
  generate: (prompt: string) => Promise<void>
  refine: (refinement: string) => Promise<void>
  applySuggestion: (suggestion: Suggestion) => Promise<void>
  isGenerating: boolean
  streamingContent: string
  currentGeneration: Generation | null
  setCurrentGeneration: React.Dispatch<React.SetStateAction<Generation | null>>
}

export function useGenerationEngine(options: UseGenerationEngineOptions): UseGenerationEngineReturn
```

### What Stays in App.tsx

After this story, App.tsx retains:
- `useGenerationEngine` hook call + wiring to JSX
- `callLLM` function (still in App.tsx until Story 2.5 — it needs `user.pat`, `selectedModel`, `models`)
- `templateFiles` state and loading effect (until Story 2.6)
- `generations` state (localStorage) — passed as `onGenerationSaved` callback
- `suggestions` state (until Story 2.6)
- All JSX and UI state (prompt input, selected file, active tab, etc.)

### App.tsx Current State After Story 2.4

After Story 2.4, App.tsx functions `handleGenerate`, `handleRefine`, `handleApplySuggestion` are already using builder functions but still in App.tsx. This story extracts them to the hook.

### Dependency Notes

- **Requires Story 2.4** (prompt builders already wired into handler functions)
- **Requires Story 1.4** (callLLM interface with messages array)
- Story 2.6 will extract `templateFiles` and `suggestions` to their own hooks

### Project Structure Notes

- New file: `src/hooks/use-generation-engine.ts`
- Modified: `src/App.tsx` — removes ~350 lines of handler logic + 3 state variables
- No changes to `src/lib/prompt-builders.ts`

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-2.5]
- [Source: src/App.tsx#handleGenerate lines ~386–622]
- [Source: src/App.tsx#handleApplySuggestion lines ~624–814]
- [Source: src/App.tsx#handleRefine lines ~816–910]
- FR12: Extract generation logic into dedicated hooks

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

### Completion Notes List

### File List

### Change Log
