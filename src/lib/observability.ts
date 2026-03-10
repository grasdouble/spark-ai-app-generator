// src/lib/observability.ts

export interface LLMCallEvent {
  model: string
  task: string
  promptLengthChars: number
  responseLengthChars: number
  durationMs: number
  filesGenerated?: number
  error?: string
}

export function logLLMCall(event: LLMCallEvent): void {
  try {
    const promptTokensEst = Math.ceil(event.promptLengthChars / 4)
    const responseTokensEst = Math.ceil(event.responseLengthChars / 4)
    console.debug('[spark:llm]', {
      ...event,
      promptTokensEst,
      responseTokensEst,
    })
  } catch {
    // Observability must never throw
  }
}

/**
 * Returns a stop() function. Call stop() to get elapsed milliseconds.
 * Usage:
 *   const stop = measureLLMCall()
 *   const durationMs = stop()
 */
export function measureLLMCall(): () => number {
  const start = performance.now()
  return () => Math.round(performance.now() - start)
}
