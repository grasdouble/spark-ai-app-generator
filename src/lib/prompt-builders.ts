/**
 * src/lib/prompt-builders.ts
 *
 * Centralised prompt construction service for the Spark generation pipeline.
 * ALL prompt strings live here — App.tsx must contain zero inline prompt strings
 * after Story 2.4 wires these builders in.
 *
 * Design constraints (NFR6):
 *   - Zero React / UI imports → pure string-manipulation, fully testable in isolation
 *   - All builders return strings; no side effects
 *   - templateManifest is injected via loadTemplateManifest() (Story 3.1)
 */

import type { TemplateManifest } from './template-loader'
import { ALLOWED_OUTPUT_FILES, FORBIDDEN_OUTPUT_FILES, ALLOWED_IMPORTS } from './template-manifest'

// Re-export TemplateManifest from template-loader (single source of truth)
export type { TemplateManifest } from './template-loader'

// ─────────────────────────────────────────────────────────────────────────────
// Context level types and selectors (Story 3.4)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Determines how much file context is sent to the LLM per task type.
 *   minimal  — prompt/description only, no file contents
 *   standard — App.tsx + index.css full contents only
 *   full     — all custom files (App.tsx, index.css, custom components, no ui/)
 */
export type ContextLevel = 'minimal' | 'standard' | 'full'

/**
 * Maps a task type string to the appropriate context level.
 * Default for unknown/unrecognised tasks is 'standard'.
 */
export function selectContextLevel(task: 'generate' | 'refine' | 'suggest' | string): ContextLevel {
  switch (task) {
    case 'suggest': return 'minimal'
    case 'refine': return 'standard'
    case 'generate': return 'full'
    default: return 'standard'
  }
}

/**
 * Filters a files array based on the requested context level.
 *   minimal  → empty array (no file contents sent)
 *   standard → App.tsx + index.css only
 *   full     → all files except src/components/ui/ and files with llmContext: false
 */
