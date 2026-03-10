import { describe, it, expect } from 'vitest'
import { extractJSON, parseGenerationOutput, parseRefinementOutput } from '../response-parser'

// ---------------------------------------------------------------------------
// Story 1.3 — parseGenerationOutput & parseRefinementOutput
// ---------------------------------------------------------------------------

describe('extractJSON', () => {
  it('should return raw string if not wrapped in fences', () => {
    const input = '{"files": []}'
    expect(extractJSON(input)).toBe('{"files": []}')
  })

  it('should strip ```json ... ``` fences', () => {
    const input = '```json\n{"files": []}\n```'
    expect(extractJSON(input)).toBe('{"files": []}')
  })

  it('should strip ``` ... ``` fences without language tag', () => {
    const input = '```\n{"files": []}\n```'
    expect(extractJSON(input)).toBe('{"files": []}')
  })

  it('should preserve inner fences inside JSON string values (nested backtick bug)', () => {
    // Regression: non-greedy regex would stop at the first inner ``` and truncate the JSON
    const inner = '```bash\nnpm install\n```'
    const payload = JSON.stringify({ files: [{ path: 'README.md', content: inner }] })
    const input = '```json\n' + payload + '\n```'
    const result = extractJSON(input)
    // Must be parseable and preserve the inner backticks
    const parsed = JSON.parse(result)
    expect(parsed.files[0].content).toBe(inner)
  })
})

describe('parseGenerationOutput', () => {
  it('should parse valid JSON { files: [...] } and return TemplateFile[]', () => {
    const raw = JSON.stringify({
      files: [
        { path: 'src/App.tsx', content: 'export default function App() { return <div /> }' },
        { path: 'src/index.css', content: 'body { margin: 0; }' },
      ],
    })
    const result = parseGenerationOutput(raw)
    expect(result).toHaveLength(2)
    expect(result[0].path).toBe('src/App.tsx')
    expect(result[0].language).toBe('typescript')
    expect(result[1].path).toBe('src/index.css')
    expect(result[1].language).toBe('css')
  })

  it('should parse JSON wrapped in markdown fences', () => {
    const raw = '```json\n' + JSON.stringify({ files: [{ path: 'src/App.tsx', content: 'x' }] }) + '\n```'
    const result = parseGenerationOutput(raw)
    expect(result).toHaveLength(1)
  })

  it('should throw a descriptive error if files key is missing', () => {
    const raw = JSON.stringify({ other: [] })
    expect(() => parseGenerationOutput(raw)).toThrow(/LLM returned no files/)
  })

  it('should throw a descriptive error if files array is empty', () => {
    const raw = JSON.stringify({ files: [] })
    expect(() => parseGenerationOutput(raw)).toThrow(/LLM returned no files/)
  })

  it('should throw a descriptive error if response is not valid JSON', () => {
    const raw = 'this is not JSON'
    expect(() => parseGenerationOutput(raw)).toThrow(/not valid JSON/)
  })

  it('should normalize .ts files containing JSX to .tsx', () => {
    const raw = JSON.stringify({
      files: [{ path: 'src/MyComp.ts', content: '<div>Hello</div>' }],
    })
    const result = parseGenerationOutput(raw)
    expect(result[0].path).toBe('src/MyComp.tsx')
    expect(result[0].language).toBe('typescript')
  })

  it('should NOT normalize .ts files without JSX content', () => {
    const raw = JSON.stringify({
      files: [{ path: 'src/utils.ts', content: 'export const noop = () => {}' }],
    })
    const result = parseGenerationOutput(raw)
    expect(result[0].path).toBe('src/utils.ts')
  })

  it('should derive language css for .css files', () => {
    const raw = JSON.stringify({
      files: [{ path: 'src/index.css', content: 'body {}' }],
    })
    const result = parseGenerationOutput(raw)
    expect(result[0].language).toBe('css')
  })

  it('should derive language html for .html files', () => {
    const raw = JSON.stringify({
      files: [{ path: 'index.html', content: '<html></html>' }],
    })
    const result = parseGenerationOutput(raw)
    expect(result[0].language).toBe('html')
  })

  it('should throw if a file item has a non-string path (runtime type guard)', () => {
    // H3: JSON.parse returns any — assertFileItemShape must catch malformed items
    const raw = JSON.stringify({ files: [{ path: 123, content: 'ok' }] })
    expect(() => parseGenerationOutput(raw)).toThrow(/malformed/)
  })

  it('should throw if a file item has a null content (runtime type guard)', () => {
    const raw = JSON.stringify({ files: [{ path: 'src/App.tsx', content: null }] })
    expect(() => parseGenerationOutput(raw)).toThrow(/malformed/)
  })
})

describe('parseRefinementOutput', () => {
  it('should parse valid { changes: [...] } and return TemplateFile[]', () => {
    const raw = JSON.stringify({
      changes: [
        { path: 'src/App.tsx', content: 'export default function App() { return <span /> }' },
      ],
    })
    const result = parseRefinementOutput(raw)
    expect(result).toHaveLength(1)
    expect(result[0].path).toBe('src/App.tsx')
    expect(result[0].language).toBe('typescript')
  })

  it('should parse valid { files: [...] } fallback and return TemplateFile[]', () => {
    const raw = JSON.stringify({
      files: [
        { path: 'src/App.tsx', content: 'export default function App() { return <span /> }' },
      ],
    })
    const result = parseRefinementOutput(raw)
    expect(result).toHaveLength(1)
    expect(result[0].path).toBe('src/App.tsx')
  })

  it('should throw if neither changes nor files key present', () => {
    const raw = JSON.stringify({ other: [] })
    expect(() => parseRefinementOutput(raw)).toThrow(/neither changes nor files/)
  })

  it('should throw if changes key is missing and files is empty', () => {
    const raw = JSON.stringify({ files: [] })
    expect(() => parseRefinementOutput(raw)).toThrow(/neither changes nor files/)
  })

  it('should throw if changes array is empty and no files key', () => {
    const raw = JSON.stringify({ changes: [] })
    expect(() => parseRefinementOutput(raw)).toThrow(/neither changes nor files/)
  })

  it('should normalize .ts files with JSX to .tsx', () => {
    const raw = JSON.stringify({
      changes: [{ path: 'src/MyComp.ts', content: '<div>Hello</div>' }],
    })
    const result = parseRefinementOutput(raw)
    expect(result[0].path).toBe('src/MyComp.tsx')
  })

  it('should derive language css for .css files', () => {
    const raw = JSON.stringify({
      changes: [{ path: 'src/index.css', content: 'body {}' }],
    })
    const result = parseRefinementOutput(raw)
    expect(result[0].language).toBe('css')
  })
})
