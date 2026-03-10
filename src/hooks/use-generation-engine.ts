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
import type { TemplateFile, TemplateManifest } from '@/lib/template-loader'
import { buildSystemPrompt, buildGeneratePrompt, buildRefinePrompt, selectContextLevel, selectContextFiles } from '@/lib/prompt-builders'
import { parseGenerationOutput, parseRefinementOutput } from '@/lib/response-parser'
import { reviewGeneratedFiles } from '@/lib/code-reviewer'
import { validateOutput } from '@/lib/output-validator'

// ─────────────────────────────────────────────────────────────────────────────
// Public interfaces
// ─────────────────────────────────────────────────────────────────────────────

export interface UseGenerationEngineOptions {
  callLLM: (options: CallLLMOptions) => Promise<string>
  templateFiles: TemplateFile[]
  templateManifest?: TemplateManifest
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
  templateManifest,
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
      // Story 3.4: use context level 'full' for generation (all custom files, no ui/)
      const contextLevel = selectContextLevel('generate')
      const contextFiles = selectContextFiles(contextLevel, templateFiles)

      setStreamingContent('')
      const result = await callLLM({
        mode: 'streaming',
        messages: [
          { role: 'system', content: buildSystemPrompt({ templateManifest }) },
          {
            role: 'user',
            content: buildGeneratePrompt({
              userRequest: prompt,
              contextFiles,
              contextLevel,
            }),
          },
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

      // Story 4.1/4.2: post-generation validation (advisory — no LLM calls)
      const validation = validateOutput(generatedFiles)
      if (validation.errors.length > 0) {
        validation.errors.forEach(err => toast.error(err))
      }
      if (validation.warnings.length > 0) {
        validation.warnings.forEach(warn => {
          console.warn('[output-validator]', warn)
          toast.warning(warn)
        })
      }

      // Story 4.4: run LLM code reviewer on filtered files before setting generation state
      const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, callLLMForReview, 3)
      if (reviewResult.totalIssues > 0) {
        toast.success(
          `Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`,
        )
      }

      // Story 4.2: use filteredFiles (files that passed the allowed-files gate)
      const reviewedFiles = reviewResult.files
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
      // onGenerationSaved triggers useSuggestionsEngine.generateSuggestions in App.tsx
      onGenerationSaved(generation)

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
      // Story 3.4: use context level 'standard' for refinement (App.tsx + index.css only)
      const contextLevel = selectContextLevel('refine')
      const contextFiles = selectContextFiles(contextLevel, currentGeneration.files)

      setStreamingContent('')
      const result = await callLLM({
        mode: 'streaming',
        messages: [
          // outputFormat: 'none' — the refine user prompt already defines the JSON structure
          // ({ "changes": [...] }). Omitting OUTPUT_FORMAT_RULES avoids contradicting it.
          { role: 'system', content: buildSystemPrompt({ templateManifest, outputFormat: 'none' }) },
          {
            role: 'user',
            content: buildRefinePrompt({
              originalPrompt: currentGeneration.prompt,
              refinement,
              currentFiles: contextFiles,
              contextLevel,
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

      // Story 4.1/4.2: post-refinement validation (advisory — no LLM calls)
      const validation = validateOutput(parsedFiles)
      if (validation.errors.length > 0) {
        validation.errors.forEach(err => toast.error(err))
      }
      if (validation.warnings.length > 0) {
        validation.warnings.forEach(warn => {
          console.warn('[output-validator]', warn)
          toast.warning(warn)
        })
      }

      const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, callLLMForReview, 3)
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
      // Story 3.4: applySuggestion is a refinement operation — use 'standard' context level
      const contextLevel = selectContextLevel('refine')
      const contextFiles = selectContextFiles(contextLevel, currentGeneration.files)

      setStreamingContent('')
      const result = await callLLM({
        mode: 'streaming',
        messages: [
          // outputFormat: 'none' — the refine user prompt already defines the JSON structure
          // ({ "changes": [...] }). Omitting OUTPUT_FORMAT_RULES avoids contradicting it.
          { role: 'system', content: buildSystemPrompt({ templateManifest, outputFormat: 'none' }) },
          {
            role: 'user',
            content: buildRefinePrompt({
              originalPrompt: currentGeneration.prompt,
              refinement: `${suggestion.title} - ${suggestion.description}`,
              currentFiles: contextFiles,
              contextLevel,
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

      // Story 4.1/4.2: post-generation validation (advisory — no LLM calls)
      const validation = validateOutput(parsedFiles)
      if (validation.errors.length > 0) {
        validation.errors.forEach(err => toast.error(err))
      }
      if (validation.warnings.length > 0) {
        validation.warnings.forEach(warn => {
          console.warn('[output-validator]', warn)
          toast.warning(warn)
        })
      }

      const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, callLLMForReview, 3)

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
