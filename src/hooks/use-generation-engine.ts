/**
 * src/hooks/use-generation-engine.ts
 *
 * Centralised generation/refinement/suggestion orchestration hook (Story 2.5).
 * Extracts all LLM-orchestration logic from App.tsx:
 *   - handleGenerate  → generate(prompt)
 *   - handleRefine    → refine(refinement)
 *   - handleApplySuggestion → applySuggestion(suggestion)
 *
 * App.tsx retains: callLLM (needs user.pat + model state), templateFiles loading,
 * generations localStorage state, and all JSX/UI state.
 */

import { useState } from 'react'
import { toast } from 'sonner'
import type { Generation, Suggestion, CallLLMOptions } from '@/types'
import type { TemplateFile } from '@/lib/template-loader'
import { buildSystemPrompt, buildGeneratePrompt, buildRefinePrompt, buildSuggestionPrompt } from '@/lib/prompt-builders'
import { parseGenerationOutput, parseRefinementOutput, parseSuggestions } from '@/lib/response-parser'
import { reviewGeneratedFiles } from '@/lib/code-reviewer'

// ── Delay before firing generateSuggestions after a main generation call ─────
// Same constant as App.tsx — provides a cooldown so back-to-back LLM calls
// don't immediately hit the same rate-limit window.
const SUGGESTION_COOLDOWN_MS = 3000

// ─────────────────────────────────────────────────────────────────────────────
// Public interfaces
// ─────────────────────────────────────────────────────────────────────────────

export interface UseGenerationEngineOptions {
  callLLM: (options: CallLLMOptions) => Promise<string>
  templateFiles: TemplateFile[]
  onGenerationSaved: (generation: Generation) => void
}

