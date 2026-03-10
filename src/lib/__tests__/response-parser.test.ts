import { describe, it, expect } from 'vitest'
import { extractJSON, sanitizeJSONEscapes, parseGenerationOutput, parseRefinementOutput } from '../response-parser'

// ---------------------------------------------------------------------------
// sanitizeJSONEscapes
// ---------------------------------------------------------------------------

describe('sanitizeJSONEscapes', () => {
  it('should leave valid JSON with no backslashes unchanged', () => {
    const input = '{"path": "src/App.tsx", "content": "hello world"}'
    expect(sanitizeJSONEscapes(input)).toBe(input)
  })

  it('should leave valid JSON escape sequences unchanged (\\n \\t \\r \\\\ \\" \\/ \\b \\f)', () => {
    const input = '{"content": "line1\\nline2\\ttabbed\\r\\n"}'
    expect(sanitizeJSONEscapes(input)).toBe(input)
  })

  it('should leave \\uXXXX unicode escapes unchanged', () => {
    const input = '{"content": "caf\\u00e9"}'
    expect(sanitizeJSONEscapes(input)).toBe(input)
  })

  it('should fix bad escape \\s inside a string value', () => {
    const input = '{"content": "const re = /\\s+/g"}'
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('const re = /\\s+/g')
  })

  it('should fix bad escape \\d inside a string value', () => {
    const input = '{"content": "const re = /\\d+/"}'
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('const re = /\\d+/')
  })

  it('should fix multiple bad escapes in a single string', () => {
    const input = '{"content": "const re = /\\s+\\d+\\w+/"}'
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('const re = /\\s+\\d+\\w+/')
  })

  it('should only fix bad escapes inside string values, not JSON structure characters', () => {
    // JSON structural chars like { " } are outside strings — must not be touched
    const input = '{"a": "value\\s", "b": "other"}'
    const result = sanitizeJSONEscapes(input)
    const parsed = JSON.parse(result)
    expect(parsed.a).toBe('value\\s')
    expect(parsed.b).toBe('other')
  })

  it('should fix \\p bad escape (common in regex \\p{L})', () => {
    const input = '{"content": "const re = /\\p{L}+/u"}'
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('const re = /\\p{L}+/u')
  })

  it('should handle an already-escaped backslash (\\\\) correctly — not double it', () => {
    const input = '{"content": "C:\\\\Users\\\\foo"}'
    const result = sanitizeJSONEscapes(input)
    expect(result).toBe(input)
    expect(JSON.parse(result).content).toBe('C:\\Users\\foo')
  })

  // ── CLASS 2: Literal control characters ─────────────────────────────────

  it('should fix a literal newline inside a string value', () => {
    // LLM emits real newline char instead of \n escape
    const input = '{"content": "line1\nline2"}'  // real newline at JS level = U+000A in the string
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('line1\nline2')
  })

  it('should fix a literal tab inside a string value', () => {
    const input = '{"content": "col1\tcol2"}'  // real tab
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('col1\tcol2')
  })

  it('should fix a literal carriage return inside a string value', () => {
    const input = '{"content": "line1\rline2"}'  // real CR
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('line1\rline2')
  })

  it('should fix multiline TypeScript code with real newlines — the primary LLM bug', () => {
    // This is the exact shape of what the LLM produces:
    // { "files": [{ "path": "...", "content": "const App = () => {\n  return <div />\n}" }] }
    // where \n are REAL newlines, not the two-char sequence
    const code = 'const App = () => {\n  return <div />\n}'  // real newlines in JS string
    const badJSON = `{"files": [{"path": "src/App.tsx", "content": "${code}"}]}`
    // Verify it IS invalid before sanitizing
    expect(() => JSON.parse(badJSON)).toThrow()
    const result = sanitizeJSONEscapes(badJSON)
    const parsed = JSON.parse(result)
    expect(parsed.files[0].content).toBe(code)
  })

  it('should NOT convert already-escaped \\n sequences to double-escaped', () => {
    // If the LLM correctly wrote \n as the two-char escape, we must not break it
    const input = '{"content": "line1\\nline2"}'  // valid JSON: \n is the escape sequence
    const result = sanitizeJSONEscapes(input)
    expect(result).toBe(input)
    expect(JSON.parse(result).content).toBe('line1\nline2')
  })

  // ── CLASS 2 extended: ALL 32 control chars U+0000–U+001F ─────────────────

  it('should fix ALL literal control chars U+0000–U+001F — not just the 5 named ones', () => {
    // Covers the previously missed chars: U+0000–U+0007, U+000B, U+000E–U+001F
    for (let code = 0; code <= 31; code++) {
      const ch = String.fromCharCode(code)
      const badJSON = `{"content": "before${ch}after"}`
      // Confirm it IS invalid before sanitizing
      expect(() => JSON.parse(badJSON), `U+${code.toString(16).padStart(4,'0')} should be invalid raw`).toThrow()
      const result = sanitizeJSONEscapes(badJSON)
      // After sanitizing, must parse successfully
      expect(() => JSON.parse(result), `U+${code.toString(16).padStart(4,'0')} should parse after sanitize`).not.toThrow()
      // Content must round-trip to the original character
      expect(JSON.parse(result).content, `U+${code.toString(16).padStart(4,'0')} content`).toBe(`before${ch}after`)
    }
  })

  it('should use short-form escapes for \\b \\t \\n \\f \\r', () => {
    expect(sanitizeJSONEscapes('{"c":"\b"}')).toBe('{"c":"\\b"}')
    expect(sanitizeJSONEscapes('{"c":"\t"}')).toBe('{"c":"\\t"}')
    expect(sanitizeJSONEscapes('{"c":"\n"}')).toBe('{"c":"\\n"}')
    expect(sanitizeJSONEscapes('{"c":"\f"}')).toBe('{"c":"\\f"}')
    expect(sanitizeJSONEscapes('{"c":"\r"}')).toBe('{"c":"\\r"}')
  })

  it('should use \\uXXXX for unnamed control chars (e.g. U+001B ESC, U+0007 BEL)', () => {
    const esc = String.fromCharCode(0x1b)  // ESC
    const bel = String.fromCharCode(0x07)  // BEL
    expect(sanitizeJSONEscapes(`{"c":"${esc}"}`)).toBe('{"c":"\\u001b"}')
    expect(sanitizeJSONEscapes(`{"c":"${bel}"}`)).toBe('{"c":"\\u0007"}')
  })

  it('should fix \\0 bad escape (JS null char escape — invalid in JSON)', () => {
    // \0 in JS regex/strings is the null char escape; in JSON it's invalid
    const input = '{"content": "test\\0null"}'
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('test\\0null')
  })

  it('should fix \\x41 bad escape (JS hex escape — invalid in JSON)', () => {
    const input = '{"content": "test\\x41hex"}'
    const result = sanitizeJSONEscapes(input)
    expect(JSON.parse(result).content).toBe('test\\x41hex')
  })
})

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

  it('should extract JSON from a prose-prefixed response', () => {
    // LLM sometimes writes prose before the JSON object
    const json = '{"files": [{"path": "src/App.tsx", "content": "x"}]}'
    const input = `Here is your generated application:\n\n${json}`
    const result = extractJSON(input)
    expect(JSON.parse(result)).toEqual(JSON.parse(json))
  })

  it('should extract JSON when there is prose both before and after', () => {
    const json = '{"files": [{"path": "src/App.tsx", "content": "x"}]}'
    const input = `Sure! Here you go:\n${json}\nHope this helps!`
    const result = extractJSON(input)
    expect(JSON.parse(result)).toEqual(JSON.parse(json))
  })

  it('should return trimmed string if no JSON object found (caller will get useful error)', () => {
    const input = 'This is just text with no JSON at all.'
    const result = extractJSON(input)
    expect(result).toBe(input)
  })

  it('should handle fenced JSON with prose prefix inside the fence', () => {
    const json = '{"files": [{"path": "src/App.tsx", "content": "x"}]}'
    const input = '```json\nHere it is:\n' + json + '\n```'
    const result = extractJSON(input)
    expect(JSON.parse(result)).toEqual(JSON.parse(json))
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
