/**
 * providers/1minai/index.ts
 *
 * 1min.ai provider implementation.
 *
 * Key differences from GitHub Models:
 * - Auth header: `API-KEY: <key>` (not `Authorization: Bearer`)
 * - No native messages[] array — uses a single `promptObject.prompt` string
 * - System + user prompts are split across two turns in a fresh conversation:
 *     1. A conversation is created per callLLM invocation
 *     2. The system prompt is sent as the first message (non-streaming, no retry)
 *     3. The user prompt is sent as the second message with full retry + streaming logic
 *   This avoids hitting 1min.ai's effective payload size limits that occur when
 *   concatenating a large system prompt + user prompt into a single `prompt` field.
 * - Streaming uses SSE events: { event: 'content', data: { content: '...' } }
 * - Non-streaming response: aiRecord.aiRecordDetail.resultObject[0]
 */

import type { AIProvider, AuthenticatedUser, ProviderInfo } from '@/providers/types'
import type { CallLLMOptions, TokenUsage } from '@/types'
import type { ModelConfig } from '@/lib/model-router'
import { resolveModelId } from '@/lib/model-router'
import { computeBackoffMs } from '@/lib/retry'
import { estimateTokens } from '@/lib/token-estimator'

const CALL_LLM_MAX_RETRIES = 3
const CALL_LLM_BASE_DELAY_MS = 1000
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504])

const BASE_URL = '/1minai-proxy'
const CHAT_ENDPOINT = `${BASE_URL}/api/chat-with-ai`
const CONVERSATION_ENDPOINT = `${BASE_URL}/api/conversations`

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Extracts token usage from a 1min.ai aiRecord object.
 * 1min.ai may expose `usedToken` (total) or separate input/output counts.
 * If none are found, falls back to an estimation from prompt/response char lengths.
 */
function extractTokenUsage(
  aiRecord: Record<string, unknown> | null,
  modelId: string,
  promptLengthChars: number,
  responseLengthChars: number,
): TokenUsage {
  // Try to read real token counts from the API response
  if (aiRecord) {
    // 1min.ai may expose usedToken (total) or { inputToken, outputToken } at top level or inside aiRecordDetail
    const detail = aiRecord.aiRecordDetail as Record<string, unknown> | undefined
    const inputTokens =
      (aiRecord.inputToken as number | undefined) ??
      (detail?.inputToken as number | undefined)
    const outputTokens =
      (aiRecord.outputToken as number | undefined) ??
      (detail?.outputToken as number | undefined)
    const usedToken =
      (aiRecord.usedToken as number | undefined) ??
      (detail?.usedToken as number | undefined)

    if (inputTokens != null && outputTokens != null) {
      return { inputTokens, outputTokens, model: modelId, estimated: false }
    }
    if (usedToken != null) {
      // usedToken is total — split heuristically by input/output char ratio
      const totalChars = promptLengthChars + responseLengthChars
      const ratio = totalChars > 0 ? promptLengthChars / totalChars : 0.7
      return {
        inputTokens: Math.round(usedToken * ratio),
        outputTokens: Math.round(usedToken * (1 - ratio)),
        model: modelId,
        estimated: false,
      }
    }
  }
  // Fallback: estimate from character lengths (1 token ≈ 4 chars)
  return {
    inputTokens: estimateTokens(promptLengthChars > 0 ? 'x'.repeat(promptLengthChars) : ''),
    outputTokens: estimateTokens(responseLengthChars > 0 ? 'x'.repeat(responseLengthChars) : ''),
    model: modelId,
    estimated: true,
  }
}

/**
 * Creates a new 1min.ai conversation and returns its UUID.
 * Each callLLM invocation gets its own fresh conversation so the system prompt
 * is sent as the first turn, then the user message follows.
 */
async function createConversation(apiKey: string, modelId: string): Promise<string> {
  const res = await fetch(CONVERSATION_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'API-KEY': apiKey,
    },
    body: JSON.stringify({
      type: 'UNIFY_CHAT_WITH_AI',
      title: `spark-${Date.now()}`,
      model: modelId,
    }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)
    throw new Error(`1min.ai: failed to create conversation (${res.status}): ${text}`)
  }
  const data = await res.json()
  return data.conversation.uuid as string
}

/**
 * Sends a single non-streaming message into an existing conversation.
 * Used to prime the conversation with system instructions before the final user message.
 */
