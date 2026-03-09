import { useState, useEffect, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sparkle, Code, Eye, ClockCounterClockwise, Lightning, SplitHorizontal, DownloadSimple, Key, PaperPlaneTilt, Check as CheckIcon, Plus } from '@phosphor-icons/react'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { toast } from 'sonner'
import type { Generation, Suggestion, GitHubUser } from '@/types'
import { FileTree } from '@/components/FileTree'
import { CodeViewer } from '@/components/CodeViewer'
import { SuggestionCard } from '@/components/SuggestionCard'
import { GenerationHistory } from '@/components/GenerationHistory'
import { LivePreview } from '@/components/LivePreview'
import { exportAsZip } from '@/lib/export'
import { loadTemplateFiles, getTemplateStructureDescription, type TemplateFile } from '@/lib/template-loader'
import { reviewGeneratedFiles } from '@/lib/code-reviewer'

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
  const [models, setModels] = useState<CatalogModel[]>([])
  const [isLoadingModels, setIsLoadingModels] = useState(false)
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [customModelId, setCustomModelId] = useState('')
  const [templateFiles, setTemplateFiles] = useState<TemplateFile[]>([])
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(true)
  const [streamingContent, setStreamingContent] = useState('')
  const [refinementInput, setRefinementInput] = useState('')

  const detectedFiles = useMemo(() => {
    // Detect file paths from markdown headings: "### File: `src/App.tsx`" or "### `src/App.tsx`"
    const matches = [
      ...streamingContent.matchAll(/^[ \t]*#{1,4}[ \t]+(?:[Ff]ile:[ \t]*)?[`*]?([^`*\n]{3,}?)[`*\s]*$/mg)
    ]
    return [...new Set(
      matches.map(m => m[1].trim()).filter(p => p.includes('.') && (p.includes('/') || p.endsWith('.tsx') || p.endsWith('.css')))
    )]
  }, [streamingContent])

  useEffect(() => {
    loadTemplateFiles()
      .then(files => {
        setTemplateFiles(files)
        setIsLoadingTemplate(false)
        console.log(`Loaded ${files.length} template files`)
      })
      .catch(error => {
        console.error('Failed to load template:', error)
        setIsLoadingTemplate(false)
        toast.error('Failed to load Spark template')
      })
  }, [])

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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  // Strip markdown code fences that LLMs sometimes wrap JSON in: ```json ... ```
  const extractJSON = (raw: string): string => {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
    return fenced ? fenced[1].trim() : raw.trim()
  }

  // Parse files from the LLM response.
  // Handles the two formats models actually output:
  //   A) Markdown headings: "### File: `src/App.tsx`" or "### `src/App.tsx`" followed by a code fence
  //   B) Delimiter blocks:  "=== FILE: src/App.tsx ===" ... "=== END FILE ==="
  const parseFileBlocks = (raw: string): TemplateFile[] => {
    const files: TemplateFile[] = []
    const ext2lang = (p: string) => {
      const ext = p.split('.').pop() ?? ''
      return ['tsx', 'ts'].includes(ext) ? 'typescript' : ext === 'css' ? 'css' : ext === 'html' ? 'html' : 'text'
    }
    // Regex that matches a "file header" line:
    //   ### File: `src/App.tsx`  |  ## `src/index.css`  |  **File: src/App.tsx**  |  === FILE: src/App.tsx ===
    // Captures the path in group 1.
    const headerRe = /^[ \t]*(?:#{1,4}[ \t]+(?:[Ff]ile:[ \t]*)?|\*{1,2}(?:[Ff]ile:[ \t]*)?|===[ \t]*FILE:[ \t]*)[`*]?([^\n`*=]{3,}?)[`*=\s]*$/m
    // Split raw text at every occurrence of a file header line
    // We do this by finding each match position and slicing manually
    const positions: { index: number; path: string }[] = []
    const scanRe = /(?:^|\n)([ \t]*(?:#{1,4}[ \t]+(?:[Ff]ile:[ \t]*)?|\*{1,2}(?:[Ff]ile:[ \t]*)?|===[ \t]*FILE:[ \t]*)[`*]?([^\n`*=]{3,}?)[`*=\s]*)(\n|$)/g
    let sm
    while ((sm = scanRe.exec(raw)) !== null) {
      const path = sm[2].trim()
      if (path.includes('.') && (path.includes('/') || path.endsWith('.tsx') || path.endsWith('.ts') || path.endsWith('.css'))) {
        positions.push({ index: sm.index + (sm[0].startsWith('\n') ? 1 : 0), path })
      }
    }
    for (let i = 0; i < positions.length; i++) {
      const { path } = positions[i]
      const start = positions[i].index
      const end = i + 1 < positions.length ? positions[i + 1].index : raw.length
      const section = raw.slice(start, end)
      // Extract content from the first code fence in this section, or fall back to raw text
      const fenceMatch = section.match(/```[\w-]*\n([\s\S]*?)(?:\n```|$)/)
      let content: string
      if (fenceMatch) {
        content = fenceMatch[1].trimEnd()
      } else {
        // No fence — take everything after the first line, strip any trailing END markers
        const afterHeader = section.slice(section.indexOf('\n') + 1)
        content = afterHeader.replace(/\n?===\s*(?:END FILE|END)\s*===.*/s, '').trim()
      }
      if (path && content) {
        // Normalize: a .ts file that contains JSX must use .tsx extension
        // (LLMs sometimes output `App.ts` instead of `App.tsx`)
        const hasJSX = /<[A-Za-z][A-Za-z0-9.]*[\s/>]/.test(content)
        const normalizedPath = path.endsWith('.ts') && !path.endsWith('.tsx') && hasJSX
          ? path + 'x'
          : path
        files.push({ path: normalizedPath, content, language: ext2lang(normalizedPath) })
      }
    }
    return files
  }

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

  const callLLM = async (
    prompt: string,
    _large = false,
    onChunk?: (partial: string) => void
  ): Promise<string> => {
    const resolvedId = selectedModel === 'custom'
      ? customModelId.trim()
      : selectedModel
    if (!resolvedId) throw new Error('Please select a model')
    const modelDef = models.find(m => m.id === resolvedId)
    const useStream = !!onChunk
    const supportsJsonFormat = !useStream && (modelDef?.publisher?.toLowerCase().includes('openai') ?? false)
    const res = await fetch('https://models.github.ai/inference/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user!.pat}`,
      },
      body: JSON.stringify({
        model: resolvedId,
        messages: [{ role: 'user', content: prompt }],
        stream: useStream,
        ...(supportsJsonFormat ? { response_format: { type: 'json_object' } } : {}),
      }),
    })
    // Handle rate limiting: respect Retry-After and retry once
    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('Retry-After') ?? '5', 10)
      const waitMs = (isNaN(retryAfter) ? 5 : retryAfter) * 1000
      await new Promise(resolve => setTimeout(resolve, waitMs))
      return callLLM(prompt, _large, onChunk)
    }
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText)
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
            onChunk(fullContent)
          }
        } catch {}
      }
    }
    return fullContent
  }

  const generateSuggestions = async (generation: Generation) => {
    // Delay to avoid hitting GitHub Models rate limits right after the main generation call
    await new Promise(resolve => setTimeout(resolve, 3000))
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
      const parsed = JSON.parse(extractJSON(result))
      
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

    if (templateFiles.length === 0) {
      toast.error('Template not loaded yet')
      return
    }

    setIsGenerating(true)
    setSuggestions([])

    try {
      const coreFiles = templateFiles.filter(f => 
        f.path === 'src/App.tsx' || 
        f.path === 'src/index.css' ||
        f.path === 'index.html'
      )

      const coreFilesContext = coreFiles.map(f => `
File: ${f.path}
\`\`\`${f.language}
${f.content}
\`\`\`
`).join('\n\n')

      const generationPromptText = `You are an expert at creating React applications for the Spark template.

USER REQUEST: "${prompt}"

TEMPLATE OVERVIEW:
The Spark template is a React + TypeScript + Vite app with:
- shadcn/ui v4 components (pre-installed in @/components/ui/)
- Tailwind CSS for styling
- @github/spark/hooks for persistence (useKV)

KEY FILES TO GENERATE:
${coreFilesContext}

YOUR TASK:
1. Create a NEW src/App.tsx that implements the user's request
2. Create a NEW src/index.css with appropriate theme colors (use oklch format)
3. Optionally create additional component files if needed in src/components/ (NOT ui/)

AVAILABLE LIBRARIES (already installed):
- react (useState, useEffect, useRef, etc.)
- shadcn/ui: button, card, input, textarea, select, dialog, tabs, badge, avatar, scroll-area, separator, sheet, popover, dropdown-menu, etc.
- @github/spark/hooks: useKV(key, defaultValue) for persistent storage
- tailwindcss: bg-background, text-foreground, bg-primary, bg-accent, etc.
- sonner: toast.success('Message')
- framer-motion (use sparingly)

CRITICAL RULES:
- ONLY modify src/App.tsx and src/index.css (and add new components if needed)
- NEVER modify src/main.tsx, src/main.css, vite.config.ts
- DO NOT use @phosphor-icons/react or any icon libraries (use emoji or Unicode symbols instead)
- Use useKV for data persistence
- App.tsx MUST have a default export and NOT mount itself
- NO external APIs or CDN links
- DO NOT import any icon libraries - use text/emoji for visual elements

⚠️ CRITICAL: IMPORT SYNTAX ⚠️

IMPORT statements MUST have correct brace syntax:
  ❌ WRONG: import Input } from '@/components/ui/input'
  ❌ WRONG: import Button, Card } from '@/components/ui/button'
  ❌ WRONG: import { } from '@/components/ui/card'
  ❌ WRONG: import Badge } from '@/components/ui/badge'
  ❌ WRONG: import React, { useState } fromreact"
  ❌ WRONG: import { Input } from'@/components/ui/input'
  ✅ CORRECT: import { Input } from '@/components/ui/input'
  ✅ CORRECT: import { Button } from '@/components/ui/button'
  ✅ CORRECT: import React, { useState, useEffect } from 'react'

NEVER emit an empty named import like \`import { } from '...'\`.
ALWAYS include the opening \`{\` when importing named exports.
ALWAYS include a space before the module path: \`from 'module'\` not \`from'module'\`.

⚠️ CRITICAL: TYPESCRIPT EVENT HANDLER SYNTAX ⚠️

Event parameters MUST use COLON (:) syntax, NOT angle brackets (<>):
  ❌ WRONG: const handleClick = (e<HTMLButtonElement>) => {...}
  ❌ WRONG: const handleChange = (e<HTMLInputElement>) => {...}
  ❌ WRONG: const handleSubmit = (e<HTMLFormElement>) => {...}
  ❌ WRONG: (e<HTMLInputElement | HTMLTextAreaElement>) => {...}
  
  ✅ CORRECT: const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {...}
  ✅ CORRECT: const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {...}
  ✅ CORRECT: const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {...}
  ✅ CORRECT: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {...}

THE PATTERN (e<Type>) IS INVALID AND CAUSES SYNTAX ERRORS!
ALWAYS USE (e: React.EventType<HTMLElement>) WITH A COLON!

⚠️ JSX ATTRIBUTE SYNTAX - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️

RULE #1: Arrow functions in event handlers MUST use => not =
  ❌ WRONG: <button onClick={() = doSomething()}>
  ❌ WRONG: <button onClick={() = className="..."> doSomething()}>
  ✅ CORRECT: <button onClick={() => doSomething()}>
  ✅ CORRECT: <button onClick={() => doSomething()} className="...">

RULE #2: Each attribute must be separate, with proper spacing
  ❌ WRONG: <button onClick={handleClick}className="btn">
  ❌ WRONG: <div className="container"style={{color: 'red'}}>
  ✅ CORRECT: <button onClick={handleClick} className="btn">
  ✅ CORRECT: <div className="container" style={{color: 'red'}}>

RULE #3: Self-closing tags must end with />
  ❌ WRONG: <input type="text">
  ❌ WRONG: <br>
  ✅ CORRECT: <input type="text" />
  ✅ CORRECT: <br />

⚠️ JSX NESTING RULES - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️

RULE #1: Heading tags (h1-h6) can ONLY contain text and inline elements (span, strong, em)
  ❌ WRONG: <h1>Title<p>Text</p></h1>
  ❌ WRONG: <h1>Title<div>Text</div></h1>
  ✅ CORRECT: <h1>Title</h1>\n<p>Text</p>

RULE #2: Paragraph tags (p) can ONLY contain text and inline elements
  ❌ WRONG: <p>Text<div>More</div></p>
  ✅ CORRECT: <p>Text</p>\n<div>More</div>

RULE #3: Label tags must close immediately, cannot wrap inputs
  ❌ WRONG: <label>Name<input /></label>
  ✅ CORRECT: <label>Name</label>\n<input />

RULE #4: Every opening tag MUST have a matching closing tag
  ❌ WRONG: <h1>Title\n<p>Text</p>
  ✅ CORRECT: <h1>Title</h1>\n<p>Text</p>

RULE #5: Opening and closing tags MUST match EXACTLY
  ❌ WRONG: <div>Content</i>
  ❌ WRONG: <input>Content</div>
  ✅ CORRECT: <div>Content</div>
  ✅ CORRECT: <input />

VALIDATION: Before returning code, verify:
- ALL arrow functions use => not =
- ALL attributes have proper spacing between them
- NO <p> or <div> inside <h1>-<h6>
- ALL <label> tags closed before <input>
- EVERY opening tag has matching closing tag with SAME tag name
- ALL self-closing tags end with />

Output each file as a markdown section. Use this EXACT format:

### File: \`src/App.tsx\`
\`\`\`typescript
<full file content here>
\`\`\`

### File: \`src/index.css\`
\`\`\`css
<full CSS content here>
\`\`\`

IMPORTANT: Files containing JSX MUST use the .tsx extension (e.g. src/App.tsx, src/components/MyComp.tsx). Never use .ts for files with JSX/HTML markup.

Add additional sections only for custom components if needed.`

      setStreamingContent('')
      const result = await callLLM(generationPromptText, true, (partial) => {
        setStreamingContent(partial)
      })
      setStreamingContent('')

      if (!result || result.trim() === '') {
        throw new Error('Empty response from LLM')
      }

      const generatedFiles = parseFileBlocks(result)
      if (generatedFiles.length === 0) {
        console.error('No file blocks found. Raw result:', result)
        throw new Error('No files found in LLM response — unexpected format')
      }
      
      toast.info('Reviewing generated code for errors...')
      // const reviewResult = await reviewGeneratedFiles(generatedFiles, callLLM, 3)
      
      // if (reviewResult.totalIssues > 0) {
      //   if (reviewResult.passes > 1) {
      //     toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) across ${reviewResult.passes} review pass(es) in ${reviewResult.fixedFiles.length} file(s)`)
      //   } else {
      //     toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`)
      //   }
      // } else {
      //   toast.success('Code review complete - no issues found!')
      // }
      
      const reviewedFiles = generatedFiles
      const allFiles = templateFiles.map(templateFile => {
        const generatedFile = reviewedFiles.find((f: TemplateFile) => f.path === templateFile.path)
        return generatedFile || templateFile
      })

      reviewedFiles.forEach((genFile: TemplateFile) => {
        if (!templateFiles.find(tf => tf.path === genFile.path)) {
          allFiles.push(genFile)
        }
      })

      const generation: Generation = {
        id: Date.now().toString(),
        prompt,
        files: allFiles,
        timestamp: Date.now()
      }

      setCurrentGeneration(generation)
      setGenerations(prev => [generation, ...(prev || [])])
      
      if (generation.files.length > 0) {
        setSelectedFile(generation.files[0].path)
      }

      // Fire suggestions in the background — don't block the success toast
      generateSuggestions(generation)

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
      const relevantFiles = currentGeneration.files.filter(f => 
        f.path === 'src/App.tsx' || 
        f.path === 'src/index.css' ||
        f.path.startsWith('src/components/') && !f.path.startsWith('src/components/ui/')
      )

      const currentContext = relevantFiles.map(f => `
File: ${f.path}
\`\`\`${f.language}
${f.content}
\`\`\`
`).join('\n\n')

      const generationPromptText = `You are improving an existing Spark application.

Original prompt: "${currentGeneration.prompt}"
Improvement: ${suggestion.title} - ${suggestion.description}

CURRENT RELEVANT FILES:
${currentContext}

AVAILABLE LIBRARIES (already installed):
- react (useState, useEffect, useRef, etc.)
- shadcn/ui: button, card, input, textarea, select, dialog, tabs, badge, avatar, sheet, popover, dropdown-menu, etc.
- @github/spark/hooks: useKV(key, defaultValue) for persistence
- tailwindcss: bg-background, text-foreground, bg-primary, etc.
- sonner: toast.success('Message')
- framer-motion (use sparingly)

CRITICAL RULES:
- DO NOT use @phosphor-icons/react or any icon libraries (use emoji or Unicode symbols instead)
- Use useKV for data persistence
- Return ONLY the files you're modifying
- Maintain existing functionality while adding the improvement
- DO NOT import any icon libraries - use text/emoji for visual elements

⚠️ CRITICAL: IMPORT SYNTAX ⚠️

IMPORT statements MUST have correct brace syntax:
  ❌ WRONG: import Input } from '@/components/ui/input'
  ❌ WRONG: import Button, Card } from '@/components/ui/button'
  ❌ WRONG: import { } from '@/components/ui/card'
  ❌ WRONG: import Badge } from '@/components/ui/badge'
  ❌ WRONG: import React, { useState } fromreact"
  ❌ WRONG: import { Input } from'@/components/ui/input'
  ✅ CORRECT: import { Input } from '@/components/ui/input'
  ✅ CORRECT: import { Button } from '@/components/ui/button'
  ✅ CORRECT: import React, { useState, useEffect } from 'react'

NEVER emit an empty named import like \`import { } from '...'\`.
ALWAYS include the opening \`{\` when importing named exports.
ALWAYS include a space before the module path: \`from 'module'\` not \`from'module'\`.

⚠️ CRITICAL: TYPESCRIPT EVENT HANDLER SYNTAX ⚠️

Event parameters MUST use COLON (:) syntax, NOT angle brackets (<>):
  ❌ WRONG: const handleClick = (e<HTMLButtonElement>) => {...}
  ❌ WRONG: const handleChange = (e<HTMLInputElement>) => {...}
  ❌ WRONG: const handleSubmit = (e<HTMLFormElement>) => {...}
  ❌ WRONG: (e<HTMLInputElement | HTMLTextAreaElement>) => {...}
  
  ✅ CORRECT: const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {...}
  ✅ CORRECT: const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {...}
  ✅ CORRECT: const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {...}
  ✅ CORRECT: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {...}

THE PATTERN (e<Type>) IS INVALID AND CAUSES SYNTAX ERRORS!
ALWAYS USE (e: React.EventType<HTMLElement>) WITH A COLON!

⚠️ JSX ATTRIBUTE SYNTAX - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️

RULE #1: Arrow functions in event handlers MUST use => not =
  ❌ WRONG: <button onClick={() = doSomething()}>
  ❌ WRONG: <button onClick={() = className="..."> doSomething()}>
  ✅ CORRECT: <button onClick={() => doSomething()}>
  ✅ CORRECT: <button onClick={() => doSomething()} className="...">

RULE #2: Each attribute must be separate, with proper spacing
  ❌ WRONG: <button onClick={handleClick}className="btn">
  ❌ WRONG: <div className="container"style={{color: 'red'}}>
  ✅ CORRECT: <button onClick={handleClick} className="btn">
  ✅ CORRECT: <div className="container" style={{color: 'red'}}>

RULE #3: Self-closing tags must end with />
  ❌ WRONG: <input type="text">
  ❌ WRONG: <br>
  ✅ CORRECT: <input type="text" />
  ✅ CORRECT: <br />

⚠️ JSX NESTING RULES - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️

RULE #1: Heading tags (h1-h6) can ONLY contain text and inline elements (span, strong, em)
  ❌ WRONG: <h1>Title<p>Text</p></h1>
  ❌ WRONG: <h1>Title<div>Text</div></h1>
  ✅ CORRECT: <h1>Title</h1>\n<p>Text</p>

RULE #2: Paragraph tags (p) can ONLY contain text and inline elements
  ❌ WRONG: <p>Text<div>More</div></p>
  ✅ CORRECT: <p>Text</p>\n<div>More</div>

RULE #3: Label tags must close immediately, cannot wrap inputs
  ❌ WRONG: <label>Name<input /></label>
  ✅ CORRECT: <label>Name</label>\n<input />

RULE #4: Every opening tag MUST have a matching closing tag
  ❌ WRONG: <h1>Title\n<p>Text</p>
  ✅ CORRECT: <h1>Title</h1>\n<p>Text</p>

RULE #5: Opening and closing tags MUST match EXACTLY
  ❌ WRONG: <div>Content</i>
  ❌ WRONG: <input>Content</div>
  ✅ CORRECT: <div>Content</div>
  ✅ CORRECT: <input />

VALIDATION: Before returning code, verify:
- ALL arrow functions use => not =
- ALL attributes have proper spacing between them
- NO <p> or <div> inside <h1>-<h6>
- ALL <label> tags closed before <input>
- EVERY opening tag has matching closing tag with SAME tag name
- ALL self-closing tags end with />

Output each modified file as a markdown section:

### File: \`src/App.tsx\`
\`\`\`typescript
<updated content here>
\`\`\`

Only include the files you modified.`

      setStreamingContent('')
      const result = await callLLM(generationPromptText, true, (partial) => {
        setStreamingContent(partial)
      })
      setStreamingContent('')
      const parsedFiles = parseFileBlocks(result)
      if (parsedFiles.length === 0) throw new Error('No files found in LLM response')

      toast.info('Reviewing improved code for errors...')
      const reviewResult = await reviewGeneratedFiles(parsedFiles, callLLM, 3)
      
      if (reviewResult.totalIssues > 0) {
        if (reviewResult.passes > 1) {
          toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) across ${reviewResult.passes} review pass(es) in ${reviewResult.fixedFiles.length} file(s)`)
        } else {
          toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`)
        }
      }
      
      const reviewedFiles = reviewResult.files

      const updatedFiles = currentGeneration.files.map(existingFile => {
        const modifiedFile = reviewedFiles.find((f: TemplateFile) => f.path === existingFile.path)
        return modifiedFile || existingFile
      })

      reviewedFiles.forEach((newFile: TemplateFile) => {
        if (!currentGeneration.files.find(f => f.path === newFile.path)) {
          updatedFiles.push(newFile)
        }
      })

      const generation: Generation = {
        id: Date.now().toString(),
        prompt: newPrompt,
        files: updatedFiles,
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

  const handleRefine = async () => {
    if (!currentGeneration || !refinementInput.trim()) return
    setIsGenerating(true)
    const refinement = refinementInput.trim()
    setRefinementInput('')

    try {
      const relevantFiles = currentGeneration.files.filter(f =>
        f.path === 'src/App.tsx' ||
        f.path === 'src/index.css' ||
        (f.path.startsWith('src/components/') && !f.path.startsWith('src/components/ui/'))
      )

      const currentContext = relevantFiles.map(f => `File: ${f.path}
\`\`\`${f.language}
${f.content}
\`\`\`
`).join('\n\n')

      const refinePromptText = `You are improving an existing Spark application.

Original app: "${currentGeneration.prompt}"
User refinement request: "${refinement}"

CURRENT FILES:
${currentContext}

Apply the user's refinement to the application. Return ONLY the files you are modifying.

AVAILABLE LIBRARIES:
- react (useState, useEffect, useRef, etc.)
- shadcn/ui: button, card, input, textarea, select, dialog, tabs, badge, etc.
- @github/spark/hooks: useKV(key, defaultValue) for persistence
- tailwindcss, sonner: toast.success('Message')

CRITICAL RULES:
- NO icon libraries — use emoji/Unicode instead
- Return ONLY modified files, keep all existing functionality

⚠️ TYPESCRIPT EVENT SYNTAX (colon, not angle brackets):
  ✅ (e: React.ChangeEvent<HTMLInputElement>) => {...}
  ✅ (e: React.MouseEvent<HTMLButtonElement>) => {...}

⚠️ JSX: self-closing tags end with />, arrow functions use =>, separate attributes with spaces.

Output each modified file as a markdown section:

### File: \`src/App.tsx\`
\`\`\`typescript
<updated content here>
\`\`\`

Only include the files you modified.`

      setStreamingContent('')
      const result = await callLLM(refinePromptText, true, (partial) => {
        setStreamingContent(partial)
      })
      setStreamingContent('')

      const parsedFiles = parseFileBlocks(result)
      if (parsedFiles.length === 0) throw new Error('No files found in LLM response')
      toast.info('Reviewing refined code...')
      const reviewResult = await reviewGeneratedFiles(parsedFiles, callLLM, 3)
      if (reviewResult.totalIssues > 0) {
        toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`)
      }

      const updatedFiles = currentGeneration.files.map(existingFile => {
        const modifiedFile = reviewResult.files.find((f: TemplateFile) => f.path === existingFile.path)
        return modifiedFile || existingFile
      })
      reviewResult.files.forEach((newFile: TemplateFile) => {
        if (!currentGeneration.files.find(f => f.path === newFile.path)) {
          updatedFiles.push(newFile)
        }
      })

      const generation: Generation = {
        id: Date.now().toString(),
        prompt: `${currentGeneration.prompt}\n\n↳ ${refinement}`,
        files: updatedFiles,
        timestamp: Date.now()
      }
      setCurrentGeneration(generation)
      setGenerations(prev => [generation, ...(prev || [])])
      await generateSuggestions(generation)
      toast.success('Refinement applied!')
    } catch (error) {
      console.error('Refinement error:', error)
      toast.error('Failed to apply refinement')
    } finally {
      setIsGenerating(false)
    }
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
            {detectedFiles.length > 0 && (
              <div className="flex flex-col gap-1">
                {detectedFiles.map(f => (
                  <div key={f} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CheckIcon size={12} className="text-green-500 shrink-0" />
                    <code>{f}</code>
                  </div>
                ))}
              </div>
            )}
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
