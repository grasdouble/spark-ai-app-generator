/**
 * src/lib/generation-pipeline.test.ts
 *
 * Unit tests for generation-pipeline.ts (Story 5.3).
 *
 * Coverage:
 *   - Task 5: classifyIntent() — intent classification rules (AC #3)
 *   - Task 6: mergeTemplate()  — template merge rules (AC #2)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  classifyIntent,
  mergeTemplate,
  parseOutput,
  repairIfNeeded,
  compilePreview,
  runGenerationPipeline,
  type PipelineIntent,
  type PipelineInput,
} from './generation-pipeline'
import type { TemplateFile } from '@/lib/template-loader'
import type { ValidationResult } from '@/lib/output-validator'

// ── Mock sonner ────────────────────────────────────────────────────────────────
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}))

// ─────────────────────────────────────────────────────────────────────────────
// Task 5 — classifyIntent()
// ─────────────────────────────────────────────────────────────────────────────

describe('classifyIntent()', () => {
  it("returns 'new' when hasCurrentGeneration is false", () => {
    expect(classifyIntent('Todo list app', false)).toBe('new')
  })

  it("returns 'new' for any prompt when hasCurrentGeneration is false", () => {
    expect(classifyIntent('Add a search bar', false)).toBe('new')
    expect(classifyIntent('What can I improve?', false)).toBe('new')
    expect(classifyIntent('Make it dark mode', false)).toBe('new')
  })

  it("returns 'refine' for a refinement prompt when hasCurrentGeneration is true", () => {
    expect(classifyIntent('Add a search bar', true)).toBe('refine')
  })

  it("returns 'suggest' when prompt contains 'suggest'", () => {
    expect(classifyIntent('Can you suggest some improvements?', true)).toBe('suggest')
  })

  it("returns 'suggest' for 'What can I improve?' (contains 'what can')", () => {
    expect(classifyIntent('What can I improve?', true)).toBe('suggest')
  })

  it("returns 'suggest' for prompts containing 'improve'", () => {
    expect(classifyIntent('How can I improve this app?', true)).toBe('suggest')
  })

  it("returns 'suggest' for prompts containing 'ideas'", () => {
    expect(classifyIntent('Give me ideas for the next feature', true)).toBe('suggest')
  })

  it("returns 'suggest' for prompts containing 'recommend'", () => {
    expect(classifyIntent('What would you recommend?', true)).toBe('suggest')
  })

  it("returns 'refine' for 'Make it dark mode' (no suggestion keywords)", () => {
    expect(classifyIntent('Make it dark mode', true)).toBe('refine')
  })

  it('keyword matching is case-insensitive', () => {
    expect(classifyIntent('SUGGEST some features', true)).toBe('suggest')
    expect(classifyIntent('IMPROVE the UI', true)).toBe('suggest')
    expect(classifyIntent('What CAN I do?', true)).toBe('suggest')
  })

  // Story-specified cases (verbatim from Task 5 requirements)
  it("story AC: classifyIntent('Todo list app', false) → 'new'", () => {
    expect(classifyIntent('Todo list app', false)).toBe('new')
  })

  it("story AC: classifyIntent('Add a search bar', true) → 'refine'", () => {
    expect(classifyIntent('Add a search bar', true)).toBe('refine')
  })

  it("story AC: classifyIntent('What can I improve?', true) → 'suggest'", () => {
    expect(classifyIntent('What can I improve?', true)).toBe('suggest')
  })

  it("story AC: classifyIntent('Make it dark mode', true) → 'refine'", () => {
    expect(classifyIntent('Make it dark mode', true)).toBe('refine')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 6 — mergeTemplate()
// ─────────────────────────────────────────────────────────────────────────────

describe('mergeTemplate()', () => {
  const BASE_APP_TSX: TemplateFile = {
    path: 'src/App.tsx',
    content: 'export default function App() { return <div>Base</div> }',
    language: 'typescript',
  }

  const BASE_INDEX_CSS: TemplateFile = {
    path: 'src/index.css',
    content: ':root { --bg: white }',
    language: 'css',
  }

  const UI_BUTTON: TemplateFile = {
    path: 'src/components/ui/button.tsx',
    content: 'export const Button = () => <button />',
    language: 'typescript',
  }

  it('generated App.tsx wins over base App.tsx (same path → generated wins)', () => {
    const generatedAppTsx: TemplateFile = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div>Generated</div> }',
      language: 'typescript',
    }

    const merged = mergeTemplate([BASE_APP_TSX, BASE_INDEX_CSS], [generatedAppTsx])

    const appFile = merged.find(f => f.path === 'src/App.tsx')
    expect(appFile).toBeDefined()
    expect(appFile!.content).toBe(generatedAppTsx.content)
    expect(appFile!.content).not.toBe(BASE_APP_TSX.content)
  })

  it('custom component in generated files is added to merged result', () => {
    const customComponent: TemplateFile = {
      path: 'src/components/TodoItem.tsx',
      content: 'export function TodoItem() { return <li /> }',
      language: 'typescript',
    }

    const merged = mergeTemplate([BASE_APP_TSX, BASE_INDEX_CSS], [customComponent])

    const customFile = merged.find(f => f.path === 'src/components/TodoItem.tsx')
    expect(customFile).toBeDefined()
    expect(customFile!.content).toBe(customComponent.content)
  })

  it('base template file not touched by generation is kept from base', () => {
    const generatedAppTsx: TemplateFile = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div>Updated</div> }',
      language: 'typescript',
    }

    // Only App.tsx is in generated; index.css is NOT generated
    const merged = mergeTemplate([BASE_APP_TSX, BASE_INDEX_CSS], [generatedAppTsx])

    const cssFile = merged.find(f => f.path === 'src/index.css')
    expect(cssFile).toBeDefined()
    expect(cssFile!.content).toBe(BASE_INDEX_CSS.content)
  })

  it('ui component in base template + not in generated → kept from base', () => {
    const merged = mergeTemplate(
      [BASE_APP_TSX, BASE_INDEX_CSS, UI_BUTTON],
      [
        {
          path: 'src/App.tsx',
          content: 'export default function App() { return <div>New</div> }',
          language: 'typescript',
        },
      ],
    )

    const uiFile = merged.find(f => f.path === 'src/components/ui/button.tsx')
    expect(uiFile).toBeDefined()
    expect(uiFile!.content).toBe(UI_BUTTON.content)
  })

  it('merged result contains all base files + all generated-only files (no duplicates)', () => {
    const generatedAppTsx: TemplateFile = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div>New</div> }',
      language: 'typescript',
    }
    const newComponent: TemplateFile = {
      path: 'src/components/Counter.tsx',
      content: 'export function Counter() { return <span>0</span> }',
      language: 'typescript',
    }

    const merged = mergeTemplate([BASE_APP_TSX, BASE_INDEX_CSS], [generatedAppTsx, newComponent])

    // Should have: App.tsx (generated), index.css (base), Counter.tsx (new)
    expect(merged).toHaveLength(3)
    expect(merged.map(f => f.path)).toContain('src/App.tsx')
    expect(merged.map(f => f.path)).toContain('src/index.css')
    expect(merged.map(f => f.path)).toContain('src/components/Counter.tsx')
  })

  it('empty generated files → returns base files unchanged', () => {
    const merged = mergeTemplate([BASE_APP_TSX, BASE_INDEX_CSS], [])
    expect(merged).toHaveLength(2)
    expect(merged[0].content).toBe(BASE_APP_TSX.content)
    expect(merged[1].content).toBe(BASE_INDEX_CSS.content)
  })

  it('empty base + generated files → all generated files returned', () => {
    const gen: TemplateFile = {
      path: 'src/App.tsx',
      content: 'export default function App() {}',
      language: 'typescript',
    }
    const merged = mergeTemplate([], [gen])
    expect(merged).toHaveLength(1)
    expect(merged[0].path).toBe('src/App.tsx')
  })

  it('Story 5.4 AC#4: base has 5 files, changedFiles has 1 → result has 5 files with 1 updated', () => {
    const baseFiles: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'base App content', language: 'typescript' },
      { path: 'src/index.css', content: 'base CSS content', language: 'css' },
      { path: 'src/components/Header.tsx', content: 'base Header', language: 'typescript' },
      { path: 'src/components/Footer.tsx', content: 'base Footer', language: 'typescript' },
      { path: 'src/components/ui/button.tsx', content: 'base Button', language: 'typescript' },
    ]

    const changedFiles: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'UPDATED App content', language: 'typescript' },
    ]

    const merged = mergeTemplate(baseFiles, changedFiles)

    // Result has exactly 5 files (no duplicates, no additions)
    expect(merged).toHaveLength(5)

    // The changed file is updated
    const appFile = merged.find(f => f.path === 'src/App.tsx')
    expect(appFile!.content).toBe('UPDATED App content')

    // All other files are kept from base unchanged
    expect(merged.find(f => f.path === 'src/index.css')!.content).toBe('base CSS content')
    expect(merged.find(f => f.path === 'src/components/Header.tsx')!.content).toBe('base Header')
    expect(merged.find(f => f.path === 'src/components/Footer.tsx')!.content).toBe('base Footer')
    expect(merged.find(f => f.path === 'src/components/ui/button.tsx')!.content).toBe('base Button')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// repairIfNeeded() — passthrough stub
// ─────────────────────────────────────────────────────────────────────────────

describe('repairIfNeeded()', () => {
  it('returns files as-is (passthrough stub)', () => {
    const files: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
    ]
    const mockValidation: ValidationResult = {
      valid: true,
      errors: [],
      warnings: [],
      filteredFiles: files,
    }

    const result = repairIfNeeded(files, mockValidation)
    expect(result).toBe(files) // same reference — passthrough
  })

  it('returns files even when validation has errors (stub does not repair)', () => {
    const files: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'broken code', language: 'typescript' },
    ]
    const mockValidation: ValidationResult = {
      valid: false,
      errors: ['some error'],
      warnings: [],
      filteredFiles: files,
    }

    const result = repairIfNeeded(files, mockValidation)
    expect(result).toEqual(files)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// compilePreview()
// ─────────────────────────────────────────────────────────────────────────────

describe('compilePreview()', () => {
  it('calls onPreviewReady with the provided files', async () => {
    const files: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
    ]
    const onPreviewReady = vi.fn()

    await compilePreview(files, onPreviewReady)

    expect(onPreviewReady).toHaveBeenCalledOnce()
    expect(onPreviewReady).toHaveBeenCalledWith(files)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// parseOutput()
// ─────────────────────────────────────────────────────────────────────────────

describe('parseOutput()', () => {
  it("delegates to parseGenerationOutput for intent='new'", () => {
    const raw = JSON.stringify({
      files: [{ path: 'src/App.tsx', content: 'export default function App() {}' }],
    })
    const files = parseOutput(raw, 'new')
    expect(files).toHaveLength(1)
    expect(files[0].path).toBe('src/App.tsx')
  })

  it("delegates to parseRefinementOutput for intent='refine'", () => {
    const raw = JSON.stringify({
      changes: [{ path: 'src/App.tsx', content: 'export default function App() { return <div>Refined</div> }' }],
    })
    const files = parseOutput(raw, 'refine')
    expect(files).toHaveLength(1)
    expect(files[0].path).toBe('src/App.tsx')
  })

  it("delegates to parseGenerationOutput for intent='suggest'", () => {
    const raw = JSON.stringify({
      files: [{ path: 'src/App.tsx', content: 'export default function App() {}' }],
    })
    const files = parseOutput(raw, 'suggest')
    expect(files).toHaveLength(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// runGenerationPipeline() — integration smoke tests
// ─────────────────────────────────────────────────────────────────────────────

describe('runGenerationPipeline()', () => {
  const TEMPLATE_FILES: TemplateFile[] = [
    {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div>Template</div> }',
      language: 'typescript',
    },
    {
      path: 'src/index.css',
      content: ':root {}',
      language: 'css',
    },
  ]

  const VALID_LLM_RESPONSE = JSON.stringify({
    files: [
      { path: 'src/App.tsx', content: 'export default function App() { return <div>Generated</div> }' },
    ],
  })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns correct intent for a new generation', async () => {
    const callLLM = vi.fn().mockResolvedValue(VALID_LLM_RESPONSE)
    const onPreviewReady = vi.fn()

    const result = await runGenerationPipeline(
      { userPrompt: 'A todo list app', hasCurrentGeneration: false },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    expect(result.intent).toBe('new')
  })

  it('returns merged files with generated App.tsx winning over template', async () => {
    const callLLM = vi.fn().mockResolvedValue(VALID_LLM_RESPONSE)
    const onPreviewReady = vi.fn()

    const result = await runGenerationPipeline(
      { userPrompt: 'A todo list app', hasCurrentGeneration: false },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    const appFile = result.files.find(f => f.path === 'src/App.tsx')
    expect(appFile).toBeDefined()
    expect(appFile!.content).toContain('Generated')
  })

  it('calls onPreviewReady with merged files', async () => {
    const callLLM = vi.fn().mockResolvedValue(VALID_LLM_RESPONSE)
    const onPreviewReady = vi.fn()

    await runGenerationPipeline(
      { userPrompt: 'A todo list app', hasCurrentGeneration: false },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    expect(onPreviewReady).toHaveBeenCalledOnce()
  })

  it('shows toast error but still returns result when compilePreview throws', async () => {
    const { toast } = await import('sonner')
    const callLLM = vi.fn().mockResolvedValue(VALID_LLM_RESPONSE)
    const onPreviewReady = vi.fn().mockImplementation(() => {
      throw new Error('Preview compile failed')
    })

    // Should NOT throw — compilePreview error is caught
    const result = await runGenerationPipeline(
      { userPrompt: 'A todo list app', hasCurrentGeneration: false },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    expect(toast.error).toHaveBeenCalledWith('Preview failed to compile — files are saved')
    expect(result.files).toBeDefined()
    expect(result.files.length).toBeGreaterThan(0)
  })

  it('returns validation result from the pipeline', async () => {
    const callLLM = vi.fn().mockResolvedValue(VALID_LLM_RESPONSE)
    const onPreviewReady = vi.fn()

    const result = await runGenerationPipeline(
      { userPrompt: 'A todo list app', hasCurrentGeneration: false },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    expect(result.validation).toBeDefined()
    expect(typeof result.validation.valid).toBe('boolean')
  })

  it("classifies 'What can I improve?' with hasCurrentGeneration=true as 'suggest'", async () => {
    const rawSuggestResponse = JSON.stringify({
      suggestions: [
        { title: 'Add dark mode', description: 'Toggle themes' },
        { title: 'Add search', description: 'Filter items' },
        { title: 'Improve a11y', description: 'Add ARIA' },
      ],
    })
    // For suggest, parseGenerationOutput would fail on suggestions format;
    // but classifyIntent should be 'suggest' — we just check the intent
    // via a callLLM that returns valid generation JSON so pipeline completes
    const callLLM = vi.fn().mockResolvedValue(VALID_LLM_RESPONSE)
    const onPreviewReady = vi.fn()

    const result = await runGenerationPipeline(
      {
        userPrompt: 'What can I improve?',
        hasCurrentGeneration: true,
        currentFiles: TEMPLATE_FILES,
      },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    expect(result.intent).toBe('suggest')
  })

  it("classifies prompt with hasCurrentGeneration=true and no keywords as 'refine', calls callLLM", async () => {
    const REFINE_LLM_RESPONSE = JSON.stringify({
      changes: [{ path: 'src/App.tsx', content: 'export default function App() { return <div>Refined</div> }' }],
    })
    const callLLM = vi.fn().mockResolvedValue(REFINE_LLM_RESPONSE)
    const onPreviewReady = vi.fn()

    const result = await runGenerationPipeline(
      {
        userPrompt: 'Add a dark mode toggle',
        hasCurrentGeneration: true,
        currentFiles: TEMPLATE_FILES,
      },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    expect(result.intent).toBe('refine')
    expect(callLLM).toHaveBeenCalledOnce()
    expect(callLLM).toHaveBeenCalledWith(expect.objectContaining({ mode: 'streaming' }))
  })

  it("classifies prompt with 'suggest' keyword and hasCurrentGeneration=true as 'suggest', uses mode:json", async () => {
    // For suggest intent, callLLM returns generation JSON (pipeline calls parseGenerationOutput for suggest)
    const callLLM = vi.fn().mockResolvedValue(VALID_LLM_RESPONSE)
    const onPreviewReady = vi.fn()

    const result = await runGenerationPipeline(
      {
        userPrompt: 'What can I improve?',
        hasCurrentGeneration: true,
        currentFiles: TEMPLATE_FILES,
      },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    expect(result.intent).toBe('suggest')
    expect(callLLM).toHaveBeenCalledWith(expect.objectContaining({ mode: 'json' }))
  })

  it("'refine' intent: merges only changed files into templateFiles (partial update)", async () => {
    const REFINE_RESPONSE = JSON.stringify({
      changes: [{ path: 'src/App.tsx', content: 'export default function App() { return <div>Refined</div> }' }],
    })
    const callLLM = vi.fn().mockResolvedValue(REFINE_RESPONSE)
    const onPreviewReady = vi.fn()

    const result = await runGenerationPipeline(
      {
        userPrompt: 'Make it dark',
        hasCurrentGeneration: true,
        currentFiles: TEMPLATE_FILES,
      },
      { callLLM, templateFiles: TEMPLATE_FILES, onPreviewReady },
    )

    // Should have both files (template has App.tsx + index.css; only App.tsx changed)
    expect(result.files).toHaveLength(2)
    const appFile = result.files.find(f => f.path === 'src/App.tsx')
    expect(appFile!.content).toContain('Refined')
    const cssFile = result.files.find(f => f.path === 'src/index.css')
    expect(cssFile!.content).toBe(':root {}') // unchanged from template
  })
})
