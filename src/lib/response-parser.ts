import type { TemplateFile } from '@/lib/template-loader'
import type { GenerationOutput, RefinementOutput, Suggestion } from '@/types'

// ---------------------------------------------------------------------------
// response-parser.ts
// Replaces the regex-based parseFileBlocks() from App.tsx (Story 1.3).
// All LLM responses are now expected to be JSON — no markdown heuristics.
// ---------------------------------------------------------------------------

/**
 * Strip optional markdown code fences that LLMs sometimes wrap JSON in.
 * Handles both ```json ... ``` and ``` ... ``` forms.
 *
 * Uses a greedy outer match anchored to the FIRST opening fence and the LAST
 * closing fence, so that JSON strings containing triple-backtick content (e.g.
 * a README with bash code blocks) are preserved intact.
 *
 * Example:
 *   Input:  ```json\n{ "files": [{"content": "```bash\nnpm i\n```"}] }\n```
 *   Output: { "files": [{"content": "```bash\nnpm i\n```"}] }
 */
export function extractJSON(raw: string): string {
  // Match from first opening fence to the LAST closing fence (greedy body).
  const fenced = raw.match(/^```(?:json)?\s*([\s\S]*)```\s*$/m)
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
 * Validate that each item in a files/changes array has the expected shape.
 * JSON.parse returns `any` — the `as GenerationOutput` cast is a compile-time
 * convenience only.  This guard catches LLM responses where the model returns
 * numbers, nulls, or missing keys in individual file items (H3 fix).
 */
function assertFileItemShape(items: unknown[], arrayName: string): void {
  items.forEach((item, idx) => {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as Record<string, unknown>).path !== 'string' ||
      typeof (item as Record<string, unknown>).content !== 'string'
    ) {
      throw new Error(
        `LLM response ${arrayName}[${idx}] is malformed — expected { path: string, content: string }, got: ${JSON.stringify(item)}`,
      )
    }
  })
}

/**
 * Parse a full-generation LLM response (`{ "files": [...] }`) into TemplateFile[].
 *
 * - Strips optional markdown fences via extractJSON()
 * - Validates that data.files is a non-empty array
 * - Validates each file item has string path and content (runtime type guard)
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
  assertFileItemShape(data.files as unknown[], 'files')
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
 * - Validates each change item has string path and content (runtime type guard)
 * - Throws a descriptive Error if changes is missing or empty.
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
  assertFileItemShape(data.changes as unknown[], 'changes')
  return data.changes.map(({ path, content }) => {
    const hasJSX = /<[A-Za-z][A-Za-z0-9.]*[\s/>]/.test(content)
    const normalizedPath =
      path.endsWith('.ts') && !path.endsWith('.tsx') && hasJSX ? path + 'x' : path
    return { path: normalizedPath, content, language: ext2lang(normalizedPath) }
  })
}

/**
 * Parse a suggestions LLM response (`{ "suggestions": [...] }`) into Suggestion[].
 *
 * Used by useSuggestionsEngine (Story 2.6).
 * - Validates suggestions is a non-empty array
 * - Adds a unique `id` field to each suggestion
 * - Throws a descriptive Error if suggestions is missing or empty.
 */
export function parseSuggestions(raw: string): Suggestion[] {
  const cleaned = extractJSON(raw)
  let data: { suggestions: Array<{ title: string; description: string }> }
  try {
    data = JSON.parse(cleaned)
  } catch (e) {
    throw new Error(`Suggestions response is not valid JSON: ${(e as Error).message}`)
  }
  if (!data.suggestions || !Array.isArray(data.suggestions) || data.suggestions.length === 0) {
    throw new Error('LLM returned no suggestions')
  }
  return data.suggestions.map((s, idx) => ({
    id: `${Date.now()}-${idx}`,
    title: s.title,
    description: s.description,
  }))
}
