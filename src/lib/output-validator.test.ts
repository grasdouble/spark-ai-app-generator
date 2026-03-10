/**
 * src/lib/output-validator.test.ts
 *
 * Unit tests for output-validator.ts (Story 4.1 + Story 4.2 + Story 4.3).
 * AC: #1 (file exists, exports validateOutput), #2 (ValidationResult shape),
 *     #3 (zero LLM calls), #4 (no external deps beyond manifest constants)
 * Story 4.2 AC: #1 (allowed files check), #2 (forbidden imports check),
 *     #3 (toast warnings), #4 (filtered files), #5 (custom components pass)
 * Story 4.3 AC: #1 (App.tsx missing export default → error),
 *     #2 (App.tsx absent → error), #3 (forbidden file targeted warnings),
 *     #5 (validation errors advisory — generation still saved)
 */

import { describe, it, expect } from 'vitest'
import { validateOutput } from './output-validator'
import type { ValidationResult } from './output-validator'
import type { TemplateFile } from '@/lib/template-loader'

// ─────────────────────────────────────────────────────────────────────────────
// validateOutput([]) — AC #1, #2, #3
// ─────────────────────────────────────────────────────────────────────────────

describe('validateOutput — empty array (AC #1, #2, #3)', () => {
  it('returns the { valid, errors, warnings, filteredFiles } shape for empty input', () => {
    // Story 4.3: empty input means App.tsx is absent → error + valid: false
    const result = validateOutput([])
    expect(typeof result.valid).toBe('boolean')
    expect(Array.isArray(result.errors)).toBe(true)
    expect(Array.isArray(result.warnings)).toBe(true)
    expect(result.filteredFiles).toEqual([])
  })

  it('returns valid: false for empty input (App.tsx is missing — Story 4.3 AC #2)', () => {
    // Story 4.3: App.tsx absence is an error, so valid is false
    expect(validateOutput([]).valid).toBe(false)
  })

  it('returns errors array with App.tsx missing error for empty input (Story 4.3 AC #2)', () => {
    // Story 4.3: the missing-App.tsx error is always present for empty input
    expect(validateOutput([]).errors).toContain(
      'App.tsx is missing from generated files — generation failed',
    )
  })

  it('returns empty warnings array for empty input', () => {
    expect(validateOutput([]).warnings).toHaveLength(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// validateOutput with files — AC #1, #2
// ─────────────────────────────────────────────────────────────────────────────

describe('validateOutput — with TemplateFile input (AC #1, #2)', () => {
  const appTsx: TemplateFile = {
    path: 'src/App.tsx',
    content: 'export default function App() { return <div>Hello</div> }',
    language: 'typescript',
  }

  it("returns valid for { path: 'src/App.tsx', content: '...', language: 'typescript' }", () => {
    const result = validateOutput([appTsx])
    expect(result.valid).toBe(true)
  })

  it('returns empty errors for a single valid file', () => {
    const result = validateOutput([appTsx])
    expect(result.errors).toHaveLength(0)
  })

  it('returns empty warnings for a single valid file', () => {
    const result = validateOutput([appTsx])
    expect(result.warnings).toHaveLength(0)
  })

  it('handles multiple files without errors', () => {
    const files: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
      { path: 'src/index.css', content: ':root {}', language: 'css' },
    ]
    const result = validateOutput(files)
    expect(result.valid).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.filteredFiles).toHaveLength(2)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ValidationResult shape — AC #2
// ─────────────────────────────────────────────────────────────────────────────

describe('ValidationResult shape (AC #2)', () => {
  it('return value has the { valid, errors, warnings, filteredFiles } shape', () => {
    const result: ValidationResult = validateOutput([])
    expect(typeof result.valid).toBe('boolean')
    expect(Array.isArray(result.errors)).toBe(true)
    expect(Array.isArray(result.warnings)).toBe(true)
    expect(Array.isArray(result.filteredFiles)).toBe(true)
  })

  it('valid is boolean false when there are errors (e.g. empty input has missing-App.tsx error)', () => {
    // Story 4.3: empty input → App.tsx missing → valid: false
    const result = validateOutput([])
    expect(result.valid).toBe(false)
  })

  it('valid is boolean true when no errors (valid App.tsx with export default)', () => {
    const result = validateOutput([
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
    ])
    expect(result.valid).toBe(true)
  })

  it('errors is a string array', () => {
    const result = validateOutput([])
    result.errors.forEach(e => expect(typeof e).toBe('string'))
  })

  it('warnings is a string array', () => {
    const result = validateOutput([])
    result.warnings.forEach(w => expect(typeof w).toBe('string'))
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Pure function — AC #4, #5
// ─────────────────────────────────────────────────────────────────────────────

describe('validateOutput — pure function, no side effects (AC #4, #5)', () => {
  it('is callable in isolation without any React context', () => {
    // If this test runs, no React dependency is needed — pure function AC #5
    expect(() => validateOutput([])).not.toThrow()
  })

  it('does not mutate the input array', () => {
    const files: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
    ]
    const original = [...files]
    validateOutput(files)
    expect(files).toEqual(original)
  })

  it('returns the same result on repeated calls (referential stability of shape)', () => {
    const r1 = validateOutput([])
    const r2 = validateOutput([])
    expect(r1).toEqual(r2)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 4.2 — checkAllowedFiles (AC #1, #4, #5)
// ─────────────────────────────────────────────────────────────────────────────

describe('Story 4.2 — checkAllowedFiles: forbidden paths are filtered out (AC #1, #4)', () => {
  it('filters out src/main.tsx and adds a warning', () => {
    // LOW-3 fix: exact-forbidden files now only produce the targeted warning,
    // not both a generic + targeted one. So main.tsx has exactly 1 warning.
    const files: TemplateFile[] = [
      { path: 'src/main.tsx', content: '// main', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(0)
    // The targeted warning replaces the generic one for exact-forbidden files
    const targetedWarning = result.warnings.find(w =>
      w.includes('src/main.tsx') && w.includes('was returned by LLM'),
    )
    expect(targetedWarning).toBeDefined()
    // No generic "not in allowed output files" duplicate for exact-forbidden files
    const genericWarning = result.warnings.find(
      w => w.includes('src/main.tsx') && w.includes('not in allowed output files'),
    )
    expect(genericWarning).toBeUndefined()
  })

  it('warning message uses the exact targeted format for exact-forbidden files', () => {
    const files: TemplateFile[] = [
      { path: 'src/main.tsx', content: '', language: 'typescript' },
    ]
    const result = validateOutput(files)
    // Only the targeted warning is emitted (no generic duplicate)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toBe(
      "Forbidden file 'src/main.tsx' was returned by LLM — stripped",
    )
  })

  it('filters out src/components/ui/button.tsx (forbidden ui/ prefix)', () => {
    const files: TemplateFile[] = [
      { path: 'src/components/ui/button.tsx', content: '', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(0)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('src/components/ui/button.tsx')
  })

  it('allows src/App.tsx through (exact allowed file)', () => {
    const files: TemplateFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(1)
    expect(result.filteredFiles[0].path).toBe('src/App.tsx')
    expect(result.warnings).toHaveLength(0)
  })

  it('allows src/index.css through (exact allowed file)', () => {
    const files: TemplateFile[] = [
      { path: 'src/index.css', content: ':root {}', language: 'css' },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(1)
    expect(result.filteredFiles[0].path).toBe('src/index.css')
    expect(result.warnings).toHaveLength(0)
  })
})

describe('Story 4.2 — checkAllowedFiles: custom components pass through (AC #5)', () => {
  it('allows src/components/MyButton.tsx (custom component — not ui/)', () => {
    const files: TemplateFile[] = [
      { path: 'src/components/MyButton.tsx', content: 'export function MyButton() {}', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(1)
    expect(result.filteredFiles[0].path).toBe('src/components/MyButton.tsx')
    expect(result.warnings).toHaveLength(0)
  })

  it('allows deeply nested custom components (src/components/forms/Input.tsx)', () => {
    const files: TemplateFile[] = [
      { path: 'src/components/forms/Input.tsx', content: 'export function Input() {}', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(1)
    expect(result.filteredFiles[0].path).toBe('src/components/forms/Input.tsx')
    expect(result.warnings).toHaveLength(0)
  })

  it('rejects src/components/ui/custom.tsx even though it starts with src/components/', () => {
    const files: TemplateFile[] = [
      { path: 'src/components/ui/custom.tsx', content: '', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(0)
    expect(result.warnings).toHaveLength(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 4.2 — checkForbiddenImports (AC #2)
// ─────────────────────────────────────────────────────────────────────────────

describe('Story 4.2 — checkForbiddenImports: allowed imports pass (AC #2)', () => {
  it('allows import from react', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { useState } from 'react'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })

  it('allows import from @/components/ui/button (prefix match)', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { Button } from '@/components/ui/button'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })

  it('allows import from @/lib/utils (exact match)', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { cn } from '@/lib/utils'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })

  it('allows import from @/lib/utils/cn (prefix match — LOW-2 fix)', () => {
    // @/lib/ is now a prefix — sub-paths like @/lib/utils/cn are accepted
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { cn } from '@/lib/utils/cn'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })

  it('allows import from @/lib/code-formatter (prefix match)', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { formatCode } from '@/lib/code-formatter'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })

  it('allows import from sonner', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { toast } from 'sonner'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })

  it('allows import from @github/spark/hooks (exact match)', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { useKV } from '@github/spark/hooks'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })

  it('allows import from @/hooks/use-mobile (prefix match)', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { useIsMobile } from '@/hooks/use-mobile'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })
})

describe('Story 4.2 — checkForbiddenImports: forbidden imports trigger errors (AC #2)', () => {
  it('rejects import from @phosphor-icons/react', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { House } from '@phosphor-icons/react'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain('@phosphor-icons/react')
    expect(result.errors[0]).toContain('src/App.tsx')
  })

  it('error message uses the exact AC #2 format', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import { House } from '@phosphor-icons/react'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors[0]).toBe(
      "Forbidden import '@phosphor-icons/react' found in src/App.tsx",
    )
  })

  it('rejects import from lodash', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import _ from 'lodash'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain('lodash')
    expect(result.errors[0]).toContain('src/App.tsx')
  })

  it('rejects multiple forbidden imports in the same file', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: [
          "import _ from 'lodash'",
          "import { House } from '@phosphor-icons/react'",
          "export default function App() {}",
        ].join('\n'),
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(2)
  })

  it('marks result.valid as false when forbidden imports are found', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import _ from 'lodash'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.valid).toBe(false)
  })

  it('skips import checking for .css files', () => {
    const files: TemplateFile[] = [
      // Include a valid App.tsx so the App.tsx contract check doesn't fire
      { path: 'src/App.tsx', content: 'export default function App() {}', language: 'typescript' },
      {
        path: 'src/index.css',
        // If a CSS file accidentally contains import-like syntax it must not trigger an error
        content: "/* import _ from 'lodash' */\n:root { --color: red; }",
        language: 'css',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toHaveLength(0)
  })
})

describe('Story 4.2 — filteredFiles: forbidden files do not appear in output (AC #4)', () => {
  it('filteredFiles excludes files that failed the allowed-files check', () => {
    const files: TemplateFile[] = [
      { path: 'src/App.tsx', content: "import { useState } from 'react'\nexport default function App() {}", language: 'typescript' },
      { path: 'src/main.tsx', content: '', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(1)
    expect(result.filteredFiles[0].path).toBe('src/App.tsx')
  })

  it('filteredFiles still contains files that have forbidden imports (only warnings, not filtered)', () => {
    // Forbidden imports produce errors but the file is NOT removed from filteredFiles.
    // The toast system handles display — the file still passes the allowed-files check.
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: "import _ from 'lodash'\nexport default function App() {}",
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    // The file remains in filteredFiles (it passed the allowed-files gate)
    expect(result.filteredFiles).toHaveLength(1)
    // But there is an error about the forbidden import
    expect(result.errors).toHaveLength(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 4.3 — checkAppTsxContract (AC #1, #2)
// ─────────────────────────────────────────────────────────────────────────────

describe('Story 4.3 — checkAppTsxContract: valid export default variants pass (AC #1)', () => {
  it('no error for export default function App()', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: 'export default function App() { return <div>Hello</div> }',
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    const contractErrors = result.errors.filter(e => e.includes('export default'))
    expect(contractErrors).toHaveLength(0)
  })

  it('no error for export default App (named re-export at end of file)', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: 'function App() { return null }\nexport default App',
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    const contractErrors = result.errors.filter(e => e.includes('export default'))
    expect(contractErrors).toHaveLength(0)
  })

  it('no error for export default class App', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: 'export default class App {}',
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    const contractErrors = result.errors.filter(e => e.includes('export default'))
    expect(contractErrors).toHaveLength(0)
  })
})

describe('Story 4.3 — checkAppTsxContract: missing export default triggers error (AC #1)', () => {
  it('adds error when App.tsx is present but lacks export default', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: 'function App() { return <div>Hello</div> }',
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toContain(
      'App.tsx is missing export default — preview will not work',
    )
  })

  it('error message uses the exact AC #1 format', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: 'function App() { return null }',
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toContain(
      'App.tsx is missing export default — preview will not work',
    )
  })

  it('does not false-positive on a commented-out export default', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: '// export default function App() {}\nfunction App() { return null }',
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.errors).toContain(
      'App.tsx is missing export default — preview will not work',
    )
  })

  it('marks result.valid as false when export default is missing', () => {
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: 'function App() { return null }',
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.valid).toBe(false)
  })
})

describe('Story 4.3 — checkAppTsxContract: App.tsx absent triggers error (AC #2)', () => {
  it('adds error when App.tsx is missing from generated files', () => {
    const files: TemplateFile[] = [
      { path: 'src/index.css', content: ':root {}', language: 'css' },
    ]
    const result = validateOutput(files)
    expect(result.errors).toContain(
      'App.tsx is missing from generated files — generation failed',
    )
  })

  it('error message uses the exact AC #2 format', () => {
    const result = validateOutput([])
    expect(result.errors).toContain(
      'App.tsx is missing from generated files — generation failed',
    )
  })

  it('marks result.valid as false when App.tsx is absent', () => {
    const result = validateOutput([])
    expect(result.valid).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 4.3 — checkForbiddenFiles (AC #3)
// ─────────────────────────────────────────────────────────────────────────────

describe('Story 4.3 — checkForbiddenFiles: specific forbidden files get targeted warnings (AC #3)', () => {
  it('adds targeted warning when src/main.tsx is returned by LLM', () => {
    const files: TemplateFile[] = [
      { path: 'src/main.tsx', content: '// main', language: 'typescript' },
    ]
    const result = validateOutput(files)
    const targetedWarning = result.warnings.find(w =>
      w.includes("Forbidden file 'src/main.tsx' was returned by LLM"),
    )
    expect(targetedWarning).toBeDefined()
  })

  it('targeted warning for src/main.tsx uses exact message format', () => {
    const files: TemplateFile[] = [
      { path: 'src/main.tsx', content: '', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.warnings).toContain(
      "Forbidden file 'src/main.tsx' was returned by LLM — stripped",
    )
  })

  it('adds targeted warning when vite.config.ts is returned by LLM', () => {
    const files: TemplateFile[] = [
      { path: 'vite.config.ts', content: 'export default {}', language: 'typescript' },
    ]
    const result = validateOutput(files)
    expect(result.warnings).toContain(
      "Forbidden file 'vite.config.ts' was returned by LLM — stripped",
    )
  })

  it('does NOT add targeted warning for non-exact-match forbidden paths (prefix matches)', () => {
    // src/components/ui/button.tsx is forbidden via prefix 'src/components/ui/'
    // but checkForbiddenFiles only handles exact FORBIDDEN_OUTPUT_FILES entries
    const files: TemplateFile[] = [
      { path: 'src/components/ui/button.tsx', content: '', language: 'typescript' },
    ]
    const result = validateOutput(files)
    const targetedWarnings = result.warnings.filter(w =>
      w.includes('was returned by LLM'),
    )
    expect(targetedWarnings).toHaveLength(0)
  })

  it('both src/main.tsx and vite.config.ts get targeted warnings in the same batch', () => {
    const files: TemplateFile[] = [
      { path: 'src/main.tsx', content: '', language: 'typescript' },
      { path: 'vite.config.ts', content: '', language: 'typescript' },
    ]
    const result = validateOutput(files)
    const targetedWarnings = result.warnings.filter(w =>
      w.includes('was returned by LLM'),
    )
    expect(targetedWarnings).toHaveLength(2)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 4.3 — AC #5: generation saved even when App.tsx contract violated
// ─────────────────────────────────────────────────────────────────────────────

describe('Story 4.3 — AC #5: validation errors are advisory, not blocking', () => {
  it('filteredFiles is populated even when App.tsx lacks export default', () => {
    // The file passes the allowed-files gate, it remains in filteredFiles
    // The caller (use-generation-engine) saves the generation regardless of errors
    const files: TemplateFile[] = [
      {
        path: 'src/App.tsx',
        content: 'function App() { return null }',
        language: 'typescript',
      },
    ]
    const result = validateOutput(files)
    expect(result.filteredFiles).toHaveLength(1)
    expect(result.filteredFiles[0].path).toBe('src/App.tsx')
    // Error is present — but the file is still in filteredFiles for the caller to use
    expect(result.errors).toContain('App.tsx is missing export default — preview will not work')
  })

  it('filteredFiles is empty but errors inform caller when App.tsx is absent', () => {
    const result = validateOutput([])
    expect(result.filteredFiles).toHaveLength(0)
    expect(result.errors).toContain('App.tsx is missing from generated files — generation failed')
  })
})
