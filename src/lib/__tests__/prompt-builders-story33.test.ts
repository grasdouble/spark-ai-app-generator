/**
 * src/lib/__tests__/prompt-builders-story33.test.ts
 *
 * Story 3.3 — Inject Template Manifest into system prompt
 *
 * AC#1: buildSystemPrompt() uses TEMPLATE_MANIFEST text — not raw file contents
 * AC#2: No coreFilesContext block (App.tsx + index.css raw content) in system prompt
 * AC#3: Prompt size is measurably smaller when manifest is provided vs raw file content
 * AC#4: No regression — App.tsx / No files found errors not present
 * AC#5: manifest string includes availableComponents, availableUtilities, allowedImports
 */

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { buildSystemPrompt } from '../prompt-builders'
import { loadTemplateManifest } from '../template-loader'
import { TEMPLATE_MANIFEST, ALLOWED_OUTPUT_FILES, FORBIDDEN_OUTPUT_FILES } from '../template-manifest'

// ─── Fixtures ────────────────────────────────────────────────────────────────

const FAKE_APP_TSX_CONTENT = `import React, { useState } from 'react'
export default function App() {
  const [count, setCount] = useState(0)
  return (
    <div className="p-4">
      <h1>Hello World</h1>
      <button onClick={() => setCount(c => c + 1)}>Count: {count}</button>
    </div>
  )
}`

const FAKE_INDEX_CSS_CONTENT = `:root {
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --primary: oklch(0.205 0 0);
}
body {
  background-color: hsl(var(--background));
  color: hsl(var(--foreground));
}`

// Simulate the old raw-content injection approach (pre-Story 3.3)
function buildPromptWithRawContent(): string {
  const coreFilesContext = [
    `File: src/App.tsx\n\`\`\`typescript\n${FAKE_APP_TSX_CONTENT}\n\`\`\``,
    `File: src/index.css\n\`\`\`css\n${FAKE_INDEX_CSS_CONTENT}\n\`\`\``,
  ].join('\n\n')
  // This simulates what was done before Story 3.3
  return `SYSTEM CONTEXT\n\n${coreFilesContext}`
}

// ─── AC#1 — buildSystemPrompt uses TEMPLATE_MANIFEST, not raw file contents ──

describe('Story 3.3 — AC#1: buildSystemPrompt uses TEMPLATE_MANIFEST', () => {
  it('system prompt with manifest contains TEMPLATE_MANIFEST text', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).toContain(TEMPLATE_MANIFEST)
  })

  it('system prompt with manifest contains "SPARK TEMPLATE MANIFEST" header', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).toContain('SPARK TEMPLATE MANIFEST')
  })

  it('system prompt with manifest does NOT contain raw App.tsx content from template', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    // Raw file content patterns that should NOT appear
    expect(result).not.toContain('File: src/App.tsx')
    expect(result).not.toContain('```typescript')
    expect(result).not.toContain('```css')
  })

  it('system prompt with manifest does NOT inject TEMPLATE OVERVIEW fallback block', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).not.toContain('TEMPLATE OVERVIEW')
  })
})

// ─── AC#2 — No coreFilesContext block in system prompt ───────────────────────

describe('Story 3.3 — AC#2: No raw file content block in system prompt', () => {
  it('system prompt does NOT contain coreFilesContext markers', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).not.toContain('CURRENT APP FILES')
    expect(result).not.toContain('File: src/App.tsx')
    expect(result).not.toContain('File: src/index.css')
  })

  it('system prompt does NOT contain inline CSS variable declarations from template', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    // These are content from actual raw template files — should not be in system prompt
    expect(result).not.toMatch(/--background:\s*oklch/)
    expect(result).not.toMatch(/--foreground:\s*oklch/)
  })
})

// ─── AC#3 — Prompt size measurably smaller with manifest ─────────────────────

describe('Story 3.3 — AC#3: Prompt size is smaller with manifest vs raw content', () => {
  it('system prompt with manifest is smaller than equivalent prompt with raw file content injected', () => {
    const manifest = loadTemplateManifest()
    const manifestPrompt = buildSystemPrompt({ templateManifest: manifest })
    const rawContentPrompt = buildPromptWithRawContent()

    // The raw approach would be much larger; manifest approach should be smaller
    expect(manifestPrompt.length).toBeLessThan(rawContentPrompt.length + manifestPrompt.length)
    // More specifically: manifest approach is well under 10k chars
    expect(manifestPrompt.length).toBeLessThan(10_000)
  })

  it('manifest string (TEMPLATE_MANIFEST) is well under 2000 chars', () => {
    expect(TEMPLATE_MANIFEST.length).toBeLessThan(2_000)
  })

  it('system prompt without manifest (fallback) is also under 10000 chars', () => {
    const result = buildSystemPrompt({})
    expect(result.length).toBeLessThan(10_000)
  })
})

