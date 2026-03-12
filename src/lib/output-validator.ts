/**
 * src/lib/output-validator.ts
 *
 * Post-generation output validation service (Story 4.1 + Story 4.2 + Story 4.3).
 * Zero LLM calls. Zero external dependencies beyond manifest constants.
 * Pure function — no React dependencies.
 *
 * Exports:
 *   - ValidationResult: { valid: boolean; errors: string[]; warnings: string[]; filteredFiles: TemplateFile[] }
 *   - validateOutput(files: TemplateFile[]): ValidationResult
 *
 * Story 4.2 adds:
 *   - checkAllowedFiles() — filters out files not in ALLOWED_OUTPUT_FILES
 *   - checkForbiddenImports() — scans TS/TSX files for disallowed import specifiers
 *
 * Story 4.3 adds:
 *   - checkAppTsxContract() — validates src/App.tsx presence and export default
 *   - checkForbiddenFiles() — targeted warnings for exact FORBIDDEN_OUTPUT_FILES matches
 */

import type { TemplateFile } from '@/lib/template-loader'
import {
  ALLOWED_OUTPUT_FILES,
  FORBIDDEN_OUTPUT_FILES,
  ALLOWED_IMPORTS,
} from './template-manifest'

// ─────────────────────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────────────────────

export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
  /** Files that passed the allowed-files gate. Forbidden files are excluded. */
  filteredFiles: TemplateFile[]
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns true when `path` is allowed in the LLM output:
 *  - Exact entries in ALLOWED_OUTPUT_FILES ('src/App.tsx', 'src/index.css')
 *  - Prefix entries in ALLOWED_OUTPUT_FILES ('src/components/') — BUT only
 *    when the path does NOT also start with a FORBIDDEN prefix (e.g. 'src/components/ui/')
 *
 * Forbidden entries always win over allowed prefix matches, matching the
 * precedence described in FORBIDDEN_OUTPUT_FILES comments.
 */
function isAllowedFile(path: string): boolean {
  // First check if the path matches any forbidden entry (exact or prefix)
  for (const forbidden of FORBIDDEN_OUTPUT_FILES) {
    if (forbidden.endsWith('/')) {
      if (path.startsWith(forbidden)) return false
    } else {
      if (path === forbidden) return false
    }
  }

  // Then check if the path matches an allowed entry (exact or prefix)
  for (const allowed of ALLOWED_OUTPUT_FILES) {
    if (allowed.endsWith('/')) {
      if (path.startsWith(allowed)) return true
    } else {
      if (path === allowed) return true
    }
  }

  return false
}

/**
 * Extracts all `from '...'` module specifiers from a TypeScript/TSX file's content.
 * Uses a simple regex heuristic — sufficient for the generated-file use case.
 */
function extractImports(content: string): string[] {
  const importRegex = /from\s+['"]([^'"]+)['"]/g
  const imports: string[] = []
  let match
  while ((match = importRegex.exec(content)) !== null) {
    imports.push(match[1])
  }
  return imports
}

/**
 * Returns true when `module` is permitted by the ALLOWED_IMPORTS list.
 * Supports both exact matches ('react', 'sonner') and prefix matches
 * ('@/components/ui/', '@/hooks/').
 */
function isAllowedImport(module: string, allowedImports: string[]): boolean {
  return allowedImports.some(
    allowed =>
      module === allowed || // exact match
      module.startsWith(allowed), // prefix match (allowed entries ending with '/')
  )
}

/**
 * Filters the given file list against ALLOWED_OUTPUT_FILES / FORBIDDEN_OUTPUT_FILES.
 *
 * @returns
 *   valid    — files that passed the check
 *   warnings — one warning string per rejected file (AC #1 message format)
 */
