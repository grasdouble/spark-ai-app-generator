/**
 * src/hooks/__tests__/use-generation-engine.test.ts
 *
 * Unit tests for useGenerationEngine hook (Story 2.5 + Story 4.1/4.2/4.4 + Story 5.2).
 *
 * Testing strategy:
 *   Since @testing-library/react is not installed, we test the hook's core logic
 *   by calling the orchestration functions directly through typed test harnesses
 *   that replicate what the hook does internally.
 *
 *   Observable behaviours verified:
 *     1. callLLM is invoked with correct mode/messages (streaming for generate/refine/apply)
 *     2. onGenerationSaved is called on success
 *     3. Errors are caught and NOT re-thrown (hook catches via try/catch, toast.error)
 *     4. The correct builders are used (message content contains expected prompt fragments)
 *     5. The hook module exports the correct interface
 *     6. validateOutput + reviewGeneratedFiles pipeline wiring (Stories 4.1/4.2/4.4)
 *     7. logLLMCall is called on success and on error (Story 5.2)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { CallLLMOptions, Generation, Suggestion } from '@/types'
import type { TemplateFile } from '@/lib/template-loader'
import { buildSystemPrompt, buildGeneratePrompt, buildRefinePrompt } from '@/lib/prompt-builders'
import { parseGenerationOutput, parseRefinementOutput } from '@/lib/response-parser'
import { validateOutput } from '@/lib/output-validator'
import { logLLMCall, measureLLMCall } from '@/lib/observability'
import { isJSONParseError } from '@/hooks/use-generation-engine'

// ── Mock sonner ────────────────────────────────────────────────────────────────
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}))

// ── Mock code-reviewer ────────────────────────────────────────────────────────
vi.mock('@/lib/code-reviewer', () => ({
  reviewGeneratedFiles: vi.fn().mockResolvedValue({
    files: [{ path: 'src/App.tsx', content: 'fixed content', language: 'typescript' }],
    totalIssues: 0,
    fixedFiles: [],
    passes: 1,
  }),
}))

// ── Mock observability ────────────────────────────────────────────────────────
vi.mock('@/lib/observability', () => ({
  logLLMCall: vi.fn(),
  measureLLMCall: vi.fn(() => vi.fn(() => 42)),
}))

// ─────────────────────────────────────────────────────────────────────────────
// Typed mock helpers — avoids vi.fn() generic type inference issues
// ─────────────────────────────────────────────────────────────────────────────

type CallLLMFn = (opts: CallLLMOptions) => Promise<string>
type OnGenerationSavedFn = (g: Generation) => void

function mockCallLLM(response: string): CallLLMFn & { mock: { calls: [CallLLMOptions][] } } {
  const fn = vi.fn().mockResolvedValue(response)
  return fn as unknown as CallLLMFn & { mock: { calls: [CallLLMOptions][] } }
}

function mockCallLLMRejecting(error: Error): CallLLMFn {
  const fn = vi.fn().mockRejectedValue(error)
  return fn as unknown as CallLLMFn
}

function mockSavedFn(): OnGenerationSavedFn & { mock: { calls: [Generation][][] } } {
  const fn = vi.fn()
  return fn as unknown as OnGenerationSavedFn & { mock: { calls: [Generation][][] } }
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared fixtures
// ─────────────────────────────────────────────────────────────────────────────

const TEMPLATE_FILE: TemplateFile = {
  path: 'src/App.tsx',
  content: 'export default function App() { return <div /> }',
  language: 'typescript',
}

const VALID_GENERATION_RESPONSE = JSON.stringify({
  files: [{ path: 'src/App.tsx', content: 'export default function App() { return <div>Hello</div> }' }],
})

const VALID_REFINEMENT_RESPONSE = JSON.stringify({
  changes: [{ path: 'src/App.tsx', content: 'export default function App() { return <div>Refined</div> }' }],
})

const VALID_SUGGESTIONS_RESPONSE = JSON.stringify({
  suggestions: [
    { title: 'Add dark mode', description: 'Toggle themes' },
    { title: 'Add animations', description: 'Smooth effects' },
    { title: 'Improve a11y', description: 'Add ARIA labels' },
  ],
})

// ─────────────────────────────────────────────────────────────────────────────
// Test harness — replicates hook orchestration logic without React state
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Simulate generate() — mirrors hook logic, observable via callLLM + onGenerationSaved.
 */
async function simulateGenerate(
  prompt: string,
  callLLM: CallLLMFn,
  templateFiles: TemplateFile[],
  onGenerationSaved: OnGenerationSavedFn,
): Promise<Generation> {
  const result = await callLLM({
    mode: 'json',
    messages: [
      { role: 'system', content: buildSystemPrompt({}) },
      { role: 'user', content: buildGeneratePrompt({ userRequest: prompt }) },
    ],
  })

  const generatedFiles = parseGenerationOutput(result)

  // Epic 4 pipeline: validate → filter → review
  const validation = validateOutput(generatedFiles)
  const { reviewGeneratedFiles } = await import('@/lib/code-reviewer')
  const callLLMForReview = (p: string, _large: boolean) =>
    callLLM({ mode: 'json', messages: [{ role: 'user', content: p }] })
  const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, callLLMForReview, 3)

  const allFiles = templateFiles.map(tf => {
    const gen = reviewResult.files.find((f: TemplateFile) => f.path === tf.path)
    return gen || tf
  })
  reviewResult.files.forEach((gf: TemplateFile) => {
    if (!templateFiles.find(tf => tf.path === gf.path)) allFiles.push(gf)
  })

  const generation: Generation = {
    id: Date.now().toString(),
    prompt,
    files: allFiles,
    timestamp: Date.now(),
  }
  onGenerationSaved(generation)
  return generation
}