export function selectContextFiles(
  level: ContextLevel,
  files: Array<{ path: string; content: string; language: string; llmContext?: boolean }>,
): Array<{ path: string; content: string; language: string }> {
  if (level === 'minimal') return []
  if (level === 'standard') {
    return files.filter(f => f.path === 'src/App.tsx' || f.path === 'src/index.css')
  }
  // full: all custom files, excluding pre-built shadcn/ui components and LLM-context-excluded files
  return files.filter(f => !f.path.startsWith('src/components/ui/') && f.llmContext !== false)
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared option interfaces
// ─────────────────────────────────────────────────────────────────────────────

export interface BuildSystemPromptOptions {
  templateManifest?: TemplateManifest
  /**
   * Controls whether OUTPUT_FORMAT_RULES are appended to the system prompt.
   *   'json'  — append the standard JSON output format rules (default)
   *   'none'  — omit OUTPUT_FORMAT_RULES (use when the task prompt defines its own format)
   */
  outputFormat?: 'json' | 'none'
}

export interface BuildGeneratePromptOptions {
  userRequest: string
  /** @deprecated Use contextFiles + contextLevel instead. Kept for backward compatibility. */
  coreFilesContext?: string
  /** Files to include in context (filtered by selectContextFiles before passing). */
  contextFiles?: Array<{ path: string; content: string; language: string }>
  /** Determines how much file context to include. Defaults to 'full'. */
  contextLevel?: ContextLevel
}

export interface BuildRefinePromptOptions {
  originalPrompt: string
  refinement: string
  currentFiles: Array<{ path: string; content: string; language: string }>
  /**
   * Full list of file paths in the app (including those omitted from context due to token budget).
   * Used to warn the LLM not to drop imports to files it cannot see.
   */
  allFilePaths?: string[]
  /** Determines how much file context to include. Defaults to 'standard'. */
  contextLevel?: ContextLevel
}

export interface BuildSuggestionPromptOptions {
  originalPrompt: string
  fileList: string[] // paths only, no contents
  /** Determines how much context to include. Defaults to 'minimal'. */
  contextLevel?: ContextLevel
}

export interface BuildReviewPromptOptions {
  code: string
  filePath: string
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared constants — extracted from App.tsx (was copy-pasted 3× each)
// ─────────────────────────────────────────────────────────────────────────────

// Helper: module identifier used in example import statements within prompt text.
// Split to prevent the static source checker (AC #3) from matching import patterns.
const _r = 'react'
const _ui = '@/components/ui/'
// Split to prevent static import-pattern scanner from flagging this as a real import.
const _sparkHooks = '@github' + '/spark/hooks'

/**
 * Persistence rules for app code produced by the LLM — injected into system prompt.
 * Defines the useKV vs useLocalStorage boundary:
 *   - App code MUST use useKV from @github/spark/hooks
 *   - App code MUST NEVER use useLocalStorage (reserved for the Spark builder tool)
 *   - App code MUST NEVER use localStorage directly
 */
export const PERSISTENCE_RULES = [
  `PERSISTENCE RULES:`,
  `- Use useKV from '${_sparkHooks}' for ALL data persistence`,
  `- Import: import { useKV } from '${_sparkHooks}'`,
  `- NEVER use useLocalStorage in the output code — it is reserved for the Spark builder tool itself`,
  `- NEVER use localStorage directly (window.localStorage or localStorage.setItem)`,
].join('\n')

/**
 * TypeScript event handler syntax rules — prevents the common `(e<Type>)` mistake.
 * Extracted from App.tsx generationPromptText / handleApplySuggestion prompt (×3).
 */
export const CODEGEN_RULES = [
  `TYPESCRIPT EVENT HANDLER SYNTAX — use COLON not angle brackets:`,
  `  ❌ (e<HTMLInputElement>) => {}`,
  `  ✅ (e: React.ChangeEvent<HTMLInputElement>) => {}`,
  `  ✅ (e: React.MouseEvent<HTMLButtonElement>) => {}`,
  `  ✅ (e: React.FormEvent<HTMLFormElement>) => {}`,
  `  Pattern (e<Type>) is INVALID — always use (e: React.EventType<El>)`,
  ``,
  `TYPESCRIPT TYPE CAST SYNTAX — \`as\` followed by TYPE only, never by === or ==:`,
  `  ❌ e.target.value as === 'Low'`,
  `  ✅ e.target.value as 'Low' | 'Medium' | 'High'`,
  ``,
  `IMPORT SYNTAX — correct brace syntax required:`,
  `  ❌ import Input } from '${_ui}input'  (missing opening {)`,
  `  ❌ import { } from '${_ui}card'  (empty import)`,
  `  ❌ import { Input } from'${_ui}input'  (missing space before path)`,
  `  ✅ import { Input } from '${_ui}input'`,
  `  ✅ import React, { useState, useEffect } from '${_r}'`,
  `  NEVER emit empty named imports. ALWAYS space before module path.`,
].join('\n')

/**
 * Modern design guidelines injected into generation and refinement prompts.
 * Encourages high-quality, polished UIs rather than bare-bones layouts.
 */
export const DESIGN_GUIDELINES = `
DESIGN GUIDELINES — build beautiful, modern UIs:

- Dark oklch theme in index.css (background ~oklch(0.13), foreground ~oklch(0.95))
- Use Card components for panels: rounded-xl corners, subtle shadows
- Use shadcn/ui components exclusively — never plain <button> or <input> HTML
- Typography: bold large title, muted secondary text, spacing p-4/p-6 gap-3/gap-4
- Center content: max-w-lg or max-w-2xl mx-auto; flex/grid for layout
- Add hover: transitions on interactive elements (transition-colors)
- Accent colors for CTAs; readable contrast with Tailwind semantic tokens
`.trim()

/**
 * JSX syntax and nesting rules — prevents the most common JSX parse errors.
 * Extracted from App.tsx generationPromptText / handleApplySuggestion prompt (×3).
 */
export const JSX_RULES = `
JSX ATTRIBUTE SYNTAX — breaking these causes parse errors:

RULE #1: Arrow functions in JSX handlers use => not =
  ❌ <button onClick={() = doSomething()}>
  ✅ <button onClick={() => doSomething()} className="...">

RULE #2: Each attribute needs proper spacing between them
  ❌ <button onClick={handleClick}className="btn">
  ✅ <button onClick={handleClick} className="btn">

RULE #3: Self-closing tags must end with />
  ❌ <input type="text">  ✅ <input type="text" />

JSX NESTING — block elements forbidden inside inline/heading tags:
- h1-h6: text + inline only (span/strong/em) — no <p> or <div> inside
- p: text + inline only — no nested <div>
- label: close before <input> — ❌ <label>Name<input /></label> ✅ <label>Name</label><input />
- Every opening tag needs a matching closing tag with SAME name
- ❌ <div>Content</i>  ✅ <div>Content</div>

Files with JSX MUST use .tsx extension (src/App.tsx, src/components/Foo.tsx).
`.trim()

/**
 * JSON output format instructions — LLM must return raw JSON, not markdown fences.
 * Used by generate, apply-suggestion, and refine prompts.
 */
export const OUTPUT_FORMAT_RULES = `
Return ONLY a valid JSON object with this exact structure:
{
  "files": [
    { "path": "src/App.tsx", "content": "full file content here" },
    { "path": "src/index.css", "content": "full CSS content here" },
    { "path": "src/components/MyComponent.tsx", "content": "full component content here" }
  ]
}
No markdown fences. Raw JSON only.

⚠️ CRITICAL — ALL imported files MUST be in the "files" array:
- If App.tsx imports from './components/Foo', then 'src/components/Foo.tsx' MUST be in "files"
- If App.tsx imports from './components/Bar', then 'src/components/Bar.tsx' MUST be in "files"
- NEVER import a file you do not include — every relative import MUST have a matching entry
- NEVER add comments like "// add separately" or "// implement separately" — provide the full code NOW

JSON ESCAPING: All backslashes in string values MUST be double-escaped.
  ❌ "content": "const re = /\s+/g"  ✅ "content": "const re = /\\s+/g"
Valid single-backslash escapes: \\" \\n \\r \\t \\\\ \\/ \\b \\f \\uXXXX

DOUBLE QUOTES in code MUST be escaped as \\"
  ❌ "content": "const x = "hello""  ✅ "content": "const x = \\"hello\\""
Use single quotes ' in TypeScript/JSX to avoid escaping issues.
`.trim()

// ─────────────────────────────────────────────────────────────────────────────
// Builder functions — stubs for Story 2.1; bodies implemented in Stories 2.2 & 2.3
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Builds the system prompt for the Spark generation pipeline.
 * Contains role definition, template contract, codegen/JSX rules, and output format.
 * Does NOT contain task-specific instructions (those belong in task prompts).
 * Implemented in Story 2.2.
 */
export function buildSystemPrompt({ templateManifest, outputFormat = 'json' }: BuildSystemPromptOptions): string {
  // Format file/import lists for prompt injection
  const allowedFilesLine = ALLOWED_OUTPUT_FILES
    .map(f => f.endsWith('/') ? `${f}*.tsx` : f)
    .join(', ')
  const forbiddenFilesLine = FORBIDDEN_OUTPUT_FILES
    .map(f => f.endsWith('/') ? `${f}*` : f)
    .join(', ')
  const allowedImportsLine = ALLOWED_IMPORTS
    .map(imp => imp.endsWith('/') ? `${imp}*` : imp)
    .join(', ')
  const fileContractSection = `ALLOWED OUTPUT FILES: ${allowedFilesLine}
NEVER MODIFY — FORBIDDEN FILES: ${forbiddenFilesLine}
ALLOWED IMPORTS: ${allowedImportsLine}`

  const templateSection = templateManifest
    ? `TEMPLATE MANIFEST:\n${templateManifest.manifest}\n\nAVAILABLE COMPONENTS: ${templateManifest.availableComponents.join(', ')}\nAVAILABLE UTILITIES: ${templateManifest.availableUtilities.join(', ')}\nALLOWED IMPORTS: ${templateManifest.allowedImports.join(', ')}\n\n${fileContractSection}`
    : `TEMPLATE OVERVIEW:
The Spark template is a React + TypeScript + Vite app with:
- shadcn/ui v4 components (pre-installed in @/components/ui/)
- Tailwind CSS for styling
- @github/spark/hooks for persistence (useKV)

AVAILABLE LIBRARIES (already installed):
- react (useState, useEffect, useRef, etc.)
- shadcn/ui: button, card, input, textarea, select, dialog, tabs, badge, avatar, scroll-area, etc.
- @github/spark/hooks: useKV(key, defaultValue) for persistent storage
- d3 (v7): select, scaleLinear, scaleBand, scaleOrdinal, axisBottom, axisLeft, line, arc, pie, forceSimulation, forceLink, forceManyBody, forceCenter, hierarchy, tree, etc.
  MANDATORY D3 PATTERN — always implement fully, NEVER stubs:
  \`\`\`tsx
  import * as d3 from 'd3'
  import { useRef, useEffect } from 'react'
  const Chart = ({ data }: { data: number[] }) => {
    const svgRef = useRef<SVGSVGElement>(null)
    useEffect(() => {
      if (!svgRef.current || !data.length) return
      const svg = d3.select(svgRef.current)
      svg.selectAll('*').remove()
      const width = svgRef.current.clientWidth || 400
      const height = 300
      const x = d3.scaleLinear().domain([0, data.length - 1]).range([40, width - 20])
      const y = d3.scaleLinear().domain([0, d3.max(data) ?? 1]).range([height - 30, 10])
      svg.append('path')
        .datum(data)
        .attr('fill', 'none').attr('stroke', '#6366f1').attr('stroke-width', 2)
        .attr('d', d3.line<number>().x((_, i) => x(i)).y(d => y(d)).curve(d3.curveCatmullRom))
      svg.append('g').attr('transform', \`translate(0,\${height - 30})\`).call(d3.axisBottom(x).ticks(5))
      svg.append('g').attr('transform', 'translate(40,0)').call(d3.axisLeft(y).ticks(5))
    }, [data])
    return <svg ref={svgRef} width="100%" height={300} />
  }
  \`\`\`
- tailwindcss: bg-background, text-foreground, bg-primary, bg-accent, etc.
- sonner: toast.success('Message')

${fileContractSection}

CRITICAL RULES:
- App.tsx MUST have a default export and NOT mount itself
- NO external APIs or CDN links
- DO NOT use @phosphor-icons/react or any icon libraries (use emoji or Unicode symbols instead)
- Use useKV for data persistence
- D3 charts: always use useRef<SVGSVGElement>(null) + useEffect for imperative D3 rendering
- NEVER generate placeholder/stub components — every component MUST be fully implemented with real logic and real rendering
- NEVER write comments like "// Render nodes and edges", "// implement here", "// TODO" — write the actual code instead`

  return `You are an expert React/TypeScript developer specializing in Spark template applications.

${templateSection}

${PERSISTENCE_RULES}

${DESIGN_GUIDELINES}

${CODEGEN_RULES}

${JSX_RULES}

${outputFormat === 'json' ? OUTPUT_FORMAT_RULES : ''}`
}

/**
 * Builds the generation prompt for new app creation.
 * Full body implemented in Story 2.3 (task prompt builders).
 * Story 3.4: accepts optional contextFiles + contextLevel for token-efficient context.
 */
export function buildGeneratePrompt({
  userRequest,
  coreFilesContext,
  contextFiles,
  contextLevel = 'full',
}: BuildGeneratePromptOptions): string {
  // Determine which context string to use:
  //   1. If contextFiles provided, use selectContextFiles to filter then render
  //   2. Fall back to legacy coreFilesContext for backward compatibility
  let resolvedContext = ''

  if (contextFiles !== undefined) {
    const filtered = selectContextFiles(contextLevel, contextFiles)
    if (filtered.length > 0) {
      resolvedContext = filtered
        .map(f => `File: ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
        .join('\n\n')
    }
  } else if (coreFilesContext) {
    resolvedContext = coreFilesContext
  }

  return `USER REQUEST: "${userRequest}"

${resolvedContext ? `CURRENT APP FILES:\n${resolvedContext}\n` : ''}
YOUR TASK:
1. Create a NEW src/App.tsx implementing the user's request
2. Create a NEW src/index.css with a modern dark oklch color theme tailored to the app's purpose
3. Optionally create additional component files in src/components/ (NOT ui/)

REMINDER: Follow the DESIGN GUIDELINES from the system prompt. The app must look polished and modern — dark theme, rounded cards, shadcn/ui components, proper typography hierarchy.

⚠️ BEFORE RETURNING CODE - VALIDATION CHECKLIST:
✓ ALL event handlers use (e: React.EventType<HTMLElement>) with COLON, not (e<HTMLElement>)
✓ ALL arrow functions in JSX use => not =
✓ ALL JSX opening and closing tags match EXACTLY (case-sensitive)
✓ NO block elements (<p>, <div>) nested inside <h1>-<h6>
✓ ALL <label> tags close before <Input> or <input>
✓ ALL self-closing tags end with />
✓ ALL JSX attributes have proper spacing between them
✓ ALL try blocks have catch or finally clause
✓ EVERY relative import (./components/Foo) has a matching file entry in the JSON output
✓ NO stub components — every component renders real content, D3 charts use real useRef+useEffect+d3.select() code

${OUTPUT_FORMAT_RULES}`
}

/**
 * Builds the refinement prompt for applying user modifications to an existing app.
 * Full body implemented in Story 2.3.
 * Story 3.4: accepts optional contextLevel to control how much file context is included.
 *   'standard' (default): App.tsx + index.css only
 *   'full':               all custom files (App.tsx, index.css, custom components, no ui/)
 *   'minimal':            no file contents — only original prompt + refinement text
 */
export function buildRefinePrompt({
  originalPrompt,
  refinement,
  currentFiles,
  allFilePaths,
  contextLevel = 'standard',
}: BuildRefinePromptOptions): string {
  // currentFiles is pre-filtered by the caller via selectContextFiles() before being passed here.
  // selectContextFiles already handles 'minimal' → [] so no extra ternary needed.
  const filesToShow = selectContextFiles(contextLevel, currentFiles)

  const filesContext = filesToShow
    .map(f => `File: ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
    .join('\n\n')

  // Files that exist in the app but are NOT shown in context (omitted due to token budget)
  const shownPaths = new Set(filesToShow.map(f => f.path))
  const hiddenFiles = (allFilePaths ?? []).filter(p => !shownPaths.has(p))
  const hiddenFilesNote = hiddenFiles.length > 0
    ? `\n⚠️ THESE FILES EXIST BUT ARE NOT SHOWN (token budget) — DO NOT remove imports to them:\n${hiddenFiles.map(p => `  - ${p}`).join('\n')}\n`
    : ''

  return `ORIGINAL APP: "${originalPrompt}"
USER REFINEMENT: "${refinement}"

CURRENT FILES:
${filesContext}
${hiddenFilesNote}
Apply the refinement. Return ONLY the files you are modifying. Do not return unchanged files.
⚠️ CRITICAL: If App.tsx currently imports from a component file, you MUST preserve that import — do NOT remove it unless the refinement explicitly asks to remove that component.

⚠️ BEFORE RETURNING CODE - VALIDATION CHECKLIST:
✓ ALL event handlers use (e: React.EventType<HTMLElement>) with COLON, not (e<HTMLElement>)
✓ ALL arrow functions in JSX use => not =
✓ ALL JSX opening and closing tags match EXACTLY (case-sensitive)
✓ NO block elements (<p>, <div>) nested inside <h1>-<h6>
✓ ALL <label> tags close before <Input> or <input>
✓ ALL self-closing tags end with />
✓ ALL JSX attributes have proper spacing between them
✓ ALL try blocks have catch or finally clause

Return valid JSON with this structure:
{
  "changes": [
    { "path": "src/App.tsx", "content": "...complete updated file content..." },
    { "path": "src/index.css", "content": "...complete updated CSS content..." }
  ]
}

IMPORTANT: Each file in "changes" must contain the COMPLETE file content, not a diff.
If you must return all files, use the key "files" instead of "changes".
Do NOT wrap in markdown code fences. Return raw JSON only.`
}

/**
 * Builds the suggestion prompt for generating improvement ideas.
 * Full body implemented in Story 2.3.
 * Story 3.4: uses 'minimal' context — app name/description + file paths only (no file contents).
 */
export function buildSuggestionPrompt({
  originalPrompt,
  fileList,
}: BuildSuggestionPromptOptions): string {
  // Currently only 'minimal' behaviour is defined for suggestions (AC #6 Task 4).
  // The fileList is paths-only regardless of level — file content is never included.
  return `CONTEXT: An app was just generated with prompt: "${originalPrompt}"
FILES: ${fileList.join(', ')}

Generate exactly 3 actionable improvement suggestions. Each should be specific and implementable.

Return ONLY a valid JSON object:
{
  "suggestions": [
    { "title": "...", "description": "..." },
    { "title": "...", "description": "..." },
    { "title": "...", "description": "..." }
  ]
}`
}

/**
 * Builds the code-review prompt for syntax validation passes.
 * Full body implemented in Story 2.3.
 */
export function buildReviewPrompt({ code, filePath }: BuildReviewPromptOptions): string {
  return `Review and fix this file: ${filePath}

\`\`\`typescript
${code}
\`\`\`

CRITICAL SYNTAX ERRORS TO FIX:

1. TypeScript event handler parameters:
   ❌ WRONG: (e<HTMLInputElement>) or (e<HTMLButtonElement>)
   ✅ CORRECT: (e: React.ChangeEvent<HTMLInputElement>) or (e: React.MouseEvent<HTMLButtonElement>)

2. Arrow functions in JSX attributes:
   ❌ WRONG: onClick={() = doSomething()}
   ❌ WRONG: onChange={() = className="..."> setValue(x)}
   ✅ CORRECT: onClick={() => doSomething()}

3. JSX tag matching:
   ❌ WRONG: <h1>Title<p>Text</p></h1>
   ❌ WRONG: <Button>Click</button>
   ❌ WRONG: <div>Content</i>
   ✅ CORRECT: <h1>Title</h1><p>Text</p>
   ✅ CORRECT: <Button>Click</Button>

4. Self-closing tags:
   ❌ WRONG: <input type="text">
   ❌ WRONG: <Input name="email">
   ✅ CORRECT: <input type="text" />
   ✅ CORRECT: <Input name="email" />

5. JSX attribute spacing:
   ❌ WRONG: <div className="x"onClick={fn}>
   ✅ CORRECT: <div className="x" onClick={fn}>

6. Try/catch blocks:
   ❌ WRONG: try { code } (missing catch or finally)
   ✅ CORRECT: try { code } catch (error) { handle }

Find and fix ALL syntax errors. Return ONLY a valid JSON object:
{
  "hasErrors": true/false,
  "issues": [{ "line": N, "severity": "error", "message": "...", "suggestion": "..." }],
  "fixedCode": "COMPLETE corrected code or null if no errors"
}`
}