async function sendConversationTurn(
  apiKey: string,
  modelId: string,
  conversationId: string,
  prompt: string,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(CHAT_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'API-KEY': apiKey },
    body: JSON.stringify({
      type: 'UNIFY_CHAT_WITH_AI',
      model: modelId,
      promptObject: {
        prompt,
        conversationId,
        settings: {
          historySettings: { isMixed: false, historyMessageLimit: 20 },
        },
      },
    }),
    signal,
  })
  // We intentionally ignore the response body — this turn only exists to build
  // conversation history. Errors are surfaced so the caller can abort.
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)
    throw new Error(`1min.ai: conversation priming failed (${res.status}): ${text}`)
  }
}

// ── Provider ──────────────────────────────────────────────────────────────────

export const oneMinAiProvider: AIProvider = {
  info: {
    type: '1minai',
    name: '1min.ai',
    description: 'Access 70+ AI models through 1min.ai API',
    credentialLabel: 'API Key',
    credentialPlaceholder: 'your-1minai-api-key',
    credentialHint: 'Get your API key at docs.1min.ai/docs/api/create-api-key',
    enabled: false,
  } satisfies ProviderInfo,

  async authenticate(credential: string): Promise<AuthenticatedUser> {
    // 1min.ai has no dedicated /me endpoint — we validate by making a lightweight
    // non-streaming chat call with a cheap model and a minimal prompt.
    const res = await fetch(CHAT_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'API-KEY': credential,
      },
      body: JSON.stringify({
        type: 'UNIFY_CHAT_WITH_AI',
        model: 'gpt-4o-mini',
        promptObject: { prompt: 'hi' },
      }),
    })
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('Invalid API key')
      }
      throw new Error(`1min.ai authentication error: ${res.status}`)
    }
    // Return a minimal user object — 1min.ai doesn't expose profile info via its API
    return {
      login: '1min.ai user',
      avatar_url: '',
      name: '1min.ai user',
      provider: '1minai',
      credential,
    }
  },

  async loadModelConfigs(): Promise<ModelConfig[]> {
    const res = await fetch(`${import.meta.env.BASE_URL}1minai-model-configs.json`)
    if (!res.ok) throw new Error(`Failed to fetch 1min.ai model configs: ${res.status}`)
    return res.json()
  },

  async callLLM(
    _user: AuthenticatedUser,
    _options: CallLLMOptions,
  ): Promise<string> {
    throw new Error('Use create1MinAiCallLLM() to get a bound callLLM function')
  },
}

/**
 * Returns a callLLM function bound to the current user + model selection.
 *
 * Strategy — split system + user across two conversation turns:
 *   1. Create a fresh conversation for every callLLM invocation.
 *   2. If there is a system message, send it first (non-streaming, no retry) as a
 *      "priming" turn. This avoids the 500 that occurs when a very large system
 *      prompt and a large user prompt are concatenated into a single `prompt` field.
 *   3. For multi-turn messages (> system + one user), replay intermediate messages
 *      into the conversation before the final user message.
 *   4. Send the final user message with full retry + streaming logic.
 */
