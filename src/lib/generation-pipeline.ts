/**
 * src/lib/generation-pipeline.ts
 *
 * Explicit generation pipeline with intent classification (Story 5.3).
 * Each step is a named, independently importable async function.
 *
 * Pipeline order:
 *   classifyIntent → buildPrompt → callLLM → parseOutput →
 *   validateOutput → repairIfNeeded → mergeTemplate → compilePreview
 */

import { toast } from 'sonner'
import type { TemplateFile } from '@/lib/template-loader'
import type { ValidationResult } from '@/lib/output-validator'
import type { CallLLMOptions } from '@/types'
import {
  buildSystemPrompt,
  buildGeneratePrompt,
  buildRefinePrompt,
  buildSuggestionPrompt,
  selectContextLevel,
  selectContextFiles,
} from '@/lib/prompt-builders'
import { parseGenerationOutput, parseRefinementOutput } from '@/lib/response-parser'
import { validateOutput } from '@/lib/output-validator'

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

/** Classifies the user's intent: brand-new generation, refinement, or suggestion request. */
export type PipelineIntent = 'new' | 'refine' | 'suggest'

/** Input to the generation pipeline. */
export interface PipelineInput {
  userPrompt: string
  hasCurrentGeneration: boolean
  currentFiles?: TemplateFile[]
  refinementInput?: string
}

/** External dependencies injected into runGenerationPipeline (for testability). */
export interface PipelineDeps {
  callLLM: (options: CallLLMOptions) => Promise<string>
  templateFiles: TemplateFile[]
  onPreviewReady: (files: TemplateFile[]) => void
  templateManifest?: import('@/lib/template-loader').TemplateManifest
  /** Override the context level used when building the prompt. Defaults to intent-derived level. */
  contextLevel?: import('@/lib/prompt-builders').ContextLevel
}