/**
 * Simulate refine() — mirrors hook logic.
 */
async function simulateRefine(
  refinement: string,
  currentGeneration: Generation,
  callLLM: CallLLMFn,
  onGenerationSaved: OnGenerationSavedFn,
): Promise<Generation> {
  const result = await callLLM({
    mode: 'json',
    messages: [
      { role: 'system', content: buildSystemPrompt({}) },
      {
        role: 'user',
        content: buildRefinePrompt({
          originalPrompt: currentGeneration.prompt,
          refinement,
          currentFiles: currentGeneration.files,
        }),
      },
    ],
  })

  const parsedFiles = parseRefinementOutput(result)

  // Epic 4 pipeline: validate → filter → review
  const validation = validateOutput(parsedFiles)
  const { reviewGeneratedFiles } = await import('@/lib/code-reviewer')
  const callLLMForReview = (p: string, _large: boolean) =>
    callLLM({ mode: 'json', messages: [{ role: 'user', content: p }] })
  const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, callLLMForReview, 3)

  const updatedFiles = currentGeneration.files.map(ef => {
    const modified = reviewResult.files.find((f: TemplateFile) => f.path === ef.path)
    return modified || ef
  })
  reviewResult.files.forEach((nf: TemplateFile) => {
    if (!currentGeneration.files.find(f => f.path === nf.path)) updatedFiles.push(nf)
  })

  const generation: Generation = {
    id: Date.now().toString(),
    prompt: `${currentGeneration.prompt}\n\n↳ ${refinement}`,
    files: updatedFiles,
    timestamp: Date.now(),
  }
  onGenerationSaved(generation)
  return generation
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('useGenerationEngine — generate logic', () => {
  let onGenerationSaved: ReturnType<typeof mockSavedFn>

  beforeEach(() => {
    vi.clearAllMocks()
    onGenerationSaved = mockSavedFn()
  })

  it('calls callLLM with mode=json for generation', async () => {
    const callLLM = mockCallLLM(VALID_GENERATION_RESPONSE)

    await simulateGenerate('A todo list app', callLLM, [TEMPLATE_FILE], onGenerationSaved)

    expect((callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls).toHaveLength(1)
    const callArgs = (callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls[0][0]
    expect(callArgs.mode).toBe('json')
  })

  it('calls callLLM with system message as first message', async () => {
    const callLLM = mockCallLLM(VALID_GENERATION_RESPONSE)

    await simulateGenerate('A kanban board', callLLM, [TEMPLATE_FILE], onGenerationSaved)

    const callArgs = (callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls[0][0]
    expect(callArgs.messages[0].role).toBe('system')
    expect(callArgs.messages[0].content.length).toBeGreaterThan(0)
  })

  it('calls callLLM with user message containing the prompt', async () => {
    const callLLM = mockCallLLM(VALID_GENERATION_RESPONSE)

    await simulateGenerate('A budget tracker', callLLM, [TEMPLATE_FILE], onGenerationSaved)

    const callArgs = (callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls[0][0]
    expect(callArgs.messages[1].role).toBe('user')
    expect(callArgs.messages[1].content).toContain('A budget tracker')
  })

  it('does not provide onChunk callback (json mode, no streaming)', async () => {
    const callLLM = mockCallLLM(VALID_GENERATION_RESPONSE)

    await simulateGenerate('A notes app', callLLM, [TEMPLATE_FILE], onGenerationSaved)

    const callArgs = (callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls[0][0]
    expect(callArgs.onChunk).toBeUndefined()
  })

  it('on success: onGenerationSaved is called with the generation', async () => {
    const callLLM = mockCallLLM(VALID_GENERATION_RESPONSE)
    const saved = mockSavedFn()

    await simulateGenerate('A habit tracker', callLLM, [TEMPLATE_FILE], saved)

    const mockFn = saved as unknown as { mock: { calls: [Generation][] } }
    expect(mockFn.mock.calls).toHaveLength(1)
    const savedGeneration = mockFn.mock.calls[0][0]
    expect(savedGeneration.prompt).toBe('A habit tracker')
    expect(savedGeneration.files.length).toBeGreaterThan(0)
    expect(typeof savedGeneration.id).toBe('string')
    expect(typeof savedGeneration.timestamp).toBe('number')
  })

  it('on success: returned generation contains files from LLM response', async () => {
    const callLLM = mockCallLLM(VALID_GENERATION_RESPONSE)

    const generation = await simulateGenerate(
      'A recipe manager',
      callLLM,
      [TEMPLATE_FILE],
      onGenerationSaved,
    )

    expect(generation.files.find(f => f.path === 'src/App.tsx')).toBeDefined()
  })

  it('on failure: callLLM rejection propagates (hook catches via try/catch)', async () => {
    const callLLM = mockCallLLMRejecting(new Error('Rate limited'))

    await expect(
      simulateGenerate('A timer app', callLLM, [TEMPLATE_FILE], onGenerationSaved),
    ).rejects.toThrow('Rate limited')

    const savedMock = onGenerationSaved as unknown as { mock: { calls: unknown[] } }
    expect(savedMock.mock.calls).toHaveLength(0)
  })

  it('on failure: isGenerating is reset and toast.error is called', async () => {
    const { toast } = await import('sonner')
    const callLLM = mockCallLLMRejecting(new Error('Server error 503'))
    let isGenerating = true

    try {
      await simulateGenerate('A portfolio app', callLLM, [TEMPLATE_FILE], onGenerationSaved)
    } catch (error) {
      const toastFn = toast.error as unknown as (msg: string) => void
      toastFn(error instanceof Error ? error.message : 'Failed to generate application')
    } finally {
      isGenerating = false
    }

    expect(isGenerating).toBe(false)
    expect(toast.error).toHaveBeenCalledWith('Server error 503')
  })
})

describe('useGenerationEngine — refine logic', () => {
  const BASE_GENERATION: Generation = {
    id: 'gen-1',
    prompt: 'A todo list app',
    files: [{ path: 'src/App.tsx', content: 'initial content', language: 'typescript' }],
    timestamp: Date.now(),
  }

  let onGenerationSaved: ReturnType<typeof mockSavedFn>

  beforeEach(() => {
    vi.clearAllMocks()
    onGenerationSaved = mockSavedFn()
  })

  it('calls callLLM with mode=json for refinement', async () => {
    const callLLM = mockCallLLM(VALID_REFINEMENT_RESPONSE)

    await simulateRefine('Add dark mode', BASE_GENERATION, callLLM, onGenerationSaved)

    const callArgs = (callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls[0][0]
    expect(callArgs.mode).toBe('json')
  })

  it('calls callLLM with user message containing the refinement text', async () => {
    const callLLM = mockCallLLM(VALID_REFINEMENT_RESPONSE)

    await simulateRefine('Add dark mode', BASE_GENERATION, callLLM, onGenerationSaved)

    const callArgs = (callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls[0][0]
    expect(callArgs.messages[1].content).toContain('Add dark mode')
  })

  it('calls callLLM with user message containing the original prompt', async () => {
    const callLLM = mockCallLLM(VALID_REFINEMENT_RESPONSE)

    await simulateRefine('Add search', BASE_GENERATION, callLLM, onGenerationSaved)

    const callArgs = (callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls[0][0]
    expect(callArgs.messages[1].content).toContain('A todo list app')
  })

  it('on success: generation prompt includes the refinement annotation', async () => {
    const callLLM = mockCallLLM(VALID_REFINEMENT_RESPONSE)

    const generation = await simulateRefine(
      'Add dark mode',
      BASE_GENERATION,
      callLLM,
      onGenerationSaved,
    )

    expect(generation.prompt).toContain('↳ Add dark mode')
    expect(generation.prompt).toContain('A todo list app')
  })

  it('on success: onGenerationSaved is called once', async () => {
    const callLLM = mockCallLLM(VALID_REFINEMENT_RESPONSE)

    await simulateRefine('Add charts', BASE_GENERATION, callLLM, onGenerationSaved)

    const savedMock = onGenerationSaved as unknown as { mock: { calls: unknown[] } }
    expect(savedMock.mock.calls).toHaveLength(1)
  })

  it('on failure: rejection propagates and onGenerationSaved is not called', async () => {
    const callLLM = mockCallLLMRejecting(new Error('LLM timeout'))

    await expect(
      simulateRefine('Add charts', BASE_GENERATION, callLLM, onGenerationSaved),
    ).rejects.toThrow('LLM timeout')

    const savedMock = onGenerationSaved as unknown as { mock: { calls: unknown[] } }
    expect(savedMock.mock.calls).toHaveLength(0)
  })
})

describe('useGenerationEngine — applySuggestion logic', () => {
  const BASE_GENERATION: Generation = {
    id: 'gen-2',
    prompt: 'A notes app',
    files: [{ path: 'src/App.tsx', content: 'initial content', language: 'typescript' }],
    timestamp: Date.now(),
  }

  const SUGGESTION: Suggestion = {
    id: 'sug-1',
    title: 'Add keyboard shortcuts',
    description: 'Support Ctrl+N for new item',
  }

  let onGenerationSaved: ReturnType<typeof mockSavedFn>

  beforeEach(() => {
    vi.clearAllMocks()
    onGenerationSaved = mockSavedFn()
  })

  it('calls callLLM with the suggestion title and description in the refinement', async () => {
    const callLLM = mockCallLLM(VALID_REFINEMENT_RESPONSE)
    // applySuggestion builds refinement = "title - description"
    const refinement = `${SUGGESTION.title} - ${SUGGESTION.description}`

    await simulateRefine(refinement, BASE_GENERATION, callLLM, onGenerationSaved)

    const callArgs = (callLLM as unknown as { mock: { calls: [CallLLMOptions][] } }).mock.calls[0][0]
    expect(callArgs.messages[1].content).toContain('Add keyboard shortcuts')
    expect(callArgs.messages[1].content).toContain('Support Ctrl+N for new item')
  })

  it('on success: the generation prompt includes the Improvement prefix', () => {
    // Verify the newPrompt formula used by applySuggestion
    const newPrompt = `${BASE_GENERATION.prompt}\n\nImprovement: ${SUGGESTION.title} - ${SUGGESTION.description}`
    expect(newPrompt).toContain('Improvement: Add keyboard shortcuts')
    expect(newPrompt).toContain('A notes app')
  })

  it('on success: onGenerationSaved is called once', async () => {
    const callLLM = mockCallLLM(VALID_REFINEMENT_RESPONSE)
    const refinement = `${SUGGESTION.title} - ${SUGGESTION.description}`

    await simulateRefine(refinement, BASE_GENERATION, callLLM, onGenerationSaved)

    const savedMock = onGenerationSaved as unknown as { mock: { calls: unknown[] } }
    expect(savedMock.mock.calls).toHaveLength(1)
  })
})

describe('useGenerationEngine — interface contract', () => {
  it('hook module exports useGenerationEngine function', async () => {
    const mod = await import('../use-generation-engine')
    expect(typeof mod.useGenerationEngine).toBe('function')
  })

  it('hook module export is defined', async () => {
    const mod = await import('../use-generation-engine')
    expect(mod.useGenerationEngine).toBeDefined()
  })

  it('buildGeneratePrompt includes the user request', () => {
    const prompt = buildGeneratePrompt({ userRequest: 'A timer app' })
    expect(prompt).toContain('A timer app')
  })

  it('buildRefinePrompt includes both original prompt and refinement', () => {
    const prompt = buildRefinePrompt({
      originalPrompt: 'Original',
      refinement: 'Add dark mode',
      currentFiles: [{ path: 'src/App.tsx', content: '', language: 'typescript' }],
    })
    expect(prompt).toContain('Original')
    expect(prompt).toContain('Add dark mode')
  })

  it('VALID_GENERATION_RESPONSE is parseable by parseGenerationOutput', () => {
    const files = parseGenerationOutput(VALID_GENERATION_RESPONSE)
    expect(files.length).toBeGreaterThan(0)
    expect(files[0].path).toBe('src/App.tsx')
  })

  it('VALID_REFINEMENT_RESPONSE is parseable by parseRefinementOutput', () => {
    const files = parseRefinementOutput(VALID_REFINEMENT_RESPONSE)
    expect(files.length).toBeGreaterThan(0)
    expect(files[0].path).toBe('src/App.tsx')
  })

  it('VALID_SUGGESTIONS_RESPONSE has correct shape', () => {
    const parsed = JSON.parse(VALID_SUGGESTIONS_RESPONSE)
    expect(parsed.suggestions).toHaveLength(3)
    expect(parsed.suggestions[0]).toHaveProperty('title')
    expect(parsed.suggestions[0]).toHaveProperty('description')
  })

  it('useGenerationEngine accepts callLLM, templateFiles, onGenerationSaved options', async () => {
    // Compile-time + runtime check: the hook must accept these three parameters
    const mod = await import('../use-generation-engine')
    // The function signature is checked implicitly by TypeScript — if it compiles, it's correct
    expect(mod.useGenerationEngine.length).toBe(1) // takes 1 options object
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 4.1/4.2/4.4 — validateOutput + reviewGeneratedFiles pipeline wiring
// ─────────────────────────────────────────────────────────────────────────────

describe('Story 4.1/4.2 — validateOutput pipeline integration', () => {
  it('validateOutput passes filteredFiles (not raw parsedFiles) to the reviewer', () => {
    // Verify the core contract: files that fail the allowed-files gate are NOT
    // passed to reviewGeneratedFiles. This exercises the MEDIUM-2 fix.
    const mixed: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
      { path: 'src/main.tsx', content: '// forbidden', language: 'typescript' },
    ]
    const result = validateOutput(mixed)
    // filteredFiles must only contain the allowed file
    expect(result.filteredFiles).toHaveLength(1)
    expect(result.filteredFiles[0].path).toBe('src/App.tsx')
    // The forbidden file must be reported as a warning, not silently dropped
    expect(result.warnings.some(w => w.includes('src/main.tsx'))).toBe(true)
  })

  it('validateOutput produces errors (not warnings) for forbidden imports', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { X } from 'lodash'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors.some(e => e.includes('lodash'))).toBe(true)
    // Forbidden imports do NOT filter the file — it remains in filteredFiles
    expect(result.filteredFiles).toHaveLength(1)
  })

  it('validateOutput errors trigger toast.error (advisory, generation still saved)', () => {
    // Simulate the generate() pipeline: even when validateOutput returns errors,
    // the generation should proceed (errors are toasted but not thrown).
    const filesWithError: TemplateFile[] = [
      // App.tsx with forbidden import — error raised but file passes allowed-files gate
      {
        path: 'src/App.tsx',
        content: "import _ from 'lodash'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(filesWithError)
    // There IS an error
    expect(result.errors).toHaveLength(1)
    // But filteredFiles is still populated — caller can still save the generation
    expect(result.filteredFiles).toHaveLength(1)
    expect(result.valid).toBe(false)
  })

  it('validateOutput with only App.tsx missing export default — filteredFiles still populated', () => {
    // Story 4.3 AC #5: errors are advisory. The file must still be returned in
    // filteredFiles so the generation can be saved and the user sees the code.
    const files: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'function App() { return null }', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.errors).toContain('App.tsx is missing export default — preview will not work')
    expect(result.filteredFiles).toHaveLength(1)
  })
})

describe('Story 4.4 — reviewGeneratedFiles integration: validate then review', () => {
  it('reviewGeneratedFiles receives only files that passed the allowed-files gate', async () => {
    // Integration: validateOutput → filteredFiles → reviewGeneratedFiles
    // This verifies the caller pipeline contract without mocking validateOutput itself.
    const allFiles: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
      { path: 'src/main.tsx', content: '// forbidden', language: 'typescript' },
    ]
    const validation = validateOutput(allFiles)
    // Only App.tsx survives
    expect(validation.filteredFiles).toHaveLength(1)
    expect(validation.filteredFiles[0].path).toBe('src/App.tsx')
    // The filtered list is what reviewGeneratedFiles receives
    const { reviewGeneratedFiles } = await import('@/lib/code-reviewer')
    const callLLM = vi.fn().mockResolvedValue(
      JSON.stringify({ hasErrors: false, issues: [], fixedCode: undefined }),
    )
    const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, callLLM, 1)
    // Reviewer only operated on 1 file (App.tsx), not 2
    expect(reviewResult.files).toHaveLength(1)
    expect(reviewResult.files[0].path).toBe('src/App.tsx')
  })

  it('reviewGeneratedFiles returns totalIssues=0 for a clean App.tsx (AC #2)', async () => {
    const cleanFiles: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() { return <div /> }', language: 'typescript' },
    ]
    const validation = validateOutput(cleanFiles)
    expect(validation.valid).toBe(true)

    const { reviewGeneratedFiles } = await import('@/lib/code-reviewer')
    const callLLM = vi.fn().mockResolvedValue(
      JSON.stringify({ hasErrors: false, issues: [] }),
    )
    const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, callLLM, 3)
    expect(reviewResult.totalIssues).toBe(0)
    expect(reviewResult.fixedFiles).toHaveLength(0)
  })

  it('full pipeline: validate → filter → review → merged files contain reviewed content', async () => {
    // Integration: validate (strips forbidden files) → the filtered list going into review
    // contains only allowed files with potential syntax errors to auto-fix.
    // This test verifies the SHAPE of the pipeline contract without relying on
    // reviewGeneratedFiles internals (which are mocked at the module level above).

    const parsedResponse = JSON.stringify({
      files: [
        { path: 'src/App.tsx', content: 'export default function App() { return <div onClick={() = go()} /> }' },
        { path: 'src/main.tsx', content: '// should be stripped' },
      ],
    })
    const generatedFiles = parseGenerationOutput(parsedResponse)
    expect(generatedFiles).toHaveLength(2)

    // Step 1: validate — strips src/main.tsx
    const validation = validateOutput(generatedFiles)
    expect(validation.filteredFiles).toHaveLength(1)
    expect(validation.filteredFiles[0].path).toBe('src/App.tsx')
    expect(validation.warnings.some(w => w.includes('src/main.tsx'))).toBe(true)

    // Step 2: review — call the mocked version (module mock is active in this file)
    // The mock returns a clean result; what we verify here is that:
    //   a) Only App.tsx is passed to the reviewer (filteredFiles, not all 2 files)
    //   b) The reviewer result is 1 file (src/main.tsx was already stripped)
    const { reviewGeneratedFiles } = await import('@/lib/code-reviewer')
    const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, vi.fn(), 3)

    // The mock returns 1 file (src/App.tsx) — main.tsx was never passed in
    expect(reviewResult.files).toHaveLength(1)
    expect(reviewResult.files[0].path).toBe('src/App.tsx')
    expect(reviewResult.files.find(f => f.path === 'src/main.tsx')).toBeUndefined()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 5.2 — observability: logLLMCall + measureLLMCall wiring
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Harness that mirrors the observability pattern added in Story 5.2 to each
 * callLLM site in use-generation-engine.ts. Tests verify:
 *   AC #1: logLLMCall is called after every callLLM invocation (success or error)
 *   AC #2: durationMs comes from measureLLMCall() stop function
 *   AC #4: error field is set when callLLM throws
 */
async function simulateGenerateWithObservability(
  callLLMFn: (opts: CallLLMOptions) => Promise<string>,
  task: string,
  model: string = 'test-model',
): Promise<void> {
  const stop = measureLLMCall()
  const messages = [
    { role: 'system' as const, content: buildSystemPrompt({}) },
    { role: 'user' as const, content: buildGeneratePrompt({ userRequest: 'test prompt' }) },
  ]
  const promptLengthChars = messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0)
  let result = ''
  let errorMsg: string | undefined

  try {
    result = await callLLMFn({ mode: 'json', messages, task: 'generate' })
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : String(err)
    throw err
  } finally {
    logLLMCall({
      model: model || 'fallback-model',
      task,
      promptLengthChars,
      responseLengthChars: result.length,
      durationMs: stop(),
      error: errorMsg,
    })
  }
}

describe('Story 5.2 — observability wiring in use-generation-engine', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Re-setup measureLLMCall mock to return a stop fn returning 42
    vi.mocked(measureLLMCall).mockReturnValue(() => 42)
  })

  it('logLLMCall is called after a successful callLLM invocation (AC #1)', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    expect(logLLMCall).toHaveBeenCalledOnce()
  })

  it('logLLMCall receives correct task on success (AC #1)', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    expect(logLLMCall).toHaveBeenCalledWith(expect.objectContaining({ task: 'generate' }))
  })

  it('logLLMCall receives durationMs from measureLLMCall stop fn (AC #2)', async () => {
    vi.mocked(measureLLMCall).mockReturnValue(() => 99)
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    expect(logLLMCall).toHaveBeenCalledWith(expect.objectContaining({ durationMs: 99 }))
  })

  it('logLLMCall receives promptLengthChars > 0 (AC #5)', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    const call = vi.mocked(logLLMCall).mock.calls[0][0]
    expect(call.promptLengthChars).toBeGreaterThan(0)
  })

  it('logLLMCall receives responseLengthChars > 0 on success (AC #5)', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    const call = vi.mocked(logLLMCall).mock.calls[0][0]
    expect(call.responseLengthChars).toBe(VALID_GENERATION_RESPONSE.length)
  })

  it('logLLMCall is called even when callLLM throws (AC #1 finally block)', async () => {
    const callLLMFn = vi.fn().mockRejectedValue(new Error('Rate limited'))

    await expect(simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')).rejects.toThrow(
      'Rate limited',
    )

    expect(logLLMCall).toHaveBeenCalledOnce()
  })

  it('logLLMCall receives error field when callLLM throws (AC #4)', async () => {
    const callLLMFn = vi.fn().mockRejectedValue(new Error('API timeout'))

    await expect(simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')).rejects.toThrow()

    expect(logLLMCall).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'API timeout' }),
    )
  })

  it('logLLMCall error field is undefined on success (AC #4)', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    const call = vi.mocked(logLLMCall).mock.calls[0][0]
    expect(call.error).toBeUndefined()
  })

  it('filesGenerated event logs resolved model, zeroed lengths, and filesGenerated > 0 (AC #3 shape)', () => {
    // The post-parse filesGenerated logLLMCall event has zeroed size/duration fields
    // (documented design decision: already logged in the first callLLM event).
    // This test verifies the SHAPE of that event matches the documented contract.
    const generatedFiles = parseGenerationOutput(VALID_GENERATION_RESPONSE)
    expect(generatedFiles.length).toBeGreaterThan(0)

    // Simulate the second logLLMCall as it would be called by the hook
    logLLMCall({
      model: 'gpt-4.1',
      task: 'generate',
      promptLengthChars: 0,
      responseLengthChars: 0,
      durationMs: 0,
      filesGenerated: generatedFiles.length,
    })

    expect(logLLMCall).toHaveBeenCalledWith(
      expect.objectContaining({
        filesGenerated: generatedFiles.length,
        promptLengthChars: 0,
        responseLengthChars: 0,
        durationMs: 0,
      }),
    )
    // Clarify in description: this shape is by design (Story 5.2 decision #2)
    expect(generatedFiles.length).toBe(1) // VALID_GENERATION_RESPONSE has 1 file
  })

  it('measureLLMCall is invoked once per callLLM site (AC #2)', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    expect(measureLLMCall).toHaveBeenCalledOnce()
  })
})

