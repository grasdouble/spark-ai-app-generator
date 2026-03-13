import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu'
import { Sparkle, Code, Eye, ClockCounterClockwise, Lightning, SplitHorizontal, DownloadSimple, Key, PaperPlaneTilt, Plus, ClockClockwise, Trash, PushPin, Broom, FileCode, ArrowsLeftRight, SignOut } from '@phosphor-icons/react'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { useGenerationEngine } from '@/hooks/use-generation-engine'
import { useTemplateFiles } from '@/hooks/use-template-files'
import { useSuggestionsEngine } from '@/hooks/use-suggestions-engine'
import { toast } from 'sonner'
import type { Generation, Suggestion, TokenUsage } from '@/types'
import { FileTree } from '@/components/FileTree'
import { CodeViewer } from '@/components/CodeViewer'
import { SuggestionCard } from '@/components/SuggestionCard'
import { GenerationLoader } from '@/components/GenerationLoader'
import { LivePreview } from '@/components/LivePreview'
import { RefinementHistory } from '@/components/RefinementHistory'
import { RawResponseEditor, targetFromGeneration } from '@/components/RawResponseEditor'
import type { RawResponseEditorTarget } from '@/components/RawResponseEditor'
import { exportAsZip } from '@/lib/export'
import type { ModelConfig } from '@/lib/model-router'
import type { AuthenticatedUser, ProviderType } from '@/providers/types'
import { githubModelsProvider, createGitHubModelsCallLLM } from '@/providers/github-models'
import { oneMinAiProvider, create1MinAiCallLLM } from '@/providers/1minai'

const PROVIDERS = [githubModelsProvider, oneMinAiProvider]
const ENABLED_PROVIDERS = PROVIDERS.filter(p => p.info.enabled !== false)

// ── Persistence boundary ─────────────────────────────────────────────────────
// Builder tool state (history, session): useLocalStorage from '@/hooks/use-local-storage'
// Generated app state: useKV from '@github/spark/hooks' (injected into generated code via prompts)
// These two must NEVER cross — useKV in builder code would conflict with the generated app runtime.

// ── Session-storage helpers ──────────────────────────────────────────────────
// sessionStorage is preferred over cookies for client-side secrets:
//   - never sent to the server (no accidental network leakage)
//   - scoped to the tab: cleared automatically when the tab closes
//   - equally XSS-resistant as a JS-readable cookie (both require script access)
//
// Credentials are stored per-provider so that switching between providers does
// not require re-entering credentials that were already validated.
const ACTIVE_PROVIDER_KEY = 'spark_active_provider'
function credentialKey(provider: ProviderType) { return `spark_credential_${provider}` }

function saveSession(credential: string, provider: ProviderType) {
  sessionStorage.setItem(credentialKey(provider), credential)
  sessionStorage.setItem(ACTIVE_PROVIDER_KEY, provider)
}
function readSession(): { credential: string; provider: ProviderType } | null {
  try {
    const provider = sessionStorage.getItem(ACTIVE_PROVIDER_KEY) as ProviderType | null
    if (!provider) return null
    const credential = sessionStorage.getItem(credentialKey(provider))
    if (credential) return { credential, provider }
    return null
  } catch { return null }
}
function readCredentialForProvider(provider: ProviderType): string | null {
  try { return sessionStorage.getItem(credentialKey(provider)) } catch { return null }
}
function clearSessionForProvider(provider: ProviderType) {
  try {
    sessionStorage.removeItem(credentialKey(provider))
    // Clear active provider only if it matches the one being cleared
    if (sessionStorage.getItem(ACTIVE_PROVIDER_KEY) === provider) {
      sessionStorage.removeItem(ACTIVE_PROVIDER_KEY)
    }
  } catch {}
}

// ── Token usage formatting ────────────────────────────────────────────────────

function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

function TokenBadge({ usage, className = '' }: { usage: TokenUsage; className?: string }) {
  const total = usage.inputTokens + usage.outputTokens
  const label = `${formatTokenCount(usage.inputTokens)}↑ ${formatTokenCount(usage.outputTokens)}↓ (${formatTokenCount(total)} total${usage.estimated ? ', est.' : ''})`
  return (
    <span
      title={`Input: ${usage.inputTokens.toLocaleString()} tokens, Output: ${usage.outputTokens.toLocaleString()} tokens${usage.estimated ? ' (estimated)' : ''} — Model: ${usage.model}`}
      className={`inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground font-mono select-none ${className}`}
    >
      {label}
    </span>
  )
}

