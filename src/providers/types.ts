/**
 * providers/types.ts
 *
 * Core abstraction layer for AI providers.
 * Any provider (GitHub Models, 1min.ai, …) must implement AIProvider.
 * App.tsx depends only on this interface — never on a concrete provider.
 */

import type { CallLLMOptions } from '@/types'
import type { ModelConfig } from '@/lib/model-router'

// ── Provider identity ─────────────────────────────────────────────────────────

export type ProviderType = 'github-models' | '1minai'

export interface ProviderInfo {
  type: ProviderType
  name: string
  description: string
  credentialLabel: string
  credentialPlaceholder: string
  credentialHint: string
  /**
   * When false, the provider is hidden from the UI and cannot be selected.
   * Defaults to true when omitted.
   */
  enabled?: boolean
}

// ── Authenticated user (provider-agnostic) ────────────────────────────────────

export interface AuthenticatedUser {
  /** Display name (login/username) */
  login: string
  /** Avatar URL — may be empty string if the provider doesn't supply one */
  avatar_url: string
  name: string
  email?: string
  /** Which provider this user authenticated with */
  provider: ProviderType
  /** The raw credential (PAT / API key) — kept for callLLM */
  credential: string
}

// ── AIProvider interface ──────────────────────────────────────────────────────

export interface AIProvider {
  readonly info: ProviderInfo

  /**
   * Validate credentials and return an AuthenticatedUser.
   * Throws a descriptive Error if credentials are invalid.
   */
  authenticate(credential: string): Promise<AuthenticatedUser>

  /**
   * Load the model configurations for this provider.
   * Returns the list of named tiers (quality / intermediate / fast or equivalent).
   */
  loadModelConfigs(): Promise<ModelConfig[]>

  /**
   * Execute an LLM call.
   * Must honour the full CallLLMOptions contract (modes, streaming, abort, rate-limit).
   */
  callLLM(user: AuthenticatedUser, options: CallLLMOptions): Promise<string>
}
