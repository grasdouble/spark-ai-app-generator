import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sparkle, Code, Eye, ClockCounterClockwise, Lightning, SplitHorizontal, DownloadSimple, Key } from '@phosphor-icons/react'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { toast } from 'sonner'
import type { Generation, Suggestion, GitHubUser } from '@/types'
import { FileTree } from '@/components/FileTree'
import { CodeViewer } from '@/components/CodeViewer'
import { SuggestionCard } from '@/components/SuggestionCard'
import { GenerationHistory } from '@/components/GenerationHistory'
import { LivePreview } from '@/components/LivePreview'
import { exportAsZip } from '@/lib/export'

const MODELS = [
  { id: 'gpt-4o',                              label: 'GPT-4o',                    provider: 'openai' },
  { id: 'gpt-4o-mini',                         label: 'GPT-4o mini',               provider: 'openai' },
  { id: 'o3-mini',                             label: 'o3-mini',                   provider: 'openai' },
  { id: 'Meta-Llama-3.3-70B-Instruct',         label: 'Llama 3.3 70B',             provider: 'meta' },
  { id: 'Mistral-large-2407',                  label: 'Mistral Large (2407)',       provider: 'mistral' },
  { id: 'DeepSeek-R1',                         label: 'DeepSeek R1',               provider: 'deepseek' },
  { id: 'custom',                              label: 'Autre (ID personnalisé)…',   provider: 'custom' },
] as const

type ModelId = typeof MODELS[number]['id']

