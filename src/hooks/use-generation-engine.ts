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

import { useState, useRef } from 'react'
import { toast } from 'sonner'
import type { Generation, Suggestion, CallLLMOptions, RefinementHistoryItem, TokenUsage } from '@/types'
import type { TemplateFile, TemplateManifest } from '@/lib/template-loader'
import { buildSystemPrompt, buildRefinePrompt, buildGeneratePrompt, selectContextLevel, selectContextFiles } from '@/lib/prompt-builders'
import type { ContextLevel } from '@/lib/prompt-builders'
import { estimateMessagesTokens, chooseContextLevel } from '@/lib/token-estimator'
import { parseRefinementOutput, parseGenerationOutput } from '@/lib/response-parser'
import { reviewGeneratedFiles } from '@/lib/code-reviewer'
import { validateOutput, fixRelativeImportPaths } from '@/lib/output-validator'
import { logLLMCall, measureLLMCall } from '@/lib/observability'
import { runGenerationPipeline, parseOutput } from '@/lib/generation-pipeline'
import { repairJSON } from '@/lib/json-repairer'
import type { ModelConfig, TaskType } from '@/lib/model-router'
import { resolveModelId, resolveTokenLimit } from '@/lib/model-router'

// ─────────────────────────────────────────────────────────────────────────────
// Token-limit error detection helper
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns true when the thrown error is a `tokens_limit_reached` API response.
 * The error message is set by callLLM in App.tsx:
 *   `GitHub Models error 413: {"error":{"code":"tokens_limit_reached",...}}`
 */
function isTokensLimitError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('tokens_limit_reached')
}

/**
 * Returns true when the error is a JSON parsing failure from the LLM response.
 * Covers structurally broken JSON emitted by the model (missing quotes, bad escapes, etc.)
 * AND malformed file items where the LLM truncated a key (e.g. `"path"` → `""`).
 * These errors are transient — a fresh call to the same model often produces valid JSON.
 */
export function isJSONParseError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  const msg = err.message
  return (
    msg.includes('not valid JSON') ||
    msg.includes('Bad control character') ||
    msg.includes('Bad escaped character') ||
    msg.includes('Unexpected token') ||
    msg.includes('Unexpected end of JSON') ||
    msg.includes('Expected') || // e.g. "Expected ',' or '}' after property value"
    msg.includes('is malformed') || // e.g. "files[0] is malformed — expected { path: string, content: string }"
    msg.includes('LLM returned no files') // empty files array
  )
}

/** Degradation order: full → standard → minimal */
const CONTEXT_LEVEL_DEGRADATION: ContextLevel[] = ['full', 'standard', 'minimal']

/**
 * Returns the next (lower) context level in the degradation order,
 * or null if we are already at 'minimal'.
 */
function degradeContextLevel(current: ContextLevel): ContextLevel | null {
  const idx = CONTEXT_LEVEL_DEGRADATION.indexOf(current)
  return idx < CONTEXT_LEVEL_DEGRADATION.length - 1
    ? CONTEXT_LEVEL_DEGRADATION[idx + 1]
    : null
}

// ─────────────────────────────────────────────────────────────────────────────
// Token usage accumulation helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Merges a new TokenUsage into an accumulated total.
 * The `estimated` flag is true if ANY contributing call was estimated.
 */
