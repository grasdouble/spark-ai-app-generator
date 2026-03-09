import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// ---------------------------------------------------------------------------
// Story 2.1 — Verify prompt-builders.ts structure
// AC #1: all 5 functions exported; AC #2: 3 constants exported; AC #3: no React/UI imports
// ---------------------------------------------------------------------------

describe('prompt-builders.ts — structural checks (Story 2.1)', () => {
  // ─── AC #1: Verify all 5 functions are exported ───────────────────────────
  it('exports buildSystemPrompt', async () => {
    const m = await import('../prompt-builders')
    expect(typeof m.buildSystemPrompt).toBe('function')
  })

  it('exports buildGeneratePrompt', async () => {
    const m = await import('../prompt-builders')
    expect(typeof m.buildGeneratePrompt).toBe('function')
  })

  it('exports buildRefinePrompt', async () => {
    const m = await import('../prompt-builders')
    expect(typeof m.buildRefinePrompt).toBe('function')
  })

  it('exports buildSuggestionPrompt', async () => {
    const m = await import('../prompt-builders')
    expect(typeof m.buildSuggestionPrompt).toBe('function')
  })

  it('exports buildReviewPrompt', async () => {
    const m = await import('../prompt-builders')
    expect(typeof m.buildReviewPrompt).toBe('function')
  })

  // ─── AC #2: Verify shared constants are non-empty strings ─────────────────
  it('exports CODEGEN_RULES as a non-empty string', async () => {
    const m = await import('../prompt-builders')
    expect(typeof m.CODEGEN_RULES).toBe('string')
    expect(m.CODEGEN_RULES.length).toBeGreaterThan(0)
  })

  it('exports JSX_RULES as a non-empty string', async () => {
    const m = await import('../prompt-builders')
    expect(typeof m.JSX_RULES).toBe('string')
    expect(m.JSX_RULES.length).toBeGreaterThan(0)
  })

  it('exports OUTPUT_FORMAT_RULES as a non-empty string', async () => {
    const m = await import('../prompt-builders')
    expect(typeof m.OUTPUT_FORMAT_RULES).toBe('string')
    expect(m.OUTPUT_FORMAT_RULES.length).toBeGreaterThan(0)
  })

  // ─── AC #3: Verify no React or UI imports ─────────────────────────────────
  it('has zero React or UI framework imports (static source check)', () => {
    const src = readFileSync(resolve(__dirname, '../prompt-builders.ts'), 'utf-8')
    // Must not import from 'react', '@/components', 'sonner', framer-motion, etc.
    expect(src).not.toMatch(/from\s+['"]react['"]/i)
    expect(src).not.toMatch(/from\s+['"]@\/components/i)
    expect(src).not.toMatch(/from\s+['"]sonner['"]/i)
    expect(src).not.toMatch(/from\s+['"]framer-motion['"]/i)
    expect(src).not.toMatch(/from\s+['"]@github\/spark/i)
  })

  // ─── AC #2 deeper: verify constants contain expected keywords ─────────────
  it('CODEGEN_RULES contains TypeScript event handler guidance', async () => {
    const m = await import('../prompt-builders')
    expect(m.CODEGEN_RULES).toMatch(/event/i)
    expect(m.CODEGEN_RULES).toMatch(/COLON/i)
  })

  it('JSX_RULES contains JSX syntax guidance', async () => {
    const m = await import('../prompt-builders')
    expect(m.JSX_RULES).toMatch(/JSX/i)
    expect(m.JSX_RULES).toMatch(/arrow/i)
  })

  it('OUTPUT_FORMAT_RULES instructs to return JSON', async () => {
    const m = await import('../prompt-builders')
    expect(m.OUTPUT_FORMAT_RULES).toMatch(/JSON/i)
    expect(m.OUTPUT_FORMAT_RULES).toMatch(/files/i)
  })
})
