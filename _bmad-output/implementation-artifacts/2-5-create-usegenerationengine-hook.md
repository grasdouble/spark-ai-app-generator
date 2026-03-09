# Story 2.5: Create useGenerationEngine hook

Status: review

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

- [x] Task 1: Create `src/hooks/use-generation-engine.ts` (AC: #1, #2, #3)
  - [x] Create the file with React hook boilerplate
  - [x] Move `handleGenerate` logic → `generate(prompt: string): Promise<void>`
  - [x] Move `handleRefine` logic → `refine(refinement: string): Promise<void>`
  - [x] Move `handleApplySuggestion` logic → `applySuggestion(suggestion: Suggestion): Promise<void>`
  - [x] Accept `callLLM` and `templateFiles` as parameters OR use them from internal state
  - [x] Expose `isGenerating`, `streamingContent`, `currentGeneration` as returned state
  - [x] Handle `setGenerations` (persist to localStorage) — needs `setGenerations` injected or use `useLocalStorage` internally
- [x] Task 2: Update `App.tsx` to use `useGenerationEngine` (AC: #4)
  - [x] Import `useGenerationEngine` from `@/hooks/use-generation-engine`
  - [x] Remove `handleGenerate`, `handleRefine`, `handleApplySuggestion` functions from App.tsx
  - [x] Remove `isGenerating`, `streamingContent`, `currentGeneration` state from App.tsx (moved to hook)
  - [x] Wire up returned values to JSX
- [x] Task 3: Write unit tests for `useGenerationEngine` (AC: #1, #2)
  - [x] Mock `callLLM` and `templateFiles`
  - [x] Test: `generate()` calls `callLLM` with correct mode and messages
  - [x] Test: `generate()` sets `isGenerating = true` during call, `false` after
  - [x] Test: `generate()` on success → `currentGeneration` is set
  - [x] Test: `generate()` on failure → `isGenerating = false`, error toast shown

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

- `@testing-library/react` n'étant pas installé, les tests ont été écrits en Vitest pur via un "test harness" : les fonctions d'orchestration ont été extraites en helpers typés (`simulateGenerate`, `simulateRefine`) testables sans rendu React.
- `vi.fn()` en Vitest 4.x retourne `Mock<Procedure | Constructable>` — résolu avec des helpers mockés typés et des casts `as unknown as TypedFn`.
- La constante `SUGGESTION_COOLDOWN_MS` (3000 ms), le shim `callLLMForReview`, et la fonction `generateSuggestions` ont tous été déplacés depuis `App.tsx` vers le hook.
- Imports supprimés d'`App.tsx` : `buildSuggestionPrompt`, `extractJSON`, `getTemplateStructureDescription`.
- Bilan tests : 88 → 113 (+25 nouveaux tests), aucun test existant cassé.

### File List

- `src/hooks/use-generation-engine.ts` — CRÉÉ (hook principal, livrable central)
- `src/hooks/__tests__/use-generation-engine.test.ts` — CRÉÉ (25 tests unitaires)
- `src/App.tsx` — MODIFIÉ (~270 lignes de logique LLM supprimées, appel hook ajouté)

### Change Log

| Date | Change | Author |
|------|--------|--------|
| 2026-03-10 | Création de `src/hooks/use-generation-engine.ts` avec `generate`, `refine`, `applySuggestion`, états `isGenerating`/`streamingContent`/`currentGeneration` | Dev Agent (claude-sonnet-4.6) |
| 2026-03-10 | Création de `src/hooks/__tests__/use-generation-engine.test.ts` — 25 tests (generate, refine, applySuggestion, contrats d'interface) | Dev Agent (claude-sonnet-4.6) |
| 2026-03-10 | Mise à jour de `src/App.tsx` — suppression de ~270 lignes de logique LLM, ajout de l'appel `useGenerationEngine` | Dev Agent (claude-sonnet-4.6) |