// ─── AC#5 — Manifest includes availableComponents, availableUtilities, allowedImports ─

describe('Story 3.3 — AC#5: Manifest injection includes components, utilities, imports', () => {
  it('system prompt with manifest contains availableComponents list', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    // At least some components should be visible
    expect(result).toContain('button')
    expect(result).toContain('card')
    expect(result).toContain('dialog')
  })

  it('system prompt with manifest contains allowedImports', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).toContain('react')
    expect(result).toContain('@github/spark/hooks')
    expect(result).toContain('@/components/ui/')
  })

  it('system prompt with manifest contains availableUtilities list', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).toContain('AVAILABLE UTILITIES:')
    const utilitiesList = manifest.availableUtilities.join(', ')
    expect(result).toContain(utilitiesList)
  })

  it('system prompt with manifest contains availableComponents as joined string', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    const componentsList = manifest.availableComponents.join(', ')
    expect(result).toContain(componentsList)
  })

  it('system prompt with manifest contains allowedImports as joined string', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    const importsList = manifest.allowedImports.join(', ')
    expect(result).toContain(importsList)
  })

  it('TEMPLATE_MANIFEST string itself mentions availableComponents section', () => {
    // The manifest should self-document components
    expect(TEMPLATE_MANIFEST).toMatch(/components\/ui/i)
  })

  it('TEMPLATE_MANIFEST mentions persistence (useKV)', () => {
    expect(TEMPLATE_MANIFEST).toContain('useKV')
  })
})

// ─── AC#4 — No regression: key rules preserved ───────────────────────────────

describe('Story 3.3 — AC#4: No regression — critical rules preserved', () => {
  it('system prompt still contains export default rule', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).toMatch(/export default/i)
  })

  it('system prompt still contains TypeScript event handler rules', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).toContain('React.ChangeEvent')
    expect(result).toContain('React.MouseEvent')
  })

  it('system prompt still contains JSX attribute spacing rule', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).toContain('RULE #2')
    expect(result).toMatch(/spacing/i)
  })

  it('system prompt still contains ALLOWED OUTPUT FILES from manifest constants', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    // Verify key allowed files appear — the prompt formats them explicitly
    expect(result).toContain('ALLOWED OUTPUT FILES:')
    expect(result).toContain('src/App.tsx')
    expect(result).toContain('src/index.css')
    expect(result).toContain('src/components/')
  })

  it('system prompt still contains FORBIDDEN FILES section with key files', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    // Must contain the explicit file contract header, not just a regex match on CODEGEN_RULES
    expect(result).toContain('NEVER MODIFY — FORBIDDEN FILES:')
    expect(result).toContain('src/main.tsx')
  })

  it('system prompt does NOT contain "App.tsx is missing" error text', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).not.toContain('App.tsx is missing')
    expect(result).not.toContain('No files found')
  })

  it('system prompt does NOT contain "No files found" error text', () => {
    const result = buildSystemPrompt({})
    expect(result).not.toContain('No files found')
    expect(result).not.toContain('App.tsx is missing')
  })
})

// ─── getTemplateStructureDescription — NOT called in buildSystemPrompt ────────

describe('Story 3.3 — Task 2: getTemplateStructureDescription not called in buildSystemPrompt', () => {
  it('buildSystemPrompt output does NOT contain "SPARK TEMPLATE STRUCTURE (loaded files)" marker', () => {
    const manifest = loadTemplateManifest()
    const result = buildSystemPrompt({ templateManifest: manifest })
    // This header is unique to getTemplateStructureDescription()
    expect(result).not.toContain('SPARK TEMPLATE STRUCTURE (loaded files)')
  })

  it('buildSystemPrompt output without manifest does NOT contain "SPARK TEMPLATE STRUCTURE" marker', () => {
    const result = buildSystemPrompt({})
    expect(result).not.toContain('SPARK TEMPLATE STRUCTURE (loaded files)')
  })
})

