import { TEMPLATE_MANIFEST, ALLOWED_IMPORTS } from './template-manifest'

export interface TemplateFile {
  path: string
  content: string
  language: string
  /** When false, this file should not be injected into LLM prompts (saves tokens). Defaults to true. */
  llmContext?: boolean
}

export interface TemplateManifest {
  availableComponents: string[]
  availableUtilities: string[]
  allowedImports: string[]
  manifest: string
}

const TEMPLATE_BASE = `${import.meta.env.BASE_URL}spark-template-main-70614e8`

/**
 * Files excluded from LLM context injection to save tokens.
 * These are structural/theme files that the LLM should never modify.
 * They are still loaded for runtime use but NOT sent in prompts.
 */
const LLM_CONTEXT_EXCLUDED_PATHS = new Set([
  'src/styles/theme.css', // ~2 600 tokens — structural CSS, LLM must not modify
  'src/main.css',         // ~1 300 tokens — structural CSS, LLM must not modify
])

const TEMPLATE_FILES = [
  // App entry points
  { path: 'src/App.tsx', language: 'typescript' },
  { path: 'src/index.css', language: 'css' },
  { path: 'src/main.tsx', language: 'typescript' },
  { path: 'src/main.css', language: 'css' },
  { path: 'src/ErrorFallback.tsx', language: 'typescript' },
  { path: 'src/vite-end.d.ts', language: 'typescript' },
  // Lib & hooks
  { path: 'src/lib/utils.ts', language: 'typescript' },
  { path: 'src/lib/code-formatter.ts', language: 'typescript' },
  { path: 'src/lib/export.ts', language: 'typescript' },
  { path: 'src/lib/syntax-highlighter.ts', language: 'typescript' },
  { path: 'src/hooks/use-mobile.ts', language: 'typescript' },
  // Styles
  { path: 'src/styles/theme.css', language: 'css' },
  // UI components (shadcn/ui — pre-installed, never modified by LLM)
  { path: 'src/components/ui/accordion.tsx', language: 'typescript' },
  { path: 'src/components/ui/alert-dialog.tsx', language: 'typescript' },
  { path: 'src/components/ui/alert.tsx', language: 'typescript' },
  { path: 'src/components/ui/aspect-ratio.tsx', language: 'typescript' },
  { path: 'src/components/ui/avatar.tsx', language: 'typescript' },
  { path: 'src/components/ui/badge.tsx', language: 'typescript' },
  { path: 'src/components/ui/breadcrumb.tsx', language: 'typescript' },
  { path: 'src/components/ui/button.tsx', language: 'typescript' },
  { path: 'src/components/ui/calendar.tsx', language: 'typescript' },
  { path: 'src/components/ui/card.tsx', language: 'typescript' },
  { path: 'src/components/ui/carousel.tsx', language: 'typescript' },
  { path: 'src/components/ui/chart.tsx', language: 'typescript' },
  { path: 'src/components/ui/checkbox.tsx', language: 'typescript' },
  { path: 'src/components/ui/collapsible.tsx', language: 'typescript' },
  { path: 'src/components/ui/command.tsx', language: 'typescript' },
  { path: 'src/components/ui/context-menu.tsx', language: 'typescript' },
  { path: 'src/components/ui/dialog.tsx', language: 'typescript' },
  { path: 'src/components/ui/drawer.tsx', language: 'typescript' },
  { path: 'src/components/ui/dropdown-menu.tsx', language: 'typescript' },
  { path: 'src/components/ui/form.tsx', language: 'typescript' },
  { path: 'src/components/ui/hover-card.tsx', language: 'typescript' },
  { path: 'src/components/ui/input-otp.tsx', language: 'typescript' },
  { path: 'src/components/ui/input.tsx', language: 'typescript' },
  { path: 'src/components/ui/label.tsx', language: 'typescript' },
  { path: 'src/components/ui/menubar.tsx', language: 'typescript' },
  { path: 'src/components/ui/navigation-menu.tsx', language: 'typescript' },
  { path: 'src/components/ui/pagination.tsx', language: 'typescript' },
  { path: 'src/components/ui/popover.tsx', language: 'typescript' },
  { path: 'src/components/ui/progress.tsx', language: 'typescript' },
  { path: 'src/components/ui/radio-group.tsx', language: 'typescript' },
  { path: 'src/components/ui/resizable.tsx', language: 'typescript' },
  { path: 'src/components/ui/scroll-area.tsx', language: 'typescript' },
  { path: 'src/components/ui/select.tsx', language: 'typescript' },
  { path: 'src/components/ui/separator.tsx', language: 'typescript' },
  { path: 'src/components/ui/sheet.tsx', language: 'typescript' },
  { path: 'src/components/ui/sidebar.tsx', language: 'typescript' },
  { path: 'src/components/ui/skeleton.tsx', language: 'typescript' },
  { path: 'src/components/ui/slider.tsx', language: 'typescript' },
  { path: 'src/components/ui/sonner.tsx', language: 'typescript' },
  { path: 'src/components/ui/switch.tsx', language: 'typescript' },
  { path: 'src/components/ui/table.tsx', language: 'typescript' },
  { path: 'src/components/ui/tabs.tsx', language: 'typescript' },
  { path: 'src/components/ui/textarea.tsx', language: 'typescript' },
  { path: 'src/components/ui/toggle-group.tsx', language: 'typescript' },
  { path: 'src/components/ui/toggle.tsx', language: 'typescript' },
  { path: 'src/components/ui/tooltip.tsx', language: 'typescript' },
  // Config files
  { path: 'index.html', language: 'html' },
  { path: 'package.json', language: 'json' },
  { path: 'vite.config.ts', language: 'typescript' },
  { path: 'tsconfig.json', language: 'json' },
  { path: 'tailwind.config.js', language: 'javascript' },
  { path: 'components.json', language: 'json' },
  { path: 'theme.json', language: 'json' },
]

