/**
 * src/lib/code-reviewer.test.ts
 *
 * Unit + integration tests for code-reviewer.ts (Story 4.4).
 *
 * AC coverage:
 *   #2: files with no issues → totalIssues === 0, no toast
 *   #3: files with onClick={() = doSomething()} → auto-fixed, totalIssues === 1
 *   #5: reviewGeneratedFiles uses the (prompt, large) => Promise<string> callLLM signature
 */

import { describe, it, expect, vi } from 'vitest'
import { reviewGeneratedFiles, reviewCodeWithLLM } from './code-reviewer'

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** A callLLM stub that returns a clean review result (no errors). */
function makeCleanLLMReview(): (prompt: string, large: boolean) => Promise<string> {
  return vi.fn().mockResolvedValue(
    JSON.stringify({ hasErrors: false, issues: [], fixedCode: undefined }),
  )
}

/** A callLLM stub that returns a review with errors + fixedCode. */
function makeFixingLLMReview(fixedContent: string): (prompt: string, large: boolean) => Promise<string> {
  return vi.fn().mockResolvedValue(
    JSON.stringify({
      hasErrors: true,
      issues: [{ file: 'src/App.tsx', severity: 'error', message: 'syntax error' }],
      fixedCode: fixedContent,
    }),
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// reviewGeneratedFiles — AC #2: no issues → totalIssues === 0
// ─────────────────────────────────────────────────────────────────────────────

describe('reviewGeneratedFiles — clean files (AC #2)', () => {
  it('returns totalIssues=0 for clean TypeScript file', async () => {
    const cleanFile = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div>Hello</div> }',
      language: 'typescript',
    }

    const result = await reviewGeneratedFiles([cleanFile], makeCleanLLMReview(), 3)

    expect(result.totalIssues).toBe(0)
    expect(result.fixedFiles).toHaveLength(0)
    expect(result.files).toHaveLength(1)
    expect(result.files[0].content).toBe(cleanFile.content)
  })

  it('returns totalIssues=0 for non-TypeScript file (CSS)', async () => {
    const cssFile = {
      path: 'src/index.css',
      content: 'body { margin: 0; }',
      language: 'css',
    }

    const callLLM = makeCleanLLMReview()
    const result = await reviewGeneratedFiles([cssFile], callLLM, 3)

    // CSS files are not reviewed
    expect(result.totalIssues).toBe(0)
    expect(result.fixedFiles).toHaveLength(0)
    // callLLM should NOT be called for non-TS files
    expect((callLLM as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0)
  })

  it('returns passes=1 when no issues found on first pass', async () => {
    const cleanFile = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div /> }',
      language: 'typescript',
    }

    const result = await reviewGeneratedFiles([cleanFile], makeCleanLLMReview(), 3)

    expect(result.passes).toBe(1)
  })

  it('returns original file content when no issues found', async () => {
    const originalContent = 'export default function App() { return <div>Original</div> }'
    const file = { path: 'src/App.tsx', content: originalContent, language: 'typescript' }

    const result = await reviewGeneratedFiles([file], makeCleanLLMReview(), 3)

    expect(result.files[0].content).toBe(originalContent)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// reviewGeneratedFiles — AC #3: onClick={() = doSomething()} auto-fixed
// ─────────────────────────────────────────────────────────────────────────────

describe('reviewGeneratedFiles — auto-fix onClick syntax (AC #3)', () => {
  it('fixes onClick={() = doSomething()} and reports 1 issue', async () => {
    const brokenFile = {
      path: 'src/App.tsx',
      content: '<button onClick={() = doSomething()}>Click</button>',
      language: 'typescript',
    }

    const result = await reviewGeneratedFiles([brokenFile], makeCleanLLMReview(), 3)

    expect(result.totalIssues).toBe(1)
    expect(result.fixedFiles).toContain('src/App.tsx')
    expect(result.files[0].content).toContain('onClick={() => doSomething()')
    expect(result.files[0].content).not.toContain('onClick={() = ')
  })

  it('fixed file is in fixedFiles array', async () => {
    const brokenFile = {
      path: 'src/components/Button.tsx',
      content: '<div onChange={() = handleChange()}>x</div>',
      language: 'tsx',
    }

    const result = await reviewGeneratedFiles([brokenFile], makeCleanLLMReview(), 3)

    expect(result.fixedFiles).toContain('src/components/Button.tsx')
  })

  it('auto-fixes multiple arrow function errors in same file', async () => {
    const brokenFile = {
      path: 'src/App.tsx',
      content: [
        '<button onClick={() = doA()}>A</button>',
        '<button onClick={() = doB()}>B</button>',
      ].join('\n'),
      language: 'typescript',
    }

    const result = await reviewGeneratedFiles([brokenFile], makeCleanLLMReview(), 3)

    expect(result.totalIssues).toBe(2)
    expect(result.files[0].content).not.toContain('() = do')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// reviewGeneratedFiles — callLLM adapter (AC #5)
// ─────────────────────────────────────────────────────────────────────────────

describe('reviewGeneratedFiles — callLLM adapter (AC #5)', () => {
  it('calls callLLM with (prompt: string, large: boolean) signature', async () => {
    const callLLM = makeCleanLLMReview()
    const file = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div /> }',
      language: 'typescript',
    }

    await reviewGeneratedFiles([file], callLLM, 1)

    const calls = (callLLM as ReturnType<typeof vi.fn>).mock.calls
    expect(calls.length).toBeGreaterThan(0)
    const [prompt, large] = calls[0]
    expect(typeof prompt).toBe('string')
    expect(typeof large).toBe('boolean')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// reviewCodeWithLLM — unit tests
// ─────────────────────────────────────────────────────────────────────────────

describe('reviewCodeWithLLM', () => {
  it('returns hasErrors=false when LLM returns clean review', async () => {
    const callLLM = makeCleanLLMReview()
    const result = await reviewCodeWithLLM('some code', 'src/App.tsx', callLLM)

    expect(result.hasErrors).toBe(false)
    expect(result.issues).toHaveLength(0)
  })

  it('returns hasErrors=true and fixedCode when LLM returns errors', async () => {
    const callLLM = makeFixingLLMReview('fixed code content')
    const result = await reviewCodeWithLLM('bad code', 'src/App.tsx', callLLM)

    expect(result.hasErrors).toBe(true)
    expect(result.issues.length).toBeGreaterThan(0)
    expect(result.fixedCode).toBe('fixed code content')
  })

  it('returns empty result on LLM failure (graceful degradation)', async () => {
    const callLLM = vi.fn().mockRejectedValue(new Error('LLM unavailable'))
    const result = await reviewCodeWithLLM('some code', 'src/App.tsx', callLLM)

    expect(result.hasErrors).toBe(false)
    expect(result.issues).toHaveLength(0)
    expect(result.fixedCode).toBeUndefined()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// reviewGeneratedFiles — multi-pass behaviour
// ─────────────────────────────────────────────────────────────────────────────

describe('reviewGeneratedFiles — multi-pass', () => {
  it('stops early when no fixes found in a pass', async () => {
    const callLLM = makeCleanLLMReview()
    const file = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div /> }',
      language: 'typescript',
    }

    const result = await reviewGeneratedFiles([file], callLLM, 3)

    // Should stop after pass 1 (no issues found)
    expect(result.passes).toBe(1)
  })

  it('respects maxPasses limit — LLM is called at most maxPasses times', async () => {
    // LLM always returns errors with a fix → keeps fixing every pass
    const callLLM = makeFixingLLMReview('still broken: onClick={() = foo()}')
    const file = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div onClick={() = foo()} /> }',
      language: 'typescript',
    }

    const maxPasses = 2
    await reviewGeneratedFiles([file], callLLM, maxPasses)

    // callLLM should be called exactly maxPasses times (once per pass, since there's 1 TS file)
    expect((callLLM as ReturnType<typeof vi.fn>).mock.calls.length).toBe(maxPasses)
  })

  it('passes equals maxPasses when the limit is reached (no off-by-one)', async () => {
    // LOW-4 fix: when maxPasses is exhausted the for-loop increments passNumber past
    // the limit before exiting. passes must be clamped to maxPasses, not maxPasses + 1.
    const callLLM = makeFixingLLMReview('still broken: onClick={() = foo()}')
    const file = {
      path: 'src/App.tsx',
      content: 'export default function App() { return <div onClick={() = foo()} /> }',
      language: 'typescript',
    }

    const maxPasses = 2
    const result = await reviewGeneratedFiles([file], callLLM, maxPasses)

    expect(result.passes).toBe(maxPasses) // must NOT be maxPasses + 1
  })
})
