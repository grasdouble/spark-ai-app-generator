/**
 * src/lib/__tests__/template-manifest.test.ts
 *
 * Unit tests for template-manifest.ts (Story 3.1).
 * Tests: TEMPLATE_MANIFEST string, ALLOWED_IMPORTS constant.
 */

import { describe, it, expect } from 'vitest'
import { TEMPLATE_MANIFEST, ALLOWED_IMPORTS } from '../template-manifest'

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

  it('contains @/lib/utils', () => {
    expect(ALLOWED_IMPORTS).toContain('@/lib/utils')
  })

  it('contains @/hooks/ prefix', () => {
    expect(ALLOWED_IMPORTS).toContain('@/hooks/')
  })

  it('contains @github/spark/hooks', () => {
    expect(ALLOWED_IMPORTS).toContain('@github/spark/hooks')
  })
})
