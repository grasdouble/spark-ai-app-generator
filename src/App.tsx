import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sparkle, Code, Eye, ClockCounterClockwise, Lightning, SplitHorizontal, DownloadSimple, Key, PaperPlaneTilt, Plus } from '@phosphor-icons/react'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { useGenerationEngine } from '@/hooks/use-generation-engine'
import { useTemplateFiles } from '@/hooks/use-template-files'
import { useSuggestionsEngine } from '@/hooks/use-suggestions-engine'
import { toast } from 'sonner'
import type { Generation, Suggestion, GitHubUser, CallLLMOptions } from '@/types'
import { FileTree } from '@/components/FileTree'
import { CodeViewer } from '@/components/CodeViewer'
import { SuggestionCard } from '@/components/SuggestionCard'
import { GenerationHistory } from '@/components/GenerationHistory'
import { LivePreview } from '@/components/LivePreview'
import { exportAsZip } from '@/lib/export'
import { computeBackoffMs } from '@/lib/retry'
import { selectModel } from '@/lib/model-router'

// ── Persistence boundary ─────────────────────────────────────────────────────
// Builder tool state (history, session): useLocalStorage from '@/hooks/use-local-storage'
// Generated app state: useKV from '@github/spark/hooks' (injected into generated code via prompts)
// These two must NEVER cross — useKV in builder code would conflict with the generated app runtime.

interface CatalogModel {
  id: string
  name: string
  publisher: string
}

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

