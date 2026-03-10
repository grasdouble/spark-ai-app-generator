/**
 * src/lib/json-repairer.ts
 *
 * JSON repair pipeline for LLM-generated responses.
 * Attempts local repair before falling back to LLM-assisted repair.
 */

import { extractJSON, sanitizeJSONEscapes } from './response-parser'

export interface RepairResult {
  repaired: string
  strategy: 'none' | 'sanitize' | 'llm'
}

/**
 * Attempts to repair a broken JSON string using local strategies only.
 * Returns the repaired string and the strategy used, or throws if unrepairable locally.
 *
 * Strategies tried in order:
 * 1. extractJSON + sanitizeJSONEscapes (already handles \s, \d, literal newlines, markdown fences)
 * 2. If still broken, throws with a structured error containing position info
 */
export function repairJSONLocally(raw: string): RepairResult {
  // Strategy 1: already valid
  try {
    JSON.parse(raw)
    return { repaired: raw, strategy: 'none' }
  } catch { /* fall through */ }

  // Strategy 2: extractJSON + sanitize (handles fences, prose prefix, bad escapes)
  try {
    const extracted = extractJSON(raw)
    JSON.parse(extracted)
    return { repaired: extracted, strategy: 'sanitize' }
  } catch { /* fall through */ }

  // No local repair possible
  throw new Error(`JSON unrepairable locally: ${raw.slice(0, 100)}`)
}

/**
 * Builds a targeted LLM repair prompt for a broken JSON string.
 * Sends ONLY the broken content, not the full generation prompt.
 */
export function buildJSONRepairPrompt(brokenJSON: string, parseError: string): string {
  return `The following JSON is invalid. Error: ${parseError}

Fix ONLY the JSON syntax. Do not change any code content inside string values.
Return ONLY the corrected raw JSON object, no markdown fences, no prose.

BROKEN JSON:
${brokenJSON.slice(0, 4000)}

Rules for valid JSON:
- ALL double quotes inside string values must be escaped as \\"
- ALL backslashes must be doubled: \\ → \\\\
- Newlines inside strings must be \\n
- No trailing commas
- Return raw JSON only`
}

/**
 * Full repair pipeline: local first, then LLM-assisted if needed.
 *
 * @param raw - Raw LLM response string
 * @param callLLMForRepair - Optional LLM call function for fallback repair
 * @returns Repaired JSON string
 * @throws if all strategies fail
 */
export async function repairJSON(
  raw: string,
  callLLMForRepair?: (prompt: string) => Promise<string>,
): Promise<RepairResult> {
  // Try local repair first
  try {
    return repairJSONLocally(raw)
  } catch { /* fall through to LLM */ }

  if (!callLLMForRepair) {
    throw new Error('JSON repair failed: no LLM repair function provided')
  }

  // LLM-assisted repair: send only the broken JSON, not the full prompt
  const parseError = (() => {
    try { JSON.parse(extractJSON(raw)); return '' } catch (e) { return (e as Error).message }
  })()

  const repairPrompt = buildJSONRepairPrompt(raw, parseError)
  const repaired = await callLLMForRepair(repairPrompt)

  try {
    const extracted = extractJSON(repaired)
    JSON.parse(extracted) // validate
    return { repaired: extracted, strategy: 'llm' }
  } catch (e) {
    throw new Error(`JSON repair failed even with LLM assistance: ${(e as Error).message}`)
  }
}
