/**
 * src/lib/__tests__/context-levels.test.ts
 *
 * Unit tests for Story 3.4: context level selector and prompt builder integration.
 *
 * AC coverage:
 *   #1: selectContextLevel('suggest') → 'minimal'
 *   #2: selectContextLevel('refine')  → 'standard'
 *   #3: selectContextLevel('generate') → 'full'
 *   #6: prompt builders include/exclude content based on contextLevel
 */

import { describe, it, expect } from 'vitest'
import {
  selectContextLevel,
  buildGeneratePrompt,
  buildRefinePrompt,
  buildSuggestionPrompt,
} from '../prompt-builders'
import type { ContextLevel } from '../prompt-builders'

// ─────────────────────────────────────────────────────────────────────────────
// selectContextLevel (AC #1, #2, #3)
// ─────────────────────────────────────────────────────────────────────────────

describe('selectContextLevel (Story 3.4 AC#1, #2, #3)', () => {
  it("'suggest' → 'minimal'", () => {
    expect(selectContextLevel('suggest')).toBe('minimal')
  })

  it("'refine' → 'standard'", () => {
    expect(selectContextLevel('refine')).toBe('standard')
  })

  it("'generate' → 'full'", () => {
    expect(selectContextLevel('generate')).toBe('full')
  })

  it('unknown task → default to standard', () => {
    expect(selectContextLevel('unknown-task')).toBe('standard')
  })

  it('empty string → default to standard', () => {
    expect(selectContextLevel('')).toBe('standard')
  })

  it('is exported from prompt-builders.ts (AC #4)', async () => {
    const mod = await import('../prompt-builders')
    expect(typeof mod.selectContextLevel).toBe('function')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ContextLevel type — exported from prompt-builders.ts (AC #4)
// ─────────────────────────────────────────────────────────────────────────────

describe('ContextLevel type export (Story 3.4 AC#4)', () => {
  it('accepts the three valid level values', () => {
    const levels: ContextLevel[] = ['minimal', 'standard', 'full']
    expect(levels).toHaveLength(3)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildGeneratePrompt — contextLevel parameter (AC #6)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildGeneratePrompt — contextLevel (Story 3.4 AC#6 Task 2)', () => {
  const files = [
    { path: 'src/App.tsx', content: 'APP_CONTENT_HERE', language: 'typescript' },
    { path: 'src/index.css', content: 'CSS_CONTENT_HERE', language: 'css' },
    { path: 'src/components/MyComp.tsx', content: 'CUSTOM_COMP_CONTENT', language: 'typescript' },
    { path: 'src/components/ui/button.tsx', content: 'UI_BUTTON_CONTENT', language: 'typescript' },
  ]

  it("level='full' includes App.tsx content", () => {
    const result = buildGeneratePrompt({ userRequest: 'test', contextFiles: files, contextLevel: 'full' })
    expect(result).toContain('APP_CONTENT_HERE')
  })

  it("level='full' includes index.css content", () => {
    const result = buildGeneratePrompt({ userRequest: 'test', contextFiles: files, contextLevel: 'full' })
    expect(result).toContain('CSS_CONTENT_HERE')
  })

  it("level='full' includes custom component content", () => {
    const result = buildGeneratePrompt({ userRequest: 'test', contextFiles: files, contextLevel: 'full' })
    expect(result).toContain('CUSTOM_COMP_CONTENT')
  })

  it("level='full' excludes src/components/ui/ file content", () => {
    const result = buildGeneratePrompt({ userRequest: 'test', contextFiles: files, contextLevel: 'full' })
    expect(result).not.toContain('UI_BUTTON_CONTENT')
  })

  it("level='standard' includes App.tsx content", () => {
    const result = buildGeneratePrompt({ userRequest: 'test', contextFiles: files, contextLevel: 'standard' })
    expect(result).toContain('APP_CONTENT_HERE')
  })

  it("level='standard' includes index.css content", () => {
    const result = buildGeneratePrompt({ userRequest: 'test', contextFiles: files, contextLevel: 'standard' })
    expect(result).toContain('CSS_CONTENT_HERE')
  })

  it("level='standard' excludes custom component content", () => {
    const result = buildGeneratePrompt({ userRequest: 'test', contextFiles: files, contextLevel: 'standard' })
    expect(result).not.toContain('CUSTOM_COMP_CONTENT')
  })

  it("level='minimal' excludes all file contents", () => {
    const result = buildGeneratePrompt({ userRequest: 'test', contextFiles: files, contextLevel: 'minimal' })
    expect(result).not.toContain('APP_CONTENT_HERE')
    expect(result).not.toContain('CSS_CONTENT_HERE')
    expect(result).not.toContain('CUSTOM_COMP_CONTENT')
  })

  it("level='minimal' still contains the user request", () => {
    const result = buildGeneratePrompt({ userRequest: 'Build a timer', contextFiles: files, contextLevel: 'minimal' })
    expect(result).toContain('Build a timer')
  })

  it('defaults to full when contextLevel omitted (backward compatibility)', () => {
    const result = buildGeneratePrompt({ userRequest: 'test', coreFilesContext: 'LEGACY_CONTEXT' })
    expect(result).toContain('LEGACY_CONTEXT')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildRefinePrompt — contextLevel parameter (AC #6)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildRefinePrompt — contextLevel (Story 3.4 AC#6 Task 3)', () => {
  const files = [
    { path: 'src/App.tsx', content: 'APP_CONTENT_HERE', language: 'typescript' },
    { path: 'src/index.css', content: 'CSS_CONTENT_HERE', language: 'css' },
    { path: 'src/components/MyComp.tsx', content: 'CUSTOM_COMP_CONTENT', language: 'typescript' },
    { path: 'src/components/ui/button.tsx', content: 'UI_BUTTON_CONTENT', language: 'typescript' },
  ]

  it("level='standard' includes App.tsx content", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'original',
      refinement: 'add dark mode',
      currentFiles: files,
      contextLevel: 'standard',
    })
    expect(result).toContain('APP_CONTENT_HERE')
  })

  it("level='standard' includes index.css content", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'original',
      refinement: 'test',
      currentFiles: files,
      contextLevel: 'standard',
    })
    expect(result).toContain('CSS_CONTENT_HERE')
  })

  it("level='standard' excludes custom component content", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'original',
      refinement: 'test',
      currentFiles: files,
      contextLevel: 'standard',
    })
    expect(result).not.toContain('CUSTOM_COMP_CONTENT')
  })

  it("level='full' includes custom component content", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'original',
      refinement: 'test',
      currentFiles: files,
      contextLevel: 'full',
    })
    expect(result).toContain('CUSTOM_COMP_CONTENT')
  })

  it("level='full' excludes src/components/ui/ content", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'original',
      refinement: 'test',
      currentFiles: files,
      contextLevel: 'full',
    })
    expect(result).not.toContain('UI_BUTTON_CONTENT')
  })

  it("level='minimal' excludes all file contents", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'original',
      refinement: 'test',
      currentFiles: files,
      contextLevel: 'minimal',
    })
    expect(result).not.toContain('APP_CONTENT_HERE')
    expect(result).not.toContain('CSS_CONTENT_HERE')
    expect(result).not.toContain('CUSTOM_COMP_CONTENT')
  })

  it("level='minimal' still contains original prompt and refinement", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'my original app',
      refinement: 'add dark mode',
      currentFiles: files,
      contextLevel: 'minimal',
    })
    expect(result).toContain('my original app')
    expect(result).toContain('add dark mode')
  })

  it('backward compatibility: no contextLevel defaults to current behavior (App.tsx + index.css + custom components, no ui/)', () => {
    const result = buildRefinePrompt({
      originalPrompt: 'original',
      refinement: 'test',
      currentFiles: files,
    })
    expect(result).toContain('APP_CONTENT_HERE')
    expect(result).toContain('CSS_CONTENT_HERE')
    expect(result).not.toContain('UI_BUTTON_CONTENT')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildSuggestionPrompt — contextLevel parameter (AC #6)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildSuggestionPrompt — contextLevel (Story 3.4 AC#6 Task 4)', () => {
  const fileList = ['src/App.tsx', 'src/index.css', 'src/components/MyComp.tsx']

  it("level='minimal' includes file paths (no content)", () => {
    const result = buildSuggestionPrompt({
      originalPrompt: 'todo app',
      fileList,
      contextLevel: 'minimal',
    })
    expect(result).toContain('src/App.tsx')
    expect(result).toContain('src/index.css')
  })

  it("level='minimal' includes app name/description", () => {
    const result = buildSuggestionPrompt({
      originalPrompt: 'my todo app',
      fileList,
      contextLevel: 'minimal',
    })
    expect(result).toContain('my todo app')
  })

  it('backward compatibility: no contextLevel works as before', () => {
    const result = buildSuggestionPrompt({
      originalPrompt: 'test app',
      fileList: ['src/App.tsx'],
    })
    expect(result).toContain('test app')
    expect(result).toContain('src/App.tsx')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// selectContextFiles helper — indirectly tested through prompt builders
// ─────────────────────────────────────────────────────────────────────────────

describe('selectContextFiles behavior (Story 3.4 — via prompt builders)', () => {
  const files = [
    { path: 'src/App.tsx', content: 'APP_CONTENT', language: 'typescript' },
    { path: 'src/index.css', content: 'CSS_CONTENT', language: 'css' },
    { path: 'src/components/Widget.tsx', content: 'WIDGET_CONTENT', language: 'typescript' },
    { path: 'src/components/ui/card.tsx', content: 'UI_CARD_CONTENT', language: 'typescript' },
  ]

  it("'minimal' → no file contents in generate prompt", () => {
    const result = buildGeneratePrompt({ userRequest: 'x', contextFiles: files, contextLevel: 'minimal' })
    expect(result).not.toContain('APP_CONTENT')
    expect(result).not.toContain('CSS_CONTENT')
    expect(result).not.toContain('WIDGET_CONTENT')
    expect(result).not.toContain('UI_CARD_CONTENT')
  })

  it("'standard' → App.tsx + index.css only in generate prompt", () => {
    const result = buildGeneratePrompt({ userRequest: 'x', contextFiles: files, contextLevel: 'standard' })
    expect(result).toContain('APP_CONTENT')
    expect(result).toContain('CSS_CONTENT')
    expect(result).not.toContain('WIDGET_CONTENT')
    expect(result).not.toContain('UI_CARD_CONTENT')
  })

  it("'full' → App.tsx + index.css + custom components (no ui/) in generate prompt", () => {
    const result = buildGeneratePrompt({ userRequest: 'x', contextFiles: files, contextLevel: 'full' })
    expect(result).toContain('APP_CONTENT')
    expect(result).toContain('CSS_CONTENT')
    expect(result).toContain('WIDGET_CONTENT')
    expect(result).not.toContain('UI_CARD_CONTENT')
  })
})
