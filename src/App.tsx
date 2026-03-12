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
import { Sparkle, Code, Eye, ClockCounterClockwise, Lightning, SplitHorizontal, DownloadSimple, Key, PaperPlaneTilt, Plus, ClockClockwise, Trash, PushPin, Broom, FileCode } from '@phosphor-icons/react'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { useGenerationEngine } from '@/hooks/use-generation-engine'
import { useTemplateFiles } from '@/hooks/use-template-files'
import { useSuggestionsEngine } from '@/hooks/use-suggestions-engine'
import { toast } from 'sonner'
import type { Generation, Suggestion, GitHubUser, CallLLMOptions } from '@/types'
import { FileTree } from '@/components/FileTree'
import { CodeViewer } from '@/components/CodeViewer'
import { SuggestionCard } from '@/components/SuggestionCard'
import { GenerationLoader } from '@/components/GenerationLoader'
import { LivePreview } from '@/components/LivePreview'
import { RefinementHistory } from '@/components/RefinementHistory'
import { RawResponseEditor, targetFromHistoryItem, targetFromGeneration } from '@/components/RawResponseEditor'
import type { RawResponseEditorTarget } from '@/components/RawResponseEditor'
import { exportAsZip } from '@/lib/export'
import { computeBackoffMs } from '@/lib/retry'
import type { ModelConfig } from '@/lib/model-router'
import { resolveModelId } from '@/lib/model-router'

// ── Persistence boundary ─────────────────────────────────────────────────────
// Builder tool state (history, session): useLocalStorage from '@/hooks/use-local-storage'
// Generated app state: useKV from '@github/spark/hooks' (injected into generated code via prompts)
// These two must NEVER cross — useKV in builder code would conflict with the generated app runtime.

// ── PAT sessionStorage helpers ──────────────────────────────────────────────
// sessionStorage is preferred over cookies for client-side secrets:
//   - never sent to the server (no accidental network leakage)
//   - scoped to the tab: cleared automatically when the tab closes
//   - equally XSS-resistant as a JS-readable cookie (both require script access)
const PAT_KEY = 'spark_pat'
function savePATSession(token: string) {
  sessionStorage.setItem(PAT_KEY, token)
}
function readPATSession(): string | null {
  try { return sessionStorage.getItem(PAT_KEY) } catch { return null }
}
function clearPATSession() {
  try { sessionStorage.removeItem(PAT_KEY) } catch {}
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

// ── callLLM retry policy ─────────────────────────────────────────────────────
// Centralised here so tests and Story 4.4 / Epic 6 can reference them.
const CALL_LLM_MAX_RETRIES = 3
const CALL_LLM_BASE_DELAY_MS = 1000
// 5xx status codes that are transient and safe to retry (excludes 4xx client errors)
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504])

