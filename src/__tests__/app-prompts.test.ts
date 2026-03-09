import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// ---------------------------------------------------------------------------
// Story 1.2 — Verify no markdown file-block instructions remain in App.tsx prompts
// AC #5: No "### File:" pattern should remain in any prompt string in App.tsx
// ---------------------------------------------------------------------------

const appTsx = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8')

// ---------------------------------------------------------------------------
// Story 2.4 — Inline prompts moved to prompt-builders.ts
// AC #1/#2: JSON output format patterns now live in prompt-builders.ts
// ---------------------------------------------------------------------------
const promptBuilders = readFileSync(resolve(__dirname, '../lib/prompt-builders.ts'), 'utf-8')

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

  it('prompt-builders.ts should instruct the LLM to return { "files": [...] } (Story 2.4)', () => {
    // AC #1 — pattern now lives in prompt-builders.ts (OUTPUT_FORMAT_RULES / buildGeneratePrompt)
    expect(promptBuilders).toMatch(/"files":\s*\[/)
  })

  it('prompt-builders.ts should instruct LLM to return { "changes": [...] } (Story 2.4)', () => {
    // AC #2 — buildRefinePrompt uses "changes": [ in prompt-builders.ts
    const matches = promptBuilders.match(/"changes":\s*\[/g)
    expect(matches).not.toBeNull()
    expect(matches!.length).toBeGreaterThanOrEqual(1)
  })

  it('App.tsx should NOT contain inline LLM prompt template literals (Story 2.4)', () => {
    // Verify no large inline prompts remain — App.tsx must use builder calls only
    expect(appTsx).not.toMatch(/generationPromptText\s*=\s*`/)
    expect(appTsx).not.toMatch(/refinePromptText\s*=\s*`/)
    expect(appTsx).not.toMatch(/promptText\s*=\s*`/)
    expect(appTsx).not.toMatch(/reviewPrompt\s*=\s*`/)
  })

  it('should NOT contain the old markdown code fence output format example', () => {
    // AC #5
    expect(appTsx).not.toMatch(/```typescript\s*\n<full file content here>/i)
    expect(appTsx).not.toMatch(/```css\s*\n<full CSS content here>/i)
    expect(appTsx).not.toMatch(/Output each (?:modified )?file as a markdown section/i)
  })

  it('generateSuggestions prompt should still request JSON suggestions (no regression)', () => {
    // AC #3 — verify suggestion prompt still exists (now via buildSuggestionPrompt in prompt-builders.ts)
    expect(promptBuilders).toMatch(/suggestions/)
  })
})
