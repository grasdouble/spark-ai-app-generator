import { describe, it, expect } from 'vitest'
import {
  resolveTaskConfig,
  resolveModelId,
  resolveTokenLimit,
  DEFAULT_TOKEN_LIMIT,
  type ModelConfig,
  type TaskConfig,
} from '../model-router'

// ─────────────────────────────────────────────────────────────────────────────
// Local fixture — do NOT import model-configs.json in tests
// ─────────────────────────────────────────────────────────────────────────────

const mockConfigs: ModelConfig[] = [
  {
    id: 'quality',
    name: 'Quality',
    description: 'Best output quality',
    tasks: {
      generate: { modelId: 'openai/gpt-4o',      tokenLimit: 128000 },
      review:   { modelId: 'openai/gpt-4o',      tokenLimit: 128000 },
      refine:   { modelId: 'openai/gpt-4o-mini', tokenLimit: 128000 },
      suggest:  { modelId: 'openai/gpt-4o-mini', tokenLimit: 128000 },
    },
  },
  {
    id: 'intermediate',
    name: 'Intermediate',
    description: 'Balanced quality and speed',
    tasks: {
      generate: { modelId: 'openai/gpt-4.1',      tokenLimit: 32000 },
      review:   { modelId: 'openai/gpt-4.1',      tokenLimit: 32000 },
      refine:   { modelId: 'openai/gpt-4.1-mini', tokenLimit: 32000 },
      suggest:  { modelId: 'openai/gpt-4.1-mini', tokenLimit: 32000 },
    },
  },
  {
    id: 'fast',
    name: 'Fast',
    description: 'Low latency and cost',
    tasks: {
      generate: { modelId: 'openai/gpt-4.1-mini', tokenLimit: 8000 },
      review:   { modelId: 'openai/gpt-4.1-mini', tokenLimit: 8000 },
      refine:   { modelId: 'openai/gpt-4.1-nano', tokenLimit: 8000 },
      suggest:  { modelId: 'openai/gpt-4.1-nano', tokenLimit: 8000 },
    },
  },
]

// ─────────────────────────────────────────────────────────────────────────────
// resolveTaskConfig
// ─────────────────────────────────────────────────────────────────────────────

describe('resolveTaskConfig', () => {
  it('returns the correct TaskConfig for quality/generate', () => {
    const result = resolveTaskConfig(mockConfigs, 'quality', 'generate')
    expect(result).toEqual<TaskConfig>({ modelId: 'openai/gpt-4o', tokenLimit: 128000 })
  })

  it('returns the correct TaskConfig for quality/refine', () => {
    const result = resolveTaskConfig(mockConfigs, 'quality', 'refine')
    expect(result).toEqual<TaskConfig>({ modelId: 'openai/gpt-4o-mini', tokenLimit: 128000 })
  })

  it('returns the correct TaskConfig for intermediate/generate', () => {
    const result = resolveTaskConfig(mockConfigs, 'intermediate', 'generate')
    expect(result).toEqual<TaskConfig>({ modelId: 'openai/gpt-4.1', tokenLimit: 32000 })
  })

  it('returns the correct TaskConfig for fast/refine', () => {
    const result = resolveTaskConfig(mockConfigs, 'fast', 'refine')
    expect(result).toEqual<TaskConfig>({ modelId: 'openai/gpt-4.1-nano', tokenLimit: 8000 })
  })

  it('returns null for an unknown configId', () => {
    expect(resolveTaskConfig(mockConfigs, 'nonexistent', 'generate')).toBeNull()
  })

  it('returns null for an empty configs array', () => {
    expect(resolveTaskConfig([], 'quality', 'generate')).toBeNull()
  })

  it('returns null when configId is empty string', () => {
    expect(resolveTaskConfig(mockConfigs, '', 'generate')).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// resolveModelId
// ─────────────────────────────────────────────────────────────────────────────

describe('resolveModelId', () => {
  it('returns correct modelId for quality/generate', () => {
    expect(resolveModelId(mockConfigs, 'quality', 'generate')).toBe('openai/gpt-4o')
  })

  it('returns correct modelId for quality/review', () => {
    expect(resolveModelId(mockConfigs, 'quality', 'review')).toBe('openai/gpt-4o')
  })

  it('returns correct modelId for quality/refine', () => {
    expect(resolveModelId(mockConfigs, 'quality', 'refine')).toBe('openai/gpt-4o-mini')
  })

  it('returns correct modelId for quality/suggest', () => {
    expect(resolveModelId(mockConfigs, 'quality', 'suggest')).toBe('openai/gpt-4o-mini')
  })

  it('returns correct modelId for intermediate/generate', () => {
    expect(resolveModelId(mockConfigs, 'intermediate', 'generate')).toBe('openai/gpt-4.1')
  })

  it('returns correct modelId for fast/refine', () => {
    expect(resolveModelId(mockConfigs, 'fast', 'refine')).toBe('openai/gpt-4.1-nano')
  })

  it('falls back to empty string for unknown configId', () => {
    expect(resolveModelId(mockConfigs, 'nonexistent', 'generate')).toBe('')
  })

  it('falls back to empty string for empty configs array', () => {
    expect(resolveModelId([], 'quality', 'generate')).toBe('')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// resolveTokenLimit
// ─────────────────────────────────────────────────────────────────────────────

describe('resolveTokenLimit', () => {
  it('returns correct tokenLimit for quality/generate (128000)', () => {
    expect(resolveTokenLimit(mockConfigs, 'quality', 'generate')).toBe(128000)
  })

  it('returns correct tokenLimit for quality/refine (128000)', () => {
    expect(resolveTokenLimit(mockConfigs, 'quality', 'refine')).toBe(128000)
  })

  it('returns correct tokenLimit for intermediate/generate (32000)', () => {
    expect(resolveTokenLimit(mockConfigs, 'intermediate', 'generate')).toBe(32000)
  })

  it('returns correct tokenLimit for fast/generate (8000)', () => {
    expect(resolveTokenLimit(mockConfigs, 'fast', 'generate')).toBe(8000)
  })

  it('returns correct tokenLimit for fast/refine (8000)', () => {
    expect(resolveTokenLimit(mockConfigs, 'fast', 'refine')).toBe(8000)
  })

  it('falls back to DEFAULT_TOKEN_LIMIT for unknown configId', () => {
    expect(resolveTokenLimit(mockConfigs, 'nonexistent', 'generate')).toBe(DEFAULT_TOKEN_LIMIT)
  })

  it('falls back to DEFAULT_TOKEN_LIMIT for empty configs array', () => {
    expect(resolveTokenLimit([], 'quality', 'generate')).toBe(DEFAULT_TOKEN_LIMIT)
  })

  it('DEFAULT_TOKEN_LIMIT constant is 8000', () => {
    expect(DEFAULT_TOKEN_LIMIT).toBe(8000)
  })
})
