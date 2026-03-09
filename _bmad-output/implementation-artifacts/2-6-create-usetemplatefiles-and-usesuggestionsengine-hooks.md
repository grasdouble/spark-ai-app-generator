# Story 2.6: Create useTemplateFiles and useSuggestionsEngine hooks

Status: ready-for-dev

## Story

As a developer,
I want `useTemplateFiles` and `useSuggestionsEngine` hooks,
so that template loading and suggestion logic are each encapsulated and independently testable.

## Acceptance Criteria

1. `useTemplateFiles()` exposes `{ templateFiles, isLoadingTemplate, error }` and calls `loadTemplateFiles()` internally
2. `useSuggestionsEngine()` exposes `{ suggestions, generateSuggestions, isLoadingSuggestions }`
3. `useSuggestionsEngine.generateSuggestions(generation)` handles the 3s delay and fallback suggestions internally
4. App.tsx does not contain any suggestion logic or template loading logic after this story

## Tasks / Subtasks

- [ ] Task 1: Create `src/hooks/use-template-files.ts` (AC: #1)
  - [ ] Create hook that calls `loadTemplateFiles()` on mount
  - [ ] Expose `{ templateFiles: TemplateFile[], isLoadingTemplate: boolean, error: Error | null }`
  - [ ] Handle loading and error states
  - [ ] Show `toast.error` on failure (preserve existing behavior)
- [ ] Task 2: Create `src/hooks/use-suggestions-engine.ts` (AC: #2, #3)
  - [ ] Create hook with `generateSuggestions(generation: Generation): Promise<void>`
  - [ ] Accept `callLLM` and `buildSuggestionPrompt` as parameters (or import directly)
  - [ ] Move the 3s delay (`await new Promise(resolve => setTimeout(resolve, 3000))`) into the hook
  - [ ] Move the fallback suggestions array into the hook
  - [ ] Expose `{ suggestions: Suggestion[], generateSuggestions, isLoadingSuggestions: boolean }`
  - [ ] Use `buildSuggestionPrompt` from `@/lib/prompt-builders`
- [ ] Task 3: Update `App.tsx` to use both new hooks (AC: #4)
  - [ ] Replace `templateFiles`, `isLoadingTemplate` state + effect with `useTemplateFiles()`
  - [ ] Replace `suggestions`, `setSuggestions`, `generateSuggestions` with `useSuggestionsEngine({ callLLM })`
  - [ ] Remove the `generateSuggestions` function from App.tsx
  - [ ] Remove template loading effect from App.tsx
- [ ] Task 4: Write unit tests for both hooks (AC: #1, #2, #3)
  - [ ] `useTemplateFiles`: mock `loadTemplateFiles`, verify exposes correct state
  - [ ] `useSuggestionsEngine`: mock callLLM, verify 3s delay, verify fallback on error
  - [ ] `useSuggestionsEngine`: mock callLLM success, verify suggestions populated

## Dev Notes

### useTemplateFiles

```typescript
// src/hooks/use-template-files.ts
export function useTemplateFiles() {
  const [templateFiles, setTemplateFiles] = useState<TemplateFile[]>([])
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    loadTemplateFiles()
      .then(files => {
        setTemplateFiles(files)
        setIsLoadingTemplate(false)
      })
      .catch(err => {
        setError(err)
        setIsLoadingTemplate(false)
        toast.error('Failed to load Spark template')
      })
  }, [])

  return { templateFiles, isLoadingTemplate, error }
}
```

### useSuggestionsEngine

```typescript
// src/hooks/use-suggestions-engine.ts
export interface UseSuggestionsEngineOptions {
  callLLM: (options: CallLLMOptions) => Promise<string>
}

export function useSuggestionsEngine({ callLLM }: UseSuggestionsEngineOptions) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false)

  const generateSuggestions = async (generation: Generation) => {
    setIsLoadingSuggestions(true)
    await new Promise(resolve => setTimeout(resolve, 3000)) // rate limit buffer
    try {
      const result = await callLLM({
        mode: 'json',
        messages: [
          { role: 'user', content: buildSuggestionPrompt({
            originalPrompt: generation.prompt,
            fileList: generation.files.map(f => f.path)
          })}
        ]
      })
      const parsed = JSON.parse(extractJSON(result))
      setSuggestions(parsed.suggestions.map((s: { title: string; description: string }, idx: number) => ({
        id: `${Date.now()}-${idx}`,
        ...s
      })))
    } catch {
      setSuggestions([
        { id: '1', title: 'Add animations', description: 'Use framer-motion for smooth transitions' },
        { id: '2', title: 'Improve accessibility', description: 'Add ARIA labels and keyboard navigation' },
        { id: '3', title: 'Add error handling', description: 'Implement comprehensive error boundaries' }
      ])
    } finally {
      setIsLoadingSuggestions(false)
    }
  }

  return { suggestions, setSuggestions, generateSuggestions, isLoadingSuggestions }
}
```

### Dependency Notes

- **Requires Story 2.3** (`buildSuggestionPrompt` must exist)
- **Requires Story 2.5** (to know what `callLLM` interface looks like)
- App.tsx after this story should have minimal state: only UI state (prompt, selectedFile, activeTab, etc.)

### Project Structure Notes

- New files: `src/hooks/use-template-files.ts`, `src/hooks/use-suggestions-engine.ts`
- Modified: `src/App.tsx` — removes template loading effect + suggestion logic

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-2.6]
- [Source: src/App.tsx#loadTemplateFiles effect lines ~106–118]
- [Source: src/App.tsx#generateSuggestions lines ~339–384]
- [Source: src/App.tsx templateFiles state lines ~91–92]

## Dev Agent Record

### Agent Model Used

github-copilot/claude-sonnet-4.6

### Debug Log References

### Completion Notes List

### File List

### Change Log