// ── Models localStorage cache (TTL: 24 h) ───────────────────────────────────
const MODELS_CACHE_KEY = 'spark_models_cache'
const MODELS_CACHE_TTL = 24 * 60 * 60 * 1000
interface ModelsCache { data: CatalogModel[]; ts: number }
function saveModelsCache(models: CatalogModel[]) {
  try { localStorage.setItem(MODELS_CACHE_KEY, JSON.stringify({ data: models, ts: Date.now() })) } catch {}
}
function readModelsCache(): CatalogModel[] | null {
  try {
    const raw = localStorage.getItem(MODELS_CACHE_KEY)
    if (!raw) return null
    const cache: ModelsCache = JSON.parse(raw)
    if (Date.now() - cache.ts > MODELS_CACHE_TTL) { localStorage.removeItem(MODELS_CACHE_KEY); return null }
    return cache.data
  } catch { return null }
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
  const [models, setModels] = useState<CatalogModel[]>([])
  const [isLoadingModels, setIsLoadingModels] = useState(false)
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [customModelId, setCustomModelId] = useState('')
  const [refinementInput, setRefinementInput] = useState('')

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
      fetchModels(token)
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

  const fetchModels = async (token: string) => {
    // Serve from cache if fresh (avoids a network round-trip on every page load)
    const cached = readModelsCache()
    if (cached && cached.length > 0) {
      setModels(cached)
      setSelectedModel(cached[0].id)
      return
    }
    setIsLoadingModels(true)
    try {
      const res = await fetch('/github-models-proxy/catalog/models', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      })
      if (!res.ok) throw new Error(`Failed to fetch models: ${res.status}`)
      const data: CatalogModel[] = await res.json()
      saveModelsCache(data)
      setModels(data)
      if (data.length > 0) setSelectedModel(data[0].id)
    } catch (error) {
      console.error('Failed to fetch models:', error)
      toast.error('Failed to load model catalog')
    } finally {
      setIsLoadingModels(false)
    }
  }

  const callLLM = async ({
    mode,
    messages,
    onChunk,
    task,
  }: CallLLMOptions): Promise<string> => {
    // Resolution order (Story 6.3):
    // 1. selectedModel === 'custom' → use customModelId (explicit user override)
    // 2. selectedModel is set       → use selectedModel (user UI selection wins)
    // 3. task is provided           → use selectModel(task, models) as router fallback
    // If resolvedId is empty after all branches → throw (no model available)
    const resolvedId = selectedModel === 'custom'
      ? customModelId.trim()
      : selectedModel || (task ? selectModel(task, models) : '')
    if (!resolvedId) throw new Error('Please select a model')
    const modelDef = models.find(m => m.id === resolvedId)
    const useStream = mode === 'streaming'
    const supportsJsonFormat = mode === 'json' && !useStream && (modelDef?.publisher?.toLowerCase().includes('openai') ?? false)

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
        await new Promise(resolve => setTimeout(resolve, waitMs))
        continue
      }

      if (!res.ok) {
        const durationMs = Math.round(performance.now() - startMs)
        const text = await res.text().catch(() => res.statusText)
        console.error('callLLM failed', { model: resolvedId, status: res.status, durationMs })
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
  // availableModels + selectedModel passed for model routing observability (Story 6.3).
  const { suggestions, setSuggestions, generateSuggestions } = useSuggestionsEngine({
    callLLM,
    availableModels: models,
    selectedModel,
  })

  // ── useGenerationEngine hook (Story 2.5) ────────────────────────────────────
  // Extracts all LLM orchestration logic from App.tsx.
  // callLLM stays here (needs user.pat + selectedModel + models state).
  // templateFiles provided by useTemplateFiles() (Story 2.6).
  // onGenerationSaved persists to localStorage and handles post-generation UI.
  // availableModels + selectedModel passed for model routing observability (Story 6.3).
  const {
    generate,
    refine,
    applySuggestion,
    isGenerating,
    streamingContent,
    currentGeneration,
    setCurrentGeneration,
  } = useGenerationEngine({
    callLLM,
    templateFiles,
    templateManifest,
    availableModels: models,
    selectedModel,
    onGenerationSaved: (generation: Generation) => {
      setGenerations(prev => [generation, ...(prev || [])])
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
  }

  const handleContinueGeneration = (generation: Generation) => {
    setCurrentGeneration(generation)
    setPrompt(generation.prompt)
    if (generation.files.length > 0) setSelectedFile(generation.files[0].path)
    setActiveTab('code')
    toast.success('Session loaded')
  }

  const handleViewGeneration = (generation: Generation) => {
    setCurrentGeneration(generation)
    setPrompt(generation.prompt)
    if (generation.files.length > 0) {
      setSelectedFile(generation.files[0].path)
    }
    setActiveTab('code')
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
                <label className="text-sm text-muted-foreground whitespace-nowrap">Modèle IA</label>
                <Select value={selectedModel} onValueChange={setSelectedModel} disabled={isLoadingModels || models.length === 0}>
                  <SelectTrigger className="w-64">
                    <SelectValue placeholder={isLoadingModels ? 'Loading models…' : 'Connect to load models'} />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map(m => (
                      <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                    ))}
                    <SelectItem value="custom">Other (custom ID)…</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            {selectedModel === 'custom' && (
                <Input
                  placeholder="ex : claude-3-7-sonnet, Mistral-large-2411…"
                  value={customModelId}
                  onChange={(e) => setCustomModelId(e.target.value)}
                  className="text-sm"
                />
              )}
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

        {isGenerating && streamingContent && (
          <Card className="p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />
              <span className="text-sm text-muted-foreground">Generating your application...</span>
              <Badge variant="secondary" className="text-xs ml-auto">
                {streamingContent.length.toLocaleString()} chars
              </Badge>
            </div>
            {/* File detection from streaming content removed: LLM now returns JSON,
                not markdown headings, so this branch would never match (Story 1.2). */}
          </Card>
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
            {suggestions.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Lightning size={16} weight="fill" className="text-accent" />
                  <span className="text-sm font-medium text-muted-foreground">Or try a suggested improvement</span>
                </div>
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
              </div>
            )}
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
              <Button 
                onClick={handleExport}
                variant="outline"
                className="ml-4"
              >
                <DownloadSimple size={18} weight="bold" className="mr-2" />
                Export ZIP
              </Button>
            </div>

            <TabsContent value="code" className="mt-6">
              <Card className="overflow-hidden">
                <div className="grid md:grid-cols-[300px,1fr] divide-x divide-border h-[700px]">
                  <div className="bg-card/50">
                    <div className="p-4 border-b border-border">
                      <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">
                        Files
                      </h3>
                    </div>
                    <ScrollArea className="h-[calc(700px-57px)]">
                      <FileTree
                        files={currentGeneration.files}
                        selectedFile={selectedFile}
                        onSelectFile={setSelectedFile}
                      />
                    </ScrollArea>
                  </div>
                  <div className="overflow-hidden">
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
              <GenerationHistory
                generations={generations || []}
                onSelect={handleViewGeneration}
                onContinue={handleContinueGeneration}
                currentId={currentGeneration.id}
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
    </div>
  )
}
