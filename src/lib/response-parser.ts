import type { TemplateFile } from '@/lib/template-loader'
import type { GenerationOutput, Suggestion } from '@/types'

// ---------------------------------------------------------------------------
// response-parser.ts
// Replaces the regex-based parseFileBlocks() from App.tsx (Story 1.3).
// All LLM responses are now expected to be JSON — no markdown heuristics.
// ---------------------------------------------------------------------------

/**
 * Strip optional markdown code fences that LLMs sometimes wrap JSON in.
 * Handles both ```json ... ``` and ``` ... ``` forms.
 *
 * Strategy: strip the outermost fence pair only. If the LLM response contains
 * multiple fenced blocks, only the first is extracted. Nested backticks inside
 * a JSON string value (e.g. a README with bash code blocks) are preserved
 * because JSON.stringify escapes them — the outer fence boundaries are found by
 * locating the opening fence and the matching closing fence at the same indent
 * level using a two-pass approach: non-greedy first (fast path), then greedy
 * fallback if the non-greedy result is not valid JSON.
 *
 * Example — single fenced block:
 *   Input:  ```json\n{ "files": [...] }\n```
 *   Output: { "files": [...] }
 *
 * Example — inner backticks preserved (JSON-stringified content):
 *   Input:  ```json\n{"files":[{"content":"```bash\nnpm i\n```"}]}\n```
 *   Output: {"files":[{"content":"```bash\nnpm i\n```"}]}
 */
export function extractJSON(raw: string): string {
  // Fast path: if not fenced at all, return trimmed string directly
  const trimmed = raw.trim()
  if (!trimmed.startsWith('```')) return trimmed

  // Non-greedy: capture up to the FIRST closing fence
  const nonGreedy = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```/)
  if (nonGreedy) {
    const candidate = nonGreedy[1].trim()
    // Validate: if parseable, the non-greedy result is correct (no nested fences)
    try { JSON.parse(candidate); return candidate } catch { /* fall through */ }
  }

  // Greedy fallback: capture everything between first and last fence.
  // Needed when the JSON content itself contains triple-backtick substrings
  // (e.g. a file with bash code blocks) that would prematurely end the match.
  const greedy = trimmed.match(/^```(?:json)?\s*([\s\S]*)```\s*$/)
  return greedy ? greedy[1].trim() : trimmed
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
export function assertFileItemShape(items: unknown[], arrayName: string): void {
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
 * Parse a refinement LLM response (`{ "changes": [...] }` or fallback `{ "files": [...] }`) into TemplateFile[].
 *
 * Used by handleApplySuggestion and handleRefine in App.tsx.
 * - Primary format: `{ "changes": [...] }` — incremental, only modified files
 * - Fallback format: `{ "files": [...] }` — full file list (backward compatibility)
 * - Validates each change item has string path and content (runtime type guard, same as parseGenerationOutput)
 * - Throws a descriptive Error if neither changes nor files is present, or both are empty.
 */
export function parseRefinementOutput(raw: string): TemplateFile[] {
  const json = extractJSON(raw)
  const parsed = JSON.parse(json) as Record<string, unknown>

  let fileList: unknown[]
  if (Array.isArray(parsed.changes) && parsed.changes.length > 0) {
    fileList = parsed.changes
  } else if (Array.isArray(parsed.files) && parsed.files.length > 0) {
    fileList = parsed.files
  } else {
    throw new Error('Refinement response has neither changes nor files key, or they are empty')
  }

  assertFileItemShape(fileList, 'changes')
  return (fileList as Array<{ path: string; content: string }>).map((f) => {
    const normalizedPath =
      f.path.endsWith('.ts') && !f.path.endsWith('.tsx') && /<[A-Za-z]/.test(f.content)
        ? f.path + 'x'
        : f.path
    return {
      path: normalizedPath,
      content: f.content,
      language: ext2lang(normalizedPath),
    }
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
  data.suggestions.forEach((item, idx) => {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as Record<string, unknown>).title !== 'string' ||
      typeof (item as Record<string, unknown>).description !== 'string'
    ) {
      throw new Error(
        `LLM suggestion[${idx}] is malformed — expected { title: string, description: string }, got: ${JSON.stringify(item)}`,
      )
    }
  })
  return data.suggestions.map((s) => ({
    id: crypto.randomUUID(),
    title: s.title,
    description: s.description,
  }))
}
