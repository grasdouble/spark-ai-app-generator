import { describe, it, expect, vi } from 'vitest'
import { repairJSONLocally, buildJSONRepairPrompt, repairJSON } from '../json-repairer'

describe('repairJSONLocally()', () => {
  it('returns strategy=none for already valid JSON', () => {
    const valid = JSON.stringify({ files: [{ path: 'src/App.tsx', content: 'code' }] })
    const result = repairJSONLocally(valid)
    expect(result.strategy).toBe('none')
    expect(result.repaired).toBe(valid)
  })

  it('repairs JSON with markdown fences (strategy=sanitize)', () => {
    const fenced = '```json\n{"files":[{"path":"src/App.tsx","content":"code"}]}\n```'
    const result = repairJSONLocally(fenced)
    expect(result.strategy).toBe('sanitize')
    expect(() => JSON.parse(result.repaired)).not.toThrow()
  })

  it('repairs JSON with bad escape sequences (strategy=sanitize)', () => {
    const withBadEscape = '{"files":[{"path":"src/App.tsx","content":"const re = /\\s+/g"}]}'
    const result = repairJSONLocally(withBadEscape)
    expect(result.strategy).toBe('sanitize')
    expect(() => JSON.parse(result.repaired)).not.toThrow()
  })

  it('throws for unrepairable JSON (unescaped quotes in content)', () => {
    const unrepairable = '{"files":[{"path":"src/App.tsx","content":"const msg = "hello""}]}'
    expect(() => repairJSONLocally(unrepairable)).toThrow()
  })
})

describe('buildJSONRepairPrompt()', () => {
  it('includes the parse error message', () => {
    const prompt = buildJSONRepairPrompt('{"bad":}', 'Unexpected token }')
    expect(prompt).toContain('Unexpected token }')
  })

  it('includes the broken JSON (truncated to 4000 chars)', () => {
    const broken = '{"files":[]}'
    const prompt = buildJSONRepairPrompt(broken, 'some error')
    expect(prompt).toContain(broken)
  })

  it('instructs not to change code content', () => {
    const prompt = buildJSONRepairPrompt('{}', 'error')
    expect(prompt).toContain('Do not change any code content')
  })
})

describe('repairJSON()', () => {
  it('repairs locally without LLM for fenced JSON', async () => {
    const fenced = '```json\n{"files":[{"path":"src/App.tsx","content":"code"}]}\n```'
    const result = await repairJSON(fenced)
    expect(result.strategy).toBe('sanitize')
    expect(() => JSON.parse(result.repaired)).not.toThrow()
  })

  it('calls LLM repair function when local repair fails', async () => {
    const unrepairable = '{"files":[{"path":"src/App.tsx","content":"const msg = "hello""}]}'
    const validResponse = JSON.stringify({ files: [{ path: 'src/App.tsx', content: 'fixed' }] })
    const callLLMForRepair = vi.fn().mockResolvedValue(validResponse)

    const result = await repairJSON(unrepairable, callLLMForRepair)
    expect(callLLMForRepair).toHaveBeenCalledOnce()
    expect(result.strategy).toBe('llm')
  })

  it('throws when no LLM function provided and local repair fails', async () => {
    const unrepairable = '{"files":[{"path":"src/App.tsx","content":"const msg = "hello""}]}'
    await expect(repairJSON(unrepairable)).rejects.toThrow()
  })
})
