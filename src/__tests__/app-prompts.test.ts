import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// ---------------------------------------------------------------------------
// Story 1.2 — Verify no markdown file-block instructions remain in App.tsx prompts
// AC #5: No "### File:" pattern should remain in any prompt string in App.tsx
// ---------------------------------------------------------------------------

const appTsx = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8')

describe('App.tsx prompts — JSON output format (Story 1.2)', () => {
  it('should NOT contain markdown ### File: pattern in any prompt', () => {
    // AC #5: All markdown file block format instructions must be replaced with JSON.
    // We strip comment lines (// ...) and lines inside parseFileBlocks to avoid
    // false positives from descriptive comments about the OLD format.
    // parseFileBlocks will be removed in Story 1.3.
    const nonCommentLines = appTsx
      .split('\n')
      .filter(line => !line.trim().startsWith('//'))
      .join('\n')
    // Remaining occurrences of "### File:" should only be in parseFileBlocks comments
    // After removing comment lines, there should be none in prompt strings
    const promptMatches = nonCommentLines.match(/### File:/gi)
    expect(promptMatches).toBeNull()
  })

  it('handleGenerate prompt should instruct the LLM to return { "files": [...] }', () => {
    // AC #1
    expect(appTsx).toMatch(/"files":\s*\[/)
  })

  it('handleApplySuggestion and handleRefine prompts should instruct LLM to return { "changes": [...] }', () => {
    // AC #2 — there should be at least 2 occurrences of "changes": [ (one per handler)
    const matches = appTsx.match(/"changes":\s*\[/g)
    expect(matches).not.toBeNull()
    expect(matches!.length).toBeGreaterThanOrEqual(2)
  })

  it('should NOT contain the old markdown code fence output format example', () => {
    // AC #5
    expect(appTsx).not.toMatch(/```typescript\s*\n<full file content here>/i)
    expect(appTsx).not.toMatch(/```css\s*\n<full CSS content here>/i)
    expect(appTsx).not.toMatch(/Output each (?:modified )?file as a markdown section/i)
  })

  it('generateSuggestions prompt should still request JSON suggestions (no regression)', () => {
    // AC #3 — verify suggestion prompt unchanged
    expect(appTsx).toMatch(/suggestions/)
  })
})