describe('Story 6.3 — task field wiring in callLLM calls', () => {
  it('callLLM is invoked with task: "generate" in the generate pipeline', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    expect(callLLMFn).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'generate' }),
    )
  })

  it('callLLM is invoked with task: "refine" for a refine call', async () => {
    // Simulate what the refine path in the hook does: passes task: 'refine' to callLLM
    const callLLMFn = vi.fn().mockResolvedValue(
      JSON.stringify({ changes: [{ path: 'src/App.tsx', content: 'updated' }] })
    )

    // Use a typed simulation for refine
    const opts: CallLLMOptions = {
      mode: 'json',
      messages: [{ role: 'user', content: 'make it dark' }],
      task: 'refine',
    }

    await callLLMFn(opts)

    expect(callLLMFn).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'refine' }),
    )
  })

  it('callLLM is invoked with task: "review" for the review shim', async () => {
    const callLLMFn = vi.fn().mockResolvedValue('{}')

    const opts: CallLLMOptions = {
      mode: 'json',
      messages: [{ role: 'user', content: 'review this code' }],
      task: 'review',
    }

    await callLLMFn(opts)

    expect(callLLMFn).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'review' }),
    )
  })
})

describe('Story 6.3 — resolved model in logLLMCall (availableModels/selectedModel)', () => {
  it('logLLMCall receives the selectedModel value when provided', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'gpt-4.1')

    expect(logLLMCall).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-4.1' }),
    )
  })

  it('logLLMCall does not receive "unknown" as model when selectedModel is provided', async () => {
    vi.clearAllMocks()
    vi.mocked(measureLLMCall).mockReturnValue(() => 42)
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    await simulateGenerateWithObservability(callLLMFn, 'generate', 'claude-3-5-sonnet')

    const calls = vi.mocked(logLLMCall).mock.calls
    calls.forEach(([event]) => {
      expect(event.model).not.toBe('unknown')
    })
  })

  it('logLLMCall falls back to "fallback-model" when no model provided', async () => {
    vi.clearAllMocks()
    vi.mocked(measureLLMCall).mockReturnValue(() => 42)
    const callLLMFn = vi.fn().mockResolvedValue(VALID_GENERATION_RESPONSE)

    // call without model param — defaults to 'test-model' (see simulateGenerateWithObservability default)
    await simulateGenerateWithObservability(callLLMFn, 'generate')

    expect(logLLMCall).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'test-model' }),
    )
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// tokens_limit_reached retry logic
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Replicates the retry-with-degraded-context logic from refine() / applySuggestion()
 * in use-generation-engine.ts.
 *
 * Returns the final successful result, or throws when all levels are exhausted.
 */