export default function App() {
  const [user, setUser] = useState<GitHubUser | null>(null)
  const [pat, setPat] = useState('')
  const [isConnectingPAT, setIsConnectingPAT] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [generations, setGenerations] = useLocalStorage<Generation[]>('spark-generations', [])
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

  const connectWithPAT = async (token: string, silent = false) => {
    setIsConnectingPAT(true)
    try {
      const response = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `token ${token}`,
          Accept: 'application/vnd.github.v3+json',
        },
      })
      if (!response.ok) {
        clearPATSession()
        throw new Error(
          response.status === 401
            ? 'Invalid token or insufficient permissions'
            : `GitHub API error: ${response.status}`
        )
      }
      const userData = await response.json()
      setUser({
        login: userData.login,
        avatar_url: userData.avatar_url,
        name: userData.name || userData.login,
        email: userData.email ?? undefined,
        pat: token,
      })
      savePATSession(token)
      if (!silent) toast.success('Connected to GitHub!')
      loadModelConfigs()
    } catch (error) {
      if (!silent) toast.error(error instanceof Error ? error.message : 'Failed to connect to GitHub')
    } finally {
      setIsConnectingPAT(false)
    }
  }

  const handlePATConnect = async () => {
    if (!pat.trim()) {
      toast.error('Please enter a Personal Access Token')
      return
    }
    await connectWithPAT(pat)
  }

  // Auto-restore PAT from session cookie on first load
  useEffect(() => {
    const saved = readPATSession()
    if (saved) {
      setPat(saved)
      connectWithPAT(saved, true)
    }
  // Intentionally empty deps: runs only once on mount to restore PAT from sessionStorage.
  // connectWithPAT is intentionally excluded — it is stable but would cause an infinite loop
  // if included because it calls setUser which triggers re-renders.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-restore last generation when user connects and history exists
  useEffect(() => {
    if (!user || currentGeneration) return
    if (generations && generations.length > 0) {
      const last = generations[0]
      setCurrentGeneration(last)
      setPrompt(last.prompt)
      if (last.files.length > 0) setSelectedFile(last.files[0].path)
      toast.info(`Session restored: "${last.prompt.slice(0, 60)}${last.prompt.length > 60 ? '…' : ''}"`)
    }
  // Intentionally depends only on [user]: runs when the user connects, restores last session.
  // generations and currentGeneration are intentionally excluded — we only want to restore once
  // on login, not re-run every time the user edits their history.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const loadModelConfigs = async () => {
    setIsLoadingConfigs(true)
    try {
      const res = await fetch('/model-configs.json')
      if (!res.ok) throw new Error(`Failed to fetch model configs: ${res.status}`)
      const data: ModelConfig[] = await res.json()
      setModelConfigs(data)
    } catch (error) {
      console.error('Failed to load model configs:', error)
      toast.error('Failed to load model configurations')
    } finally {
      setIsLoadingConfigs(false)
    }
  }

  const callLLM = async ({
    mode,
    messages,
    onChunk,
    task,
    onRateLimit,
    signal,
  }: CallLLMOptions): Promise<string> => {
    // Resolve model ID from the selected config + task
    const resolvedId = task ? resolveModelId(modelConfigs, selectedConfigId, task) : ''
    if (!resolvedId) throw new Error('Please select a model')
    const useStream = mode === 'streaming'
    const supportsJsonFormat = mode === 'json' && !useStream && resolvedId.toLowerCase().includes('openai')

    const startMs = performance.now()

    for (let attempt = 0; attempt <= CALL_LLM_MAX_RETRIES; attempt++) {
      const res = await fetch('https://models.github.ai/inference/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user!.pat}`,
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
          console.error('callLLM failed', { model: resolvedId, status: res.status, durationMs })
          throw new Error(
            res.status === 429
              ? 'Rate limited: max retries exceeded after 3 attempts'
              : `Server error ${res.status}: max retries exceeded after 3 attempts`,
          )
        }
        const retryAfterHeader = res.headers.get('Retry-After')
        const waitMs = computeBackoffMs(attempt, retryAfterHeader, CALL_LLM_BASE_DELAY_MS)
        onRateLimit?.(waitMs, attempt)
        // Abortable backoff: rejects immediately if signal fires during the wait
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, waitMs)
          signal?.addEventListener('abort', () => {
            clearTimeout(timer)
            reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
          }, { once: true })
        })
        continue
      }

      if (!res.ok) {
        const durationMs = Math.round(performance.now() - startMs)
        const text = await res.text().catch(() => res.statusText)
        // Estimate tokens sent (rough approximation: 1 token ≈ 4 chars)
        const bodyStr = JSON.stringify({ model: resolvedId, messages, stream: useStream })
        const estimatedTokens = Math.round(bodyStr.length / 4)
        // Parse structured error if available (e.g. tokens_limit_reached)
        let parsedError: { code?: string; message?: string; details?: string } = {}
        try { parsedError = JSON.parse(text)?.error ?? {} } catch { /* raw text fallback */ }
        if (parsedError.code === 'tokens_limit_reached') {
          // Extract the model token limit from the error message, e.g. "Max size: 8000 tokens."
          const limitMatch = parsedError.message?.match(/Max size:\s*([\d,]+)\s*tokens/i)
          const modelLimit = limitMatch ? parseInt(limitMatch[1].replace(',', ''), 10) : '?'
          console.error('[callLLM] tokens_limit_reached', {
            model: resolvedId,
            estimatedTokensSent: estimatedTokens,
            modelLimit,
            overshootBy: typeof modelLimit === 'number' ? estimatedTokens - modelLimit : '?',
            status: res.status,
            durationMs,
          })
        } else {
          console.error('callLLM failed', { model: resolvedId, status: res.status, estimatedTokensSent: estimatedTokens, durationMs })
        }
        throw new Error(`GitHub Models error ${res.status}: ${text}`)
      }

      if (!useStream) {
        const data = await res.json()
        return data.choices[0].message.content as string
      }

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
            // Malformed SSE chunk — not all data: lines are valid JSON (e.g. [DONE])
            console.warn('[callLLM] SSE parse error, skipping chunk:', (e as Error).message)
          }
        }
      }
      return fullContent
    }

    throw new Error('callLLM: unreachable')
  }

  // ── useSuggestionsEngine hook (Story 2.6) ───────────────────────────────────
  // Encapsulates suggestion generation with 3s cooldown + parseSuggestions (Story 2.7).
  // callLLM is passed here because it depends on user.pat + selectedModel + models.
  // modelConfigs + selectedConfigId passed for model routing (Story 6.x).
  const { suggestions, setSuggestions, generateSuggestions, isLoadingSuggestions } = useSuggestionsEngine({
    callLLM,
    modelConfigs,
    selectedConfigId,
  })

  // ── useGenerationEngine hook (Story 2.5) ────────────────────────────────────
  // Extracts all LLM orchestration logic from App.tsx.
  // callLLM stays here (needs user.pat + selectedModel + models state).
  // templateFiles provided by useTemplateFiles() (Story 2.6).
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
          // Refine of existing project → update in place (preserve pinned flag)
          return list.map(g => g.id === generation.id ? { ...generation, pinned: g.pinned } : g)
        }
        // New generation → prepend, then enforce cap on unpinned items
        const newList = [generation, ...list]
        const pinned = newList.filter(g => g.pinned)
        const unpinned = newList.filter(g => !g.pinned)
        // Keep only the HISTORY_MAX_UNPINNED most recent unpinned entries
        const trimmed = unpinned.slice(0, HISTORY_MAX_UNPINNED)
        // Pinned items always come first
        return [...pinned, ...trimmed]
      })
      // A new refine was applied — reset to "latest" view
      setActiveHistoryItemId(null)
      // Select the first file of each new generation so the code viewer is populated
      if (generation.files.length > 0) {
        setSelectedFile(generation.files[0].path)
      }
      // Clear suggestions while the new generation is settling;
      // generateSuggestions fires in the background via useSuggestionsEngine (Story 2.6)
      setSuggestions([])
      // Fire suggestions in the background after generation completes
      generateSuggestions(generation)
    },
  })

  const handleGenerate = () => {
    if (!user) {
      toast.error('Please connect to GitHub first')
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
    if (target?.pinned) return // pinned projects cannot be deleted
    setGenerations(prev => (prev || []).filter(g => g.id !== id))
    // If the deleted project is the currently displayed one, reset the workspace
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
    // Reset workspace if the current project is among the cleared ones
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
        // Trying to pin: check if limit is reached
        const pinnedCount = list.filter(g => g.pinned).length
        if (pinnedCount >= HISTORY_MAX_PINS) {
          toast.error(`You can pin at most ${HISTORY_MAX_PINS} projects`)
          return list
        }
      }

      const updated = list.map(g => g.id === id ? { ...g, pinned: !g.pinned } : g)
      // Re-sort: pinned first, then by timestamp descending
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
    // Clear stale suggestions from the previous project — user can regenerate on demand
    setSuggestions([])
  }

  const handleRollback = (item: import('@/types').RefinementHistoryItem, _index: number) => {
    if (!currentGeneration) return
    // Move the cursor — do NOT truncate refinementHistory yet.
    // Truncation only happens when the user submits a new refine from this point.
    setActiveHistoryItemId(item.id)
    // Restore the files snapshot for display (code viewer + preview)
    setCurrentGeneration(prev => prev ? { ...prev, files: item.files } : prev)
    if (item.files.length > 0) {
      setSelectedFile(item.files[0].path)
    }
    toast.success(`Viewing version: "${item.prompt.slice(0, 50)}${item.prompt.length > 50 ? '…' : ''}"`)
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
          <div className="space-y-3 text-left">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                Personal Access Token
              </label>
              <Input
                type="password"
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                value={pat}
                onChange={(e) => setPat(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handlePATConnect()}
                autoFocus
              />
              <p className="text-xs text-muted-foreground">
                Scopes requis&nbsp;: <code>read:user</code>, <code>models:read</code>
              </p>
              <p className="text-xs text-muted-foreground">
                Un abonnement <strong>GitHub Copilot</strong> est nécessaire pour accéder aux modèles IA.
              </p>
            </div>
            <Button
              className="w-full gradient-accent"
              size="lg"
              disabled={isConnectingPAT || !pat.trim()}
              onClick={handlePATConnect}
            >
              {isConnectingPAT ? (
                <>
                  <div className="w-4 h-4 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
                  Connecting…
                </>
              ) : (
                <>
                  <Key size={20} weight="bold" className="mr-2" />
                  Connect with PAT
                </>
              )}
            </Button>
          </div>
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
                        {/* Action buttons — pin always visible; delete blocked on pinned items */}
                        <div className="flex items-center gap-1 shrink-0">
                          {/* Pin / unpin button */}
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDeletingId(null); handlePinGeneration(gen.id) }}
                            className={`p-1 rounded transition-colors ${gen.pinned ? 'text-amber-500 hover:text-amber-600 hover:bg-amber-500/10' : 'text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10'}`}
                            title={gen.pinned ? 'Unpin project' : 'Pin project'}
                          >
                            <PushPin size={14} weight={gen.pinned ? 'fill' : 'bold'} />
                          </button>
                          {/* Delete — only shown for unpinned items */}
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
                  {/* Footer — clear unpinned history */}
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
            <Avatar>
              <AvatarImage src={user.avatar_url} alt={user.login} />
              <AvatarFallback>{user.login[0].toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="flex flex-col items-start">
              <span className="text-sm font-medium leading-tight">{user.login}</span>
              <span className="text-xs text-muted-foreground leading-tight flex items-center gap-1">
                <Key size={10} /> PAT
              </span>
            </div>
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