/** Result returned from runGenerationPipeline. */
export interface PipelineResult {
  intent: PipelineIntent
  files: TemplateFile[]
  validation: ValidationResult
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 1: classifyIntent
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Classifies the user's generation intent without an LLM call.
 *
 * Rules:
 *   - No current generation → 'new'
 *   - Current generation + suggestion keywords → 'suggest'
 *   - Current generation + anything else → 'refine'
 */
export function classifyIntent(
  prompt: string,
  hasCurrentGeneration: boolean,
): PipelineIntent {
  if (!hasCurrentGeneration) return 'new'

  const lower = prompt.toLowerCase()

  if (
    lower.includes('suggest') ||
    lower.includes('improve') ||
    lower.includes('what can') ||
    lower.includes('ideas') ||
    lower.includes('recommend')
  ) return 'suggest'

  return 'refine'
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 2: buildPrompt
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Builds the messages array for the LLM call based on intent and pipeline input.
 * Delegates to prompt-builders.ts.
 */
export function buildPrompt(
  intent: PipelineIntent,
  input: PipelineInput,
  templateManifest?: import('@/lib/template-loader').TemplateManifest,
  contextLevelOverride?: import('@/lib/prompt-builders').ContextLevel,
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const systemPrompt = buildSystemPrompt({ templateManifest })

  if (intent === 'new') {
    const contextLevel = contextLevelOverride ?? selectContextLevel('generate')
    const contextFiles = selectContextFiles(contextLevel, input.currentFiles ?? [])
    return [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: buildGeneratePrompt({
          userRequest: input.userPrompt,
          contextFiles,
          contextLevel,
        }),
      },
    ]
  }

  if (intent === 'suggest') {
    const fileList = (input.currentFiles ?? []).map(f => f.path)
    return [
      // No system prompt for suggestions — the suggestion prompt defines its own output format
      // (consistent with useSuggestionsEngine which also sends no system prompt for suggest calls)
      {
        role: 'user' as const,
        content: buildSuggestionPrompt({
          originalPrompt: input.userPrompt,
          fileList,
        }),
      },
    ]
  }

  // intent === 'refine'
  const contextLevel = contextLevelOverride ?? selectContextLevel('refine')
  const contextFiles = selectContextFiles(contextLevel, input.currentFiles ?? [])
  return [
    { role: 'system' as const, content: buildSystemPrompt({ templateManifest, outputFormat: 'none' }) },
    {
      role: 'user',
      content: buildRefinePrompt({
        originalPrompt: input.userPrompt,
        refinement: input.refinementInput ?? input.userPrompt,
        currentFiles: contextFiles,
        contextLevel,
      }),
    },
  ]
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 3: parseOutput
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Parses the raw LLM response string into TemplateFile[].
 * Delegates to response-parser.ts. Uses parseGenerationOutput for 'new'/'suggest'
 * and parseRefinementOutput for 'refine'.
 */
export function parseOutput(raw: string, intent: PipelineIntent): TemplateFile[] {
  if (intent === 'refine') {
    return parseRefinementOutput(raw)
  }
  return parseGenerationOutput(raw)
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 4: repairIfNeeded  (stub — placeholder for future repair logic)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Passthrough stub for future repair logic.
 * Future stories (Epic 6/7) could add: retry with stricter JSON format,
 * LLM repair pass for malformed output, etc.
 */
export function repairIfNeeded(
  files: TemplateFile[],
  _validation: ValidationResult,
): TemplateFile[] {
  // Future: trigger repair pass if validation has errors
  return files
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 5: mergeTemplate
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Merges generated files over the base template.
 * - Generated file wins when path matches a base template file.
 * - Custom generated files (not in base template) are appended.
 * - Base template files not touched by generation are kept as-is.
 */
export function mergeTemplate(
  baseFiles: TemplateFile[],
  generatedFiles: TemplateFile[],
): TemplateFile[] {
  const allFiles = baseFiles.map(templateFile => {
    const generatedFile = generatedFiles.find(f => f.path === templateFile.path)
    return generatedFile || templateFile
  })

  // Add custom files not in the base template (e.g. src/components/MyButton.tsx)
  generatedFiles.forEach(genFile => {
    if (!baseFiles.find(tf => tf.path === genFile.path)) {
      allFiles.push(genFile)
    }
  })

  return allFiles
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 6: compilePreview
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Triggers the preview iframe refresh by calling onPreviewReady with the merged files.
 * Wrapping in try/catch is the caller's responsibility (runGenerationPipeline does this).
 */
export function compilePreview(
  files: TemplateFile[],
  onPreviewReady: (files: TemplateFile[]) => void,
): void {
  onPreviewReady(files)
}

// ─────────────────────────────────────────────────────────────────────────────
// Orchestrator: runGenerationPipeline
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Runs the full generation pipeline in order:
 *   classifyIntent → buildPrompt → callLLM → parseOutput →
 *   validateOutput → repairIfNeeded → mergeTemplate → compilePreview
 *
 * compilePreview failures are caught and toasted — files are still saved.
 *
 * @param input  - User prompt + generation context
 * @param deps   - Injected dependencies: callLLM, templateFiles, onPreviewReady
 */
export async function runGenerationPipeline(
  input: PipelineInput,
  deps: PipelineDeps,
): Promise<PipelineResult> {
  const intent = classifyIntent(input.userPrompt, input.hasCurrentGeneration)
  const messages = buildPrompt(intent, input, deps.templateManifest, deps.contextLevel)
  const raw = await deps.callLLM({ messages, mode: intent === 'suggest' ? 'json' : 'streaming' })
  const parsedFiles = parseOutput(raw, intent)
  const validation = validateOutput(parsedFiles)
  const repairedFiles = repairIfNeeded(validation.filteredFiles, validation)
  const mergedFiles = mergeTemplate(deps.templateFiles, repairedFiles)

  try {
    await compilePreview(mergedFiles, deps.onPreviewReady)
  } catch (_err) {
    toast.error('Preview failed to compile — files are saved')
  }

  return { intent, files: mergedFiles, validation }
}
