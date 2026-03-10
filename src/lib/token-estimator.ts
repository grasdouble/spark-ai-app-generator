/**
 * src/lib/token-estimator.ts
 *
 * Pure utility for proactive token estimation before sending messages to the API.
 * Enables choosing the correct contextLevel upfront — before hitting a tokens_limit_reached error.
 *
 * Design constraints:
 *   - Zero React / UI imports → pure functions, fully testable in isolation
 *   - No side effects
 *   - Intentionally conservative: 1 token ≈ 4 characters (OpenAI rule of thumb)
 */

import type { ContextLevel } from '@/lib/prompt-builders'

// ─────────────────────────────────────────────────────────────────────────────
// Token estimation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Rough token estimation: 1 token ≈ 4 characters (OpenAI rule of thumb).
 * Intentionally conservative — actual tokenization varies by model.
 */
export const CHARS_PER_TOKEN = 4

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN)
}

export function estimateMessagesTokens(
  messages: Array<{ role: string; content?: string }>,
): number {
  return messages.reduce((sum, m) => sum + estimateTokens(m.content ?? ''), 0)
}

// ─────────────────────────────────────────────────────────────────────────────
// Context level selection
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Given an estimated token count and a model limit, choose the appropriate context level.
 * Leaves a 20% safety margin (uses 80% of the limit as the threshold).
 *
 * - estimatedTokens <= 80% of limit → 'full'
 * - estimatedTokens <= limit        → 'standard'
 * - estimatedTokens >  limit        → 'minimal'
 *
 * @param estimatedTokens - Token count estimate from estimateTokens / estimateMessagesTokens
 * @param modelLimit - The token limit for the model/task; obtain via resolveTokenLimit() in model-router.ts
 */
export function chooseContextLevel(
  estimatedTokens: number,
  modelLimit: number,
): ContextLevel {
  const safeLimit = Math.floor(modelLimit * 0.8)
  if (estimatedTokens <= safeLimit) return 'full'
  if (estimatedTokens <= modelLimit) return 'standard'
  return 'minimal'
}