export default function App() {
  const [user, setUser] = useState<GitHubUser | null>(null)
  const [pat, setPat] = useState('')
  const [isConnectingPAT, setIsConnectingPAT] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [currentGeneration, setCurrentGeneration] = useState<Generation | null>(null)
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [generations, setGenerations] = useLocalStorage<Generation[]>('spark-generations', [])
  const [activeTab, setActiveTab] = useState('code')
  const [selectedModel, setSelectedModel] = useState<ModelId>('gpt-4o')
  const [customModelId, setCustomModelId] = useState('')

  const handlePATConnect = async () => {
    if (!pat.trim()) {
      toast.error('Please enter a Personal Access Token')
      return
    }
    setIsConnectingPAT(true)
    try {
      const response = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `token ${pat}`,
          Accept: 'application/vnd.github.v3+json',
        },
      })
      if (!response.ok) {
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
        pat,
      })
      toast.success('Connected to GitHub!')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to connect to GitHub')
    } finally {
      setIsConnectingPAT(false)
    }
  }

  const callLLM = async (prompt: string, large = false): Promise<string> => {
    const modelDef = MODELS.find(m => m.id === selectedModel)!
    const resolvedId = selectedModel === 'custom'
      ? customModelId.trim()
      : selectedModel
    if (!resolvedId) throw new Error('Please enter a custom model ID')
    const modelId = (!large && modelDef.provider === 'openai' && resolvedId === 'gpt-4o')
      ? 'gpt-4o-mini'
      : resolvedId
    const supportsJsonFormat = modelDef.provider === 'openai'
    const res = await fetch('https://models.inference.ai.azure.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user!.pat}`,
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: 'user', content: prompt }],
        ...(supportsJsonFormat ? { response_format: { type: 'json_object' } } : {}),
      }),
    })
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText)
      throw new Error(`GitHub Models error ${res.status}: ${text}`)
    }
    const data = await res.json()
    return data.choices[0].message.content as string
  }

  const generateSuggestions = async (generation: Generation) => {
    try {
      const fileList = generation.files.map(f => f.path).join(', ')
      const promptText = `You are analyzing a Spark application that was just generated.

The prompt was: "${generation.prompt}"

The application contains these files: ${fileList}

Generate exactly 3 actionable improvement suggestions for this application. Each suggestion should be:
- Specific and implementable
- Add meaningful functionality or polish
- Be appropriate for the context of the app

Return a JSON object with a single property "suggestions" containing an array of objects with "title" and "description" fields.

Example format:
{
  "suggestions": [
    {"title": "Add data persistence", "description": "Use useKV to save user data between sessions"},
    {"title": "Add loading states", "description": "Show skeleton loaders while data is being fetched"},
    {"title": "Improve mobile layout", "description": "Make the interface responsive with better mobile spacing"}
  ]
}`

      const result = await callLLM(promptText, false)
      const parsed = JSON.parse(result)
      
      const mappedSuggestions: Suggestion[] = parsed.suggestions.map((s: { title: string; description: string }, idx: number) => ({
        id: `${Date.now()}-${idx}`,
        title: s.title,
        description: s.description
      }))
      
      setSuggestions(mappedSuggestions)
    } catch (error) {
      console.error('Failed to generate suggestions:', error)
      setSuggestions([
        { id: '1', title: 'Add animations', description: 'Use framer-motion for smooth transitions' },
        { id: '2', title: 'Improve accessibility', description: 'Add ARIA labels and keyboard navigation' },
        { id: '3', title: 'Add error handling', description: 'Implement comprehensive error boundaries' }
      ])
    }
  }

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      toast.error('Please enter a prompt')
      return
    }

    if (!user) {
      toast.error('Please connect to GitHub first')
      return
    }

    setIsGenerating(true)
    setSuggestions([])

    try {
      const generationPromptText = `You are an expert at creating Spark applications using the github/spark-template structure (https://github.com/github/spark-template).

Generate a complete, production-ready web application based on this prompt: "${prompt}"

SPARK TEMPLATE STRUCTURE:
The spark-template is a React + TypeScript + Vite application with:
- Main component: src/App.tsx (default export, NOT mounted - runtime handles it)
- Styling: src/index.css (Tailwind + custom theme variables)
- Additional components: src/components/* (organize in subdirectories)
- Pre-installed shadcn/ui components: src/components/ui/* (DO NOT modify these)
- Hooks: src/hooks/* (custom React hooks)
- Utilities: src/lib/* (helper functions)

REQUIRED FILES TO GENERATE:
1. src/App.tsx - Main component with default export
2. src/index.css - Theme variables and Tailwind imports (MUST include @import 'tailwindcss'; and @import "tw-animate-css";)
3. Additional component files in src/components/* as needed

AVAILABLE LIBRARIES ONLY (already installed in spark-template):
- react (useState, useEffect, useRef, useMemo, useCallback)
- @phosphor-icons/react - Icons ONLY from this library. Import like: import { Heart, Star, User } from '@phosphor-icons/react'
- shadcn/ui components via @/components/ui/* - Available: button, card, input, textarea, select, dialog, tabs, badge, avatar, scroll-area, separator, checkbox, label, slider, switch, tooltip, popover, dropdown-menu, alert, progress, skeleton, accordion, alert-dialog, aspect-ratio, calendar, carousel, chart, collapsible, command, context-menu, drawer, form, hover-card, input-otp, menubar, navigation-menu, pagination, radio-group, resizable, sheet, sidebar, sonner, table, toggle, toggle-group
- @github/spark/hooks - useKV hook for persistent storage
- tailwindcss - Use utility classes, theme colors (bg-background, text-foreground, bg-primary, etc.)
- sonner - Toast notifications: import { toast } from 'sonner'; toast.success('Message')
- framer-motion - Animations (use sparingly)

CRITICAL RULES:
1. App.tsx MUST have a default export: export default function App() { ... }
2. App.tsx should NOT mount itself (no ReactDOM.render) - the runtime handles mounting
3. ONLY use @phosphor-icons/react for icons - NEVER lucide-react, @heroicons, react-icons, or any other icon library
4. Every import must be from the available libraries above
5. Use Tailwind theme colors (bg-primary, text-foreground, etc.) defined in index.css
6. For persistent data, use useKV from @github/spark/hooks: const [data, setData] = useKV('key', defaultValue)
7. For temporary state, use regular useState
8. DO NOT use external HTTP APIs, fetch calls to third-party services, or CDN links
9. DO NOT create separate component files unless the app truly needs them (prefer keeping components in App.tsx for simple apps)
10. TypeScript: NEVER write "const Component = <T>(props) =>" - use function Component(props: Props) instead

STYLING REQUIREMENTS:
- Include proper theme variables in index.css using oklch colors
- Use the @theme block to map CSS variables to Tailwind
- Example theme structure in index.css:
  :root {
    --background: oklch(0.98 0.01 250);
    --foreground: oklch(0.15 0.01 250);
    --primary: oklch(0.45 0.20 250);
    --primary-foreground: oklch(0.98 0 0);
    /* ... other theme colors */
    --radius: 0.5rem;
  }
  @theme {
    --color-background: var(--background);
    --color-foreground: var(--foreground);
    /* ... map all theme colors */
  }

Return ONLY valid JSON (no markdown, no code blocks) with this exact structure:
{
  "files": [
    {
      "path": "src/App.tsx",
      "content": "complete file content with all imports and default export",
      "language": "typescript"
    },
    {
      "path": "src/index.css",
      "content": "complete CSS with @import 'tailwindcss'; @import 'tw-animate-css'; and theme variables",
      "language": "css"
    }
  ]
}

Generate a functional, polished application following these exact specifications.`

      const result = await callLLM(generationPromptText, true)
      
      if (!result || result.trim() === '') {
        throw new Error('Empty response from LLM')
      }

      let parsed
      try {
        parsed = JSON.parse(result)
      } catch (parseError) {
        console.error('JSON parse error. Raw result:', result)
        throw new Error('Invalid JSON response from LLM')
      }

      if (!parsed.files || !Array.isArray(parsed.files)) {
        throw new Error('Invalid response format: missing files array')
      }

      const generation: Generation = {
        id: Date.now().toString(),
        prompt,
        files: parsed.files,
        timestamp: Date.now()
      }

      setCurrentGeneration(generation)
      setGenerations(prev => [generation, ...(prev || [])])
      
      if (generation.files.length > 0) {
        setSelectedFile(generation.files[0].path)
      }

      await generateSuggestions(generation)
      
      toast.success('Application generated successfully!')
    } catch (error) {
      console.error('Generation error:', error)
      const errorMessage = error instanceof Error ? error.message : 'Failed to generate application'
      toast.error(errorMessage)
    } finally {
      setIsGenerating(false)
    }
  }

  const handleApplySuggestion = async (suggestion: Suggestion) => {
    if (!currentGeneration) return

    setIsGenerating(true)
    const newPrompt = `${currentGeneration.prompt}\n\nImprovement: ${suggestion.title} - ${suggestion.description}`
    setPrompt(newPrompt)

    try {
      const generationPromptText = `You are improving an existing Spark application (github/spark-template).

Original prompt: "${currentGeneration.prompt}"
Improvement requested: ${suggestion.title} - ${suggestion.description}

Current files:
${currentGeneration.files.map(f => `${f.path}:\n${f.content.substring(0, 500)}...`).join('\n\n')}

SPARK TEMPLATE REQUIREMENTS:
- App.tsx MUST have a default export and should NOT mount itself
- Use ONLY libraries already in spark-template (see list below)
- Maintain existing theme structure in index.css with @import 'tailwindcss' and @import 'tw-animate-css'

AVAILABLE LIBRARIES (already installed):
- react (useState, useEffect, useRef, useMemo, useCallback)
- @phosphor-icons/react - ONLY icon library allowed. Import: import { IconName } from '@phosphor-icons/react'
- shadcn/ui via @/components/ui/* - Available components: button, card, input, textarea, select, dialog, tabs, badge, avatar, scroll-area, separator, checkbox, label, slider, switch, tooltip, popover, dropdown-menu, alert, progress, skeleton, and more
- @github/spark/hooks - useKV for persistence: const [value, setValue] = useKV('key', defaultValue)
- tailwindcss - Use theme colors: bg-background, text-foreground, bg-primary, etc.
- sonner - Toast: import { toast } from 'sonner'; toast.success('Message')
- framer-motion - Animations (use sparingly)

CRITICAL RULES:
- NEVER import from lucide-react, @heroicons, react-icons, or any other icon library not listed
- Every import must be from the available libraries above
- NO external API calls or CDN links
- TypeScript: Use function Component() or const Component = () => instead of const Component = <T>()

Apply the requested improvement while maintaining all existing functionality. Return ONLY valid JSON (no markdown) with this structure:
{
  "files": [
    {
      "path": "src/App.tsx",
      "content": "complete updated file content",
      "language": "typescript"
    }
  ]
}`

      const result = await callLLM(generationPromptText, true)
      const parsed = JSON.parse(result)

      const generation: Generation = {
        id: Date.now().toString(),
        prompt: newPrompt,
        files: parsed.files || [],
        timestamp: Date.now()
      }

      setCurrentGeneration(generation)
      setGenerations(prev => [generation, ...(prev || [])])
      
      await generateSuggestions(generation)
      
      toast.success('Improvement applied!')
    } catch (error) {
      console.error('Error applying suggestion:', error)
      toast.error('Failed to apply improvement')
    } finally {
      setIsGenerating(false)
    }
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
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
                <label className="text-sm text-muted-foreground whitespace-nowrap">Modèle IA</label>
                <Select value={selectedModel} onValueChange={(v) => setSelectedModel(v as ModelId)}>
                  <SelectTrigger className="w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODELS.map(m => (
                      <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>
                    ))}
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
            disabled={isGenerating || !prompt.trim()}
            className="w-full gradient-accent"
            size="lg"
          >
            {isGenerating ? (
              <>
                <div className="w-5 h-5 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
                Generating...
              </>
            ) : (
              <>
                <Sparkle size={20} weight="bold" className="mr-2" />
                Generate Application
              </>
            )}
          </Button>
        </Card>

        {suggestions.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Lightning size={20} weight="fill" className="text-accent" />
              <h2 className="text-lg font-semibold">Suggested Improvements</h2>
            </div>
            <div className="grid md:grid-cols-3 gap-4">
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
                  <div className="flex-1 grid grid-rows-[auto,1fr] overflow-hidden">
                    <div className="border-b border-border">
                      <ScrollArea className="max-h-[200px]">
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
                  <div className="flex items-center justify-between p-4 border-b border-border bg-card/50">
                    <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
                      <Eye size={18} weight="duotone" />
                      Preview
                    </h3>
                  </div>
                  <div className="h-[calc(700px-57px)]">
                    <LivePreview files={currentGeneration.files} />
                  </div>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="history" className="mt-6">
              <GenerationHistory
                generations={generations || []}
                onSelect={handleViewGeneration}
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
