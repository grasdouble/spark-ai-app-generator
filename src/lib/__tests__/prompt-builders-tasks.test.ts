import { describe, it, expect } from 'vitest'
import {
  buildGeneratePrompt,
  buildRefinePrompt,
  buildSuggestionPrompt,
  buildReviewPrompt,
  CODEGEN_RULES,
} from '../prompt-builders'

describe('buildGeneratePrompt (Story 2.3 AC#1)', () => {
  it('contains the user request', () => {
    const result = buildGeneratePrompt({ userRequest: 'Build a todo app' })
    expect(result).toContain('Build a todo app')
  })

  it('contains JSON output format instruction with "files" key', () => {
    const result = buildGeneratePrompt({ userRequest: 'test' })
    expect(result).toMatch(/"files"/)
  })

  it('includes coreFilesContext when provided', () => {
    const result = buildGeneratePrompt({ userRequest: 'test', coreFilesContext: 'FILE_CONTENT_HERE' })
    expect(result).toContain('FILE_CONTENT_HERE')
  })

  it('omits CURRENT APP FILES section when coreFilesContext is absent', () => {
    const result = buildGeneratePrompt({ userRequest: 'test' })
    expect(result).not.toContain('CURRENT APP FILES')
  })

  it('does NOT contain CODEGEN_RULES verbatim (those are in system prompt)', () => {
    const result = buildGeneratePrompt({ userRequest: 'test' })
    expect(result).not.toContain(CODEGEN_RULES)
  })
})

describe('buildRefinePrompt (Story 2.3 AC#2)', () => {
  const files = [
    { path: 'src/App.tsx', content: 'APP_CONTENT', language: 'typescript' },
    { path: 'src/index.css', content: 'CSS_CONTENT', language: 'css' },
    { path: 'src/components/ui/button.tsx', content: 'UI_BTN', language: 'typescript' },
  ]

  it('contains the refinement text', () => {
    const result = buildRefinePrompt({ originalPrompt: 'original', refinement: 'add dark mode', currentFiles: files })
    expect(result).toContain('add dark mode')
  })

  it('contains "changes" key instruction', () => {
    const result = buildRefinePrompt({ originalPrompt: 'original', refinement: 'test', currentFiles: files })
    expect(result).toMatch(/"changes"/)
  })

  it('includes relevant file paths (App.tsx, index.css)', () => {
    const result = buildRefinePrompt({ originalPrompt: 'original', refinement: 'test', currentFiles: files })
    expect(result).toContain('src/App.tsx')
    expect(result).toContain('src/index.css')
  })

  it('excludes src/components/ui/ files', () => {
    const result = buildRefinePrompt({ originalPrompt: 'original', refinement: 'test', currentFiles: files })
    expect(result).not.toContain('UI_BTN')
  })

  it('contains original prompt for context', () => {
    const result = buildRefinePrompt({ originalPrompt: 'my original prompt', refinement: 'test', currentFiles: [] })
    expect(result).toContain('my original prompt')
  })
})

describe('buildSuggestionPrompt (Story 2.3 AC#3)', () => {
  it('mentions exactly 3 suggestions', () => {
    const result = buildSuggestionPrompt({ originalPrompt: 'todo app', fileList: ['src/App.tsx'] })
    expect(result).toMatch(/3/)
  })

  it('contains "suggestions" key instruction', () => {
    const result = buildSuggestionPrompt({ originalPrompt: 'todo app', fileList: ['src/App.tsx'] })
    expect(result).toMatch(/"suggestions"/)
  })

  it('contains the file list (paths only)', () => {
    const result = buildSuggestionPrompt({ originalPrompt: 'test', fileList: ['src/App.tsx', 'src/index.css'] })
    expect(result).toContain('src/App.tsx')
    expect(result).toContain('src/index.css')
  })

  it('does NOT include file contents', () => {
    const result = buildSuggestionPrompt({ originalPrompt: 'test', fileList: ['src/App.tsx'] })
    // the result should only have paths, not actual code content
    expect(result).not.toMatch(/import React/)
    expect(result).not.toMatch(/export default/)
  })
})

describe('buildReviewPrompt (Story 2.3 AC#4)', () => {
  it('contains the code to review', () => {
    const result = buildReviewPrompt({ code: 'const x = 1', filePath: 'src/App.tsx' })
    expect(result).toContain('const x = 1')
  })

  it('contains the file path', () => {
    const result = buildReviewPrompt({ code: 'code', filePath: 'src/components/Foo.tsx' })
    expect(result).toContain('src/components/Foo.tsx')
  })

  it('contains "hasErrors" format instruction', () => {
    const result = buildReviewPrompt({ code: 'code', filePath: 'src/App.tsx' })
    expect(result).toMatch(/"hasErrors"/)
  })

  it('contains "fixedCode" format instruction', () => {
    const result = buildReviewPrompt({ code: 'code', filePath: 'src/App.tsx' })
    expect(result).toMatch(/"fixedCode"/)
  })
})