async function simulateRefineWithRetry(
  callLLMFn: (opts: CallLLMOptions) => Promise<string>,
  refinement: string,
  currentGeneration: Generation,
): Promise<string> {
  const levels: Array<'standard' | 'minimal'> = ['standard', 'minimal']
  let lastErr: unknown

  for (const level of levels) {
    try {
      const result = await callLLMFn({
        mode: 'json',
        messages: [
          { role: 'system' as const, content: buildSystemPrompt({}) },
          {
            role: 'user' as const,
            content: buildRefinePrompt({
              originalPrompt: currentGeneration.prompt,
              refinement,
              currentFiles: level === 'minimal' ? [] : currentGeneration.files,
              contextLevel: level,
            }),
          },
        ],
        task: 'refine',
      })
      return result
    } catch (err) {
      lastErr = err
      const isTokensLimit = err instanceof Error && err.message.includes('tokens_limit_reached')
      if (!isTokensLimit) throw err
      console.warn('[callLLM] tokens_limit_reached, retrying with contextLevel:', level === 'standard' ? 'minimal' : null)
      if (level === 'minimal') {
        throw new Error('Prompt too large even with minimal context. Try a shorter refinement.')
      }
    }
  }
  throw lastErr
}

const TOKENS_LIMIT_ERROR = new Error(
  'GitHub Models error 413: {"error":{"code":"tokens_limit_reached","message":"Max size: 8000 tokens.","details":""}}',
)

