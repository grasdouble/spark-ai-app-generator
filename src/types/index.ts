/**
 * @deprecated Use AuthenticatedUser from '@/providers/types' instead.
 * Kept as a type alias for backwards compatibility during migration.
 */
export type GitHubUser = import('@/providers/types').AuthenticatedUser

export interface GeneratedFile {
  path: string
  content: string
  language: string
}

/**
 * Token usage data returned by a callLLM invocation.
 * For 1min.ai: parsed from aiRecord.usedToken (if available) or estimated via chars/4.
 * For GitHub Models: estimated via chars/4 (OpenAI usage field is not exposed via GitHub proxy).
 * `estimated` flag indicates whether the values are real API counts or heuristic estimates.
 */
export interface TokenUsage {
  inputTokens: number
  outputTokens: number
  model: string
  /** true if values are estimated (chars/4), false if read from the API response */
  estimated: boolean
}

export interface RefinementHistoryItem {
  id: string
  prompt: string
  timestamp: number
  type: 'initial' | 'refinement' | 'suggestion'
  /** Snapshot of the files at this point in history — enables rollback. */
  files: GeneratedFile[]
  /** Raw LLM response string — stored to enable replay without a new API call. */
  rawResponse?: string
  /** Aggregated token usage for all LLM calls in this history step. */
  tokenUsage?: TokenUsage
}

export interface Generation {
  id: string
  prompt: string
  files: GeneratedFile[]
  timestamp: number
  suggestions?: string[]
  refinementHistory?: RefinementHistoryItem[]
  /** Whether this project is pinned — pinned projects are excluded from the 10-item cap and cannot be deleted. Max 2. */
  pinned?: boolean
  /** Raw LLM response for the initial generation — stored to enable replay without a new API call. */
  rawResponse?: string
  /** Aggregated token usage across all LLM calls for this generation (initial + all refinements). */
  sessionTokenUsage?: TokenUsage
}

export interface Suggestion {
  id: string
  title: string
  description: string
}

// LLM output contract — shape the LLM MUST return for full file generation.
// Note: no `language` field — language is derived from file extension at parse time (Story 1.3).
export interface GenerationOutput {
  files: Array<{ path: string; content: string }>
}

// LLM output contract for incremental refinements — only the changed files.
export interface RefinementOutput {
  changes: Array<{ path: string; content: string }>
}

// Options for the callLLM() function (Story 1.4).
// mode: 'json'      → non-streamed, sets response_format when model supports it
// mode: 'streaming' → SSE stream, calls onChunk with each accumulated delta
// mode: 'text'      → non-streamed, plain text response (no special format)
// task: optional hint for model routing (Story 6.3) — inline union mirrors TaskType
//       from model-router.ts to avoid cross-module import cycles.
export interface CallLLMOptions {
  mode: 'text' | 'json' | 'streaming'
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  onChunk?: (partial: string) => void
  task?: 'generate' | 'refine' | 'review' | 'suggest'
  /**
   * Called when the API returns a 429 rate-limit and callLLM is about to wait before retrying.
   * retryInMs: milliseconds until the next attempt.
   * attempt: 0-based retry attempt index (0 = first retry).
   */
  onRateLimit?: (retryInMs: number, attempt: number) => void
  /**
   * Optional AbortSignal to cancel the request (including any rate-limit backoff wait).
   * When aborted, callLLM throws a DOMException with name 'AbortError'.
   */
  signal?: AbortSignal
  /**
   * Called after a successful LLM response with token usage data.
   * Providers report real API counts when available, or estimated values (estimated: true).
   */
  onTokenUsage?: (usage: TokenUsage) => void
}
