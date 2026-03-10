import { describe, it, expect } from 'vitest'
import {
  selectModel,
  inferCapabilityTag,
  DEFAULT_ROUTING_TABLE,
  type ModelEntry,
  type ModelRoutingTable,
} from '../model-router'

describe('inferCapabilityTag', () => {
  it('returns mini for model with "mini" in id', () => {
    expect(inferCapabilityTag({ id: 'gpt-4o-mini', name: 'GPT-4o Mini', publisher: 'OpenAI' })).toBe('mini')
  })

  it('returns mini for model with "small" in name', () => {
    expect(inferCapabilityTag({ id: 'some-model', name: 'Small Model', publisher: 'Test' })).toBe('mini')
  })

  it('returns mini for model with "3.5" in id', () => {
    expect(inferCapabilityTag({ id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo', publisher: 'OpenAI' })).toBe('mini')
  })

  it('returns mini for model with "flash" in id', () => {
    expect(inferCapabilityTag({ id: 'gemini-flash', name: 'Gemini Flash', publisher: 'Google' })).toBe('mini')
  })

  it('returns mini for model with "haiku" in name', () => {
    expect(inferCapabilityTag({ id: 'claude-haiku', name: 'Claude Haiku', publisher: 'Anthropic' })).toBe('mini')
  })

  it('returns mini for model with "phi" in id', () => {
    expect(inferCapabilityTag({ id: 'Phi-3.5-mini', name: 'Phi 3.5 Mini', publisher: 'Microsoft' })).toBe('mini')
  })

  it('returns mini for model with "nano" in id', () => {
    expect(inferCapabilityTag({ id: 'gemini-nano', name: 'Gemini Nano', publisher: 'Google' })).toBe('mini')
  })

  it('returns large for generic/unknown model id', () => {
    expect(inferCapabilityTag({ id: 'gpt-4.1', name: 'GPT-4.1', publisher: 'OpenAI' })).toBe('large')
  })

  it('returns large for gpt-4o (no mini keyword)', () => {
    expect(inferCapabilityTag({ id: 'gpt-4o', name: 'GPT-4o', publisher: 'OpenAI' })).toBe('large')
  })

  it('is case-insensitive', () => {
    expect(inferCapabilityTag({ id: 'GPT-4O-MINI', name: 'Large Model', publisher: 'Test' })).toBe('mini')
  })
})

describe('selectModel', () => {
  const largeModel: ModelEntry = { id: 'gpt-4.1', name: 'GPT-4.1', publisher: 'OpenAI' }
  const miniModel: ModelEntry = { id: 'gpt-4o-mini', name: 'GPT-4o Mini', publisher: 'OpenAI' }
  const models = [largeModel, miniModel]

  it('returns large model for generate task', () => {
    expect(selectModel('generate', models)).toBe('gpt-4.1')
  })

  it('returns large model for review task', () => {
    expect(selectModel('review', models)).toBe('gpt-4.1')
  })

  it('returns mini model for suggest task', () => {
    expect(selectModel('suggest', models)).toBe('gpt-4o-mini')
  })

  it('returns mini model for refine task', () => {
    expect(selectModel('refine', models)).toBe('gpt-4o-mini')
  })

  it('falls back to availableModels[0] when no match found', () => {
    const onlyLargeModels = [largeModel]
    // suggest wants mini, but only large available — fallback to first
    expect(selectModel('suggest', onlyLargeModels)).toBe('gpt-4.1')
  })

  it('falls back to empty string when availableModels is empty', () => {
    expect(selectModel('generate', [])).toBe('')
  })

  it('respects override routing table', () => {
    const customTable: ModelRoutingTable = {
      ...DEFAULT_ROUTING_TABLE,
      suggest: 'large',
    }
    expect(selectModel('suggest', models, customTable)).toBe('gpt-4.1')
  })

  it('uses DEFAULT_ROUTING_TABLE when no custom table provided', () => {
    expect(selectModel('generate', models)).toBe(selectModel('generate', models, DEFAULT_ROUTING_TABLE))
  })
})

describe('DEFAULT_ROUTING_TABLE', () => {
  it('maps generate to large', () => {
    expect(DEFAULT_ROUTING_TABLE.generate).toBe('large')
  })

  it('maps review to large', () => {
    expect(DEFAULT_ROUTING_TABLE.review).toBe('large')
  })

  it('maps suggest to mini', () => {
    expect(DEFAULT_ROUTING_TABLE.suggest).toBe('mini')
  })

  it('maps refine to mini', () => {
    expect(DEFAULT_ROUTING_TABLE.refine).toBe('mini')
  })
})

describe('Story 6.2 - Routing Table Override & Integration', () => {
  // Catalog with exactly one large and one mini model
  const largeModel: ModelEntry = { id: 'gpt-4.1', name: 'GPT-4.1', publisher: 'OpenAI' }
  const miniModel: ModelEntry = { id: 'gpt-4o-mini', name: 'GPT-4o Mini', publisher: 'OpenAI' }
  const catalog: ModelEntry[] = [largeModel, miniModel]

  // AC #5: DEFAULT_ROUTING_TABLE exported and matches exact AC values
  describe('DEFAULT_ROUTING_TABLE export (AC #5)', () => {
    it('is exported as a named export', () => {
      expect(DEFAULT_ROUTING_TABLE).toBeDefined()
    })

    it('generate maps to "large" (AC #1)', () => {
      expect(DEFAULT_ROUTING_TABLE.generate).toBe('large')
    })

    it('review maps to "large" (AC #2)', () => {
      expect(DEFAULT_ROUTING_TABLE.review).toBe('large')
    })

    it('suggest maps to "mini" (AC #3)', () => {
      expect(DEFAULT_ROUTING_TABLE.suggest).toBe('mini')
    })

    it('refine maps to "mini" (AC #4)', () => {
      expect(DEFAULT_ROUTING_TABLE.refine).toBe('mini')
    })

    it('contains exactly the four expected task keys', () => {
      expect(Object.keys(DEFAULT_ROUTING_TABLE).sort()).toEqual(['generate', 'refine', 'review', 'suggest'])
    })
  })

  // AC #5: override via custom routing table passed to selectModel
  describe('custom routing table override (AC #5)', () => {
    it('overrides suggest → large when custom table specifies large', () => {
      const customTable: ModelRoutingTable = {
        ...DEFAULT_ROUTING_TABLE,
        suggest: 'large',
      }
      expect(selectModel('suggest', catalog, customTable)).toBe('gpt-4.1')
    })

    it('overrides refine → large when custom table specifies large', () => {
      const customTable: ModelRoutingTable = {
        ...DEFAULT_ROUTING_TABLE,
        refine: 'large',
      }
      expect(selectModel('refine', catalog, customTable)).toBe('gpt-4.1')
    })

    it('default routing table is unaffected by a custom table passed to a call', () => {
      const customTable: ModelRoutingTable = { ...DEFAULT_ROUTING_TABLE, suggest: 'large' }
      // call with override
      selectModel('suggest', catalog, customTable)
      // DEFAULT_ROUTING_TABLE must still map suggest → mini
      expect(DEFAULT_ROUTING_TABLE.suggest).toBe('mini')
    })
  })

  // AC #1–#4: integration smoke tests — given one large + one mini in catalog
  describe('integration smoke tests (AC #1–#4)', () => {
    it('selectModel("generate", catalog) → large model id (AC #1)', () => {
      expect(selectModel('generate', catalog)).toBe('gpt-4.1')
    })

    it('selectModel("review", catalog) → large model id (AC #2)', () => {
      expect(selectModel('review', catalog)).toBe('gpt-4.1')
    })

    it('selectModel("suggest", catalog) → mini model id (AC #3)', () => {
      expect(selectModel('suggest', catalog)).toBe('gpt-4o-mini')
    })

    it('selectModel("refine", catalog) → mini model id (AC #4)', () => {
      expect(selectModel('refine', catalog)).toBe('gpt-4o-mini')
    })
  })
})
