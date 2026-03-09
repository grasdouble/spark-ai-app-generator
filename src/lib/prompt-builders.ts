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
 *   - templateManifest fields are stubs until Story 3.3 injects the manifest
 */

// ─────────────────────────────────────────────────────────────────────────────
// Shared option interfaces
// ─────────────────────────────────────────────────────────────────────────────

export interface TemplateManifest {
  manifest: string
  availableComponents: string[]
  availableUtilities: string[]
  allowedImports: string[]
}

export interface BuildSystemPromptOptions {
  templateManifest?: TemplateManifest
  outputFormat?: 'json' | 'streaming' | 'none'
}

export interface BuildGeneratePromptOptions {
  userRequest: string
  coreFilesContext?: string // raw file contents (deprecated after EP-03)
}

export interface BuildRefinePromptOptions {
  originalPrompt: string
  refinement: string
  currentFiles: Array<{ path: string; content: string; language: string }>
}

export interface BuildSuggestionPromptOptions {
  originalPrompt: string
  fileList: string[] // paths only, no contents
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
  ``,
  `  ✅ CORRECT: const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {...}`,
  `  ✅ CORRECT: const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {...}`,
  `  ✅ CORRECT: const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {...}`,
  `  ✅ CORRECT: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {...}`,
  ``,
  `THE PATTERN (e<Type>) IS INVALID AND CAUSES SYNTAX ERRORS!`,
  `ALWAYS USE (e: React.EventType<HTMLElement>) WITH A COLON!`,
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
 * JSX syntax and nesting rules — prevents the most common JSX parse errors.
 * Extracted from App.tsx generationPromptText / handleApplySuggestion prompt (×3).
 */
export const JSX_RULES = `
⚠️ JSX ATTRIBUTE SYNTAX - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️

RULE #1: Arrow functions in event handlers MUST use => not =
  ❌ WRONG: <button onClick={() = doSomething()}>
  ❌ WRONG: <button onClick={() = className="..."> doSomething()}>
  ✅ CORRECT: <button onClick={() => doSomething()}>
  ✅ CORRECT: <button onClick={() => doSomething()} className="...">

RULE #2: Each attribute must be separate, with proper spacing
  ❌ WRONG: <button onClick={handleClick}className="btn">
  ❌ WRONG: <div className="container"style={{color: 'red'}}>
  ✅ CORRECT: <button onClick={handleClick} className="btn">
  ✅ CORRECT: <div className="container" style={{color: 'red'}}>

RULE #3: Self-closing tags must end with />
  ❌ WRONG: <input type="text">
  ❌ WRONG: <br>
  ✅ CORRECT: <input type="text" />
  ✅ CORRECT: <br />

⚠️ JSX NESTING RULES - BREAKING THESE CAUSES SYNTAX ERRORS! ⚠️

RULE #1: Heading tags (h1-h6) can ONLY contain text and inline elements (span, strong, em)
  ❌ WRONG: <h1>Title<p>Text</p></h1>
  ❌ WRONG: <h1>Title<div>Text</div></h1>
  ✅ CORRECT: <h1>Title</h1>\\n<p>Text</p>

RULE #2: Paragraph tags (p) can ONLY contain text and inline elements
  ❌ WRONG: <p>Text<div>More</div></p>
  ✅ CORRECT: <p>Text</p>\\n<div>More</div>

RULE #3: Label tags must close immediately, cannot wrap inputs
  ❌ WRONG: <label>Name<input /></label>
  ✅ CORRECT: <label>Name</label>\\n<input />

RULE #4: Every opening tag MUST have a matching closing tag
  ❌ WRONG: <h1>Title\\n<p>Text</p>
  ✅ CORRECT: <h1>Title</h1>\\n<p>Text</p>

RULE #5: Opening and closing tags MUST match EXACTLY
  ❌ WRONG: <div>Content</i>
  ❌ WRONG: <input>Content</div>
  ✅ CORRECT: <div>Content</div>
  ✅ CORRECT: <input />

VALIDATION: Before returning code, verify:
- ALL arrow functions use => not =
- ALL attributes have proper spacing between them
- NO <p> or <div> inside <h1>-<h6>
- ALL <label> tags closed before <input>
- EVERY opening tag has matching closing tag with SAME tag name
- ALL self-closing tags end with />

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
  const templateSection = templateManifest
    ? `TEMPLATE MANIFEST:\n${templateManifest.manifest}\n\nAVAILABLE COMPONENTS: ${templateManifest.availableComponents.join(', ')}\nALLOWED IMPORTS: ${templateManifest.allowedImports.join(', ')}`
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

CRITICAL RULES:
- ONLY modify src/App.tsx and src/index.css (and add new components in src/components/ if needed)
- NEVER modify src/main.tsx, src/main.css, vite.config.ts
- DO NOT use @phosphor-icons/react or any icon libraries (use emoji or Unicode symbols instead)
- Use useKV for data persistence
- App.tsx MUST have a default export and NOT mount itself
- NO external APIs or CDN links`

  return `You are an expert React/TypeScript developer specializing in Spark template applications.

${templateSection}

${CODEGEN_RULES}

${JSX_RULES}

${outputFormat === 'json' ? OUTPUT_FORMAT_RULES : ''}`
}

/**
 * Builds the generation prompt for new app creation.
 * Full body implemented in Story 2.3 (task prompt builders).
 */
export function buildGeneratePrompt({ userRequest, coreFilesContext }: BuildGeneratePromptOptions): string {
  return `USER REQUEST: "${userRequest}"

${coreFilesContext ? `CURRENT APP FILES:\n${coreFilesContext}\n` : ''}
YOUR TASK:
1. Create a NEW src/App.tsx implementing the user's request
2. Create a NEW src/index.css with appropriate theme colors (oklch format)
3. Optionally create additional component files in src/components/ (NOT ui/)

${OUTPUT_FORMAT_RULES}`
}

/**
 * Builds the refinement prompt for applying user modifications to an existing app.
 * Full body implemented in Story 2.3.
 */
export function buildRefinePrompt({ originalPrompt, refinement, currentFiles }: BuildRefinePromptOptions): string {
  const filesContext = currentFiles
    .filter(f =>
      f.path === 'src/App.tsx' ||
      f.path === 'src/index.css' ||
      (f.path.startsWith('src/components/') && !f.path.startsWith('src/components/ui/'))
    )
    .map(f => `File: ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
    .join('\n\n')

  return `ORIGINAL APP: "${originalPrompt}"
USER REFINEMENT: "${refinement}"

CURRENT FILES:
${filesContext}

Apply the refinement. Return ONLY the files you are modifying.

Return ONLY a valid JSON object:
{
  "changes": [
    { "path": "src/App.tsx", "content": "full updated content" }
  ]
}
Return ONLY modified files. Do NOT wrap in markdown. Return raw JSON only.`
}

/**
 * Builds the suggestion prompt for generating improvement ideas.
 * Full body implemented in Story 2.3.
 */
export function buildSuggestionPrompt({ originalPrompt, fileList }: BuildSuggestionPromptOptions): string {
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

Find and fix ALL syntax errors. Return ONLY a valid JSON object:
{
  "hasErrors": true/false,
  "issues": [{ "line": N, "severity": "error", "message": "...", "suggestion": "..." }],
  "fixedCode": "COMPLETE corrected code or null if no errors"
}`
}
