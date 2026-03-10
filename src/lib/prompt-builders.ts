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
  `⚠️ CRITICAL: TYPESCRIPT EVENT HANDLER SYNTAX ⚠️`,
  ``,
  `Event parameters MUST use COLON (:) syntax, NOT angle brackets (<>):`,
  `  ❌ WRONG: const handleClick = (e<HTMLButtonElement>) => {...}`,
  `  ❌ WRONG: const handleChange = (e<HTMLInputElement>) => {...}`,
  `  ❌ WRONG: const handleSubmit = (e<HTMLFormElement>) => {...}`,
  `  ❌ WRONG: (e<HTMLInputElement | HTMLTextAreaElement>) => {...}`,
  `  ❌ WRONG: onChange={(e<HTMLInputElement>) => {}}`,
  `  ❌ WRONG: onClick={(e<HTMLButtonElement>) => {}}`,
  ``,
  `  ✅ CORRECT: const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {...}`,
  `  ✅ CORRECT: const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {...}`,
  `  ✅ CORRECT: const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {...}`,
  `  ✅ CORRECT: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {...}`,
  `  ✅ CORRECT: onChange={(e: React.ChangeEvent<HTMLInputElement>) => {}}`,
  `  ✅ CORRECT: onClick={(e: React.MouseEvent<HTMLButtonElement>) => {}}`,
  ``,
  `THE PATTERN (e<Type>) IS INVALID AND CAUSES SYNTAX ERRORS!`,
  `ALWAYS USE (e: React.EventType<HTMLElement>) WITH A COLON!`,
  `ANGLE BRACKETS IN PARAMETERS ARE ONLY FOR GENERICS, USE COLON FOR TYPE ANNOTATIONS!`,
  ``,
  `⚠️ CRITICAL: TYPESCRIPT TYPE CAST SYNTAX ⚠️`,
  ``,
  `Type casts use \`as\` followed DIRECTLY by a TYPE — NEVER by an operator like === or ==:`,
  `  ❌ WRONG: e.target.value as === 'Low' | 'Medium' | 'High'   (as followed by === is INVALID)`,
  `  ❌ WRONG: e.target.value as == 'Low'                        (as followed by == is INVALID)`,
  `  ❌ WRONG: (value as === SomeType)                           (as === does not exist in TS)`,
  ``,
  `  ✅ CORRECT: e.target.value as 'Low' | 'Medium' | 'High'    (as followed by a type literal)`,
  `  ✅ CORRECT: value as string                                  (as followed by a base type)`,
  `  ✅ CORRECT: value as SomeType                               (as followed by a type name)`,
  ``,
  `The TypeScript \`as\` keyword is for TYPE CASTS only. NEVER combine \`as\` with === or ==.`,
  ``,
  `⚠️ CRITICAL: IMPORT SYNTAX ⚠️`,
  ``,
  `IMPORT statements MUST have correct brace syntax:`,
  `  ❌ WRONG: import Input } from '${_ui}input'`,
  `  ❌ WRONG: import Button, Card } from '${_ui}button'`,
  `  ❌ WRONG: import { } from '${_ui}card'`,
  `  ❌ WRONG: import Badge } from '${_ui}badge'`,
  `  ❌ WRONG: import React, { useState } from${_r}"`,
  `  ❌ WRONG: import { Input } from'${_ui}input'`,
  `  ✅ CORRECT: import { Input } from '${_ui}input'`,
  `  ✅ CORRECT: import { Button } from '${_ui}button'`,
  `  ✅ CORRECT: import React, { useState, useEffect } from '${_r}'`,
  ``,
  `NEVER emit an empty named import like \`import { } from '...'\`.`,
  `ALWAYS include the opening \`{\` when importing named exports.`,
  `ALWAYS include a space before the module path: \`from 'module'\` not \`from'module'\`.`,
].join('\n')

/**
 * Modern design guidelines injected into generation and refinement prompts.
 * Encourages high-quality, polished UIs rather than bare-bones layouts.
 */