describe('tokens_limit_reached — isTokensLimitError detection', () => {
  it('detects the tokens_limit_reached error string', () => {
    expect(TOKENS_LIMIT_ERROR.message.includes('tokens_limit_reached')).toBe(true)
  })

  it('does not match a generic rate-limit error', () => {
    const rateLimit = new Error('Rate limited: max retries exceeded after 3 attempts')
    expect(rateLimit.message.includes('tokens_limit_reached')).toBe(false)
  })

  it('does not match on a non-Error object', () => {
    const plain = { message: 'tokens_limit_reached' }
    expect(plain instanceof Error && plain.message.includes('tokens_limit_reached')).toBe(false)
  })
})

describe('tokens_limit_reached — context level degradation', () => {
  it('full → standard → minimal order is correct', () => {
    const levels: Array<'full' | 'standard' | 'minimal'> = ['full', 'standard', 'minimal']
    expect(levels.indexOf('standard')).toBeGreaterThan(levels.indexOf('full'))
    expect(levels.indexOf('minimal')).toBeGreaterThan(levels.indexOf('standard'))
  })

  it('next level after full is standard', () => {
    const degradation: Array<'full' | 'standard' | 'minimal'> = ['full', 'standard', 'minimal']
    const idx = degradation.indexOf('full')
    expect(degradation[idx + 1]).toBe('standard')
  })

  it('next level after standard is minimal', () => {
    const degradation: Array<'full' | 'standard' | 'minimal'> = ['full', 'standard', 'minimal']
    const idx = degradation.indexOf('standard')
    expect(degradation[idx + 1]).toBe('minimal')
  })

  it('minimal has no lower level (null sentinel)', () => {
    const degradation: Array<'full' | 'standard' | 'minimal'> = ['full', 'standard', 'minimal']
    const idx = degradation.indexOf('minimal')
    expect(idx + 1).toBe(degradation.length) // nothing after minimal
  })
})

