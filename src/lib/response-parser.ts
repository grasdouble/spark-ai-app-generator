import type { TemplateFile } from '@/lib/template-loader'
import type { GenerationOutput, Suggestion } from '@/types'

// ---------------------------------------------------------------------------
// response-parser.ts
// Replaces the regex-based parseFileBlocks() from App.tsx (Story 1.3).
// All LLM responses are now expected to be JSON — no markdown heuristics.
// ---------------------------------------------------------------------------

/**
 * Sanitize a raw JSON string by fixing two classes of LLM-generated JSON errors:
 *
 * CLASS 1 — Bad escape sequences (`\s`, `\d`, `\w`, `\0`, `\x41`, etc.)
 *   LLMs generating TypeScript/JS code inside JSON string values often emit bare
 *   backslashes that are valid in JS/regex but invalid in JSON.
 *   Fix: inside string values, replace `\X` (where X is not a valid JSON escape) with `\\X`.
 *
 * CLASS 2 — Literal control characters (ALL of U+0000–U+001F)
 *   LLMs sometimes emit multi-line code directly inside JSON string values instead of
 *   using escape sequences. ALL characters U+0000–U+001F are forbidden in JSON strings
 *   per RFC 8259 §7 (not just \n, \r, \t — all 32 of them).
 *   Fix: inside string values, replace any char with code < 32 with its `\uXXXX` escape.
 *   Well-known ones (\n \r \t \b \f) get their short form; the rest get \uXXXX.
 *
 * Valid JSON escape sequences (RFC 8259 §7):
 *   `\"`, `\\`, `\/`, `\b`, `\f`, `\n`, `\r`, `\t`, `\uXXXX`
 *
 * Examples:
 *   Bad escape:      `{"content": "const re = /\s+/g"}`  →  `{"content": "const re = /\\s+/g"}`
 *   Literal newline: `{"content": "line1<LF>line2"}`      →  `{"content": "line1\nline2"}`
 *   Literal ESC:     `{"content": "before<ESC>after"}`    →  `{"content": "before\u001bafter"}`
 */
export function sanitizeJSONEscapes(raw: string): string {
  const VALID_ESCAPE = new Set(['"', '\\', '/', 'b', 'f', 'n', 'r', 't', 'u'])

  // Short-form escapes for the 5 named control chars; everything else uses \uXXXX
  const NAMED_CONTROL: Record<number, string> = {
    0x08: '\\b',  // U+0008 BACKSPACE
    0x09: '\\t',  // U+0009 HORIZONTAL TAB
    0x0a: '\\n',  // U+000A LINE FEED
    0x0c: '\\f',  // U+000C FORM FEED
    0x0d: '\\r',  // U+000D CARRIAGE RETURN
  }

  let result = ''
  let inString = false
  let i = 0
  while (i < raw.length) {
    const ch = raw[i]
    const code = raw.charCodeAt(i)
    if (!inString) {
      result += ch
      if (ch === '"') inString = true
      i++
    } else {
      if (ch === '\\') {
        const next = raw[i + 1]
        if (next === undefined) {
          // Trailing backslash — pass through (will fail JSON.parse anyway)
          result += ch
          i++
        } else if (VALID_ESCAPE.has(next)) {
          // Valid JSON escape — keep as-is
          result += ch + next
          i += 2
        } else {
          // Invalid escape (e.g. \s, \d, \w, \0, \x41, \a, \e ...) — double the backslash
          result += '\\\\' + next
          i += 2
        }
      } else if (code < 32) {
        // Literal control character (U+0000–U+001F) — forbidden in JSON strings
        if (NAMED_CONTROL[code] !== undefined) {
          result += NAMED_CONTROL[code]
        } else {
          result += '\\u' + code.toString(16).padStart(4, '0')
        }
        i++
      } else if (ch === '"') {
        result += ch
        inString = false
        i++
      } else {
        result += ch
        i++
      }
    }
  }
  return result
}

/**
 * Extract the first valid JSON object from a raw LLM response.
 *
 * LLMs sometimes wrap JSON in markdown fences, prefix it with prose
 * ("Here is the result:\n\n{...}"), or both. This function handles all cases:
 *
 * 1. Fenced block (```json ... ``` or ``` ... ```) — strips fences first,
 *    then applies JSON extraction to the content within.
 * 2. Prose prefix — scans for the first `{` and the matching closing `}` using
 *    a brace-depth counter, then validates the extracted slice with JSON.parse.
 * 3. Clean JSON — returned as-is.
 * 4. Bad escape sequences — sanitizeJSONEscapes() is applied before JSON.parse
 *    to fix LLM-generated `\s`, `\d`, `\w` etc. inside string values.
 *
 * If no valid JSON object is found, the trimmed raw string is returned
 * so the caller's JSON.parse produces a meaningful error.
 *
 * Example — fenced:
 *   Input:  ```json\n{ "files": [...] }\n```
 *   Output: { "files": [...] }
 *
 * Example — prose prefix:
 *   Input:  "Here is your app:\n\n{ \"files\": [...] }"
 *   Output: { "files": [...] }
 *
 * Example — bad escape in content:
 *   Input:  { "content": "const re = /\s+/g" }
 *   Output: { "content": "const re = /\\s+/g" }
 *
 * Example — nested backticks in content preserved:
 *   Input:  ```json\n{"files":[{"content":"```bash\nnpm i\n```"}]}\n```
 *   Output: {"files":[{"content":"```bash\nnpm i\n```"}]}
 */
