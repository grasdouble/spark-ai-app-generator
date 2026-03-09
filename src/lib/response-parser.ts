import type { TemplateFile } from '@/lib/template-loader'
import type { GenerationOutput, RefinementOutput } from '@/types'

// ---------------------------------------------------------------------------
// response-parser.ts
// Replaces the regex-based parseFileBlocks() from App.tsx (Story 1.3).
// All LLM responses are now expected to be JSON — no markdown heuristics.
// ---------------------------------------------------------------------------

/**
 * Strip optional markdown code fences that LLMs sometimes wrap JSON in.
 * Handles both ```json ... ``` and ``` ... ``` forms.
 */
export function extractJSON(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
  return fenced ? fenced[1].trim() : raw.trim()
}

/**
 * Derive the language label from a file path extension.
 * Mirrors the ext2lang logic that was inside parseFileBlocks().
 */
function ext2lang(p: string): string {
  const ext = p.split('.').pop() ?? ''
  if (['tsx', 'ts'].includes(ext)) return 'typescript'
  if (ext === 'css') return 'css'
  if (ext === 'html') return 'html'
  return 'text'
}

/**
 * Parse a full-generation LLM response (`{ "files": [...] }`) into TemplateFile[].
 *
 * - Strips optional markdown fences via extractJSON()
 * - Validates that data.files is a non-empty array
 * - Normalizes .ts files that contain JSX to .tsx (preserving existing App.tsx logic)
 * - Derives language from file extension
 *
 * Throws a descriptive Error on any validation failure.
 */
export function parseGenerationOutput(raw: string): TemplateFile[] {
  const cleaned = extractJSON(raw)
  let data: GenerationOutput
  try {
    data = JSON.parse(cleaned) as GenerationOutput
  } catch (e) {
    throw new Error(`LLM response is not valid JSON: ${(e as Error).message}`)
  }
  if (!data.files || !Array.isArray(data.files) || data.files.length === 0) {
    throw new Error(`LLM returned no files. Response preview: ${cleaned.slice(0, 200)}`)
  }
  return data.files.map(({ path, content }) => {
    // Normalize: a .ts file that contains JSX must use .tsx extension
    const hasJSX = /<[A-Za-z][A-Za-z0-9.]*[\s/>]/.test(content)
    const normalizedPath =
      path.endsWith('.ts') && !path.endsWith('.tsx') && hasJSX ? path + 'x' : path
    return { path: normalizedPath, content, language: ext2lang(normalizedPath) }
  })
}

/**
 * Parse a refinement LLM response (`{ "changes": [...] }`) into TemplateFile[].
 *
 * Used by handleApplySuggestion and handleRefine in App.tsx.
 * Throws a descriptive Error if changes is missing or empty.
 */
export function parseRefinementOutput(raw: string): TemplateFile[] {
  const cleaned = extractJSON(raw)
  let data: RefinementOutput
  try {
    data = JSON.parse(cleaned) as RefinementOutput
  } catch (e) {
    throw new Error(`LLM response is not valid JSON: ${(e as Error).message}`)
  }
  if (!data.changes || !Array.isArray(data.changes) || data.changes.length === 0) {
    throw new Error(`LLM returned no changes. Response preview: ${cleaned.slice(0, 200)}`)
  }
  return data.changes.map(({ path, content }) => {
    const hasJSX = /<[A-Za-z][A-Za-z0-9.]*[\s/>]/.test(content)
    const normalizedPath =
      path.endsWith('.ts') && !path.endsWith('.tsx') && hasJSX ? path + 'x' : path
    return { path: normalizedPath, content, language: ext2lang(normalizedPath) }
  })
}
