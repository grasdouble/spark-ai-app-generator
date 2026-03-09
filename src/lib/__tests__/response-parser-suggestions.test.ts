import { describe, it, expect } from 'vitest'
import { parseSuggestions } from '../response-parser'

describe('parseSuggestions (Story 2.7)', () => {
  const validRaw = JSON.stringify({
    suggestions: [
      { title: 'Add dark mode', description: 'Use CSS variables for theming' },
      { title: 'Add animations', description: 'Use framer-motion' },
      { title: 'Improve a11y', description: 'Add ARIA labels' }
    ]
  })

  it('parses valid suggestions JSON', () => {
    const result = parseSuggestions(validRaw)
    expect(result).toHaveLength(3)
    expect(result[0].title).toBe('Add dark mode')
    expect(result[0].description).toBe('Use CSS variables for theming')
  })

  it('adds a unique id to each suggestion', () => {
    const result = parseSuggestions(validRaw)
    expect(result[0].id).toBeTruthy()
    expect(result[1].id).toBeTruthy()
    expect(result[2].id).toBeTruthy()
    // ids should be different
    const ids = new Set(result.map(s => s.id))
    expect(ids.size).toBe(3)
  })

  it('parses suggestions wrapped in markdown fences', () => {
    const fenced = '```json\n' + validRaw + '\n```'
    const result = parseSuggestions(fenced)
    expect(result).toHaveLength(3)
  })

  it('throws on missing suggestions key', () => {
    expect(() => parseSuggestions(JSON.stringify({ other: [] }))).toThrow('no suggestions')
  })

  it('throws on empty suggestions array', () => {
    expect(() => parseSuggestions(JSON.stringify({ suggestions: [] }))).toThrow('no suggestions')
  })

  it('throws on invalid JSON', () => {
    expect(() => parseSuggestions('not-json')).toThrow('not valid JSON')
  })
})