function checkAllowedFiles(files: TemplateFile[]): {
  valid: TemplateFile[]
  warnings: string[]
} {
  const valid: TemplateFile[] = []
  const warnings: string[] = []

  for (const file of files) {
    // Normalize paths emitted by the LLM with wrong prefixes:
    //   "/src/App.tsx"  → "src/App.tsx"   (leading slash)
    //   "/App.tsx"      → "src/App.tsx"   (leading slash + missing src/)
    //   "App.tsx"       → "src/App.tsx"   (missing src/)
    //   "index.css"     → "src/index.css" (missing src/)
    let normalizedPath = file.path
    if (normalizedPath.startsWith('/')) normalizedPath = normalizedPath.slice(1)
    if (normalizedPath === 'App.tsx') normalizedPath = 'src/App.tsx'
    if (normalizedPath === 'index.css') normalizedPath = 'src/index.css'
    const normalizedFile = normalizedPath !== file.path ? { ...file, path: normalizedPath } : file

    if (isAllowedFile(normalizedFile.path)) {
      valid.push(normalizedFile)
    } else {
      warnings.push(`File ${file.path} is not in allowed output files — skipped`)
    }
  }

  return { valid, warnings }
}

/**
 * Returns true when the given content string contains a valid `export default`
 * declaration. Supports:
 *   - export default function App()  — function declaration
 *   - export default class App       — class declaration
 *   - export default App             — named identifier re-export
 *
 * Uses regex to match only genuine code-level occurrences.
 * Comment-only lines (`// export default ...`) do NOT satisfy this check
 * because the regexes match across the whole content and a comment prefix on
 * a single line is ignored by the multi-line nature of the check.
 *
 * Note on comment false-positives: We strip single-line comments before
 * matching to avoid `// export default function App()` satisfying the check.
 */
function hasExportDefault(content: string): boolean {
  // Strip single-line comments to avoid false positives on commented-out declarations
  const withoutLineComments = content.replace(/\/\/[^\n]*/g, '')
  return (
    /export\s+default\s+function/.test(withoutLineComments) || // export default function App()
    /export\s+default\s+class/.test(withoutLineComments) || // export default class App
    /export\s+default\s+\w+/.test(withoutLineComments) // export default App (named)
  )
}

/**
 * Validates that src/App.tsx is present in the filtered file list and contains
 * a valid `export default` declaration.
 *
 * Must be called on the already-filtered file list (after checkAllowedFiles),
 * because a forbidden-and-stripped App.tsx would be missing from filtered files.
 *
 * @returns Array of error strings (AC #1, #2 message formats)
 */
function checkAppTsxContract(files: TemplateFile[]): string[] {
  const errors: string[] = []

  const appTsx = files.find(f => f.path === 'src/App.tsx')

  if (!appTsx) {
    errors.push('App.tsx is missing from generated files — generation failed')
    return errors
  }

  if (!hasExportDefault(appTsx.content)) {
    errors.push('App.tsx is missing export default — preview will not work')
  }

  return errors
}

/**
 * Checks the original (unfiltered) file list for exact matches in
 * FORBIDDEN_OUTPUT_FILES and returns targeted warning messages.
 *
 * This complements checkAllowedFiles() (which produces generic "not in allowed
 * output files" warnings) with more specific messages for well-known forbidden
 * files. Only exact-path entries in FORBIDDEN_OUTPUT_FILES are checked here —
 * prefix-matched forbidden paths (e.g. 'src/components/ui/') are handled
 * solely by checkAllowedFiles().
 *
 * @param files — The original, unfiltered file list from the LLM
 * @returns Array of warning strings (AC #3 message format)
 */
function checkForbiddenFiles(files: TemplateFile[]): string[] {
  const warnings: string[] = []

  // Only check exact-path entries (not prefix entries ending with '/')
  const exactForbidden = FORBIDDEN_OUTPUT_FILES.filter(entry => !entry.endsWith('/'))

  for (const file of files) {
    if (exactForbidden.includes(file.path)) {
      warnings.push(`Forbidden file '${file.path}' was returned by LLM — stripped`)
    }
  }

  return warnings
}

/**
 * Scans each TypeScript/TSX file in `files` for import statements that are
 * not in ALLOWED_IMPORTS.
 *
 * CSS and other non-TS files are skipped (they have no TypeScript imports).
 *
 * @returns Array of error strings (AC #2 message format)
 */
function checkForbiddenImports(files: TemplateFile[]): string[] {
  const errors: string[] = []

  for (const file of files) {
    // Only scan TypeScript / TSX files
    if (!file.path.endsWith('.ts') && !file.path.endsWith('.tsx')) {
      continue
    }

    const imports = extractImports(file.content)
    for (const mod of imports) {
      if (!isAllowedImport(mod, ALLOWED_IMPORTS)) {
        errors.push(`Forbidden import '${mod}' found in ${file.path}`)
      }
    }
  }

  return errors
}

