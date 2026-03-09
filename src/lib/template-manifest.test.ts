/**
 * src/lib/template-manifest.test.ts
 *
 * Unit tests for Story 3.2: ALLOWED_OUTPUT_FILES, FORBIDDEN_OUTPUT_FILES, ALLOWED_IMPORTS
 */

import { describe, it, expect } from 'vitest'
import {
  ALLOWED_OUTPUT_FILES,
  FORBIDDEN_OUTPUT_FILES,
  ALLOWED_IMPORTS,
  TEMPLATE_MANIFEST,
} from './template-manifest'

// ─────────────────────────────────────────────────────────────────────────────
// TEMPLATE_MANIFEST (Story 3.1 regression)
// ─────────────────────────────────────────────────────────────────────────────

describe('TEMPLATE_MANIFEST', () => {
  it('is a non-empty string', () => {
    expect(typeof TEMPLATE_MANIFEST).toBe('string')
    expect(TEMPLATE_MANIFEST.length).toBeGreaterThan(0)
  })

  it('mentions the Spark template stack', () => {
    expect(TEMPLATE_MANIFEST).toContain('React')
    expect(TEMPLATE_MANIFEST).toContain('TypeScript')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ALLOWED_OUTPUT_FILES (AC #1, #4)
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
// FORBIDDEN_OUTPUT_FILES (AC #2, #4)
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
// ALLOWED_IMPORTS (AC #3, #4)
// ─────────────────────────────────────────────────────────────────────────────

describe('ALLOWED_IMPORTS', () => {
  it('is exported as a string array', () => {
    expect(Array.isArray(ALLOWED_IMPORTS)).toBe(true)
    ALLOWED_IMPORTS.forEach(entry => expect(typeof entry).toBe('string'))
  })

  it("contains 'react'", () => {
    expect(ALLOWED_IMPORTS).toContain('react')
  })

  it("contains 'sonner'", () => {
    expect(ALLOWED_IMPORTS).toContain('sonner')
  })

  it("contains '@/components/ui/'", () => {
    expect(ALLOWED_IMPORTS).toContain('@/components/ui/')
  })

  it("contains '@/lib/utils'", () => {
    expect(ALLOWED_IMPORTS).toContain('@/lib/utils')
  })

  it("contains '@/hooks/'", () => {
    expect(ALLOWED_IMPORTS).toContain('@/hooks/')
  })

  it("contains '@github/spark/hooks'", () => {
    expect(ALLOWED_IMPORTS).toContain('@github/spark/hooks')
  })

  it('has exactly 6 entries', () => {
    expect(ALLOWED_IMPORTS).toHaveLength(6)
  })
})