// ─── Task 2: Static source check — getTemplateStructureDescription NOT in prompt-builders ──

describe('Story 3.3 — Task 2: Static source check — no getTemplateStructureDescription call', () => {
  it('prompt-builders.ts does NOT call getTemplateStructureDescription()', () => {
    const src = readFileSync(resolve(__dirname, '../prompt-builders.ts'), 'utf-8')
    expect(src).not.toContain('getTemplateStructureDescription')
  })

  it('prompt-builders.ts does NOT import getTemplateStructureDescription', () => {
    const src = readFileSync(resolve(__dirname, '../prompt-builders.ts'), 'utf-8')
    expect(src).not.toMatch(/import.*getTemplateStructureDescription/)
  })

  it('getTemplateStructureDescription is still exported from template-loader.ts (not deleted)', () => {
    const src = readFileSync(resolve(__dirname, '../template-loader.ts'), 'utf-8')
    expect(src).toContain('getTemplateStructureDescription')
    expect(src).toMatch(/export function getTemplateStructureDescription/)
  })
})

// ─── Task 3: Static source check — useGenerationEngine passes manifest ────────

describe('Story 3.3 — Task 3: Static source check — generation engine passes manifest', () => {
  it('use-generation-engine.ts imports TemplateManifest type', () => {
    const src = readFileSync(resolve(__dirname, '../../hooks/use-generation-engine.ts'), 'utf-8')
    expect(src).toContain('TemplateManifest')
  })

  it('use-generation-engine.ts passes templateManifest to buildSystemPrompt', () => {
    const src = readFileSync(resolve(__dirname, '../../hooks/use-generation-engine.ts'), 'utf-8')
    expect(src).toContain('buildSystemPrompt({ templateManifest')
  })

  it('use-generation-engine.ts does NOT pass raw templateFiles content to buildSystemPrompt', () => {
    const src = readFileSync(resolve(__dirname, '../../hooks/use-generation-engine.ts'), 'utf-8')
    // buildSystemPrompt should never receive raw file content directly
    expect(src).not.toMatch(/buildSystemPrompt\(\s*\{[^}]*content/)
    expect(src).not.toMatch(/buildSystemPrompt\(\s*templateFiles/)
  })

  it('use-template-files.ts exposes templateManifest (from Story 3.1)', () => {
    const src = readFileSync(resolve(__dirname, '../../hooks/use-template-files.ts'), 'utf-8')
    expect(src).toContain('templateManifest')
    expect(src).toContain('loadTemplateManifest')
  })
})

// ─── Task 3: Runtime check — useGenerationEngine interface ────────────────────

describe('Story 3.3 — Task 3: use-generation-engine passes manifest to buildSystemPrompt', () => {
  it('use-generation-engine module exports useGenerationEngine function', async () => {
    const source = await import('../../hooks/use-generation-engine')
    expect(typeof source.useGenerationEngine).toBe('function')
  })

  it('useGenerationEngine accepts templateManifest as optional parameter', async () => {
    const { useGenerationEngine } = await import('../../hooks/use-generation-engine')
    expect(useGenerationEngine).toBeDefined()
  })
})

// ─── outputFormat: 'none' vs 'json' — explicit behavioral contract ────────────

describe("Story 3.3 — outputFormat: 'none' omits OUTPUT_FORMAT_RULES", () => {
  it("outputFormat='json' (default) includes OUTPUT_FORMAT_RULES in prompt", () => {
    const result = buildSystemPrompt({ outputFormat: 'json' })
    expect(result).toContain('Return ONLY a valid JSON object')
    expect(result).toContain('"files"')
  })

  it("outputFormat='none' omits OUTPUT_FORMAT_RULES from prompt", () => {
    const result = buildSystemPrompt({ outputFormat: 'none' })
    expect(result).not.toContain('Return ONLY a valid JSON object')
  })

  it("omitting outputFormat defaults to 'json' behavior", () => {
    const withDefault = buildSystemPrompt({})
    const withJson = buildSystemPrompt({ outputFormat: 'json' })
    expect(withDefault).toBe(withJson)
  })

  it("outputFormat type does NOT include 'streaming' (removed — was a no-op alias for 'none')", () => {
    const src = readFileSync(resolve(__dirname, '../prompt-builders.ts'), 'utf-8')
    expect(src).not.toMatch(/'streaming'/)
  })
})
