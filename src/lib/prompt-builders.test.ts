/**
 * src/lib/prompt-builders.test.ts
 *
 * Unit tests for prompt-builders.ts
 * Story 3.5: persistence rules in buildSystemPrompt() (AC #1, #2)
 * Also covers: context level selectors (Story 3.4 regression)
 */

import { describe, it, expect } from 'vitest'
import {
  buildSystemPrompt,
  buildGeneratePrompt,
  buildRefinePrompt,
  buildSuggestionPrompt,
  selectContextLevel,
  selectContextFiles,
  CODEGEN_RULES,
  JSX_RULES,
  OUTPUT_FORMAT_RULES,
} from './prompt-builders'

// ─────────────────────────────────────────────────────────────────────────────
// buildSystemPrompt — Story 3.5: Persistence rules (AC #1, #2)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildSystemPrompt — persistence rules (Story 3.5)', () => {
  it("contains 'useKV' for data persistence (AC #1)", () => {
    const prompt = buildSystemPrompt({})
    expect(prompt).toContain('useKV')
  })

  it("contains 'NEVER use useLocalStorage' instruction (AC #2)", () => {
    const prompt = buildSystemPrompt({})
    expect(prompt).toContain('NEVER use useLocalStorage')
  })

  it("contains the '@github/spark/hooks' import reference", () => {
    const prompt = buildSystemPrompt({})
    expect(prompt).toContain('@github/spark/hooks')
  })

  it('contains a PERSISTENCE RULES section heading', () => {
    const prompt = buildSystemPrompt({})
    expect(prompt).toContain('PERSISTENCE RULES')
  })

  it("contains 'NEVER use localStorage directly' instruction", () => {
    const prompt = buildSystemPrompt({})
    expect(prompt).toContain('NEVER use localStorage directly')
  })

  it('persistence rules appear when templateManifest is provided', () => {
    const fakeManifest = {
      manifest: 'test manifest',
      availableComponents: ['button'],
      availableUtilities: ['utils'],
      allowedImports: ['react'],
    }
    const prompt = buildSystemPrompt({ templateManifest: fakeManifest })
    expect(prompt).toContain('useKV')
    expect(prompt).toContain('NEVER use useLocalStorage')
  })

  it('persistence rules appear when outputFormat is none', () => {
    const prompt = buildSystemPrompt({ outputFormat: 'none' })
    expect(prompt).toContain('useKV')
    expect(prompt).toContain('NEVER use useLocalStorage')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildSystemPrompt — general structure
// ─────────────────────────────────────────────────────────────────────────────

describe('buildSystemPrompt — general structure', () => {
  it('returns a non-empty string', () => {
    const result = buildSystemPrompt({})
    expect(typeof result).toBe('string')
    expect(result.length).toBeGreaterThan(0)
  })

  it('includes CODEGEN_RULES content', () => {
    const result = buildSystemPrompt({})
    expect(result).toContain('TYPESCRIPT EVENT HANDLER SYNTAX')
  })

  it('includes JSX_RULES content', () => {
    const result = buildSystemPrompt({})
    expect(result).toContain('JSX ATTRIBUTE SYNTAX')
  })

  it('includes OUTPUT_FORMAT_RULES when outputFormat is json (default)', () => {
    const result = buildSystemPrompt({ outputFormat: 'json' })
    expect(result).toContain('Return ONLY a valid JSON object')
  })

  it('does NOT include OUTPUT_FORMAT_RULES when outputFormat is none', () => {
    const result = buildSystemPrompt({ outputFormat: 'none' })
    expect(result).not.toContain('Return ONLY a valid JSON object')
  })

  it('includes template manifest content when provided', () => {
    const fakeManifest = {
      manifest: 'UNIQUE_MANIFEST_CONTENT_XYZ',
      availableComponents: ['button', 'card'],
      availableUtilities: ['utils'],
      allowedImports: ['react', 'sonner'],
    }
    const result = buildSystemPrompt({ templateManifest: fakeManifest })
    expect(result).toContain('UNIQUE_MANIFEST_CONTENT_XYZ')
    expect(result).toContain('button, card')
  })

  it('includes ALLOWED OUTPUT FILES section without manifest', () => {
    const result = buildSystemPrompt({})
    expect(result).toContain('ALLOWED OUTPUT FILES')
  })

  it('includes FORBIDDEN FILES section without manifest', () => {
    const result = buildSystemPrompt({})
    expect(result).toContain('FORBIDDEN')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// CODEGEN_RULES / JSX_RULES / OUTPUT_FORMAT_RULES — exported constants
// ─────────────────────────────────────────────────────────────────────────────

describe('CODEGEN_RULES', () => {
  it('is a non-empty string', () => {
    expect(typeof CODEGEN_RULES).toBe('string')
    expect(CODEGEN_RULES.length).toBeGreaterThan(0)
  })

  it('warns about angle-bracket event handler syntax', () => {
    expect(CODEGEN_RULES).toContain('TYPESCRIPT EVENT HANDLER SYNTAX')
  })

  it('warns about import syntax errors', () => {
    expect(CODEGEN_RULES).toContain('IMPORT SYNTAX')
  })
})

describe('JSX_RULES', () => {
  it('is a non-empty string', () => {
    expect(typeof JSX_RULES).toBe('string')
    expect(JSX_RULES.length).toBeGreaterThan(0)
  })

  it('mentions arrow function rule', () => {
    expect(JSX_RULES).toContain('Arrow functions')
  })

  it('mentions self-closing tags', () => {
    expect(JSX_RULES).toContain('Self-closing')
  })
})

describe('OUTPUT_FORMAT_RULES', () => {
  it('is a non-empty string', () => {
    expect(typeof OUTPUT_FORMAT_RULES).toBe('string')
    expect(OUTPUT_FORMAT_RULES.length).toBeGreaterThan(0)
  })

  it('specifies JSON output format', () => {
    expect(OUTPUT_FORMAT_RULES).toContain('Return ONLY a valid JSON object')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// selectContextLevel (Story 3.4 regression)
// ─────────────────────────────────────────────────────────────────────────────

describe('selectContextLevel', () => {
  it("maps 'generate' to 'full'", () => {
    expect(selectContextLevel('generate')).toBe('full')
  })

  it("maps 'refine' to 'standard'", () => {
    expect(selectContextLevel('refine')).toBe('standard')
  })

  it("maps 'suggest' to 'minimal'", () => {
    expect(selectContextLevel('suggest')).toBe('minimal')
  })

  it("defaults unknown tasks to 'standard'", () => {
    expect(selectContextLevel('unknown')).toBe('standard')
    expect(selectContextLevel('')).toBe('standard')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// selectContextFiles (Story 3.4 regression)
// ─────────────────────────────────────────────────────────────────────────────

describe('selectContextFiles', () => {
  const files = [
    { path: 'src/App.tsx', content: 'app', language: 'tsx' },
    { path: 'src/index.css', content: 'css', language: 'css' },
    { path: 'src/components/MyComp.tsx', content: 'comp', language: 'tsx' },
    { path: 'src/components/ui/button.tsx', content: 'btn', language: 'tsx' },
  ]

  it("returns empty array for 'minimal'", () => {
    expect(selectContextFiles('minimal', files)).toHaveLength(0)
  })

  it("returns only App.tsx and index.css for 'standard'", () => {
    const result = selectContextFiles('standard', files)
    expect(result).toHaveLength(2)
    expect(result.map(f => f.path)).toContain('src/App.tsx')
    expect(result.map(f => f.path)).toContain('src/index.css')
  })

  it("excludes src/components/ui/* for 'full'", () => {
    const result = selectContextFiles('full', files)
    expect(result.map(f => f.path)).not.toContain('src/components/ui/button.tsx')
  })

  it("includes custom components for 'full'", () => {
    const result = selectContextFiles('full', files)
    expect(result.map(f => f.path)).toContain('src/components/MyComp.tsx')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildGeneratePrompt (Story 2.3 regression)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildGeneratePrompt', () => {
  it('includes the user request in the prompt', () => {
    const result = buildGeneratePrompt({ userRequest: 'Build a todo app' })
    expect(result).toContain('Build a todo app')
  })

  it('includes OUTPUT_FORMAT_RULES', () => {
    const result = buildGeneratePrompt({ userRequest: 'test' })
    expect(result).toContain('Return ONLY a valid JSON object')
  })

  it('includes legacy coreFilesContext when provided', () => {
    const result = buildGeneratePrompt({
      userRequest: 'test',
      coreFilesContext: 'LEGACY_CONTEXT_XYZ',
    })
    expect(result).toContain('LEGACY_CONTEXT_XYZ')
  })

  it('includes contextFiles content when provided', () => {
    const result = buildGeneratePrompt({
      userRequest: 'test',
      contextFiles: [{ path: 'src/App.tsx', content: 'CONTENT_ABC', language: 'tsx' }],
      contextLevel: 'full',
    })
    expect(result).toContain('CONTENT_ABC')
  })

  it("returns empty context for contextLevel='minimal'", () => {
    const result = buildGeneratePrompt({
      userRequest: 'test',
      contextFiles: [{ path: 'src/App.tsx', content: 'SHOULD_NOT_APPEAR', language: 'tsx' }],
      contextLevel: 'minimal',
    })
    expect(result).not.toContain('SHOULD_NOT_APPEAR')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildRefinePrompt (Story 2.3 regression)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildRefinePrompt', () => {
  const files = [
    { path: 'src/App.tsx', content: 'APP_CONTENT', language: 'tsx' },
    { path: 'src/index.css', content: 'CSS_CONTENT', language: 'css' },
    { path: 'src/components/MyComp.tsx', content: 'COMP_CONTENT', language: 'tsx' },
    { path: 'src/components/ui/button.tsx', content: 'BTN_CONTENT', language: 'tsx' },
  ]

  it('includes originalPrompt and refinement', () => {
    const result = buildRefinePrompt({
      originalPrompt: 'original app',
      refinement: 'add dark mode',
      currentFiles: files,
    })
    expect(result).toContain('original app')
    expect(result).toContain('add dark mode')
  })

  it("excludes file contents for contextLevel='minimal'", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test',
      refinement: 'update',
      currentFiles: files,
      contextLevel: 'minimal',
    })
    expect(result).not.toContain('APP_CONTENT')
  })

  it("includes only App.tsx + index.css for contextLevel='standard' (default)", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test',
      refinement: 'update',
      currentFiles: files,
    })
    expect(result).toContain('APP_CONTENT')
    expect(result).toContain('CSS_CONTENT')
    expect(result).not.toContain('COMP_CONTENT')
  })

  it("excludes ui/ components for contextLevel='full'", () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test',
      refinement: 'update',
      currentFiles: files,
      contextLevel: 'full',
    })
    expect(result).not.toContain('BTN_CONTENT')
    expect(result).toContain('COMP_CONTENT')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildSuggestionPrompt (Story 2.3 regression)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildSuggestionPrompt', () => {
  it('includes the original prompt', () => {
    const result = buildSuggestionPrompt({
      originalPrompt: 'a todo app',
      fileList: ['src/App.tsx'],
    })
    expect(result).toContain('a todo app')
  })

  it('includes file list', () => {
    const result = buildSuggestionPrompt({
      originalPrompt: 'test',
      fileList: ['src/App.tsx', 'src/index.css'],
    })
    expect(result).toContain('src/App.tsx')
    expect(result).toContain('src/index.css')
  })

  it('requests exactly 3 suggestions', () => {
    const result = buildSuggestionPrompt({
      originalPrompt: 'test',
      fileList: [],
    })
    expect(result).toContain('3')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildRefinePrompt — Story 5.4: Incremental JSON change format (AC #1, #2)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildRefinePrompt — Story 5.4: incremental format (AC #1, #2)', () => {
  const files = [
    { path: 'src/App.tsx', content: 'APP_CONTENT', language: 'tsx' },
    { path: 'src/index.css', content: 'CSS_CONTENT', language: 'css' },
  ]

  it('output includes "Return ONLY the files you are modifying" (AC #2)', () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test app',
      refinement: 'add a button',
      currentFiles: files,
    })
    expect(result).toContain('Return ONLY the files you are modifying')
  })

  it('output includes "Do not return unchanged files" instruction', () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test app',
      refinement: 'add a button',
      currentFiles: files,
    })
    expect(result).toContain('Do not return unchanged files')
  })

  it('output includes "changes" key in the format example (AC #1)', () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test app',
      refinement: 'add a button',
      currentFiles: files,
    })
    expect(result).toContain('"changes"')
  })

  it('output includes fallback instruction: use "files" key if returning all files (AC #5)', () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test app',
      refinement: 'add a button',
      currentFiles: files,
    })
    expect(result).toContain('"files"')
    expect(result).toContain('files')
  })

  it('instructs to return complete file content (not a diff)', () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test app',
      refinement: 'add a button',
      currentFiles: files,
    })
    expect(result).toContain('COMPLETE')
  })

  it('instructs not to wrap in markdown code fences', () => {
    const result = buildRefinePrompt({
      originalPrompt: 'test app',
      refinement: 'add a button',
      currentFiles: files,
    })
    expect(result).toContain('raw JSON')
  })
})
