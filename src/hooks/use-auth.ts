/**
 * src/hooks/use-auth.ts
 *
 * Encapsulates all authentication logic:
 *   - Per-provider credential management (connect, disconnect, switch, forget)
 *   - Session auto-restore on mount
 *   - Model config loading
 *   - callLLM factory (bound to the current user + model selection)
 */

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import {
  saveSession,
  readSession,
  readCredentialForProvider,
  clearSessionForProvider,
  ACTIVE_PROVIDER_KEY,
} from '@/lib/session'
import type { ModelConfig } from '@/lib/model-router'
import type { AuthenticatedUser, ProviderType } from '@/providers/types'
import { githubModelsProvider, createGitHubModelsCallLLM } from '@/providers/github-models'
import { oneMinAiProvider, create1MinAiCallLLM } from '@/providers/1minai'

export const PROVIDERS = [githubModelsProvider, oneMinAiProvider]
export const ENABLED_PROVIDERS = PROVIDERS.filter(p => p.info.enabled !== false)

export interface UseAuthReturn {
  user: AuthenticatedUser | null
  isConnecting: boolean
  connectingProvider: ProviderType | null
  loginInputs: Record<ProviderType, string>
  storedCredsVersion: number
  modelConfigs: ModelConfig[]
  selectedConfigId: string
  isLoadingConfigs: boolean
  callLLM: ReturnType<typeof createGitHubModelsCallLLM> | ReturnType<typeof create1MinAiCallLLM>
  setSelectedConfigId: (id: string) => void
  setLoginInputs: (updater: (prev: Record<ProviderType, string>) => Record<ProviderType, string>) => void
  connectWithCredential: (cred: string, providerType: ProviderType, silent?: boolean) => Promise<void>
  handleConnectProvider: (providerType: ProviderType) => Promise<void>
  handleDisconnect: (onReset: () => void) => void
  handleSwitchProvider: (targetType: ProviderType, onReset: () => void) => Promise<void>
  handleForget: (provider: ProviderType) => void
}

export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<AuthenticatedUser | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [connectingProvider, setConnectingProvider] = useState<ProviderType | null>(null)
  const [loginInputs, setLoginInputs] = useState<Record<ProviderType, string>>({ 'github-models': '', '1minai': '' })
  const [storedCredsVersion, setStoredCredsVersion] = useState(0)
  const [modelConfigs, setModelConfigs] = useState<ModelConfig[]>([])
  const [selectedConfigId, setSelectedConfigId] = useState<string>('intermediate')
  const [isLoadingConfigs, setIsLoadingConfigs] = useState(false)

  const loadModelConfigs = async (provider: typeof PROVIDERS[number]) => {
    setIsLoadingConfigs(true)
    try {
      const data = await provider.loadModelConfigs()
      setModelConfigs(data)
    } catch (error) {
      console.error('Failed to load model configs:', error)
      toast.error('Failed to load model configurations')
    } finally {
      setIsLoadingConfigs(false)
    }
  }

  const connectWithCredential = async (cred: string, providerType: ProviderType, silent = false) => {
    const provider = PROVIDERS.find(p => p.info.type === providerType) ?? PROVIDERS[0]
    setIsConnecting(true)
    setConnectingProvider(providerType)
    try {
      const authenticatedUser = await provider.authenticate(cred)
      setUser(authenticatedUser)
      saveSession(cred, providerType)
      setStoredCredsVersion(v => v + 1)
      if (!silent) toast.success(`Connected to ${provider.info.name}!`)
      await loadModelConfigs(provider)
    } catch (error) {
      clearSessionForProvider(providerType)
      if (!silent) toast.error(error instanceof Error ? error.message : `Failed to connect to ${provider.info.name}`)
    } finally {
      setIsConnecting(false)
      setConnectingProvider(null)
    }
  }

  const handleConnectProvider = async (providerType: ProviderType) => {
    const input = loginInputs[providerType].trim()
    const provider = PROVIDERS.find(p => p.info.type === providerType) ?? PROVIDERS[0]
    if (!input) {
      toast.error(`Please enter a ${provider.info.credentialLabel}`)
      return
    }
    await connectWithCredential(input, providerType)
  }

  const handleDisconnect = (onReset: () => void) => {
    if (user) clearSessionForProvider(user.provider)
    setUser(null)
    setModelConfigs([])
    setStoredCredsVersion(v => v + 1)
    onReset()
  }

  const handleSwitchProvider = async (targetType: ProviderType, onReset: () => void) => {
    onReset()
    const saved = readCredentialForProvider(targetType)
    if (saved) {
      setModelConfigs([])
      await connectWithCredential(saved, targetType, true)
    } else {
      if (user) sessionStorage.removeItem(ACTIVE_PROVIDER_KEY)
      setUser(null)
      setModelConfigs([])
    }
  }

  const handleForget = (provider: ProviderType) => {
    clearSessionForProvider(provider)
    setStoredCredsVersion(v => v + 1)
  }

  // Auto-restore session on mount
  useEffect(() => {
    const saved = readSession()
    if (saved) {
      connectWithCredential(saved.credential, saved.provider, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── callLLM — bound to the current user + model selection ───────────────────
  const callLLM = user
    ? user.provider === 'github-models'
      ? createGitHubModelsCallLLM(user, modelConfigs, selectedConfigId)
      : create1MinAiCallLLM(user, modelConfigs, selectedConfigId)
    : async () => { throw new Error('Not authenticated') }

  return {
    user,
    isConnecting,
    connectingProvider,
    loginInputs,
    storedCredsVersion,
    modelConfigs,
    selectedConfigId,
    isLoadingConfigs,
    callLLM,
    setSelectedConfigId,
    setLoginInputs,
    connectWithCredential,
    handleConnectProvider,
    handleDisconnect,
    handleSwitchProvider,
    handleForget,
  }
}