// ─────────────────────────────────────────────────────────────────────────────
// validateOutput
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Checks that every relative import (e.g. `./components/Foo` or `../utils/bar`)
 * in the generated files resolves to another file present in the same output set.
 *
 * This catches the common LLM mistake of importing a component it decided
 * not to include in the JSON output (e.g. `import Foo from './components/Foo'`
 * with a comment like "// add separately if necessary").
 *
 * Resolution rules (mirrors esbuild's spark-resolver):
 *   - Try path as-is, with .tsx, .ts, .jsx, .js appended, and /index.{tsx,ts}
 *   - Normalise the importer's directory to resolve relative paths
 *
 * @param files - The allowed (post-filter) file list
 * @returns Array of warning strings, one per unresolved relative import
 */
function checkUnresolvedRelativeImports(files: TemplateFile[]): string[] {
  const warnings: string[] = []
  const filePaths = new Set(files.map(f => f.path))

  // Helper: resolve a relative import path against an importer path
  function resolveRelative(importerPath: string, importee: string): string {
    const dir = importerPath.split('/').slice(0, -1).join('/')
    const raw = `${dir}/${importee}`.split('/')
    const out: string[] = []
    for (const p of raw) {
      if (p === '..') out.pop()
      else if (p !== '.') out.push(p)
    }
    return out.join('/')
  }

  // Helper: check if a resolved base path matches any file (with or without extension)
  function isResolved(base: string): boolean {
    const candidates = [
      base,
      `${base}.tsx`,
      `${base}.ts`,
      `${base}.jsx`,
      `${base}.js`,
      `${base}/index.tsx`,
      `${base}/index.ts`,
    ]
    return candidates.some(c => filePaths.has(c))
  }

  for (const file of files) {
    if (!file.path.endsWith('.ts') && !file.path.endsWith('.tsx')) continue

    const imports = extractImports(file.content)
    for (const mod of imports) {
      // Only check relative imports (start with ./ or ../)
      if (!mod.startsWith('./') && !mod.startsWith('../')) continue

      const resolved = resolveRelative(file.path, mod)
      if (!isResolved(resolved)) {
        warnings.push(
          `Unresolved import '${mod}' in ${file.path} — the file '${resolved}.tsx' was not generated. The preview will fail.`,
        )
      }
    }
  }

  return warnings
}

/**
 * Auto-corrects relative import paths that the LLM got wrong during a refine.
 *
 * Common LLM mistake: `import X from './UploadZone'` when the file actually
 * lives at `src/components/UploadZone.tsx` and the correct import from
 * `src/App.tsx` should be `'./components/UploadZone'`.
 *
 * Algorithm:
 *   For each relative import in each file:
 *     1. Resolve it against the importer's path
 *     2. If it already resolves to an existing file → leave it alone
 *     3. Otherwise, extract the slug (basename without extension) and search
 *        all known file paths for a match
 *     4. If exactly one match is found, rewrite the import to the correct
 *        relative path from the importer's directory
 *
 * @param files        - The files returned by the LLM (may have wrong paths)
 * @param allKnownFiles - All files in the current generation (existing + new)
 * @returns New array with corrected file contents (unchanged files are returned as-is)
 */
export function fixRelativeImportPaths(
  files: TemplateFile[],
  allKnownFiles: TemplateFile[],
): TemplateFile[] {
  const allPaths = allKnownFiles.map(f => f.path)

  function resolveRelative(importerPath: string, importee: string): string {
    const dir = importerPath.split('/').slice(0, -1).join('/')
    const raw = `${dir}/${importee}`.split('/')
    const out: string[] = []
    for (const p of raw) {
      if (p === '..') out.pop()
      else if (p !== '.') out.push(p)
    }
    return out.join('/')
  }

  function isResolved(base: string): boolean {
    const candidates = [
      base, `${base}.tsx`, `${base}.ts`, `${base}.jsx`, `${base}.js`,
      `${base}/index.tsx`, `${base}/index.ts`,
    ]
    return candidates.some(c => allPaths.includes(c))
  }

  // Build a relative path from `fromDir` to `toPath` (both are full project paths)
  function makeRelative(fromDir: string, toPath: string): string {
    // Strip extension for the import specifier
    const toBase = toPath.replace(/\.(tsx|ts|jsx|js)$/, '')
    const fromParts = fromDir ? fromDir.split('/') : []
    const toParts = toBase.split('/')

    // Find common prefix length
    let common = 0
    while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
      common++
    }

    const ups = fromParts.length - common
    const rel = [...Array(ups).fill('..'), ...toParts.slice(common)].join('/')
    return rel.startsWith('.') ? rel : `./${rel}`
  }

  return files.map(file => {
    if (!file.path.endsWith('.ts') && !file.path.endsWith('.tsx')) return file

    let content = file.content
    let changed = false
    const importerDir = file.path.split('/').slice(0, -1).join('/')

    // Match all relative import specifiers: from './foo' or from "../bar"
    const importRegex = /from\s+(['"])(\.\.?\/[^'"]+)\1/g
    content = content.replace(importRegex, (match, quote, importee) => {
      const resolved = resolveRelative(file.path, importee)

      // Already resolves correctly → leave unchanged
      if (isResolved(resolved)) return match

      // Extract slug (basename without extension)
      const slug = importee.split('/').pop()?.replace(/\.(tsx|ts|jsx|js)$/, '') ?? ''
      if (!slug) return match

      // Find all known files whose basename matches the slug
      const candidates = allPaths.filter(p => {
        const base = p.split('/').pop()?.replace(/\.(tsx|ts|jsx|js)$/, '') ?? ''
        return base === slug
      })

      // Only fix if unambiguous (exactly one match)
      if (candidates.length !== 1) return match

      const corrected = makeRelative(importerDir, candidates[0])
      changed = true
      console.info(`[fixImportPaths] ${file.path}: '${importee}' → '${corrected}'`)
      return `from ${quote}${corrected}${quote}`
    })

    return changed ? { ...file, content } : file
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// validateOutput
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validates the list of files produced by the LLM generation pipeline.
 *
 * Story 4.1: establishes the ValidationResult contract (zero LLM calls, pure fn)
 * Story 4.2: implements allowed-files check + forbidden-imports check
 * Story 4.3: implements App.tsx contract check + targeted forbidden-file warnings
 *
 * AC #1: files not in ALLOWED_OUTPUT_FILES are filtered + warning logged
 * AC #2: forbidden imports produce error strings
 * AC #4: filtered files are excluded from result.filteredFiles
 * AC #5: custom components (src/components/ but NOT src/components/ui/) pass through
 *
 * @param files - Array of TemplateFile objects produced by parseGenerationOutput()
 * @returns ValidationResult with valid/errors/warnings/filteredFiles
 */
export function validateOutput(files: TemplateFile[]): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  // Step 1: Filter forbidden files + collect warnings
  const { valid: allowedFiles, warnings: fileWarnings } = checkAllowedFiles(files)

  // Step 4 (computed early): targeted warnings for exact-match forbidden files.
  // We compute these first so we can de-duplicate against the generic warnings.
  const forbiddenWarnings = checkForbiddenFiles(files)

  // Build a set of paths that already have a targeted warning, to avoid emitting
  // both a generic "not in allowed output files" warning AND a targeted one for
  // the same file (e.g. src/main.tsx would otherwise appear twice).
  const exactForbiddenPaths = new Set(
    FORBIDDEN_OUTPUT_FILES.filter(e => !e.endsWith('/'))
  )
  for (const w of fileWarnings) {
    // Only add the generic warning when the file does NOT have a targeted warning
    // (i.e. it was rejected by the allowed-files gate but is NOT an exact forbidden entry)
    const isExactForbidden = [...exactForbiddenPaths].some(p => w.includes(p))
    if (!isExactForbidden) {
      warnings.push(w)
    }
  }

  // Targeted warnings come after any remaining generic ones
  warnings.push(...forbiddenWarnings)

  // Step 2: Check forbidden imports on the surviving files
  const importErrors = checkForbiddenImports(allowedFiles)
  errors.push(...importErrors)

  // Step 3: Check App.tsx contract (on filtered files)
  const contractErrors = checkAppTsxContract(allowedFiles)
  errors.push(...contractErrors)

  // Step 4: Check for unresolved relative imports between generated files
  const unresolvedWarnings = checkUnresolvedRelativeImports(allowedFiles)
  warnings.push(...unresolvedWarnings)

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    filteredFiles: allowedFiles,
  }
}