const EXAMPLE_PROMPTS = [
  'Todo list with categories and priorities',
  'Budget tracker with monthly charts',
  'Kanban board with columns',
  'Recipe manager with search and tags',
  'Habit tracker with daily streaks',
  'Pomodoro timer with session stats',
  'Markdown note editor with preview',
  'Flashcard quiz with spaced repetition',
  'Password generator with strength meter',
  'Expense split calculator for groups',
]

// ── History limits ───────────────────────────────────────────────────────────
/** Max non-pinned projects kept in history. Oldest unpinned items are evicted when exceeded. */
const HISTORY_MAX_UNPINNED = 10
/** Max number of projects that can be pinned simultaneously. */
const HISTORY_MAX_PINS = 2

export default function App() {
  const [user, setUser] = useState<AuthenticatedUser | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  /** Per-provider connecting state so each provider section shows its own spinner. */
  const [connectingProvider, setConnectingProvider] = useState<ProviderType | null>(null)
  /** Per-provider credential input value on the login screen. */
  const [loginInputs, setLoginInputs] = useState<Record<ProviderType, string>>({ 'github-models': '', '1minai': '' })
  /** Trigger re-render when stored credentials change (Connect / Forget). */
  const [storedCredsVersion, setStoredCredsVersion] = useState(0)
  const [prompt, setPrompt] = useState('')
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [generations, setGenerations] = useLocalStorage<Generation[]>(`spark-generations-${user?.provider ?? 'github-models'}`, [])
  const [activeTab, setActiveTab] = useState('code')
  const [modelConfigs, setModelConfigs] = useState<ModelConfig[]>([])
  const [selectedConfigId, setSelectedConfigId] = useState<string>('intermediate')
  const [isLoadingConfigs, setIsLoadingConfigs] = useState(false)
  const [refinementInput, setRefinementInput] = useState('')
  /**
   * Id of the RefinementHistoryItem currently displayed.
   * Null means "latest" (the last item in the list).
   * Set when the user rolls back to a previous version.
   * Reset to null when a new refine is applied (which truncates forward history).
   */
  const [activeHistoryItemId, setActiveHistoryItemId] = useState<string | null>(null)
  /** Id of the generation pending delete confirmation in the History dropdown. */
  const [deletingId, setDeletingId] = useState<string | null>(null)
  /** Whether the "Clear history" confirmation is shown in the History dropdown. */
  const [confirmingClear, setConfirmingClear] = useState(false)
  /** Target item currently open in the RawResponseEditor sheet. */
  const [rawEditorTarget, setRawEditorTarget] = useState<RawResponseEditorTarget | null>(null)

  // ── Template loading (Story 2.6) ────────────────────────────────────────────
  const { templateFiles, templateManifest, isLoadingTemplate } = useTemplateFiles()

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

  // Auto-restore session on first load
  useEffect(() => {
    const saved = readSession()
    if (saved) {
      connectWithCredential(saved.credential, saved.provider, true)
    }
  // Intentionally empty deps: runs only once on mount to restore session from sessionStorage.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-restore last generation when user connects AND generations are loaded for that provider
  useEffect(() => {
    if (!user || currentGeneration) return
    // Guard: ensure the generations array in state belongs to the now-connected provider.
    // Without this, a stale generations value from the previous key (e.g. 'github-models'
    // while restoring a '1minai' session) would incorrectly restore a GitHub project.
    const expectedKey = `spark-generations-${user.provider}`
    const raw = localStorage.getItem(expectedKey)
    const providerGenerations: typeof generations = raw ? JSON.parse(raw) : []
    if (providerGenerations.length > 0) {
      const last = providerGenerations[0]
      setCurrentGeneration(last)
      setPrompt(last.prompt)
      if (last.files.length > 0) setSelectedFile(last.files[0].path)
      toast.info(`Session restored: "${last.prompt.slice(0, 60)}${last.prompt.length > 60 ? '…' : ''}"`)
    }
  // Depends on [user]: re-runs when the authenticated user changes (connect / switch).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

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

  // ── callLLM — bound to the current user + model selection ────────────────────
  // Re-created when user / modelConfigs / selectedConfigId change.
  // Passed via DI to useGenerationEngine and useSuggestionsEngine.
  const callLLM = user
    ? user.provider === 'github-models'
      ? createGitHubModelsCallLLM(user, modelConfigs, selectedConfigId)
      : create1MinAiCallLLM(user, modelConfigs, selectedConfigId)
    : async () => { throw new Error('Not authenticated') }

  // ── useSuggestionsEngine hook (Story 2.6) ───────────────────────────────────
  const { suggestions, setSuggestions, generateSuggestions, isLoadingSuggestions } = useSuggestionsEngine({
    callLLM,
    modelConfigs,
    selectedConfigId,
  })

  // ── useGenerationEngine hook (Story 2.5) ────────────────────────────────────
  const {
    generate,
    refine,
    applySuggestion,
    replayResponse,
    isGenerating,
    isReplaying,
    rateLimitRetryAt,
    cancelGeneration,
    currentGeneration,
    setCurrentGeneration,
  } = useGenerationEngine({
    callLLM,
    templateFiles,
    templateManifest,
    modelConfigs,
    selectedConfigId,
    activeHistoryItemId,
    onGenerationSaved: (generation: Generation) => {
      setGenerations(prev => {
        const list = prev || []
        const exists = list.some(g => g.id === generation.id)
        if (exists) {
          return list.map(g => g.id === generation.id ? { ...generation, pinned: g.pinned } : g)
        }
        const newList = [generation, ...list]
        const pinned = newList.filter(g => g.pinned)
        const unpinned = newList.filter(g => !g.pinned)
        const trimmed = unpinned.slice(0, HISTORY_MAX_UNPINNED)
        return [...pinned, ...trimmed]
      })
      setActiveHistoryItemId(null)
      if (generation.files.length > 0) {
        setSelectedFile(generation.files[0].path)
      }
      setSuggestions([])
      generateSuggestions(generation)
    },
  })

  const handleGenerate = () => {
    if (!user) {
      toast.error('Please connect first')
      return
    }
    generate(prompt)
  }

  const handleApplySuggestion = (suggestion: Suggestion) => {
    const newPrompt = currentGeneration
      ? `${currentGeneration.prompt}\n\nImprovement: ${suggestion.title} - ${suggestion.description}`
      : prompt
    setPrompt(newPrompt)
    applySuggestion(suggestion)
  }

  const handleRefine = () => {
    if (!currentGeneration || !refinementInput.trim()) return
    const refinement = refinementInput.trim()
    setRefinementInput('')
    refine(refinement)
  }

  const handleFileEdit = (path: string, newContent: string) => {
    if (!currentGeneration) return
    const updatedFiles = currentGeneration.files.map(f =>
      f.path === path ? { ...f, content: newContent } : f
    )
    const updatedGeneration = { ...currentGeneration, files: updatedFiles }
    setCurrentGeneration(updatedGeneration)
    setGenerations(prev => (prev || []).map(g =>
      g.id === updatedGeneration.id ? updatedGeneration : g
    ))
  }

  const handleNewProject = () => {
    setCurrentGeneration(null)
    setPrompt('')
    setSuggestions([])
    setSelectedFile(null)
    setRefinementInput('')
    setActiveHistoryItemId(null)
  }

  const handleDeleteGeneration = (id: string) => {
    const target = (generations || []).find(g => g.id === id)
    if (target?.pinned) return
    setGenerations(prev => (prev || []).filter(g => g.id !== id))
    if (currentGeneration?.id === id) {
      setCurrentGeneration(null)
      setPrompt('')
      setSuggestions([])
      setSelectedFile(null)
      setRefinementInput('')
      setActiveHistoryItemId(null)
    }
    toast.success('Project deleted from history')
  }

  const handleClearHistory = () => {
    const pinnedItems = (generations || []).filter(g => g.pinned)
    const removedCount = (generations || []).filter(g => !g.pinned).length
    if (currentGeneration && !currentGeneration.pinned) {
      setCurrentGeneration(null)
      setPrompt('')
      setSuggestions([])
      setSelectedFile(null)
      setRefinementInput('')
      setActiveHistoryItemId(null)
    }
    setGenerations(pinnedItems)
    if (removedCount > 0) {
      toast.success(`History cleared — ${removedCount} project${removedCount > 1 ? 's' : ''} removed${pinnedItems.length > 0 ? `, ${pinnedItems.length} pinned kept` : ''}`)
    }
  }

  const handlePinGeneration = (id: string) => {
    setGenerations(prev => {
      const list = prev || []
      const target = list.find(g => g.id === id)
      if (!target) return list

      const isCurrentlyPinned = target.pinned
      if (!isCurrentlyPinned) {
        const pinnedCount = list.filter(g => g.pinned).length
        if (pinnedCount >= HISTORY_MAX_PINS) {
          toast.error(`You can pin at most ${HISTORY_MAX_PINS} projects`)
          return list
        }
      }

      const updated = list.map(g => g.id === id ? { ...g, pinned: !g.pinned } : g)
      const pinned = updated.filter(g => g.pinned).sort((a, b) => b.timestamp - a.timestamp)
      const unpinned = updated.filter(g => !g.pinned).sort((a, b) => b.timestamp - a.timestamp)
      toast.success(isCurrentlyPinned ? 'Project unpinned' : 'Project pinned')
      return [...pinned, ...unpinned]
    })
  }

  const handleViewGeneration = (generation: Generation) => {
    setCurrentGeneration(generation)
    setPrompt(generation.prompt)
    if (generation.files.length > 0) {
      setSelectedFile(generation.files[0].path)
    }
    setActiveHistoryItemId(null)
    setActiveTab('code')
    setSuggestions([])
  }

  const handleRollback = (item: import('@/types').RefinementHistoryItem, _index: number) => {
    if (!currentGeneration) return
    setActiveHistoryItemId(item.id)
    setCurrentGeneration(prev => prev ? { ...prev, files: item.files } : prev)
    if (item.files.length > 0) {
      setSelectedFile(item.files[0].path)
    }
    toast.success(`Viewing version: "${item.prompt.slice(0, 50)}${item.prompt.length > 50 ? '…' : ''}"`)
  }

  const resetProject = () => {
    setCurrentGeneration(null)
    setPrompt('')
    setSuggestions([])
    setSelectedFile(null)
    setRefinementInput('')
    setActiveHistoryItemId(null)
  }

  const handleDisconnect = () => {
    if (user) clearSessionForProvider(user.provider)
    setUser(null)
    setModelConfigs([])
    setStoredCredsVersion(v => v + 1)
    resetProject()
  }

  const handleSwitchProvider = async (targetType: ProviderType) => {
    resetProject()
    const saved = readCredentialForProvider(targetType)
    if (saved) {
      // Credential already saved — reconnect silently without leaving the main screen
      setModelConfigs([])
      await connectWithCredential(saved, targetType, true)
    } else {
      // No saved credential — go to login screen
      if (user) sessionStorage.removeItem(ACTIVE_PROVIDER_KEY)
      setUser(null)
      setModelConfigs([])
    }
  }

  const handleExport = async () => {
    if (!currentGeneration) return
    try {
      await exportAsZip(currentGeneration)
      toast.success('Application exported successfully!')
    } catch (error) {
      console.error('Export error:', error)
      toast.error('Failed to export application')
    }
  }

  if (!user) {
    // storedCredsVersion is read here so React re-renders when it changes
    void storedCredsVersion
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="w-full max-w-md p-8 text-center space-y-6 glow-accent">
          <div className="flex justify-center">
            <div className="w-16 h-16 bg-accent rounded-full flex items-center justify-center">
              <Sparkle size={32} weight="duotone" className="text-accent-foreground" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-3xl font-bold tracking-tight">Spark</h1>
            <p className="text-muted-foreground">
              AI-powered application generator
            </p>
          </div>

          {/* Provider tabs */}
          <Tabs defaultValue={ENABLED_PROVIDERS[0].info.type}>
            <TabsList className="w-full">
              {ENABLED_PROVIDERS.map(provider => (
                <TabsTrigger key={provider.info.type} value={provider.info.type} className="flex-1">
                  {provider.info.name}
                </TabsTrigger>
              ))}
            </TabsList>

            {ENABLED_PROVIDERS.map(provider => {
              const savedCred = readCredentialForProvider(provider.info.type)
              const isThisConnecting = connectingProvider === provider.info.type

              return (
                <TabsContent key={provider.info.type} value={provider.info.type} className="mt-4">
                  {savedCred ? (
                    // Credential already stored — show Connect / Forget buttons
                    <div className="space-y-3 text-left">
                      <p className="text-sm text-muted-foreground">
                        A credential is already saved for {provider.info.name}.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          className="flex-1 gradient-accent"
                          size="lg"
                          disabled={isConnecting}
                          onClick={() => connectWithCredential(savedCred, provider.info.type, false)}
                        >
                          {isThisConnecting ? (
                            <>
                              <div className="w-4 h-4 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
                              Connecting…
                            </>
                          ) : (
                            <>
                              <Key size={18} weight="bold" className="mr-2" />
                              Connect
                            </>
                          )}
                        </Button>
                        <Button
                          variant="outline"
                          size="lg"
                          disabled={isConnecting}
                          onClick={() => {
                            clearSessionForProvider(provider.info.type)
                            setStoredCredsVersion(v => v + 1)
                          }}
                        >
                          Forget
                        </Button>
                      </div>
                    </div>
                  ) : (
                    // No credential saved — show input form
                    <div className="space-y-3 text-left">
                      <div className="space-y-1.5">
                        <label className="text-sm font-medium">
                          {provider.info.credentialLabel}
                        </label>
                        <Input
                          type="password"
                          placeholder={provider.info.credentialPlaceholder}
                          value={loginInputs[provider.info.type]}
                          onChange={(e) => setLoginInputs(prev => ({ ...prev, [provider.info.type]: e.target.value }))}
                          onKeyDown={(e) => e.key === 'Enter' && handleConnectProvider(provider.info.type)}
                          autoFocus
                        />
                        <p className="text-xs text-muted-foreground">
                          {provider.info.credentialHint}
                        </p>
                      </div>
                      <Button
                        className="w-full gradient-accent"
                        size="lg"
                        disabled={isConnecting || !loginInputs[provider.info.type].trim()}
                        onClick={() => handleConnectProvider(provider.info.type)}
                      >
                        {isThisConnecting ? (
                          <>
                            <div className="w-4 h-4 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
                            Connecting…
                          </>
                        ) : (
                          <>
                            <Key size={18} weight="bold" className="mr-2" />
                            Connect with {provider.info.credentialLabel}
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </TabsContent>
              )
            })}
          </Tabs>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-accent rounded-lg flex items-center justify-center">
              <Sparkle size={24} weight="duotone" className="text-accent-foreground" />
            </div>
            <h1 className="text-xl font-bold tracking-tight">Spark</h1>
          </div>
          <div className="flex items-center gap-3">
            {(generations && generations.length > 0) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isGenerating}
                    className="gap-1.5"
                  >
                    <ClockClockwise size={15} weight="bold" />
                    History
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[440px] max-h-[500px] overflow-y-auto">
                  <DropdownMenuLabel className="flex items-center justify-between">
                    <span>Project History</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {(generations || []).filter(g => !g.pinned).length}/{HISTORY_MAX_UNPINNED} · {(generations || []).filter(g => g.pinned).length}/{HISTORY_MAX_PINS} pinned
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {generations.map((gen) => (
                    <DropdownMenuItem
                      key={gen.id}
                      onSelect={(e) => e.preventDefault()}
                      className="flex flex-col items-start gap-1 py-3 cursor-pointer focus:bg-accent/10"
                    >
                      <div className="flex items-center gap-2 w-full">
                        {gen.pinned
                          ? <PushPin size={14} weight="fill" className="text-amber-500 shrink-0" />
                          : <Code size={14} weight="duotone" className="text-muted-foreground shrink-0" />
                        }
                        <span
                          className="text-sm font-medium truncate flex-1"
                          onClick={() => { handleViewGeneration(gen); setDeletingId(null) }}
                        >
                          {gen.prompt.slice(0, 50)}{gen.prompt.length > 50 ? '...' : ''}
                        </span>
                        {currentGeneration?.id === gen.id && (
                          <span className="text-xs px-1.5 py-0.5 bg-accent text-accent-foreground rounded shrink-0">Current</span>
                        )}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDeletingId(null); handlePinGeneration(gen.id) }}
                            className={`p-1 rounded transition-colors ${gen.pinned ? 'text-amber-500 hover:text-amber-600 hover:bg-amber-500/10' : 'text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10'}`}
                            title={gen.pinned ? 'Unpin project' : 'Pin project'}
                          >
                            <PushPin size={14} weight={gen.pinned ? 'fill' : 'bold'} />
                          </button>
                          {!gen.pinned && (
                            deletingId === gen.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); handleDeleteGeneration(gen.id); setDeletingId(null) }}
                                  className="text-xs px-2 py-0.5 rounded bg-destructive text-destructive-foreground hover:bg-destructive/80 transition-colors"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setDeletingId(null) }}
                                  className="text-xs px-2 py-0.5 rounded bg-muted hover:bg-muted/80 transition-colors"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setDeletingId(gen.id) }}
                                className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                title="Delete project"
                              >
                                <Trash size={14} weight="bold" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                      <div
                        className="flex items-center gap-2 text-xs text-muted-foreground pl-6 w-full"
                        onClick={() => { handleViewGeneration(gen); setDeletingId(null) }}
                      >
                        <span>{new Date(gen.timestamp).toLocaleDateString()}</span>
                        <span>•</span>
                        <span>{gen.files.length} files</span>
                        {gen.pinned && <span className="text-amber-500 font-medium">Pinned</span>}
                      </div>
                    </DropdownMenuItem>
                  ))}
                  {(generations || []).some(g => !g.pinned) && (
                    <>
                      <DropdownMenuSeparator />
                      <div className="px-2 py-2">
                        {confirmingClear ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-muted-foreground">Remove all unpinned projects?</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); handleClearHistory(); setConfirmingClear(false) }}
                                className="text-xs px-2 py-1 rounded bg-destructive text-destructive-foreground hover:bg-destructive/80 transition-colors"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setConfirmingClear(false) }}
                                className="text-xs px-2 py-1 rounded bg-muted hover:bg-muted/80 transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDeletingId(null); setConfirmingClear(true) }}
                            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive transition-colors w-full"
                          >
                            <Broom size={13} weight="bold" />
                            Clear history
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {currentGeneration && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleNewProject}
                disabled={isGenerating}
                className="gap-1.5"
              >
                <Plus size={15} weight="bold" />
                New project
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-accent/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Avatar>
                    <AvatarImage src={user.avatar_url} alt={user.login} />
                    <AvatarFallback>{user.login[0].toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col items-start">
                    <span className="text-sm font-medium leading-tight">{user.login}</span>
                    <span className="text-xs text-muted-foreground leading-tight flex items-center gap-1">
                      <Key size={10} /> {PROVIDERS.find(p => p.info.type === user.provider)?.info.name ?? user.provider}
                    </span>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Signed in via {PROVIDERS.find(p => p.info.type === user.provider)?.info.name ?? user.provider}
                </DropdownMenuLabel>
                {currentGeneration?.sessionTokenUsage && (
                  <>
                    <DropdownMenuSeparator />
                    <div className="px-2 py-1.5">
                      <p className="text-[10px] text-muted-foreground mb-1">Session tokens</p>
                      <TokenBadge usage={currentGeneration.sessionTokenUsage} />
                    </div>
                  </>
                )}
                <DropdownMenuSeparator />
                {ENABLED_PROVIDERS.filter(p => p.info.type !== user.provider).map(p => (
                  <DropdownMenuItem
                    key={p.info.type}
                    onClick={() => handleSwitchProvider(p.info.type)}
                    className="gap-2 cursor-pointer"
                  >
                    <ArrowsLeftRight size={14} weight="bold" />
                    Switch to {p.info.name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleDisconnect}
                  className="gap-2 cursor-pointer text-destructive focus:text-destructive"
                >
                  <SignOut size={14} weight="bold" />
                  Disconnect
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <main className="flex-1 container mx-auto px-4 py-6 space-y-6">
        <Card className="p-6 space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium tracking-wide uppercase text-muted-foreground">
              Describe your application
            </label>
            <Textarea
              id="prompt-input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Build a todo list app with categories and due dates..."
              className="min-h-[120px] resize-none text-base"
              disabled={isGenerating}
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {EXAMPLE_PROMPTS.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPrompt(p)}
                  disabled={isGenerating}
                  className="text-xs px-2.5 py-1 rounded-full bg-muted hover:bg-accent/20 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
                <label className="text-sm text-muted-foreground whitespace-nowrap">AI Model</label>
                <Select value={selectedConfigId} onValueChange={setSelectedConfigId} disabled={isLoadingConfigs}>
                  <SelectTrigger className="w-64">
                    <SelectValue placeholder={isLoadingConfigs ? 'Loading configs…' : 'Select quality'} />
                  </SelectTrigger>
                  <SelectContent>
                    {modelConfigs.map(c => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                        {c.description && (
                          <span className="ml-1.5 text-xs text-muted-foreground">— {c.description}</span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
          </div>
          <Button
            onClick={handleGenerate}
            disabled={isGenerating || !prompt.trim() || isLoadingTemplate}
            className="w-full gradient-accent"
            size="lg"
          >
            {isGenerating ? (
              <>
                <div className="w-5 h-5 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
                Generating...
              </>
            ) : isLoadingTemplate ? (
              <>
                <div className="w-5 h-5 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
                Loading template...
              </>
            ) : (
              <>
                <Sparkle size={20} weight="bold" className="mr-2" />
                Generate Application
              </>
            )}
          </Button>
        </Card>

        {isGenerating && (
          <GenerationLoader
            mode={currentGeneration ? 'refine' : 'generate'}
            rateLimitRetryAt={rateLimitRetryAt}
            onCancel={rateLimitRetryAt != null ? cancelGeneration : undefined}
          />
        )}

        {currentGeneration && (
          <div className="space-y-4">
            <Card className="p-4">
              <div className="flex gap-2">
                <Input
                  placeholder="Refine your app... (e.g. 'add dark mode', 'show data as a chart')"
                  value={refinementInput}
                  onChange={(e) => setRefinementInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !isGenerating && handleRefine()}
                  disabled={isGenerating}
                />
                <Button
                  onClick={handleRefine}
                  disabled={isGenerating || !refinementInput.trim()}
                  size="sm"
                  className="gap-1.5 gradient-accent shrink-0"
                >
                  <PaperPlaneTilt size={15} weight="bold" />
                  Refine
                </Button>
              </div>
            </Card>
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Lightning size={16} weight="fill" className="text-accent" />
                    <span className="text-sm font-medium text-muted-foreground">Suggested improvements</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isGenerating || isLoadingSuggestions}
                    onClick={() => {
                      if (!currentGeneration) return
                      setSuggestions([])
                      generateSuggestions(currentGeneration)
                    }}
                    className="gap-1.5 text-muted-foreground hover:text-foreground"
                  >
                    {isLoadingSuggestions ? (
                      <div className="w-3.5 h-3.5 border-2 border-current/20 border-t-current rounded-full animate-spin" />
                    ) : (
                      <ClockClockwise size={14} weight="bold" />
                    )}
                    {isLoadingSuggestions ? 'Generating…' : suggestions.length > 0 ? 'Regenerate' : 'Generate suggestions'}
                  </Button>
                </div>
                {isLoadingSuggestions && suggestions.length === 0 ? (
                  <div className="grid md:grid-cols-3 gap-3">
                    {[1, 2, 3].map(i => (
                      <Card key={i} className="p-5 h-[130px] animate-pulse bg-muted/40" />
                    ))}
                  </div>
                ) : suggestions.length > 0 ? (
                  <div className="grid md:grid-cols-3 gap-3">
                    {suggestions.map(suggestion => (
                      <SuggestionCard
                        key={suggestion.id}
                        suggestion={suggestion}
                        onApply={handleApplySuggestion}
                        disabled={isGenerating}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
          </div>
        )}

        {currentGeneration && (
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <div className="flex items-center justify-between mb-4">
              <TabsList className="grid w-full max-w-2xl grid-cols-4">
                <TabsTrigger value="code">
                  <Code size={18} weight="duotone" className="mr-2" />
                  Code
                </TabsTrigger>
                <TabsTrigger value="preview">
                  <Eye size={18} weight="duotone" className="mr-2" />
                  Preview
                </TabsTrigger>
                <TabsTrigger value="split">
                  <SplitHorizontal size={18} weight="duotone" className="mr-2" />
                  Split
                </TabsTrigger>
                <TabsTrigger value="history">
                  <ClockCounterClockwise size={18} weight="duotone" className="mr-2" />
                  History
                </TabsTrigger>
              </TabsList>
              <div className="flex items-center gap-2 ml-4">
                {currentGeneration?.sessionTokenUsage && (
                  <TokenBadge usage={currentGeneration.sessionTokenUsage} />
                )}
                {currentGeneration?.rawResponse && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      const target = targetFromGeneration(currentGeneration)
                      if (target) setRawEditorTarget(target)
                    }}
                    disabled={isGenerating || isReplaying}
                    title="Inspect and replay the raw LLM response"
                  >
                    <FileCode size={18} weight="bold" className="mr-2" />
                    Raw response
                  </Button>
                )}
                <Button
                  onClick={handleExport}
                  variant="outline"
                >
                  <DownloadSimple size={18} weight="bold" className="mr-2" />
                  Export ZIP
                </Button>
              </div>
            </div>

            <TabsContent value="code" className="mt-6">
              <Card className="overflow-hidden">
                <ResizablePanelGroup direction="horizontal" className="h-[700px]">
                  <ResizablePanel defaultSize={25} minSize={15} maxSize={40}>
                    <div className="bg-card/50 flex flex-col h-full">
                      <div className="p-4 border-b border-border shrink-0">
                        <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
                          <Code size={16} weight="duotone" />
                          Files
                        </h3>
                      </div>
                      <ScrollArea className="flex-1">
                        <FileTree
                          files={currentGeneration.files}
                          selectedFile={selectedFile}
                          onSelectFile={setSelectedFile}
                        />
                      </ScrollArea>
                    </div>
                  </ResizablePanel>
                  <ResizableHandle withHandle />
                  <ResizablePanel defaultSize={75}>
                    <div className="flex-1 min-w-0 overflow-hidden flex flex-col h-full">
                      {selectedFile ? (
                        <CodeViewer
                          file={currentGeneration.files.find(f => f.path === selectedFile)!}
                          onSave={(newContent) => handleFileEdit(selectedFile, newContent)}
                        />
                      ) : (
                        <div className="h-full flex items-center justify-center text-muted-foreground">
                          Select a file to view its contents
                        </div>
                      )}
                    </div>
                  </ResizablePanel>
                </ResizablePanelGroup>
              </Card>
            </TabsContent>

            <TabsContent value="preview" className="mt-6">
              <Card className="overflow-hidden h-[700px]">
                <LivePreview files={currentGeneration.files} />
              </Card>
            </TabsContent>

            <TabsContent value="split" className="mt-6">
              <div className="grid lg:grid-cols-2 gap-4 h-[700px]">
                <Card className="overflow-hidden flex flex-col">
                  <div className="flex items-center justify-between p-4 border-b border-border bg-card/50">
                    <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
                      <Code size={18} weight="duotone" />
                      Code
                    </h3>
                  </div>
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div className="shrink-0 max-h-[200px] overflow-y-auto border-b border-border">
                      <FileTree
                        files={currentGeneration.files}
                        selectedFile={selectedFile}
                        onSelectFile={setSelectedFile}
                      />
                    </div>
                    <div className="flex-1 min-h-0 overflow-hidden">
                      {selectedFile ? (
                        <CodeViewer
                          file={currentGeneration.files.find(f => f.path === selectedFile)!}
                          onSave={(newContent) => handleFileEdit(selectedFile, newContent)}
                        />
                      ) : (
                        <div className="h-full flex items-center justify-center text-muted-foreground">
                          Select a file to view its contents
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
                <Card className="overflow-hidden">
                  <LivePreview files={currentGeneration.files} />
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="history" className="mt-6">
              <RefinementHistory
                items={currentGeneration?.refinementHistory || []}
                activeItemId={activeHistoryItemId ?? currentGeneration?.refinementHistory?.at(-1)?.id}
                onNavigate={handleRollback}
                onOpenRawEditor={setRawEditorTarget}
              />
            </TabsContent>
          </Tabs>
        )}

        {!currentGeneration && !isGenerating && (
          <Card className="p-12 text-center space-y-4">
            <Sparkle size={64} weight="duotone" className="mx-auto text-muted-foreground animate-pulse-glow" />
            <div className="space-y-2">
              <h3 className="text-xl font-semibold">Ready to create</h3>
              <p className="text-muted-foreground max-w-md mx-auto">
                Enter a description above and click Generate to create your application with AI
              </p>
            </div>
          </Card>
        )}
      </main>

      <RawResponseEditor
        open={rawEditorTarget !== null}
        onOpenChange={(open) => { if (!open) setRawEditorTarget(null) }}
        target={rawEditorTarget}
        onReplay={replayResponse}
        isReplaying={isReplaying}
      />
    </div>
  )
}
