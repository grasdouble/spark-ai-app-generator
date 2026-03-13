import type { ProviderType } from '@/providers/types'

// ── Session-storage helpers ──────────────────────────────────────────────────
// sessionStorage is preferred over cookies for client-side secrets:
//   - never sent to the server (no accidental network leakage)
//   - scoped to the tab: cleared automatically when the tab closes
//   - equally XSS-resistant as a JS-readable cookie (both require script access)
//
// Credentials are stored per-provider so that switching between providers does
// not require re-entering credentials that were already validated.
export const ACTIVE_PROVIDER_KEY = 'spark_active_provider'

export function credentialKey(provider: ProviderType) {
  return `spark_credential_${provider}`
}

export function saveSession(credential: string, provider: ProviderType) {
  sessionStorage.setItem(credentialKey(provider), credential)
  sessionStorage.setItem(ACTIVE_PROVIDER_KEY, provider)
}

export function readSession(): { credential: string; provider: ProviderType } | null {
  try {
    const provider = sessionStorage.getItem(ACTIVE_PROVIDER_KEY) as ProviderType | null
    if (!provider) return null
    const credential = sessionStorage.getItem(credentialKey(provider))
    if (credential) return { credential, provider }
    return null
  } catch {
    return null
  }
}

export function readCredentialForProvider(provider: ProviderType): string | null {
  try {
    return sessionStorage.getItem(credentialKey(provider))
  } catch {
    return null
  }
}

export function clearSessionForProvider(provider: ProviderType) {
  try {
    sessionStorage.removeItem(credentialKey(provider))
    // Clear active provider only if it matches the one being cleared
    if (sessionStorage.getItem(ACTIVE_PROVIDER_KEY) === provider) {
      sessionStorage.removeItem(ACTIVE_PROVIDER_KEY)
    }
  } catch {}
}