/**
 * Component names derived from TEMPLATE_FILES entries under src/components/ui/.
 * Automatically stays in sync when new entries are added to TEMPLATE_FILES.
 */
const COMPONENT_FILES: string[] = TEMPLATE_FILES
  .filter(f => f.path.startsWith('src/components/ui/'))
  .map(f => f.path.replace('src/components/ui/', '').replace(/\.tsx$/, ''))

/**
 * Utility module names derived from TEMPLATE_FILES entries under src/lib/.
 * Automatically stays in sync when new lib entries are added to TEMPLATE_FILES.
 */
const UTILITY_FILES: string[] = TEMPLATE_FILES
  .filter(f => f.path.startsWith('src/lib/') && f.path.endsWith('.ts'))
  .map(f => f.path.replace('src/lib/', '').replace(/\.ts$/, ''))

/**
 * Returns a structured manifest of the Spark template for LLM prompt injection.
 * This is a pure, synchronous function — no network requests.
 * Replaces the full-file-content injection pattern from getTemplateStructureDescription().
 */
export function loadTemplateManifest(): TemplateManifest {
  return {
    availableComponents: COMPONENT_FILES,
    availableUtilities: UTILITY_FILES,
    allowedImports: ALLOWED_IMPORTS,
    manifest: TEMPLATE_MANIFEST,
  }
}

/**
 * Loads all template files from the Spark template directory.
 * Files in LLM_CONTEXT_EXCLUDED_PATHS are loaded but flagged as
 * `llmContext: false` so prompt builders can skip them.
 */
export async function loadTemplateFiles(): Promise<TemplateFile[]> {
  const files: TemplateFile[] = []
  
  for (const file of TEMPLATE_FILES) {
    try {
      const response = await fetch(`${TEMPLATE_BASE}/${file.path}`)
      if (response.ok) {
        const content = await response.text()
        files.push({
          path: file.path,
          content,
          language: file.language,
          llmContext: !LLM_CONTEXT_EXCLUDED_PATHS.has(file.path),
        })
      }
    } catch (error) {
      console.warn(`Failed to load template file: ${file.path}`, error)
    }
  }
  
  return files
}

export function getTemplateStructureDescription(files: TemplateFile[]): string {
  return `
SPARK TEMPLATE STRUCTURE (loaded files):
${files.map(f => `- ${f.path}`).join('\n')}

The spark-template is a React + TypeScript + Vite application with this exact structure.
You MUST maintain this structure and only modify the content of specific files as needed.

KEY FILES TO MODIFY:
1. src/App.tsx - Main component (default export, NOT mounted)
2. src/index.css - Theme variables and custom styles

FILES YOU SHOULD NEVER MODIFY:
- src/main.tsx (structural file that mounts the app)
- src/main.css (structural CSS file)
- vite.config.ts (configured for special runtime)
- Other config files unless absolutely necessary

AVAILABLE COMPONENTS (pre-installed in src/components/ui/):
All shadcn/ui v4 components are pre-installed. You can use them via:
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
etc.

When generating the application, you should:
1. Return the COMPLETE file structure including unchanged files
2. Modify src/App.tsx with the new application logic
3. Modify src/index.css with appropriate theme colors
4. Add new component files in src/components/ if needed (NOT in src/components/ui/)
5. Keep all structural files unchanged
`.trim()
}