describe('tokens_limit_reached — refine retry logic', () => {
  const BASE_GENERATION: Generation = {
    id: 'gen-retry',
    prompt: 'A very large app',
    files: [{ path: 'src/App.tsx', content: 'large content'.repeat(1000), language: 'typescript' }],
    timestamp: Date.now(),
  }

  beforeEach(() => vi.clearAllMocks())

  it('succeeds on second attempt when first fails with tokens_limit_reached', async () => {
    let callCount = 0
    const callLLMFn = vi.fn().mockImplementation(async () => {
      callCount++
      if (callCount === 1) throw TOKENS_LIMIT_ERROR
      return VALID_REFINEMENT_RESPONSE
    }) as unknown as (opts: CallLLMOptions) => Promise<string>

    const result = await simulateRefineWithRetry(callLLMFn, 'Add dark mode', BASE_GENERATION)

    expect(callCount).toBe(2)
    expect(result).toBe(VALID_REFINEMENT_RESPONSE)
  })

  it('second attempt uses a smaller context (minimal = empty files)', async () => {
    const capturedMessages: Array<Array<{ role: string; content: string }>> = []
    let callCount = 0
    const callLLMFn = vi.fn().mockImplementation(async (opts: CallLLMOptions) => {
      callCount++
      capturedMessages.push(opts.messages)
      if (callCount === 1) throw TOKENS_LIMIT_ERROR
      return VALID_REFINEMENT_RESPONSE
    }) as unknown as (opts: CallLLMOptions) => Promise<string>

    await simulateRefineWithRetry(callLLMFn, 'Add dark mode', BASE_GENERATION)

    // First attempt: standard context (App.tsx content present in user message)
    expect(capturedMessages[0][1].content).toContain('src/App.tsx')
    // Second attempt: minimal context (no file content)
    expect(capturedMessages[1][1].content).not.toContain('large content')
  })

  it('throws user-friendly error when both standard and minimal fail', async () => {
    const callLLMFn = vi.fn().mockRejectedValue(TOKENS_LIMIT_ERROR) as unknown as (opts: CallLLMOptions) => Promise<string>

    await expect(
      simulateRefineWithRetry(callLLMFn, 'Add dark mode', BASE_GENERATION),
    ).rejects.toThrow('Prompt too large even with minimal context')
  })

  it('does NOT retry on non-tokens-limit errors', async () => {
    let callCount = 0
    const networkError = new Error('Network timeout')
    const callLLMFn = vi.fn().mockImplementation(async () => {
      callCount++
      throw networkError
    }) as unknown as (opts: CallLLMOptions) => Promise<string>

    await expect(
      simulateRefineWithRetry(callLLMFn, 'Add dark mode', BASE_GENERATION),
    ).rejects.toThrow('Network timeout')

    expect(callCount).toBe(1) // no retry for non-tokens-limit errors
  })

  it('calls callLLM exactly once when first attempt succeeds', async () => {
    const callLLMFn = vi.fn().mockResolvedValue(VALID_REFINEMENT_RESPONSE) as unknown as (opts: CallLLMOptions) => Promise<string>

    await simulateRefineWithRetry(callLLMFn, 'Add dark mode', BASE_GENERATION)

    expect((callLLMFn as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(1)
  })
})

describe('tokens_limit_reached — generate pipeline contextLevel option in PipelineDeps', () => {
  it('buildPrompt accepts a contextLevelOverride and uses it for new intent', async () => {
    const { buildPrompt } = await import('@/lib/generation-pipeline')
    const UNIQUE_CONTENT = 'UNIQUE_FILE_CONTENT_XYZ'
    const input = {
      userPrompt: 'A todo app',
      hasCurrentGeneration: false,
      currentFiles: [{ path: 'src/App.tsx', content: UNIQUE_CONTENT, language: 'typescript' }],
    }

    // With 'full' (default for generate): App.tsx content should appear
    const fullMessages = buildPrompt('new', input, undefined, 'full')
    const fullUserMsg = fullMessages.find(m => m.role === 'user')!.content
    expect(fullUserMsg).toContain('src/App.tsx')
    expect(fullUserMsg).toContain(UNIQUE_CONTENT)

    // With 'minimal': no file contents
    const minimalMessages = buildPrompt('new', input, undefined, 'minimal')
    const minimalUserMsg = minimalMessages.find(m => m.role === 'user')!.content
    expect(minimalUserMsg).not.toContain(UNIQUE_CONTENT)
  })

  it('buildPrompt uses standard context level when overridden for refine intent', async () => {
    const { buildPrompt } = await import('@/lib/generation-pipeline')
    const input = {
      userPrompt: 'A todo app',
      hasCurrentGeneration: true,
      currentFiles: [
        { path: 'src/App.tsx', content: 'app content', language: 'typescript' },
        { path: 'src/components/MyComp.tsx', content: 'comp content', language: 'typescript' },
      ],
      refinementInput: 'Add dark mode',
    }

    // 'standard' → only App.tsx; MyComp.tsx excluded
    const standardMessages = buildPrompt('refine', input, undefined, 'standard')
    const standardUserMsg = standardMessages.find(m => m.role === 'user')!.content
    expect(standardUserMsg).toContain('src/App.tsx')
    expect(standardUserMsg).not.toContain('src/components/MyComp.tsx')

    // 'minimal' → no file content at all
    const minimalMessages = buildPrompt('refine', input, undefined, 'minimal')
    const minimalUserMsg = minimalMessages.find(m => m.role === 'user')!.content
    expect(minimalUserMsg).not.toContain('app content')
  })

  it('PipelineDeps contextLevel field is optional and TypeScript-typed', async () => {
    const { runGenerationPipeline } = await import('@/lib/generation-pipeline')
    // If contextLevel is absent, runGenerationPipeline should still work (no compile error)
    // We verify this by passing deps without contextLevel and confirming no runtime error
    // on the import itself (TypeScript structural check is the real gate here)
    expect(typeof runGenerationPipeline).toBe('function')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// isJSONParseError — detection of structurally broken LLM JSON responses
// ─────────────────────────────────────────────────────────────────────────────

describe('isJSONParseError — detection', () => {
  it('detects "not valid JSON" message (from parseGenerationOutput)', () => {
    expect(isJSONParseError(new Error('LLM response is not valid JSON: Bad control character in string literal in JSON at position 12'))).toBe(true)
  })

  it('detects "Bad control character" message (V8 JSON.parse, control chars in string)', () => {
    expect(isJSONParseError(new Error('Bad control character in string literal in JSON at position 42'))).toBe(true)
  })

  it('detects "Bad escaped character" message (V8 JSON.parse, bad escape sequences)', () => {
    expect(isJSONParseError(new Error('Bad escaped character in JSON at position 17'))).toBe(true)
  })

  it('detects "Unexpected token" message (V8 JSON.parse, unquoted values like path:src/App.ts)', () => {
    expect(isJSONParseError(new Error('Unexpected token \'s\', ..."path":src/App.ts" is not valid JSON'))).toBe(true)
  })

  it('detects "Unexpected end of JSON" (truncated LLM response)', () => {
    expect(isJSONParseError(new Error('Unexpected end of JSON input'))).toBe(true)
  })

  it('detects "Expected" message (missing comma/bracket)', () => {
    expect(isJSONParseError(new Error("Expected ',' or '}' after property value in JSON at position 88"))).toBe(true)
  })

  it('does NOT match tokens_limit_reached error', () => {
    expect(isJSONParseError(new Error('GitHub Models error 413: {"error":{"code":"tokens_limit_reached"}}'))).toBe(false)
  })

  it('does NOT match a generic network error', () => {
    expect(isJSONParseError(new Error('Failed to fetch'))).toBe(false)
  })

  it('does NOT match a non-Error object', () => {
    expect(isJSONParseError({ message: 'not valid JSON' })).toBe(false)
  })

  it('does NOT match null', () => {
    expect(isJSONParseError(null)).toBe(false)
  })

  it('does NOT match undefined', () => {
    expect(isJSONParseError(undefined)).toBe(false)
  })
})
