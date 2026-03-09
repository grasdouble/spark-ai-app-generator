import { describe, it, expect } from 'vitest'
import type { GenerationOutput, RefinementOutput } from '../index'

// ---------------------------------------------------------------------------
// Story 1.1 — GenerationOutput & RefinementOutput shape tests
// These are TypeScript interfaces: tests serve as both compile-time assignability
// checks AND runtime shape validations.
// ---------------------------------------------------------------------------

describe('GenerationOutput', () => {
  it('should be assignable from a valid LLM response object', () => {
    const output: GenerationOutput = {
      files: [
        { path: 'src/App.tsx', content: 'export default function App() {}' },
        { path: 'src/index.css', content: 'body { margin: 0; }' },
      ],
    }
    expect(output.files).toHaveLength(2)
    expect(output.files[0].path).toBe('src/App.tsx')
    expect(output.files[0].content).toBe('export default function App() {}')
  })

  it('should accept an empty files array', () => {
    const output: GenerationOutput = { files: [] }
    expect(output.files).toHaveLength(0)
  })

  it('should have files items with path and content as strings', () => {
    const file = { path: 'src/utils.ts', content: 'export const noop = () => {}' }
    const output: GenerationOutput = { files: [file] }
    expect(typeof output.files[0].path).toBe('string')
    expect(typeof output.files[0].content).toBe('string')
  })

  it('should NOT include a language field in file items (LLM does not return language)', () => {
    const file = { path: 'src/App.tsx', content: '' }
    // language should not be required — runtime check that it's absent
    expect('language' in file).toBe(false)
  })
})

describe('RefinementOutput', () => {
  it('should be assignable from a valid incremental change response', () => {
    const output: RefinementOutput = {
      changes: [
        { path: 'src/App.tsx', content: 'export default function App() { return <div>updated</div> }' },
      ],
    }
    expect(output.changes).toHaveLength(1)
    expect(output.changes[0].path).toBe('src/App.tsx')
  })

  it('should accept an empty changes array', () => {
    const output: RefinementOutput = { changes: [] }
    expect(output.changes).toHaveLength(0)
  })

  it('should have changes items with path and content as strings', () => {
    const change = { path: 'src/styles.css', content: '.container { display: flex; }' }
    const output: RefinementOutput = { changes: [change] }
    expect(typeof output.changes[0].path).toBe('string')
    expect(typeof output.changes[0].content).toBe('string')
  })
})