export const DESIGN_GUIDELINES = `
DESIGN GUIDELINES — build beautiful, modern UIs:

- Use a dark oklch color theme in index.css (dark background ~oklch(0.13), light foreground ~oklch(0.95))
- Use Card components for panels, with rounded-xl corners and subtle shadows
- Use shadcn/ui components exclusively — never plain <button> or <input> HTML elements
- Typography hierarchy: bold large title, muted secondary text, consistent spacing (p-4/p-6, gap-3/gap-4)
- Center content with max-w-lg or max-w-2xl mx-auto; use flex/grid for layout
- Add hover: transitions on interactive elements (transition-colors)
- Prefer accent colors for CTAs; ensure readable contrast using Tailwind semantic tokens
`.trim()

/**
 * JSX syntax and nesting rules — prevents the most common JSX parse errors.
 * Extracted from App.tsx generationPromptText / handleApplySuggestion prompt (×3).
 */
export const JSX_RULES = `
⚠️ JSX ATTRIBUTE SYNTAX - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️

RULE #1: Arrow functions in event handlers MUST use => not =
  ❌ WRONG: <button onClick={() = doSomething()}>
  ❌ WRONG: <button onClick={() = className="..."> doSomething()}>
  ❌ WRONG: onClick={() = setDialogOpen(false)}
  ❌ WRONG: onChange={() = setFormData({...})}
  ✅ CORRECT: <button onClick={() => doSomething()}>
  ✅ CORRECT: <button onClick={() => doSomething()} className="...">
  ✅ CORRECT: onClick={() => setDialogOpen(false)}
  ✅ CORRECT: onChange={() => setFormData({...})}

RULE #2: Each attribute must be separate, with proper spacing
  ❌ WRONG: <button onClick={handleClick}className="btn">
  ❌ WRONG: <div className="container"style={{color: 'red'}}>
  ❌ WRONG: <input type="text"value={value}onChange={handler} />
  ✅ CORRECT: <button onClick={handleClick} className="btn">
  ✅ CORRECT: <div className="container" style={{color: 'red'}}>
  ✅ CORRECT: <input type="text" value={value} onChange={handler} />

RULE #3: Self-closing tags must end with />
  ❌ WRONG: <input type="text">
  ❌ WRONG: <br>
  ❌ WRONG: <Input name="email">
  ✅ CORRECT: <input type="text" />
  ✅ CORRECT: <br />
  ✅ CORRECT: <Input name="email" />

⚠️ JSX NESTING RULES - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️

RULE #1: Heading tags (h1-h6) can ONLY contain text and inline elements (span, strong, em)
  ❌ WRONG: <h1>Title<p>Text</p></h1>
  ❌ WRONG: <h1>Title<div>Text</div></h1>
  ❌ WRONG: <h1 className="text-4xl font-bold">🍋 Vente de Citrons Frais<p>Description</p></h1>
  ✅ CORRECT: <h1>Title</h1>\\n<p>Text</p>
  ✅ CORRECT: <h1 className="text-4xl font-bold">🍋 Vente de Citrons Frais</h1>\\n<p>Description</p>

RULE #2: Paragraph tags (p) can ONLY contain text and inline elements
  ❌ WRONG: <p>Text<div>More</div></p>
  ✅ CORRECT: <p>Text</p>\\n<div>More</div>

RULE #3: Label tags must close immediately, cannot wrap inputs
  ❌ WRONG: <label>Name<input /></label>
  ❌ WRONG: <label>Quantity<Input type="number" /></label>
  ✅ CORRECT: <label>Name</label>\\n<input />
  ✅ CORRECT: <label>Quantity</label>\\n<Input type="number" />

RULE #4: Every opening tag MUST have a matching closing tag
  ❌ WRONG: <h1>Title\\n<p>Text</p>
  ❌ WRONG: <button onClick={handler}>Click Here
  ✅ CORRECT: <h1>Title</h1>\\n<p>Text</p>
  ✅ CORRECT: <button onClick={handler}>Click Here</button>

RULE #5: Opening and closing tags MUST match EXACTLY
  ❌ WRONG: <div>Content</i>
  ❌ WRONG: <input>Content</div>
  ❌ WRONG: <Button>Click</button>
  ❌ WRONG: <button>Click</Button>
  ✅ CORRECT: <div>Content</div>
  ✅ CORRECT: <input />
  ✅ CORRECT: <Button>Click</Button>
  ✅ CORRECT: <button>Click</button>

RULE #6: JSX attribute values containing JSX must be properly structured
  ❌ WRONG: <button className="px-4" onClick={() => action()}>Click</button className="rounded">
  ❌ WRONG: onClick={() = className="btn"> action()}>
  ✅ CORRECT: <button className="px-4 rounded" onClick={() => action()}>Click</button>

RULE #7: Try/catch blocks must have catch or finally clause
  ❌ WRONG: try { code } (no catch or finally)
  ✅ CORRECT: try { code } catch (error) { handle }
  ✅ CORRECT: try { code } finally { cleanup }

VALIDATION CHECKLIST: Before returning code, verify EVERY file:
✓ ALL arrow functions use => not =
✓ ALL attributes have proper spacing between them
✓ NO <p> or <div> inside <h1>-<h6>
✓ ALL <label> tags closed before <Input> or <input>
✓ EVERY opening tag has matching closing tag with SAME tag name (case-sensitive)
✓ ALL self-closing tags end with />
✓ NO attribute syntax mixed with tag content (e.g. closing tag with attribute)
✓ ALL try blocks have catch or finally

IMPORTANT: Files containing JSX MUST use the .tsx extension (e.g. src/App.tsx, src/components/MyComp.tsx). Never use .ts for files with JSX/HTML markup.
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
    { "path": "src/index.css", "content": "full CSS content here" }
  ]
}
Do NOT wrap in markdown code fences. Return raw JSON only. Add additional file entries only for custom components if needed.

⚠️ JSON ESCAPING — CRITICAL ⚠️
All backslashes in string values MUST be double-escaped for valid JSON.
  ❌ WRONG: "content": "const re = /\s+/g"       (bare \s is invalid JSON)
  ❌ WRONG: "content": "const re = /\d+/"         (bare \d is invalid JSON)
  ❌ WRONG: "content": "path = C:\Users\foo"       (bare \U \f are invalid JSON)
  ✅ CORRECT: "content": "const re = /\\s+/g"     (double-escaped)
  ✅ CORRECT: "content": "const re = /\\d+/"      (double-escaped)
  ✅ CORRECT: "content": "path = C:\\\\Users\\\\foo" (double-escaped)
Only these are valid single-backslash JSON escapes: \\" \\n \\r \\t \\\\ \\/ \\b \\f \\uXXXX

⚠️ DOUBLE QUOTES IN CODE — CRITICAL ⚠️
Any double quote " that appears inside a string value MUST be escaped as \\"
  ❌ WRONG: "content": "const msg = "hello""    (unescaped " breaks JSON)
  ❌ WRONG: "content": "type X = { a: "foo" }"  (unescaped " breaks JSON)
  ✅ CORRECT: "content": "const msg = \\"hello\\""
  ✅ CORRECT: "content": "type X = { a: \\"foo\\" }"
Use single quotes ' in your TypeScript/JSX code wherever possible to avoid this issue.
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
- tailwindcss: bg-background, text-foreground, bg-primary, bg-accent, etc.
- sonner: toast.success('Message')

${fileContractSection}

CRITICAL RULES:
- App.tsx MUST have a default export and NOT mount itself
- NO external APIs or CDN links
- DO NOT use @phosphor-icons/react or any icon libraries (use emoji or Unicode symbols instead)
- Use useKV for data persistence`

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
  contextLevel = 'standard',
}: BuildRefinePromptOptions): string {
  // currentFiles is pre-filtered by the caller via selectContextFiles() before being passed here.
  // selectContextFiles already handles 'minimal' → [] so no extra ternary needed.
  const filesToShow = selectContextFiles(contextLevel, currentFiles)

  const filesContext = filesToShow
    .map(f => `File: ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
    .join('\n\n')

  return `ORIGINAL APP: "${originalPrompt}"
USER REFINEMENT: "${refinement}"

CURRENT FILES:
${filesContext}

Apply the refinement. Return ONLY the files you are modifying. Do not return unchanged files.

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
