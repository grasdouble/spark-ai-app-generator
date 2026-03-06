import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { GitBranch, Sparkle, Code, Eye, ClockCounterClockwise, Lightning, SplitHorizontal, DownloadSimple, Key } from '@phosphor-icons/react'
import { useKV } from '@github/spark/hooks'
import { toast } from 'sonner'
import type { Generation, Suggestion, GitHubUser } from '@/types'
import { FileTree } from '@/components/FileTree'
import { CodeViewer } from '@/components/CodeViewer'
import { SuggestionCard } from '@/components/SuggestionCard'
import { GenerationHistory } from '@/components/GenerationHistory'
import { LivePreview } from '@/components/LivePreview'
import { exportAsZip } from '@/lib/export'

export default function App() {
  const [user, setUser] = useState<GitHubUser | null>(null)
  const [savedUser, setSavedUser] = useKV<Omit<GitHubUser, 'pat'> | null>('spark-user', null)
  const [isRestoring, setIsRestoring] = useState(true)
  const [showPATForm, setShowPATForm] = useState(false)
  const [pat, setPat] = useState('')
  const [isConnectingPAT, setIsConnectingPAT] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [currentGeneration, setCurrentGeneration] = useState<Generation | null>(null)
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [generations, setGenerations] = useKV<Generation[]>('spark-generations', [])
  const [activeTab, setActiveTab] = useState('code')

  // Restore session from KV on mount
  useEffect(() => {
    if (savedUser && !user) {
      // PAT sessions are not restored (token not persisted for security)
      if (savedUser.authMethod === 'oauth') {
        setUser(savedUser)
      }
    }
    setIsRestoring(false)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedUser])

  const handleGitHubConnect = async () => {
    try {
      const userData = await window.spark.user()
      if (!userData) {
        toast.error('Failed to retrieve user data')
        return
      }
      const profile: Omit<GitHubUser, 'pat'> = {
        login: userData.login,
        avatar_url: userData.avatarUrl,
        name: userData.login,
        email: userData.email,
        authMethod: 'oauth',
      }
      setUser(profile)
      setSavedUser(profile)
      toast.success('Connected to GitHub!')
    } catch (error) {
      toast.error('Failed to connect to GitHub')
    }
  }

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
        authMethod: 'pat',
      })
      toast.success('Connected to GitHub!')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to connect to GitHub')
    } finally {
      setIsConnectingPAT(false)
    }
  }

  const generateSuggestions = async (generation: Generation) => {
    try {
      const fileList = generation.files.map(f => f.path).join(', ')
      const promptText = window.spark.llmPrompt`You are analyzing a Spark application that was just generated. 
      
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
      
      const result = await window.spark.llm(promptText, 'gpt-4o-mini', true)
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
      const generationPromptText = window.spark.llmPrompt`You are an expert at creating Spark applications. Generate a complete, production-ready web application based on this prompt: "${prompt}"

Use the spark-template structure as your base. Generate realistic, working code with:
- Proper React components using TypeScript
- shadcn/ui components where appropriate
- Tailwind for styling with a cohesive theme
- Proper state management (useState for temporary, useKV for persistent data)
- Beautiful, modern UI design

Return ONLY valid JSON (no markdown, no code blocks) with this exact structure:
{
  "files": [
    {
      "path": "src/App.tsx",
      "content": "the complete file content here",
      "language": "typescript"
    }
  ]
}

Focus on creating 3-5 essential files for this application. Make it functional and polished.`

      const result = await window.spark.llm(generationPromptText, 'gpt-4o', true)
      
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
      const generationPromptText = window.spark.llmPrompt`You are improving an existing Spark application. 

Original prompt: "${currentGeneration.prompt}"

Improvement requested: ${suggestion.title} - ${suggestion.description}

Current files:
${currentGeneration.files.map(f => `${f.path}:\n${f.content.substring(0, 500)}...`).join('\n\n')}

Generate an updated version with this improvement applied. Return a JSON object with a "files" property containing the updated file array.`

      const result = await window.spark.llm(generationPromptText, 'gpt-4o', true)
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

  if (isRestoring) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-accent/20 border-t-accent rounded-full animate-spin" />
      </div>
    )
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
          <Button 
            onClick={handleGitHubConnect} 
            className="w-full gradient-accent"
            size="lg"
          >
            <GitBranch size={20} weight="bold" className="mr-2" />
            Connect GitHub
          </Button>

          <div className="flex items-center gap-3">
            <Separator className="flex-1" />
            <span className="text-xs text-muted-foreground">or</span>
            <Separator className="flex-1" />
          </div>

          {!showPATForm ? (
            <Button
              variant="outline"
              className="w-full"
              size="lg"
              onClick={() => setShowPATForm(true)}
            >
              <Key size={20} weight="bold" className="mr-2" />
              Use a Personal Access Token
            </Button>
          ) : (
            <div className="space-y-3">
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
                  Scopes requis&nbsp;: <code>read:user</code>
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => { setShowPATForm(false); setPat('') }}
                >
                  Cancel
                </Button>
                <Button
                  className="flex-1 gradient-accent"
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
                      <Key size={16} weight="bold" className="mr-2" />
                      Connect
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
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
              <span className="text-xs text-muted-foreground leading-tight">
                {user.authMethod === 'pat' ? (
                  <span className="flex items-center gap-1"><Key size={10} /> PAT</span>
                ) : (
                  <span className="flex items-center gap-1"><GitBranch size={10} /> GitHub</span>
                )}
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
