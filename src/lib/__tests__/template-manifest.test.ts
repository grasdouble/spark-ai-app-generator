/**
 * src/lib/__tests__/template-manifest.test.ts
 *
 * Unit tests for template-manifest.ts (Stories 3.1 & 3.2).
 * Consolidated from:
 *   - Story 3.1: TEMPLATE_MANIFEST string, ALLOWED_IMPORTS constant
 *   - Story 3.2: ALLOWED_OUTPUT_FILES, FORBIDDEN_OUTPUT_FILES, ALLOWED_IMPORTS
 */

import { describe, it, expect } from 'vitest'
import {
  TEMPLATE_MANIFEST,
  ALLOWED_IMPORTS,
  ALLOWED_OUTPUT_FILES,
  FORBIDDEN_OUTPUT_FILES,
} from '../template-manifest'

// ─────────────────────────────────────────────────────────────────────────────
// TEMPLATE_MANIFEST (Story 3.1)
// ─────────────────────────────────────────────────────────────────────────────

describe('TEMPLATE_MANIFEST', () => {
  it('is a non-empty string', () => {
    expect(typeof TEMPLATE_MANIFEST).toBe('string')
    expect(TEMPLATE_MANIFEST.length).toBeGreaterThan(0)
  })

  it('contains stack information', () => {
    expect(TEMPLATE_MANIFEST).toMatch(/React/i)
    expect(TEMPLATE_MANIFEST).toMatch(/TypeScript/i)
    expect(TEMPLATE_MANIFEST).toMatch(/Vite/i)
    expect(TEMPLATE_MANIFEST).toMatch(/Tailwind/i)
    expect(TEMPLATE_MANIFEST).toMatch(/shadcn\/ui/i)
  })

  it('mentions App.tsx entry point', () => {
    expect(TEMPLATE_MANIFEST).toMatch(/App\.tsx/i)
  })

  it('mentions index.css', () => {
    expect(TEMPLATE_MANIFEST).toMatch(/index\.css/i)
  })

  it('mentions components/ui folder', () => {
    expect(TEMPLATE_MANIFEST).toMatch(/components\/ui/i)
  })

  it('mentions useKV as persistence method', () => {
    expect(TEMPLATE_MANIFEST).toMatch(/useKV/i)
  })

  it('contains SPARK TEMPLATE MANIFEST header', () => {
    expect(TEMPLATE_MANIFEST).toContain('SPARK TEMPLATE MANIFEST')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ALLOWED_OUTPUT_FILES (Story 3.2, AC #1, #4)
// ─────────────────────────────────────────────────────────────────────────────

describe('ALLOWED_OUTPUT_FILES', () => {
  it('is exported as a string array', () => {
    expect(Array.isArray(ALLOWED_OUTPUT_FILES)).toBe(true)
    ALLOWED_OUTPUT_FILES.forEach(entry => expect(typeof entry).toBe('string'))
  })

  it("contains 'src/App.tsx'", () => {
    expect(ALLOWED_OUTPUT_FILES).toContain('src/App.tsx')
  })

  it("contains 'src/index.css'", () => {
    expect(ALLOWED_OUTPUT_FILES).toContain('src/index.css')
  })

  it("contains the 'src/components/' prefix for custom components", () => {
    expect(ALLOWED_OUTPUT_FILES).toContain('src/components/')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// FORBIDDEN_OUTPUT_FILES (Story 3.2, AC #2, #4)
// ─────────────────────────────────────────────────────────────────────────────

describe('FORBIDDEN_OUTPUT_FILES', () => {
  it('is exported as a string array', () => {
    expect(Array.isArray(FORBIDDEN_OUTPUT_FILES)).toBe(true)
    FORBIDDEN_OUTPUT_FILES.forEach(entry => expect(typeof entry).toBe('string'))
  })

  it("contains 'src/main.tsx'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('src/main.tsx')
  })

  it("contains 'src/main.css'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('src/main.css')
  })

  it("contains 'vite.config.ts'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('vite.config.ts')
  })

  it("contains 'tsconfig.json'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('tsconfig.json')
  })

  it("contains 'package.json'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('package.json')
  })

  it("contains 'index.html'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('index.html')
  })

  it("contains 'src/ErrorFallback.tsx'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('src/ErrorFallback.tsx')
  })

  it("contains 'tailwind.config.js'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('tailwind.config.js')
  })

  it("contains 'components.json'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('components.json')
  })

  it("contains 'theme.json'", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('theme.json')
  })

  it("contains the 'src/components/ui/' prefix for UI components", () => {
    expect(FORBIDDEN_OUTPUT_FILES).toContain('src/components/ui/')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ALLOWED_IMPORTS (Stories 3.1 & 3.2, AC #3, #4)
// ─────────────────────────────────────────────────────────────────────────────

describe('ALLOWED_IMPORTS', () => {
  it('is an array', () => {
    expect(Array.isArray(ALLOWED_IMPORTS)).toBe(true)
  })

  it('is non-empty', () => {
    expect(ALLOWED_IMPORTS.length).toBeGreaterThan(0)
  })

  it('contains react', () => {
    expect(ALLOWED_IMPORTS).toContain('react')
  })

  it('contains sonner', () => {
    expect(ALLOWED_IMPORTS).toContain('sonner')
  })

  it('contains @/components/ui/ prefix', () => {
    expect(ALLOWED_IMPORTS).toContain('@/components/ui/')
  })

  it('contains @/lib/ prefix (covers utils, code-formatter, export, syntax-highlighter)', () => {
    // LOW-2 fix: @/lib/utils was too narrow — changed to @/lib/ prefix to allow
    // sub-path imports like @/lib/utils/cn without false-positive forbidden-import errors
    expect(ALLOWED_IMPORTS).toContain('@/lib/')
  })

  it('contains @/hooks/ prefix', () => {
    expect(ALLOWED_IMPORTS).toContain('@/hooks/')
  })

  it('contains @github/spark/hooks', () => {
    expect(ALLOWED_IMPORTS).toContain('@github/spark/hooks')
  })

  it('has exactly 6 entries', () => {
    expect(ALLOWED_IMPORTS).toHaveLength(6)
  })
})