export function create1MinAiCallLLM(
  user: AuthenticatedUser,
  modelConfigs: ModelConfig[],
  selectedConfigId: string,
) {
  const apiKey = user.credential

  return async function callLLM({
    mode,
    messages,
    onChunk,
    task,
    onRateLimit,
    signal,
    onTokenUsage,
  }: CallLLMOptions): Promise<string> {
    const resolvedId = task ? resolveModelId(modelConfigs, selectedConfigId, task) : ''
    if (!resolvedId) throw new Error('Please select a model')

    const useStream = mode === 'streaming'
    const startMs = performance.now()

    // Capture prompt length for token usage estimation/reporting
    const promptLengthChars = messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0)

    // ── Step 1: Create a fresh conversation for this callLLM invocation ────────
    const conversationId = await createConversation(apiKey, resolvedId)

    // ── Step 2: Prime the conversation with the system message (if present) ────
    // Sending the system prompt as a separate first turn avoids exceeding 1min.ai's
    // effective prompt-field size limit when the system prompt is very large.
    const systemMsg = messages.find(m => m.role === 'system')
    if (systemMsg) {
      await sendConversationTurn(apiKey, resolvedId, conversationId, systemMsg.content, signal)
    }

    // ── Step 3: Replay intermediate messages for multi-turn context ────────────
    // All messages except the system message and the last user message are sent
    // as history turns so the model has full context.
    const nonSystemMessages = messages.filter(m => m.role !== 'system')
    const historyMessages = nonSystemMessages.slice(0, -1)
    for (const msg of historyMessages) {
      await sendConversationTurn(apiKey, resolvedId, conversationId, msg.content, signal)
    }

    // ── Step 4: Build the final user prompt ────────────────────────────────────
    // This is the last user message (or the only message if no system prompt exists).
    const lastMsg = nonSystemMessages.at(-1)
    const finalPrompt = lastMsg?.content ?? ''
    if (!finalPrompt) throw new Error('[1minai] No user message found in messages array')

    const promptObject: Record<string, unknown> = {
      prompt: finalPrompt,
      conversationId,
      settings: {
        historySettings: { isMixed: false, historyMessageLimit: 20 },
      },
    }

    const url = useStream ? `${CHAT_ENDPOINT}?isStreaming=true` : CHAT_ENDPOINT

    // ── Step 5: Retry loop for the final user message ─────────────────────────
    for (let attempt = 0; attempt <= CALL_LLM_MAX_RETRIES; attempt++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'API-KEY': apiKey,
        },
        body: JSON.stringify({
          type: 'UNIFY_CHAT_WITH_AI',
          model: resolvedId,
          promptObject,
        }),
        signal,
      })

      if (RETRYABLE_STATUS_CODES.has(res.status)) {
        if (attempt === CALL_LLM_MAX_RETRIES) {
          const durationMs = Math.round(performance.now() - startMs)
          console.error('[1minai] callLLM failed', { model: resolvedId, status: res.status, durationMs })
          throw new Error(
            res.status === 429
              ? 'Rate limited: max retries exceeded after 3 attempts'
              : `Server error ${res.status}: max retries exceeded after 3 attempts`,
          )
        }
        const retryAfterHeader = res.headers.get('Retry-After')
        const waitMs = computeBackoffMs(attempt, retryAfterHeader, CALL_LLM_BASE_DELAY_MS)
        onRateLimit?.(waitMs, attempt)
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, waitMs)
          signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer)
              reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
            },
            { once: true },
          )
        })
        continue
      }

      if (!res.ok) {
        const durationMs = Math.round(performance.now() - startMs)
        const text = await res.text().catch(() => res.statusText)
        console.error('[1minai] callLLM failed', { model: resolvedId, status: res.status, durationMs })
        throw new Error(`1min.ai error ${res.status}: ${text}`)
      }

      // ── Non-streaming response ─────────────────────────────────────────────
      if (!useStream) {
        const data = await res.json()
        const result = data?.aiRecord?.aiRecordDetail?.resultObject?.[0]
        if (typeof result !== 'string') {
          throw new Error('[1minai] Unexpected response shape: ' + JSON.stringify(data).slice(0, 200))
        }
        onTokenUsage?.(extractTokenUsage(data?.aiRecord ?? null, resolvedId, promptLengthChars, result.length))
        return result
      }

      // ── Streaming SSE ──────────────────────────────────────────────────────
      // 1min.ai SSE format:
      //   event: content
      //   data: {"content": "chunk text"}
      //
      //   event: result
      //   data: {"aiRecord": {...}}
      //
      //   event: done
      //   data: {"message": "Stream completed"}
      const reader = res.body!.getReader()
      const decoder = new TextDecoder()
      let fullContent = ''
      let currentEvent = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const raw = decoder.decode(value, { stream: true })
        for (const line of raw.split('\n')) {
          const trimmed = line.trim()
          if (trimmed.startsWith('event:')) {
            currentEvent = trimmed.slice(6).trim()
          } else if (trimmed.startsWith('data:')) {
            const payload = trimmed.slice(5).trim()
            if (currentEvent === 'content') {
              try {
                const json = JSON.parse(payload)
                if (json.content) {
                  fullContent += json.content
                  onChunk?.(fullContent)
                }
              } catch (e) {
                console.warn('[1minai] SSE parse error:', (e as Error).message)
              }
            } else if (currentEvent === 'result' && onTokenUsage) {
              // The 'result' event carries the final aiRecord with token counts
              try {
                const json = JSON.parse(payload)
                onTokenUsage(extractTokenUsage(json?.aiRecord ?? null, resolvedId, promptLengthChars, fullContent.length))
              } catch (e) {
                // If parsing fails, fall back to estimation from accumulated content
                onTokenUsage(extractTokenUsage(null, resolvedId, promptLengthChars, fullContent.length))
              }
            }
            // 'done' event doesn't require action — fullContent is already complete
          }
        }
      }
      return fullContent
    }

    throw new Error('[1minai] callLLM: unreachable')
  }
}