function mergeTokenUsage(acc: TokenUsage | undefined, next: TokenUsage): TokenUsage {
  if (!acc) return { ...next }
  return {
    inputTokens: acc.inputTokens + next.inputTokens,
    outputTokens: acc.outputTokens + next.outputTokens,
    model: next.model, // keep the last model used
    estimated: acc.estimated || next.estimated,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public interfaces
// ─────────────────────────────────────────────────────────────────────────────

export interface UseGenerationEngineOptions {
  callLLM: (options: CallLLMOptions) => Promise<string>
  templateFiles: TemplateFile[]
  templateManifest?: TemplateManifest
  onGenerationSaved: (generation: Generation) => void
  modelConfigs?: ModelConfig[]
  selectedConfigId?: string
  /**
   * When non-null, the user has rolled back to a previous history item.
   * A new refine will truncate refinementHistory at this item before appending.
   */
  activeHistoryItemId?: string | null
}

export interface UseGenerationEngineReturn {
  generate: (prompt: string) => Promise<void>
  refine: (refinement: string) => Promise<void>
  applySuggestion: (suggestion: Suggestion) => Promise<void>
  replayResponse: (raw: string, targetItemId: string) => Promise<void>
  isGenerating: boolean
  isReplaying: boolean
  /**
   * When a 429 rate-limit retry is in progress, holds the timestamp (ms) at which
   * the next attempt will be made (Date.now() + waitMs). Null otherwise.
   */
  rateLimitRetryAt: number | null
  /** Cancels any in-progress generation/refinement, including rate-limit backoff waits. */
  cancelGeneration: () => void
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
  modelConfigs = [],
  selectedConfigId = '',
  activeHistoryItemId = null,
}: UseGenerationEngineOptions): UseGenerationEngineReturn {
  const [isGenerating, setIsGenerating] = useState(false)
  const [isReplaying, setIsReplaying] = useState(false)
  const [currentGeneration, setCurrentGeneration] = useState<Generation | null>(null)
  const [rateLimitRetryAt, setRateLimitRetryAt] = useState<number | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  /** Accumulates token usage across the entire session (all generate/refine/apply calls). */
  const sessionTokenUsageRef = useRef<TokenUsage | undefined>(undefined)

  /** Cancels any in-progress generation, including rate-limit backoff waits. */
  const cancelGeneration = () => {
    abortControllerRef.current?.abort()
  }

  /**
   * Callback passed into every callLLM() call.
   * Sets rateLimitRetryAt so the UI can display a countdown.
   * Reset to null in the finally block of each operation.
   */
  const onRateLimit = (retryInMs: number) => {
    setRateLimitRetryAt(Date.now() + retryInMs)
  }

  /**
   * Compatibility shim bridging the old `(prompt, large) => Promise<string>` signature
   * expected by code-reviewer.ts to the CallLLMOptions interface (Story 1.4).
   * The `_large` flag is intentionally ignored — model selection is handled upstream.
   */
  const callLLMForReview = (_prompt: string, _large: boolean): Promise<string> =>
    callLLM({ mode: 'json', messages: [{ role: 'user', content: _prompt }], task: 'review' })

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
    const abortController = new AbortController()
    abortControllerRef.current = abortController
    const signal = abortController.signal

    try {
      // Story 5.3: delegate to runGenerationPipeline for intent classification + pipeline orchestration.
      // Option D: proactively estimate tokens at 'full' level to choose the best starting contextLevel.
      // Option C retry loop below remains as a safety net for unexpected overages.
      const probeGenerateMessages = [
        { role: 'system' as const, content: buildSystemPrompt({ templateManifest }) },
        {
          role: 'user' as const,
          content: buildGeneratePrompt({
            userRequest: prompt,
            contextFiles: selectContextFiles('full', templateFiles),
            contextLevel: 'full',
          }),
        },
      ]
      const estimatedGenerateTokens = estimateMessagesTokens(probeGenerateMessages)
      const generateModelLimit = resolveTokenLimit(modelConfigs, selectedConfigId, 'generate')
      let generateContextLevel: ContextLevel = chooseContextLevel(estimatedGenerateTokens, generateModelLimit)
      if (generateContextLevel !== 'full') {
        console.info(
          '[token-estimator] proactive contextLevel:',
          generateContextLevel,
          '(estimated:',
          estimatedGenerateTokens,
          'tokens, limit:',
          generateModelLimit,
          ')',
        )
      }

      const pipelineCallLLM = async (options: import('@/types').CallLLMOptions): Promise<string> => {
        const stopGenerate = measureLLMCall()
        const promptLengthChars = options.messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0)
        let result = ''
        let generateError: string | undefined
        let stepTokenUsage: TokenUsage | undefined
        try {
          result = await callLLM({
            ...options,
            task: 'generate',
            onRateLimit,
            signal,
            onTokenUsage: (usage) => {
              stepTokenUsage = mergeTokenUsage(stepTokenUsage, usage)
              sessionTokenUsageRef.current = mergeTokenUsage(sessionTokenUsageRef.current, usage)
            },
          })
          if (!result || result.trim() === '') {
            throw new Error('Empty response from LLM')
          }
          return result
        } catch (err) {
          generateError = err instanceof Error ? err.message : String(err)
          throw err
        } finally {
          logLLMCall({
            model: resolveModelId(modelConfigs, selectedConfigId, 'generate'),
            task: 'generate',
            promptLengthChars,
            responseLengthChars: result.length,
            durationMs: stopGenerate(),
            error: generateError,
          })
        }
      }

      // onPreviewReady: triggers React state update with merged files
      const onPreviewReady = (files: TemplateFile[]) => {
        setCurrentGeneration(prev => prev ? { ...prev, files } : null)
      }

      // Option C retry loop: full → standard → minimal on tokens_limit_reached (safety net)
      // JSON repair is now handled by repairJSON() inside runGenerationPipeline
      let pipelineResult: Awaited<ReturnType<typeof runGenerationPipeline>> | null = null
      while (true) {
        try {
          pipelineResult = await runGenerationPipeline(
            {
              userPrompt: prompt,
              hasCurrentGeneration: currentGeneration !== null,
              currentFiles: templateFiles,
              // jsonErrorHint supprimé — plus de retry aveugle JSON
            },
            {
              callLLM: pipelineCallLLM,
              templateFiles,
              onPreviewReady,
              templateManifest,
              contextLevel: generateContextLevel,
            },
          )
          break
        } catch (err) {
          if (isTokensLimitError(err)) {
            const nextLevel = degradeContextLevel(generateContextLevel)
            if (nextLevel === null) {
              throw new Error('Prompt too large even with minimal context. Try a shorter description.')
            }
            console.warn('[callLLM] tokens_limit_reached, retrying with contextLevel:', nextLevel)
            generateContextLevel = nextLevel
          } else {
            throw err  // plus de retry JSON ici — c'est géré dans le pipeline
          }
        }
      }

      const { files: mergedFiles, validation, rawResponse: pipelineRawResponse } = pipelineResult!

      // AC #3: log filesGenerated count post-parse
      logLLMCall({
        model: resolveModelId(modelConfigs, selectedConfigId, 'generate'),
        task: 'generate',
        promptLengthChars: 0,
        responseLengthChars: 0,
        durationMs: 0,
        filesGenerated: mergedFiles.length,
      })

      // Surface validation issues (advisory — generation still saved)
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

      // Merge reviewed files over pipeline-merged files
      const reviewedFiles = reviewResult.files
      const allFiles = mergedFiles.map(templateFile => {
        const reviewedFile = reviewedFiles.find((f: TemplateFile) => f.path === templateFile.path)
        return reviewedFile || templateFile
      })
      reviewedFiles.forEach((genFile: TemplateFile) => {
        if (!mergedFiles.find(tf => tf.path === genFile.path)) {
          allFiles.push(genFile)
        }
      })

      const generationId = Date.now().toString()
      const generateTokenUsage = sessionTokenUsageRef.current
      const generation: Generation = {
        id: generationId,
        prompt,
        files: allFiles,
        timestamp: Date.now(),
        rawResponse: pipelineRawResponse,
        sessionTokenUsage: generateTokenUsage,
        refinementHistory: [
          {
            id: `${generationId}-initial`,
            prompt,
            timestamp: Date.now(),
            type: 'initial',
            files: allFiles,
            rawResponse: pipelineRawResponse,
            tokenUsage: generateTokenUsage,
          },
        ],
      }

      setCurrentGeneration(generation)
      // onGenerationSaved triggers useSuggestionsEngine.generateSuggestions in App.tsx
      onGenerationSaved(generation)

      toast.success('Application generated successfully!')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      console.error('Generation error:', error)
      const errorMessage = error instanceof Error ? error.message : 'Failed to generate application'
      toast.error(errorMessage)
    } finally {
      setIsGenerating(false)
      setRateLimitRetryAt(null)
      abortControllerRef.current = null
    }
  }

  /**
   * Refine the current generation with a user-provided refinement instruction.
   * Extracted from App.tsx handleRefine (lines ~517–578).
   */
  const refine = async (refinement: string): Promise<void> => {
    if (!currentGeneration || !refinement.trim()) return

    setIsGenerating(true)
    const abortController = new AbortController()
    abortControllerRef.current = abortController
    const signal = abortController.signal

    try {
      // Story 3.4: use context level 'standard' for refinement (App.tsx + index.css only).
      // Option D: proactively estimate tokens at 'full' level to choose the best starting contextLevel.
      // Option C retry loop below remains as a safety net for unexpected overages.
      const probeRefineMessages = [
        { role: 'system' as const, content: buildSystemPrompt({ templateManifest, outputFormat: 'none' }) },
        {
          role: 'user' as const,
          content: buildRefinePrompt({
            originalPrompt: currentGeneration.prompt,
            refinement,
            currentFiles: selectContextFiles('full', currentGeneration.files),
            contextLevel: 'full',
          }),
        },
      ]
      const estimatedRefineTokens = estimateMessagesTokens(probeRefineMessages)
      const refineModelLimit = resolveTokenLimit(modelConfigs, selectedConfigId, 'refine')
      let contextLevel = chooseContextLevel(estimatedRefineTokens, refineModelLimit)
      if (contextLevel !== selectContextLevel('refine')) {
        console.info(
          '[token-estimator] proactive contextLevel:',
          contextLevel,
          '(estimated:',
          estimatedRefineTokens,
          'tokens, limit:',
          refineModelLimit,
          ')',
        )
      }

      let refineResult = ''
      let refineLengthChars = 0
      let refineStepTokenUsage: TokenUsage | undefined
      while (true) {
        const contextFiles = selectContextFiles(contextLevel, currentGeneration.files)

        const refineMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
            // outputFormat: 'none' — the refine user prompt already defines the JSON structure
            // ({ "changes": [...] }). Omitting OUTPUT_FORMAT_RULES avoids contradicting it.
            { role: 'system' as const, content: buildSystemPrompt({ templateManifest, outputFormat: 'none' }) },
            {
              role: 'user' as const,
              content: buildRefinePrompt({
                originalPrompt: currentGeneration.prompt,
                refinement,
                currentFiles: contextFiles,
                allFilePaths: currentGeneration.files.map(f => f.path),
                contextLevel,
              }),
            },
          ]

        refineLengthChars = refineMessages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0)

        const stopRefine = measureLLMCall()
        let refineError: string | undefined
        try {
          refineResult = await callLLM({
            mode: 'json',
            messages: refineMessages,
            task: 'refine',
            onRateLimit,
            signal,
            onTokenUsage: (usage) => {
              refineStepTokenUsage = mergeTokenUsage(refineStepTokenUsage, usage)
              sessionTokenUsageRef.current = mergeTokenUsage(sessionTokenUsageRef.current, usage)
            },
          })
          logLLMCall({
            model: resolveModelId(modelConfigs, selectedConfigId, 'refine'),
            task: 'refine',
            promptLengthChars: refineLengthChars,
            responseLengthChars: refineResult.length,
            durationMs: stopRefine(),
            error: refineError,
          })
          // Attempt JSON parse here so we can retry on failure
          parseRefinementOutput(refineResult)
          break
        } catch (err) {
          refineError = err instanceof Error ? err.message : String(err)
          logLLMCall({
            model: resolveModelId(modelConfigs, selectedConfigId, 'refine'),
            task: 'refine',
            promptLengthChars: refineLengthChars,
            responseLengthChars: refineResult.length,
            durationMs: stopRefine(),
            error: refineError,
          })
          if (isTokensLimitError(err)) {
            const nextLevel = degradeContextLevel(contextLevel)
            if (nextLevel === null) {
              throw new Error('Prompt too large even with minimal context. Try a shorter refinement.')
            }
            console.warn('[callLLM] tokens_limit_reached, retrying with contextLevel:', nextLevel)
            contextLevel = nextLevel
            // continue retry loop with reduced context
          } else {
            throw err  // plus de retry JSON ici — c'est géré dans repairJSON
          }
        }
      }

      const parsedFiles = parseRefinementOutput(refineResult)

      if (parsedFiles.length === 0) {
        toast.warning(
          'The AI returned no file changes. Try rephrasing your refinement or be more specific.',
        )
        return
      }

      // Auto-correct relative import paths the LLM may have shortened during refine
      // e.g. `from './UploadZone'` → `from './components/UploadZone'`
      // Uses all currently-known files as the reference set for slug matching.
      const correctedFiles = fixRelativeImportPaths(parsedFiles, currentGeneration.files)

      // Story 4.1/4.2: post-refinement validation (advisory — no LLM calls)
      const validation = validateOutput(correctedFiles)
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

      // Merge: start from all existing files, overlay the reviewed (modified) ones,
      // then append any new files the LLM added. This ensures custom component files
      // (e.g. src/components/TokenGraph.tsx) that were NOT part of the refinement
      // are never accidentally dropped when contextLevel was 'standard' or 'minimal'.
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

      const refinementItem: RefinementHistoryItem = {
        id: Date.now().toString(),
        prompt: refinement,
        timestamp: Date.now(),
        type: 'refinement',
        files: updatedFiles,
        rawResponse: refineResult,
        tokenUsage: refineStepTokenUsage,
      }

      // If the user rolled back to a previous version, truncate forward history
      // before appending the new refinement.
      const baseHistory = currentGeneration.refinementHistory ?? []
      const truncatedHistory = activeHistoryItemId != null
        ? baseHistory.slice(0, baseHistory.findIndex(i => i.id === activeHistoryItemId) + 1)
        : baseHistory

      const generation: Generation = {
        // Keep the same id so onGenerationSaved updates in place rather than adding a new entry
        id: currentGeneration.id,
        prompt: currentGeneration.prompt,
        files: updatedFiles,
        timestamp: Date.now(),
        sessionTokenUsage: sessionTokenUsageRef.current,
        refinementHistory: [...truncatedHistory, refinementItem],
      }
      setCurrentGeneration(generation)
      onGenerationSaved(generation)
      toast.success('Refinement applied!')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      console.error('Refinement error:', error)
      const msg = error instanceof Error ? error.message : 'Failed to apply refinement'
      // Surface the "prompt too large" message directly; otherwise use a generic message
      const userMsg = isTokensLimitError(error)
        ? 'Prompt too large even with minimal context. Try a shorter refinement.'
        : msg.startsWith('Prompt too large')
          ? msg
          : 'Failed to apply refinement'
      toast.error(userMsg)
    } finally {
      setIsGenerating(false)
      setRateLimitRetryAt(null)
      abortControllerRef.current = null
    }
  }

  /**
   * Apply a suggested improvement to the current generation.
   * Extracted from App.tsx handleApplySuggestion (lines ~443–515).
   */
  const applySuggestion = async (suggestion: Suggestion): Promise<void> => {
    if (!currentGeneration) return

    setIsGenerating(true)
    const abortController = new AbortController()
    abortControllerRef.current = abortController
    const signal = abortController.signal
    const newPrompt = `${currentGeneration.prompt}\n\nImprovement: ${suggestion.title} - ${suggestion.description}`

    try {
      // Story 3.4: applySuggestion is a refinement operation — use 'standard' context level.
      // Option D: proactively estimate tokens at 'full' level to choose the best starting contextLevel.
      // Option C retry loop below remains as a safety net for unexpected overages.
      const refinementText = `${suggestion.title} - ${suggestion.description}`
      const probeApplyMessages = [
        { role: 'system' as const, content: buildSystemPrompt({ templateManifest, outputFormat: 'none' }) },
        {
          role: 'user' as const,
          content: buildRefinePrompt({
            originalPrompt: currentGeneration.prompt,
            refinement: refinementText,
            currentFiles: selectContextFiles('full', currentGeneration.files),
            contextLevel: 'full',
          }),
        },
      ]
      const estimatedApplyTokens = estimateMessagesTokens(probeApplyMessages)
      const applyModelLimit = resolveTokenLimit(modelConfigs, selectedConfigId, 'refine')
      let contextLevel = chooseContextLevel(estimatedApplyTokens, applyModelLimit)
      if (contextLevel !== selectContextLevel('refine')) {
        console.info(
          '[token-estimator] proactive contextLevel:',
          contextLevel,
          '(estimated:',
          estimatedApplyTokens,
          'tokens, limit:',
          applyModelLimit,
          ')',
        )
      }

      let applyResult = ''
      let applyLengthChars = 0
      let applyStepTokenUsage: TokenUsage | undefined
      while (true) {
        const contextFiles = selectContextFiles(contextLevel, currentGeneration.files)

        const applyMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
            // outputFormat: 'none' — the refine user prompt already defines the JSON structure
            // ({ "changes": [...] }). Omitting OUTPUT_FORMAT_RULES avoids contradicting it.
            { role: 'system' as const, content: buildSystemPrompt({ templateManifest, outputFormat: 'none' }) },
            {
              role: 'user' as const,
              content: buildRefinePrompt({
                originalPrompt: currentGeneration.prompt,
                refinement: refinementText,
                currentFiles: contextFiles,
                allFilePaths: currentGeneration.files.map(f => f.path),
                contextLevel,
              }),
            },
          ]

        applyLengthChars = applyMessages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0)

        const stopApply = measureLLMCall()
        let applyError: string | undefined
        try {
          applyResult = await callLLM({
            mode: 'json',
            messages: applyMessages,
            task: 'refine',
            onRateLimit,
            signal,
            onTokenUsage: (usage) => {
              applyStepTokenUsage = mergeTokenUsage(applyStepTokenUsage, usage)
              sessionTokenUsageRef.current = mergeTokenUsage(sessionTokenUsageRef.current, usage)
            },
          })
          logLLMCall({
            model: resolveModelId(modelConfigs, selectedConfigId, 'refine'),
            task: 'refine',
            promptLengthChars: applyLengthChars,
            responseLengthChars: applyResult.length,
            durationMs: stopApply(),
            error: applyError,
          })
          // Attempt JSON parse here so we can retry on failure
          parseRefinementOutput(applyResult)
          break
        } catch (err) {
          applyError = err instanceof Error ? err.message : String(err)
          logLLMCall({
            model: resolveModelId(modelConfigs, selectedConfigId, 'refine'),
            task: 'refine',
            promptLengthChars: applyLengthChars,
            responseLengthChars: applyResult.length,
            durationMs: stopApply(),
            error: applyError,
          })
          if (isTokensLimitError(err)) {
            const nextLevel = degradeContextLevel(contextLevel)
            if (nextLevel === null) {
              throw new Error('Prompt too large even with minimal context. Try a shorter improvement.')
            }
            console.warn('[callLLM] tokens_limit_reached, retrying with contextLevel:', nextLevel)
            contextLevel = nextLevel
            // continue retry loop with reduced context
          } else {
            throw err  // plus de retry JSON ici — c'est géré dans repairJSON
          }
        }
      }
      const parsedFiles = parseRefinementOutput(applyResult)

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

      const refinementItem: RefinementHistoryItem = {
        id: Date.now().toString(),
        prompt: `${suggestion.title} - ${suggestion.description}`,
        timestamp: Date.now(),
        type: 'suggestion',
        files: updatedFiles,
        rawResponse: applyResult,
        tokenUsage: applyStepTokenUsage,
      }

      // If the user rolled back to a previous version, truncate forward history
      // before appending the new suggestion.
      const baseHistory = currentGeneration.refinementHistory ?? []
      const truncatedHistory = activeHistoryItemId != null
        ? baseHistory.slice(0, baseHistory.findIndex(i => i.id === activeHistoryItemId) + 1)
        : baseHistory

      const generation: Generation = {
        // Keep the same id so onGenerationSaved updates in place rather than adding a new entry
        id: currentGeneration.id,
        prompt: currentGeneration.prompt,
        files: updatedFiles,
        timestamp: Date.now(),
        sessionTokenUsage: sessionTokenUsageRef.current,
        refinementHistory: [...truncatedHistory, refinementItem],
      }

      setCurrentGeneration(generation)
      onGenerationSaved(generation)

      toast.success('Improvement applied!')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      console.error('Error applying suggestion:', error)
      const msg = error instanceof Error ? error.message : 'Failed to apply improvement'
      const userMsg = isTokensLimitError(error)
        ? 'Prompt too large even with minimal context. Try a shorter improvement.'
        : msg.startsWith('Prompt too large')
          ? msg
          : 'Failed to apply improvement'
      toast.error(userMsg)
    } finally {
      setIsGenerating(false)
      setRateLimitRetryAt(null)
      abortControllerRef.current = null
    }
  }

  /**
   * Replays the post-LLM processing pipeline on an existing raw response string.
   * No new API call is made — only repair → parse → validate → review.
   * Updates the RefinementHistoryItem (or the Generation itself for 'initial') identified by targetItemId,
   * then calls onGenerationSaved to persist.
   *
   * @param raw          - Raw LLM response string to re-process (may be user-edited)
   * @param targetItemId - ID of the RefinementHistoryItem to update, or the Generation id for the initial entry
   */
  const replayResponse = async (raw: string, targetItemId: string): Promise<void> => {
    if (!currentGeneration) return

    setIsReplaying(true)
    try {
      // Determine intent from the target item
      const history = currentGeneration.refinementHistory ?? []
      const targetItem = history.find(i => i.id === targetItemId)
      const isInitial = targetItem?.type === 'initial' || targetItemId === currentGeneration.id
      const intent: 'new' | 'refine' = isInitial ? 'new' : 'refine'

      // Step 1: repair JSON if needed (no LLM fallback — we're offline intentionally)
      let rawForParse = raw
      try {
        const { repaired, strategy } = await repairJSON(raw, async () => {
          throw new Error('LLM repair disabled during replay')
        })
        if (strategy !== 'none') {
          console.info(`[replay] json repaired via strategy: ${strategy}`)
        }
        rawForParse = repaired
      } catch {
        // Local repair failed — try parsing as-is
      }

      // Step 2: parse
      const parsedFiles = parseOutput(rawForParse, intent)

      if (parsedFiles.length === 0) {
        toast.warning('Replay produced no files — check the raw response JSON')
        return
      }

      // Step 3: validate
      const validation = validateOutput(parsedFiles)
      if (validation.errors.length > 0) {
        validation.errors.forEach(err => toast.error(err))
      }
      if (validation.warnings.length > 0) {
        validation.warnings.forEach(warn => {
          console.warn('[replay][output-validator]', warn)
          toast.warning(warn)
        })
      }

      // Step 4: review
      const reviewResult = await reviewGeneratedFiles(validation.filteredFiles, callLLMForReview, 3)
      if (reviewResult.totalIssues > 0) {
        toast.success(`Fixed ${reviewResult.totalIssues} syntax issue(s) in ${reviewResult.fixedFiles.length} file(s)`)
      }

      // Step 5: merge reviewed files over the current generation's file set
      const replayedFiles = reviewResult.files
      const baseFiles = isInitial ? currentGeneration.files : (targetItem?.files ?? currentGeneration.files)
      const updatedFiles = baseFiles.map(f => replayedFiles.find(r => r.path === f.path) ?? f)
      replayedFiles.forEach(r => {
        if (!baseFiles.find(f => f.path === r.path)) updatedFiles.push(r)
      })

      // Step 6: update the target history item and the generation's top-level files
      // (the top-level files are updated only if the target is the latest item in history)
      const updatedHistory = history.map(item =>
        item.id === targetItemId
          ? { ...item, files: updatedFiles, rawResponse: raw }
          : item
      )
      const isLatest = history.length === 0 || history[history.length - 1].id === targetItemId
      const generation: Generation = {
        ...currentGeneration,
        files: isLatest ? updatedFiles : currentGeneration.files,
        rawResponse: isInitial ? raw : currentGeneration.rawResponse,
        refinementHistory: updatedHistory,
      }

      setCurrentGeneration(generation)
      onGenerationSaved(generation)
      toast.success('Replay applied successfully!')
    } catch (error) {
      console.error('[replay] error:', error)
      toast.error(error instanceof Error ? error.message : 'Replay failed')
    } finally {
      setIsReplaying(false)
    }
  }

  return {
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
  }
}
