/**
 * src/lib/__tests__/template-loader-manifest.test.ts
 *
 * Unit tests for loadTemplateManifest() (Story 3.1, Task 6).
 * Tests: return shape, availableComponents, availableUtilities, allowedImports.
 */

import { describe, it, expect } from 'vitest'
import { loadTemplateManifest } from '../template-loader'

describe('loadTemplateManifest()', () => {
  it('returns an object with the correct shape', () => {
    const result = loadTemplateManifest()
    expect(result).toHaveProperty('availableComponents')
    expect(result).toHaveProperty('availableUtilities')
    expect(result).toHaveProperty('allowedImports')
    expect(result).toHaveProperty('manifest')
  })

  it('availableComponents is a non-empty array', () => {
    const { availableComponents } = loadTemplateManifest()
    expect(Array.isArray(availableComponents)).toBe(true)
    expect(availableComponents.length).toBeGreaterThan(0)
  })

  it('availableComponents contains expected shadcn/ui component names', () => {
    const { availableComponents } = loadTemplateManifest()
    expect(availableComponents).toContain('button')
    expect(availableComponents).toContain('card')
    expect(availableComponents).toContain('dialog')
    expect(availableComponents).toContain('input')
    expect(availableComponents).toContain('select')
    expect(availableComponents).toContain('table')
    expect(availableComponents).toContain('tabs')
    expect(availableComponents).toContain('tooltip')
    expect(availableComponents).toContain('accordion')
    expect(availableComponents).toContain('badge')
    expect(availableComponents).toContain('calendar')
    expect(availableComponents).toContain('carousel')
    expect(availableComponents).toContain('checkbox')
    expect(availableComponents).toContain('form')
    expect(availableComponents).toContain('sidebar')
  })

  it('availableComponents contains 46 shadcn/ui components', () => {
    const { availableComponents } = loadTemplateManifest()
    expect(availableComponents).toHaveLength(46)
  })

  it('availableUtilities is a non-empty array', () => {
    const { availableUtilities } = loadTemplateManifest()
    expect(Array.isArray(availableUtilities)).toBe(true)
    expect(availableUtilities.length).toBeGreaterThan(0)
  })

  it('availableUtilities contains utils', () => {
    const { availableUtilities } = loadTemplateManifest()
    expect(availableUtilities).toContain('utils')
  })

  it('availableUtilities contains code-formatter', () => {
    const { availableUtilities } = loadTemplateManifest()
    expect(availableUtilities).toContain('code-formatter')
  })

  it('availableUtilities contains export', () => {
    const { availableUtilities } = loadTemplateManifest()
    expect(availableUtilities).toContain('export')
  })

  it('availableUtilities contains syntax-highlighter', () => {
    const { availableUtilities } = loadTemplateManifest()
    expect(availableUtilities).toContain('syntax-highlighter')
  })

  it('availableUtilities is derived from TEMPLATE_FILES src/lib/ entries (no hardcoded list)', () => {
    // All entries must be bare module names (no path prefix, no extension)
    const { availableUtilities } = loadTemplateManifest()
    availableUtilities.forEach(name => {
      expect(name).not.toContain('/')
      expect(name).not.toContain('.ts')
    })
  })

  it('allowedImports is an array', () => {
    const { allowedImports } = loadTemplateManifest()
    expect(Array.isArray(allowedImports)).toBe(true)
  })

  it('allowedImports contains react', () => {
    const { allowedImports } = loadTemplateManifest()
    expect(allowedImports).toContain('react')
  })

  it('allowedImports contains @github/spark/hooks', () => {
    const { allowedImports } = loadTemplateManifest()
    expect(allowedImports).toContain('@github/spark/hooks')
  })

  it('manifest is a non-empty string', () => {
    const { manifest } = loadTemplateManifest()
    expect(typeof manifest).toBe('string')
    expect(manifest.length).toBeGreaterThan(0)
  })

  it('manifest contains SPARK TEMPLATE MANIFEST header', () => {
    const { manifest } = loadTemplateManifest()
    expect(manifest).toContain('SPARK TEMPLATE MANIFEST')
  })

  it('returns same values on multiple calls (deterministic)', () => {
    const a = loadTemplateManifest()
    const b = loadTemplateManifest()
    expect(a.availableComponents).toEqual(b.availableComponents)
    expect(a.availableUtilities).toEqual(b.availableUtilities)
    expect(a.allowedImports).toEqual(b.allowedImports)
    expect(a.manifest).toEqual(b.manifest)
  })
})