export interface UseGenerationEngineReturn {
  generate: (prompt: string) => Promise<void>
  refine: (refinement: string) => Promise<void>
  applySuggestion: (suggestion: Suggestion) => Promise<void>
  isGenerating: boolean
  streamingContent: string
  currentGeneration: Generation | null
  setCurrentGeneration: React.Dispatch<React.SetStateAction<Generation | null>>
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────────────────────

export function useGenerationEngine({
  callLLM,
  templateFiles,
  onGenerationSaved,
}: UseGenerationEngineOptions): UseGenerationEngineReturn {
  const [isGenerating, setIsGenerating] = useState(false)
  const [streamingContent, setStreamingContent] = useState('')
  const [currentGeneration, setCurrentGeneration] = useState<Generation | null>(null)

  /**
   * Compatibility shim bridging the old `(prompt, large) => Promise<string>` signature
   * expected by code-reviewer.ts to the CallLLMOptions interface (Story 1.4).
   * The `_large` flag is intentionally ignored — model selection is handled upstream.
   */
  const callLLMForReview = (_prompt: string, _large: boolean): Promise<string> =>
    callLLM({ mode: 'json', messages: [{ role: 'user', content: _prompt }] })

  /**
   * Generate suggestions for an existing generation.
   * Runs in the background after generate/refine/applySuggestion.
   * Errors are swallowed — suggestions are non-critical.
   * Returns generated suggestions so callers can update their suggestions state.
   */
  const generateSuggestions = async (
    generation: Generation,
  ): Promise<Array<{ id: string; title: string; description: string }>> => {
    // Delay to avoid hitting GitHub Models rate limits right after the main generation call
    await new Promise(resolve => setTimeout(resolve, SUGGESTION_COOLDOWN_MS))
    try {
      const result = await callLLM({
        mode: 'json',
        messages: [
          {
            role: 'user',
            content: buildSuggestionPrompt({
              originalPrompt: generation.prompt,
              fileList: generation.files.map(f => f.path),
            }),
          },
        ],
      })
      // Story 2.7 Task 2: use parseSuggestions() from response-parser.ts
      return parseSuggestions(result)
    } catch (error) {
      console.error('Failed to generate suggestions:', error)
      // Return fallback suggestions so UI never shows an empty suggestions list
      return [
        { id: '1', title: 'Add animations', description: 'Use framer-motion for smooth transitions' },
        { id: '2', title: 'Improve accessibility', description: 'Add ARIA labels and keyboard navigation' },
        { id: '3', title: 'Add error handling', description: 'Implement comprehensive error boundaries' },
      ]
    }
  }

  /**
   * Generate a new application from a user prompt.
   * Extracted from App.tsx handleGenerate (lines ~352–441).
   *
   * Caller responsibilities (remain in App.tsx):
   *   - Validate that user is connected (toast.error if not)
   *   - Pass non-empty templateFiles (toast.error if empty)
   *   - Handle setSuggestions with the returned suggestions
   *   - setSelectedFile on the first generated file
   */
  const generate = async (prompt: string): Promise<void> => {
    if (!prompt.trim()) {
      toast.error('Please enter a prompt')
      return
    }

    if (templateFiles.length === 0) {
      toast.error('Template not loaded yet')
      return
    }

    setIsGenerating(true)

    try {
      const coreFiles = templateFiles.filter(
        f => f.path === 'src/App.tsx' || f.path === 'src/index.css' || f.path === 'index.html',
      )

      const coreFilesContext = coreFiles
        .map(
          f => `
File: ${f.path}
\`\`\`${f.language}
${f.content}
\`\`\`
`,
        )
        .join('\n\n')

      setStreamingContent('')
      const result = await callLLM({
        mode: 'streaming',
        messages: [
          { role: 'system', content: buildSystemPrompt({}) },
          { role: 'user', content: buildGeneratePrompt({ userRequest: prompt, coreFilesContext }) },
        ],
        onChunk: partial => {
          setStreamingContent(partial)
        },
      })
      setStreamingContent('')

      if (!result || result.trim() === '') {
        throw new Error('Empty response from LLM')
      }

      const generatedFiles = parseGenerationOutput(result)

      // Code reviewer is disabled for initial generation — will be re-enabled in Story 4.4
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
        timestamp: Date.now(),
      }

      setCurrentGeneration(generation)
      onGenerationSaved(generation)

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

  /**
   * Refine the current generation with a user-provided refinement instruction.
   * Extracted from App.tsx handleRefine (lines ~517–578).
   */
  const refine = async (refinement: string): Promise<void> => {
    if (!currentGeneration || !refinement.trim()) return

    setIsGenerating(true)

    try {
      setStreamingContent('')
      const result = await callLLM({
        mode: 'streaming',
        messages: [
          { role: 'system', content: buildSystemPrompt({}) },
          {
            role: 'user',
            content: buildRefinePrompt({
              originalPrompt: currentGeneration.prompt,
              refinement,
              currentFiles: currentGeneration.files,
            }),
          },
        ],
        onChunk: partial => {
          setStreamingContent(partial)
        },
      })
      setStreamingContent('')

      const parsedFiles = parseRefinementOutput(result)

      if (parsedFiles.length === 0) {
        toast.warning(
          'The AI returned no file changes. Try rephrasing your refinement or be more specific.',
        )
        return
      }

      toast.info('Reviewing refined code...')
      const reviewResult = await reviewGeneratedFiles(parsedFiles, callLLMForReview, 3)
      if (reviewResult.totalIssues > 0) {
        toast.success(
          `Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`,
        )
      }

      const updatedFiles = currentGeneration.files.map(existingFile => {
        const modifiedFile = reviewResult.files.find(
          (f: TemplateFile) => f.path === existingFile.path,
        )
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
        timestamp: Date.now(),
      }
      setCurrentGeneration(generation)
      onGenerationSaved(generation)
      await generateSuggestions(generation)
      toast.success('Refinement applied!')
    } catch (error) {
      console.error('Refinement error:', error)
      toast.error('Failed to apply refinement')
    } finally {
      setIsGenerating(false)
    }
  }

  /**
   * Apply a suggested improvement to the current generation.
   * Extracted from App.tsx handleApplySuggestion (lines ~443–515).
   */
  const applySuggestion = async (suggestion: Suggestion): Promise<void> => {
    if (!currentGeneration) return

    setIsGenerating(true)
    const newPrompt = `${currentGeneration.prompt}\n\nImprovement: ${suggestion.title} - ${suggestion.description}`

    try {
      setStreamingContent('')
      const result = await callLLM({
        mode: 'streaming',
        messages: [
          { role: 'system', content: buildSystemPrompt({}) },
          {
            role: 'user',
            content: buildRefinePrompt({
              originalPrompt: currentGeneration.prompt,
              refinement: `${suggestion.title} - ${suggestion.description}`,
              currentFiles: currentGeneration.files,
            }),
          },
        ],
        onChunk: partial => {
          setStreamingContent(partial)
        },
      })
      setStreamingContent('')
      const parsedFiles = parseRefinementOutput(result)

      if (parsedFiles.length === 0) {
        toast.warning(
          'The AI returned no file changes. Try rephrasing the improvement or be more specific.',
        )
        return
      }

      toast.info('Reviewing improved code for errors...')
      const reviewResult = await reviewGeneratedFiles(parsedFiles, callLLMForReview, 3)

      if (reviewResult.totalIssues > 0) {
        if (reviewResult.passes > 1) {
          toast.success(
            `Fixed ${reviewResult.totalIssues} syntax issue(s) across ${reviewResult.passes} review pass(es) in ${reviewResult.fixedFiles.length} file(s)`,
          )
        } else {
          toast.success(
            `Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`,
          )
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
        timestamp: Date.now(),
      }

      setCurrentGeneration(generation)
      onGenerationSaved(generation)

      await generateSuggestions(generation)

      toast.success('Improvement applied!')
    } catch (error) {
      console.error('Error applying suggestion:', error)
      toast.error('Failed to apply improvement')
    } finally {
      setIsGenerating(false)
    }
  }

  return {
    generate,
    refine,
    applySuggestion,
    isGenerating,
    streamingContent,
    currentGeneration,
    setCurrentGeneration,
  }
}
