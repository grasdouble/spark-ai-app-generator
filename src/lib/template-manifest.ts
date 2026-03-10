/**
 * src/lib/template-manifest.ts
 *
 * Static manifest describing the Spark template structure for LLM consumption.
 * Replaces the raw 55-file content injection in the system prompt (Story 3.1).
 *
 * Exports:
 *   - TEMPLATE_MANIFEST: human-readable string for the LLM system prompt
 *   - ALLOWED_OUTPUT_FILES: files the LLM is allowed to produce (Story 3.2)
 *   - FORBIDDEN_OUTPUT_FILES: files the LLM must never touch (Story 3.2)
 *   - ALLOWED_IMPORTS: list of allowed import paths for generated apps
 */

export const TEMPLATE_MANIFEST = `SPARK TEMPLATE MANIFEST
=======================
Stack: React 18 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui v4

Entry Points:
- src/App.tsx — Main component (MUST have \`export default\`, MUST NOT mount itself)
- src/index.css — Theme variables and custom styles (Tailwind base)

Pre-installed UI Components (src/components/ui/):
accordion, alert, alert-dialog, aspect-ratio, avatar, badge, breadcrumb, button,
calendar, card, carousel, chart, checkbox, collapsible, command, context-menu,
dialog, drawer, dropdown-menu, form, hover-card, input, input-otp, label,
menubar, navigation-menu, pagination, popover, progress, radio-group, resizable,
scroll-area, select, separator, sheet, sidebar, skeleton, slider, sonner, switch,
table, tabs, textarea, toggle, toggle-group, tooltip

Available Utilities (src/lib/):
utils.ts (cn helper), code-formatter.ts, export.ts, syntax-highlighter.ts

Persistence:
- useKV from '@github/spark/hooks' — for data in the generated app
- NEVER use useLocalStorage in generated app code

Allowed Imports:
- react, sonner
- @/components/ui/*
- @/lib/utils
- @/hooks/*
- @github/spark/hooks

Forbidden:
- NO external CDN links
- NO icon libraries (use emoji/Unicode only)
- NO modifications to src/main.tsx, vite.config.ts, src/components/ui/*`

export const ALLOWED_IMPORTS: string[] = [
  'react',
  'sonner',
  '@/components/ui/',
  '@/lib/', // prefix match: utils, code-formatter, export, syntax-highlighter
  '@/hooks/',
  '@github/spark/hooks',
]

/**
 * Files the LLM is allowed to produce in generated output.
 * Entries ending with '/' are prefix matchers (any file under that directory).
 * Note: 'src/components/' is allowed EXCEPT for files under 'src/components/ui/'
 * which is listed in FORBIDDEN_OUTPUT_FILES with higher precedence.
 */
export const ALLOWED_OUTPUT_FILES: string[] = [
  'src/App.tsx',
  'src/index.css',
  'src/components/', // prefix match: any file under src/components/ except src/components/ui/
]

/**
 * Files the LLM must never modify or create.
 * Entries ending with '/' are prefix matchers (any file under that directory).
 * These take precedence over ALLOWED_OUTPUT_FILES for prefix-matched paths.
 */
export const FORBIDDEN_OUTPUT_FILES: string[] = [
  'src/main.tsx',
  'src/main.css',
  'src/ErrorFallback.tsx',
  'src/vite-end.d.ts',
  'vite.config.ts',
  'tsconfig.json',
  'tailwind.config.js',
  'package.json',
  'index.html',
  'components.json',
  'theme.json',
  'src/components/ui/', // prefix match: any file under src/components/ui/
]
