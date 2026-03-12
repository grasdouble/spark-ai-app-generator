/**
 * providers/1minai/index.ts
 *
 * 1min.ai provider implementation.
 *
 * Key differences from GitHub Models:
 * - Auth header: `API-KEY: <key>` (not `Authorization: Bearer`)
 * - No native messages[] array — uses a single `promptObject.prompt` string
 * - Multi-turn is handled via the Conversation API:
 *     1. A conversation is created at the start of each callLLM sequence
 *     2. Each subsequent message in the thread is sent with `conversationId`
 *     3. The conversation is kept in memory per callLLM invocation
 * - Streaming uses SSE events: { event: 'content', data: { content: '...' } }
 * - Non-streaming response: aiRecord.aiRecordDetail.resultObject[0]
 */

import type { AIProvider, AuthenticatedUser, ProviderInfo } from '@/providers/types'
import type { CallLLMOptions } from '@/types'
import type { ModelConfig } from '@/lib/model-router'
import { resolveModelId } from '@/lib/model-router'
import { computeBackoffMs } from '@/lib/retry'

const CALL_LLM_MAX_RETRIES = 3
const CALL_LLM_BASE_DELAY_MS = 1000
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504])

const BASE_URL = 'https://api.1min.ai'
const CHAT_ENDPOINT = `${BASE_URL}/api/chat-with-ai`
const CONVERSATION_ENDPOINT = `${BASE_URL}/api/conversations`

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Flattens a messages[] array (OpenAI format) into a single prompt string.
 * The system message is prepended as a "Context:" block so the LLM still
 * receives it as instruction — 1min.ai has no separate system role.
 */
function flattenMessages(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
): string {
  const parts: string[] = []
  for (const msg of messages) {
    if (msg.role === 'system') {
      parts.push(`[System instructions]\n${msg.content}`)
    } else if (msg.role === 'user') {
      parts.push(`[User]\n${msg.content}`)
    } else if (msg.role === 'assistant') {
      parts.push(`[Assistant]\n${msg.content}`)
    }
  }
  return parts.join('\n\n---\n\n')
}

/**
 * Creates a new 1min.ai conversation and returns its UUID.
 * Used to enable multi-turn exchanges (e.g. JSON repair retries).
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

// ── Provider ──────────────────────────────────────────────────────────────────

export const oneMinAiProvider: AIProvider = {
  info: {
    type: '1minai',
    name: '1min.ai',
    description: 'Access 70+ AI models through 1min.ai API',
    credentialLabel: 'API Key',
    credentialPlaceholder: 'your-1minai-api-key',
    credentialHint: 'Get your API key at docs.1min.ai/docs/api/create-api-key',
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
    const res = await fetch('/1minai-model-configs.json')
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
 * Handles multi-turn via 1min.ai Conversation API:
 *   - If messages[] has > 1 entry (multi-turn / JSON repair retry), a conversation
 *     is created first and the full history is reconstructed via conversationId +
 *     historySettings.
 *   - Single-turn calls skip conversation creation for efficiency.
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
  }: CallLLMOptions): Promise<string> {
    const resolvedId = task ? resolveModelId(modelConfigs, selectedConfigId, task) : ''
    if (!resolvedId) throw new Error('Please select a model')

    const useStream = mode === 'streaming'
    const startMs = performance.now()

    // ── Multi-turn: create a conversation and replay history ──────────────────
    // When the pipeline sends multiple messages (e.g. system + user + assistant + user
    // for JSON repair retries), we use 1min.ai's Conversation API to maintain context.
    let conversationId: string | undefined
    let effectiveMessages = messages

    const isMultiTurn = messages.length > 2 // system + user = single turn; anything more = multi-turn

    if (isMultiTurn) {
      conversationId = await createConversation(apiKey, resolvedId)

      // Send all messages except the last one as history (non-streaming, no retry)
      // so the conversation has context before the final message.
      for (let i = 0; i < messages.length - 1; i++) {
        const msg = messages[i]
        if (msg.role === 'system') continue // system handled via flattening in the final message

        await fetch(useStream ? `${CHAT_ENDPOINT}?isStreaming=false` : CHAT_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'API-KEY': apiKey },
          body: JSON.stringify({
            type: 'UNIFY_CHAT_WITH_AI',
            model: resolvedId,
            promptObject: {
              prompt: msg.content,
              conversationId,
              settings: {
                historySettings: { isMixed: false, historyMessageLimit: 20 },
              },
            },
          }),
          signal,
        })
      }
      // Only the last user message will be sent with full retry logic below
      effectiveMessages = messages.slice(-1)
    }

    // ── Build the final prompt ────────────────────────────────────────────────
    // For single-turn: flatten all messages (system + user) into one prompt string.
    // For multi-turn: send only the final message; context is in the conversation.
    const systemMsg = messages.find(m => m.role === 'system')
    const lastUserMsg = messages.filter(m => m.role === 'user').at(-1)

    let finalPrompt: string
    if (isMultiTurn && lastUserMsg) {
      finalPrompt = lastUserMsg.content
    } else {
      finalPrompt = flattenMessages(effectiveMessages)
    }

    const promptObject: Record<string, unknown> = {
      prompt: finalPrompt,
      ...(conversationId
        ? {
            conversationId,
            settings: {
              historySettings: { isMixed: false, historyMessageLimit: 20 },
            },
          }
        : {}),
    }

    // For single-turn with a system message, prepend it to the prompt
    if (!isMultiTurn && systemMsg && lastUserMsg) {
      promptObject.prompt = `[System instructions]\n${systemMsg.content}\n\n---\n\n${lastUserMsg.content}`
    }

    const url = useStream ? `${CHAT_ENDPOINT}?isStreaming=true` : CHAT_ENDPOINT

    // ── Retry loop ────────────────────────────────────────────────────────────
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
            }
            // 'result' and 'done' events don't require action — fullContent is already complete
          }
        }
      }
      return fullContent
    }

    throw new Error('[1minai] callLLM: unreachable')
  }
}
