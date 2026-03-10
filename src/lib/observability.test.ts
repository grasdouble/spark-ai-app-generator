import { describe, it, expect, vi, beforeEach } from 'vitest'
import { logLLMCall, measureLLMCall, LLMCallEvent } from './observability'

describe('logLLMCall', () => {
  beforeEach(() => {
    vi.spyOn(console, 'debug').mockImplementation(() => {})
  })

  it('emits via console.debug with the spark:llm prefix', () => {
    const event: LLMCallEvent = {
      model: 'gpt-4o',
      task: 'generate',
      promptLengthChars: 1000,
      responseLengthChars: 2000,
      durationMs: 500,
    }

    logLLMCall(event)

    expect(console.debug).toHaveBeenCalledOnce()
    expect(console.debug).toHaveBeenCalledWith('[spark:llm]', expect.objectContaining({
      model: 'gpt-4o',
      task: 'generate',
      promptLengthChars: 1000,
      responseLengthChars: 2000,
      durationMs: 500,
    }))
  })

  it('calculates correct token estimates (promptTokensEst=250, responseTokensEst=500)', () => {
    const event: LLMCallEvent = {
      model: 'gpt-4o',
      task: 'generate',
      promptLengthChars: 1000,
      responseLengthChars: 2000,
      durationMs: 500,
    }

    logLLMCall(event)

    expect(console.debug).toHaveBeenCalledWith('[spark:llm]', expect.objectContaining({
      promptTokensEst: 250,
      responseTokensEst: 500,
    }))
  })

  it('includes optional filesGenerated and error fields when provided', () => {
    const event: LLMCallEvent = {
      model: 'gpt-4o-mini',
      task: 'review',
      promptLengthChars: 800,
      responseLengthChars: 400,
      durationMs: 1200,
      filesGenerated: 3,
      error: 'timeout',
    }

    logLLMCall(event)

    expect(console.debug).toHaveBeenCalledWith('[spark:llm]', expect.objectContaining({
      filesGenerated: 3,
      error: 'timeout',
    }))
  })

  it('rounds up token estimates using Math.ceil (e.g. 1 char → 1 token est)', () => {
    const event: LLMCallEvent = {
      model: 'gpt-4o',
      task: 'generate',
      promptLengthChars: 1,
      responseLengthChars: 1,
      durationMs: 10,
    }

    logLLMCall(event)

    expect(console.debug).toHaveBeenCalledWith('[spark:llm]', expect.objectContaining({
      promptTokensEst: 1,
      responseTokensEst: 1,
    }))
  })

  it('does not throw even if console.debug were to throw internally', () => {
    vi.spyOn(console, 'debug').mockImplementation(() => {
      throw new Error('debug exploded')
    })

    const event: LLMCallEvent = {
      model: 'gpt-4o',
      task: 'generate',
      promptLengthChars: 100,
      responseLengthChars: 200,
      durationMs: 50,
    }

    expect(() => logLLMCall(event)).not.toThrow()
  })

  it('returns void (undefined)', () => {
    const event: LLMCallEvent = {
      model: 'gpt-4o',
      task: 'generate',
      promptLengthChars: 100,
      responseLengthChars: 200,
      durationMs: 50,
    }

    const result = logLLMCall(event)
    expect(result).toBeUndefined()
  })
})

describe('measureLLMCall', () => {
  it('returns a stop function that returns a number greater than 0', async () => {
    const stop = measureLLMCall()
    // Add a small delay to ensure measurable elapsed time
    await new Promise((resolve) => setTimeout(resolve, 5))
    const elapsed = stop()
    expect(typeof elapsed).toBe('number')
    expect(elapsed).toBeGreaterThan(0)
  })

  it('returns a rounded integer (Math.round)', async () => {
    const stop = measureLLMCall()
    await new Promise((resolve) => setTimeout(resolve, 1))
    const elapsed = stop()
    expect(Number.isInteger(elapsed)).toBe(true)
  })

  it('elapsed time increases with time', async () => {
    const stop = measureLLMCall()
    await new Promise((resolve) => setTimeout(resolve, 10))
    const elapsed1 = stop()
    await new Promise((resolve) => setTimeout(resolve, 10))
    const elapsed2 = stop()
    expect(elapsed2).toBeGreaterThan(elapsed1)
  })
})
