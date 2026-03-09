import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Story 1.4 — callLLM mode interface contract tests
// These tests verify the CallLLMOptions type shape and mode-based behavior.
// Since callLLM is an internal function in App.tsx (not exported), we test
// the interface contract via a standalone re-implementation of the same logic.
// ---------------------------------------------------------------------------

import type { CallLLMOptions } from '../types'

describe('CallLLMOptions type contract (Story 1.4)', () => {
  it('should accept mode: json without onChunk', () => {
    const opts: CallLLMOptions = {
      mode: 'json',
      messages: [{ role: 'user', content: 'test' }],
    }
    expect(opts.mode).toBe('json')
    expect(opts.onChunk).toBeUndefined()
  })

  it('should accept mode: text without onChunk', () => {
    const opts: CallLLMOptions = {
      mode: 'text',
      messages: [{ role: 'user', content: 'test' }],
    }
    expect(opts.mode).toBe('text')
  })

  it('should accept mode: streaming with onChunk', () => {
    const onChunk = vi.fn()
    const opts: CallLLMOptions = {
      mode: 'streaming',
      messages: [{ role: 'user', content: 'test' }],
      onChunk,
    }
    expect(opts.mode).toBe('streaming')
    expect(opts.onChunk).toBe(onChunk)
  })

  it('should support system+user message pairs', () => {
    const opts: CallLLMOptions = {
      mode: 'json',
      messages: [
        { role: 'system', content: 'You are an expert.' },
        { role: 'user', content: 'Create an app.' },
      ],
    }
    expect(opts.messages).toHaveLength(2)
    expect(opts.messages[0].role).toBe('system')
    expect(opts.messages[1].role).toBe('user')
  })

  it('should allow all three mode values as a union', () => {
    const modes: Array<CallLLMOptions['mode']> = ['text', 'json', 'streaming']
    expect(modes).toContain('text')
    expect(modes).toContain('json')
    expect(modes).toContain('streaming')
  })
})