export function extractJSON(raw: string): string {
  const trimmed = raw.trim()

  // ── Step 1: strip markdown code fences ──────────────────────────────────
  if (trimmed.startsWith('```')) {
    // Non-greedy: capture up to the FIRST closing fence
    const nonGreedy = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```/)
    if (nonGreedy) {
      const candidate = nonGreedy[1].trim()
      const sanitized = sanitizeJSONEscapes(candidate)
      try { JSON.parse(sanitized); return sanitized } catch { /* fall through to greedy */ }
    }
    // Greedy fallback: needed when file content contains triple-backtick substrings
    const greedy = trimmed.match(/^```(?:json)?\s*([\s\S]*)```\s*$/)
    if (greedy) {
      const candidate = greedy[1].trim()
      // Recurse to handle any remaining prose prefix inside the fence
      return extractJSON(candidate)
    }
  }

  // ── Step 2: fast path — already starts with `{` ─────────────────────────
  if (trimmed.startsWith('{')) {
    const sanitized = sanitizeJSONEscapes(trimmed)
    // Validate: if sanitized parses, return it; otherwise fall through to brace-scan
    try { JSON.parse(sanitized); return sanitized } catch { /* fall through */ }
  }

  // ── Step 3: scan for first `{` and find its matching `}` ────────────────
  // Handles prose prefixes like "Here is the generated app:\n\n{..."
  const start = trimmed.indexOf('{')
  if (start === -1) return trimmed  // No JSON object found — let caller fail

  let depth = 0
  let inString = false
  let escape = false
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i]
    if (escape) { escape = false; continue }
    if (ch === '\\' && inString) { escape = true; continue }
    if (ch === '"') { inString = !inString; continue }
    if (inString) continue
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        const candidate = trimmed.slice(start, i + 1)
        const sanitized = sanitizeJSONEscapes(candidate)
        try { JSON.parse(sanitized); return sanitized } catch { /* not valid, keep scanning */ }
      }
    }
  }

  // No valid JSON object found — return trimmed so caller gets a useful error
  return trimmed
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
 * Repair syntactically invalid TypeScript/TSX code produced by the LLM.
 *
 * Known LLM code-generation bugs:
 *
 * CLASS 1 — `as ===` cast+comparison confusion:
 *   LLMs sometimes conflate a TypeScript type cast (`value as 'A' | 'B'`)
 *   with a strict equality check (`value === 'A'`), producing the invalid construct
 *   `value as === 'A' | 'B'` which causes `Unexpected "==="` in esbuild.
 *   Fix: `as ===` → `as` (drop the `===`, keep the cast).
 *   Example: `(e.target.value as === 'Low' | 'Medium')` → `(e.target.value as 'Low' | 'Medium')`
 *
 * @param content - Raw TypeScript/TSX file content from the LLM
 * @returns Repaired content with known invalid patterns corrected
 */
export function repairTypeScriptContent(content: string): string {
  let repaired = content

  // CLASS 1: `as ===` → `as`
  // Pattern: `as ===` (type cast followed by strict equality operator)
  // This is always invalid TypeScript — `as` expects a type, not a comparison.
  repaired = repaired.replace(/\bas\s*===/g, 'as')

  return repaired
}

/**
 * Attempt to repair malformed file items before validation.
 *
 * Known LLM truncation bug: the model occasionally emits `{"":"src/App.tsx","content":"..."}`
 * instead of `{"path":"src/App.tsx","content":"..."}` — the key `"path"` is truncated to `""`.
 * This happens at the start of the streaming response when the first token is cut off.
 *
 * Fix: if an item has an empty-string key `""` whose value looks like a file path,
 * and has no `path` key, rename `""` → `"path"`.
 */
export function repairFileItems(items: unknown[]): unknown[] {
  return items.map(item => {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as Record<string, unknown>).path === 'string'
    ) {
      return item // already valid or unrecognised — leave as-is
    }
    const rec = item as Record<string, unknown>
    // Detect the truncated-key pattern: key "" has a string value that looks like a path
    if (typeof rec[''] === 'string' && (rec[''] as string).includes('/')) {
      const repaired = { ...rec, path: rec[''] }
      delete repaired['']
      return repaired
    }
    return item
  })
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
  const repairedFiles = repairFileItems(data.files as unknown[])
  assertFileItemShape(repairedFiles, 'files')
  return (repairedFiles as Array<{ path: string; content: string }>).map(({ path, content }) => {
    // Repair invalid TypeScript patterns generated by the LLM
    const repairedContent = repairTypeScriptContent(content)
    // Normalize: a .ts file that contains JSX must use .tsx extension
    const hasJSX = /<[A-Za-z][A-Za-z0-9.]*[\s/>]/.test(repairedContent)
    const normalizedPath =
      path.endsWith('.ts') && !path.endsWith('.tsx') && hasJSX ? path + 'x' : path
    return { path: normalizedPath, content: repairedContent, language: ext2lang(normalizedPath) }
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

  const repairedList = repairFileItems(fileList)
  assertFileItemShape(repairedList, 'changes')
  return (repairedList as Array<{ path: string; content: string }>).map((f) => {
    // Repair invalid TypeScript patterns generated by the LLM
    const repairedContent = repairTypeScriptContent(f.content)
    const normalizedPath =
      f.path.endsWith('.ts') && !f.path.endsWith('.tsx') && /<[A-Za-z]/.test(repairedContent)
        ? f.path + 'x'
        : f.path
    return {
      path: normalizedPath,
      content: repairedContent,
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
