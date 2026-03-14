/**
 * providers/github-models/index.ts
 *
 * GitHub Models provider implementation.
 * Handles PAT authentication via api.github.com and LLM calls via models.github.ai.
 * This is an exact extraction of the logic that lived in App.tsx.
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

const INFERENCE_ENDPOINT = 'https://models.github.ai/inference/chat/completions'

export const githubModelsProvider: AIProvider = {
  info: {
    type: 'github-models',
    name: 'GitHub Models',
    description: 'Uses GitHub Copilot subscription via a Personal Access Token',
    credentialLabel: 'Personal Access Token',
    credentialPlaceholder: 'ghp_xxxxxxxxxxxxxxxxxxxx',
    credentialHint: 'Scopes required: read:user, models:read — GitHub Copilot subscription needed',
  } satisfies ProviderInfo,

  async authenticate(credential: string): Promise<AuthenticatedUser> {
    const response = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `token ${credential}`,
        Accept: 'application/vnd.github.v3+json',
      },
    })
    if (!response.ok) {
      throw new Error(
        response.status === 401
          ? 'Invalid token or insufficient permissions'
          : `GitHub API error: ${response.status}`,
      )
    }
    const data = await response.json()
    return {
      login: data.login,
      avatar_url: data.avatar_url,
      name: data.name || data.login,
      email: data.email ?? undefined,
      provider: 'github-models',
      credential,
    }
  },

  async loadModelConfigs(): Promise<ModelConfig[]> {
    const res = await fetch(`${import.meta.env.BASE_URL}github-model-configs.json`)
    if (!res.ok) throw new Error(`Failed to fetch model configs: ${res.status}`)
    return res.json()
  },

  async callLLM(
    user: AuthenticatedUser,
    { mode, messages, onChunk, task, onRateLimit, signal }: CallLLMOptions,
    // modelConfigs + selectedConfigId are resolved externally and passed via a closure in App.tsx
    // but this method needs them — they are injected via the factory below.
  ): Promise<string> {
    // NOTE: modelConfigs / selectedConfigId cannot be on AuthenticatedUser (provider-agnostic).
    // The factory pattern below solves this: createGitHubModelsCallLLM() captures them in a closure.
    // This method signature satisfies the interface but should not be called directly.
    // Use createGitHubModelsCallLLM() instead.
    void user
    throw new Error('Use createGitHubModelsCallLLM() to get a bound callLLM function')
  },
}

/**
 * Returns a callLLM function bound to the current user + model selection.
 * This is the function App.tsx actually passes to useGenerationEngine / useSuggestionsEngine.
 */
export function createGitHubModelsCallLLM(
  user: AuthenticatedUser,
  modelConfigs: ModelConfig[],
  selectedConfigId: string,
) {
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
    const supportsJsonFormat =
      mode === 'json' && !useStream && resolvedId.toLowerCase().includes('openai')

    const startMs = performance.now()
    const promptLengthChars = messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0)

    for (let attempt = 0; attempt <= CALL_LLM_MAX_RETRIES; attempt++) {
      const res = await fetch(INFERENCE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.credential}`,
        },
        body: JSON.stringify({
          model: resolvedId,
          messages,
          stream: useStream,
          ...(supportsJsonFormat ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal,
      })

      if (RETRYABLE_STATUS_CODES.has(res.status)) {
        if (attempt === CALL_LLM_MAX_RETRIES) {
          const durationMs = Math.round(performance.now() - startMs)
          console.error('[github-models] callLLM failed', {
            model: resolvedId,
            status: res.status,
            durationMs,
          })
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
        const bodyStr = JSON.stringify({ model: resolvedId, messages, stream: useStream })
        const estimatedTokens = Math.round(bodyStr.length / 4)
        let parsedError: { code?: string; message?: string } = {}
        try {
          parsedError = JSON.parse(text)?.error ?? {}
        } catch {
          /* raw text fallback */
        }
        if (parsedError.code === 'tokens_limit_reached') {
          const limitMatch = parsedError.message?.match(/Max size:\s*([\d,]+)\s*tokens/i)
          const modelLimit = limitMatch ? parseInt(limitMatch[1].replace(',', ''), 10) : '?'
          console.error('[github-models] tokens_limit_reached', {
            model: resolvedId,
            estimatedTokensSent: estimatedTokens,
            modelLimit,
            overshootBy: typeof modelLimit === 'number' ? estimatedTokens - modelLimit : '?',
            status: res.status,
            durationMs,
          })
        } else {
          console.error('[github-models] callLLM failed', {
            model: resolvedId,
            status: res.status,
            estimatedTokensSent: estimatedTokens,
            durationMs,
          })
        }
        throw new Error(`GitHub Models error ${res.status}: ${text}`)
      }

      if (!useStream) {
        const data = await res.json()
        const result = data.choices[0].message.content as string
        onTokenUsage?.({
          inputTokens: estimateTokens(messages.reduce((s, m) => s + m.content, '')),
          outputTokens: estimateTokens(result),
          model: resolvedId,
          estimated: true,
        } satisfies TokenUsage)
        return result
      }

      // Streaming SSE
      const reader = res.body!.getReader()
      const decoder = new TextDecoder()
      let fullContent = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const raw = decoder.decode(value, { stream: true })
        for (const line of raw.split('\n')) {
          if (!line.startsWith('data: ')) continue
          const payload = line.slice(6).trim()
          if (payload === '[DONE]') continue
          try {
            const json = JSON.parse(payload)
            const delta = json.choices?.[0]?.delta?.content
            if (delta) {
              fullContent += delta
              onChunk?.(fullContent)
            }
          } catch (e) {
            console.warn('[github-models] SSE parse error, skipping chunk:', (e as Error).message)
          }
        }
      }
      onTokenUsage?.({
        inputTokens: estimateTokens(messages.reduce((s, m) => s + m.content, '')),
        outputTokens: estimateTokens(fullContent),
        model: resolvedId,
        estimated: true,
      } satisfies TokenUsage)
      return fullContent
    }

    throw new Error('[github-models] callLLM: unreachable')
  }
}
