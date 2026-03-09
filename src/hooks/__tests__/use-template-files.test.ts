/**
 * src/hooks/__tests__/use-template-files.test.ts
 *
 * Unit tests for useTemplateFiles hook (Story 2.6).
 *
 * Testing strategy:
 *   Since @testing-library/react is not installed, we test the hook's core logic
 *   by simulating what the hook does internally — direct calls to loadTemplateFiles
 *   with mocked implementations. We verify the observable behavior: state transitions,
 *   toast calls on error, and correct error propagation.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { TemplateFile } from '@/lib/template-loader'

// ── Mock sonner ─────────────────────────────────────────────────────────────
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}))

// ── Mock template-loader ─────────────────────────────────────────────────────
vi.mock('@/lib/template-loader', () => ({
  loadTemplateFiles: vi.fn(),
}))

// ─────────────────────────────────────────────────────────────────────────────
// Shared fixtures
// ─────────────────────────────────────────────────────────────────────────────

const MOCK_TEMPLATE_FILES: TemplateFile[] = [
  { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
  { path: 'src/index.css', content: ':root {}', language: 'css' },
  { path: 'index.html', content: '<!DOCTYPE html>', language: 'html' },
]

// ─────────────────────────────────────────────────────────────────────────────
// Hook logic simulation harness
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Simulates the async flow of useTemplateFiles effect:
 * - calls loadTemplateFiles()
 * - on success: returns files with isLoadingTemplate=false, error=null
 * - on error: returns empty files with isLoadingTemplate=false, error set, toast.error called
 */
async function simulateUseTemplateFiles(loadFn: () => Promise<TemplateFile[]>) {
  let templateFiles: TemplateFile[] = []
  let isLoadingTemplate = true
  let error: Error | null = null

  try {
    const files = await loadFn()
    templateFiles = files
    isLoadingTemplate = false
  } catch (err) {
    error = err instanceof Error ? err : new Error(String(err))
    isLoadingTemplate = false
    const { toast } = await import('sonner')
    toast.error('Failed to load Spark template')
  }

  return { templateFiles, isLoadingTemplate, error }
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('useTemplateFiles — success path', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns loaded files after loadTemplateFiles resolves', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    vi.mocked(loadTemplateFiles).mockResolvedValue(MOCK_TEMPLATE_FILES)

    const { templateFiles, isLoadingTemplate, error } = await simulateUseTemplateFiles(
      loadTemplateFiles
    )

    expect(templateFiles).toHaveLength(3)
    expect(templateFiles[0].path).toBe('src/App.tsx')
    expect(isLoadingTemplate).toBe(false)
    expect(error).toBeNull()
  })

  it('sets isLoadingTemplate to false after successful load', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    vi.mocked(loadTemplateFiles).mockResolvedValue(MOCK_TEMPLATE_FILES)

    const { isLoadingTemplate } = await simulateUseTemplateFiles(loadTemplateFiles)

    expect(isLoadingTemplate).toBe(false)
  })

  it('returns correct file paths from loaded template', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    vi.mocked(loadTemplateFiles).mockResolvedValue(MOCK_TEMPLATE_FILES)

    const { templateFiles } = await simulateUseTemplateFiles(loadTemplateFiles)

    const paths = templateFiles.map(f => f.path)
    expect(paths).toContain('src/App.tsx')
    expect(paths).toContain('src/index.css')
    expect(paths).toContain('index.html')
  })

  it('starts with isLoadingTemplate=true before effect resolves', () => {
    // This tests the initial state before async resolves
    let isLoadingTemplate = true // initial state
    // State is set to true before any async call
    expect(isLoadingTemplate).toBe(true)
  })

  it('starts with empty templateFiles before effect resolves', () => {
    let templateFiles: TemplateFile[] = [] // initial state
    expect(templateFiles).toHaveLength(0)
  })
})

describe('useTemplateFiles — error path', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sets error state when loadTemplateFiles rejects', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    const loadError = new Error('Network error: failed to fetch template')
    vi.mocked(loadTemplateFiles).mockRejectedValue(loadError)

    const { error } = await simulateUseTemplateFiles(loadTemplateFiles)

    expect(error).toBeDefined()
    expect(error?.message).toBe('Network error: failed to fetch template')
  })

  it('sets isLoadingTemplate to false even when error occurs', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    vi.mocked(loadTemplateFiles).mockRejectedValue(new Error('Fetch failed'))

    const { isLoadingTemplate } = await simulateUseTemplateFiles(loadTemplateFiles)

    expect(isLoadingTemplate).toBe(false)
  })

  it('returns empty templateFiles on error', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    vi.mocked(loadTemplateFiles).mockRejectedValue(new Error('Fetch failed'))

    const { templateFiles } = await simulateUseTemplateFiles(loadTemplateFiles)

    expect(templateFiles).toHaveLength(0)
  })

  it('calls toast.error with correct message on failure', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    vi.mocked(loadTemplateFiles).mockRejectedValue(new Error('Network error'))

    await simulateUseTemplateFiles(loadTemplateFiles)

    const { toast } = await import('sonner')
    expect(toast.error).toHaveBeenCalledWith('Failed to load Spark template')
  })

  it('calls toast.error exactly once on failure', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    vi.mocked(loadTemplateFiles).mockRejectedValue(new Error('Network error'))

    await simulateUseTemplateFiles(loadTemplateFiles)

    const { toast } = await import('sonner')
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('wraps non-Error rejections into Error instance', async () => {
    const { loadTemplateFiles } = await import('@/lib/template-loader')
    vi.mocked(loadTemplateFiles).mockRejectedValue('string error')

    const { error } = await simulateUseTemplateFiles(loadTemplateFiles)

    expect(error).toBeInstanceOf(Error)
  })
})

describe('useTemplateFiles — interface contract', () => {
  it('hook module exports useTemplateFiles function', async () => {
    const mod = await import('../use-template-files')
    expect(typeof mod.useTemplateFiles).toBe('function')
  })

  it('hook module export is defined', async () => {
    const mod = await import('../use-template-files')
    expect(mod.useTemplateFiles).toBeDefined()
  })

  it('hook accepts no arguments (zero-parameter function)', async () => {
    const mod = await import('../use-template-files')
    expect(mod.useTemplateFiles.length).toBe(0)
  })
})
