import { describe, it, expect } from 'vitest'
import { buildSystemPrompt, CODEGEN_RULES, JSX_RULES, OUTPUT_FORMAT_RULES } from '../prompt-builders'

describe('buildSystemPrompt (Story 2.2)', () => {
  it('contains role definition', () => {
    const result = buildSystemPrompt({})
    expect(result).toMatch(/expert React\/TypeScript developer/i)
  })

  it('contains template contract (stack description) without manifest', () => {
    const result = buildSystemPrompt({})
    expect(result).toMatch(/Spark template/i)
    expect(result).toMatch(/shadcn\/ui/i)
    expect(result).toMatch(/useKV/i)
  })

  it('contains allowed files list', () => {
    const result = buildSystemPrompt({})
    expect(result).toMatch(/src\/App\.tsx/i)
    expect(result).toMatch(/src\/index\.css/i)
  })

  it('contains forbidden files list', () => {
    const result = buildSystemPrompt({})
    expect(result).toMatch(/NEVER modify/i)
    expect(result).toMatch(/src\/main\.tsx/i)
  })

  it('contains CODEGEN_RULES', () => {
    const result = buildSystemPrompt({})
    expect(result).toContain(CODEGEN_RULES)
  })

  it('contains JSX_RULES', () => {
    const result = buildSystemPrompt({})
    expect(result).toContain(JSX_RULES)
  })

  it('contains OUTPUT_FORMAT_RULES when outputFormat is json (default)', () => {
    const result = buildSystemPrompt({})
    expect(result).toContain(OUTPUT_FORMAT_RULES)
  })

  it('does NOT contain OUTPUT_FORMAT_RULES when outputFormat is streaming', () => {
    const result = buildSystemPrompt({ outputFormat: 'streaming' })
    expect(result).not.toContain(OUTPUT_FORMAT_RULES)
  })

  it('does NOT contain task-specific language', () => {
    const result = buildSystemPrompt({})
    expect(result).not.toMatch(/user request/i)
    expect(result).not.toMatch(/USER REQUEST/i)
    expect(result).not.toMatch(/generate.*app/i)
    expect(result).not.toMatch(/YOUR TASK/i)
  })

  it('uses templateManifest when provided', () => {
    const manifest = {
      manifest: 'TEST_MANIFEST_CONTENT',
      availableComponents: ['Button', 'Card'],
      availableUtilities: ['cn'],
      allowedImports: ['react', 'sonner']
    }
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).toContain('TEST_MANIFEST_CONTENT')
    expect(result).toContain('Button, Card')
    expect(result).not.toMatch(/TEMPLATE OVERVIEW/i)
  })

  it('does NOT contain hardcoded stack description when manifest provided', () => {
    const manifest = {
      manifest: 'MY_MANIFEST',
      availableComponents: [],
      availableUtilities: [],
      allowedImports: []
    }
    const result = buildSystemPrompt({ templateManifest: manifest })
    expect(result).not.toMatch(/TEMPLATE OVERVIEW/i)
    expect(result).not.toMatch(/shadcn\/ui v4/i)
  })
})
