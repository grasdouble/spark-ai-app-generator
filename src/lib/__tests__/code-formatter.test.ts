/**
 * src/lib/__tests__/code-formatter.test.ts
 *
 * Tests for the code-formatter module — specifically the fixMismatchedClosingTags
 * function (via the public formatCode API) and performance characteristics.
 */

import { describe, it, expect } from 'vitest'
import { formatAndFixCode, FormattingResult } from '../code-formatter'

// Helper: run formatAndFixCode for tsx (which invokes fixMismatchedClosingTags)
function fmt(code: string): FormattingResult {
  return formatAndFixCode(code, 'tsx')
}

// ---------------------------------------------------------------------------
// fixMismatchedClosingTags — via formatAndFixCode
// ---------------------------------------------------------------------------

describe('fixMismatchedClosingTags', () => {
  it('fixes <div>content</span> → <div>content</div>', () => {
    const input = '<div>content</span>'
    const result = fmt(input)
    expect(result.code).toContain('<div>content</div>')
    expect(result.code).not.toContain('</span>')
    expect(result.fixed).toBe(true)
    expect(result.issues.some(i => i.includes('<div>') && i.includes('</span>'))).toBe(true)
  })

  it('fixes <p>text</div> → <p>text</p>', () => {
    const input = '<p>text</div>'
    const result = fmt(input)
    expect(result.code).toContain('<p>text</p>')
    expect(result.code).not.toContain('</div>')
    expect(result.fixed).toBe(true)
  })

  it('leaves correct tags untouched: <div>content</div>', () => {
    const input = '<div>content</div>'
    const result = fmt(input)
    expect(result.code).toContain('<div>content</div>')
  })

  it('fixes mismatched tag with attributes: <span class="x">hi</div>', () => {
    const input = '<span class="x">hi</div>'
    const result = fmt(input)
    expect(result.code).toContain('<span class="x">hi</span>')
    expect(result.fixed).toBe(true)
  })

  it('fixes multiple mismatches in one string', () => {
    const input = '<div>alpha</span> <p>beta</section>'
    const result = fmt(input)
    expect(result.code).toContain('<div>alpha</div>')
    expect(result.code).toContain('<p>beta</p>')
    expect(result.fixed).toBe(true)
  })

  it('does not alter content when close tag is already correct inside nested structure', () => {
    // <div> contains </div> in content — should not be rewritten
    const input = '<div><span>inner</span></div>'
    const result = fmt(input)
    expect(result.code).toContain('</div>')
  })

  // Performance: O(n) single-pass should handle a large repetitive string fast
  it('completes in under 50 ms for a string with many tag occurrences', () => {
    // Build a string with 50 mismatched pairs to stress-test the fix
    const chunk = '<div>content</span>'
    const bigInput = chunk.repeat(50)
    const start = performance.now()
    fmt(bigInput)
    const elapsed = performance.now() - start
    expect(elapsed).toBeLessThan(50)
  })
})

// ---------------------------------------------------------------------------
// formatAndFixCode — fixEventHandlerTypes
// ---------------------------------------------------------------------------

describe('formatAndFixCode — fixEventHandlerTypes', () => {
  it('fixes incorrect event handler generic syntax (e<HTMLInputElement>)', () => {
    const input = 'const handler = (e<HTMLInputElement>) => {}'
    const result = fmt(input)
    expect(result.fixed).toBe(true)
    expect(result.code).toContain('React.ChangeEvent<HTMLInputElement>')
  })

  it('leaves valid event handler signatures unchanged', () => {
    const input = 'const handler = (e: React.ChangeEvent<HTMLInputElement>) => {}'
    const result = fmt(input)
    // Should not double-wrap or corrupt already-correct signature
    expect(result.code).toContain('React.ChangeEvent<HTMLInputElement>')
    // Ensure it doesn't create malformed output
    expect(result.code).not.toContain('<HTMLInputElement>>')
  })
})

// ---------------------------------------------------------------------------
// formatAndFixCode — non-JS/TS languages (no fixes applied)
// ---------------------------------------------------------------------------

describe('formatAndFixCode — non-JS/TS pass-through', () => {
  it('returns code unchanged for language "python"', () => {
    const input = 'def foo():\n    pass\n'
    const result = formatAndFixCode(input, 'python')
    expect(result.code).toBe(input)
    expect(result.fixed).toBe(false)
    expect(result.issues).toHaveLength(0)
  })

  it('returns code unchanged for language "css"', () => {
    const input = 'body { margin: 0; }'
    const result = formatAndFixCode(input, 'css')
    expect(result.code).toBe(input)
    expect(result.fixed).toBe(false)
  })
})
