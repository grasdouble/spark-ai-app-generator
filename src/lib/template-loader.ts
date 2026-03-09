import { TEMPLATE_MANIFEST, ALLOWED_IMPORTS } from './template-manifest'

export interface TemplateFile {
  path: string
  content: string
  language: string
}

export interface TemplateManifest {
  availableComponents: string[]
  availableUtilities: string[]
  allowedImports: string[]
  manifest: string
}

const TEMPLATE_BASE = '/spark-template-main-70614e8'

// Static list of shadcn/ui component names (derived from TEMPLATE_FILES, src/components/ui/)
const COMPONENT_FILES = [
  'accordion', 'alert', 'alert-dialog', 'aspect-ratio', 'avatar', 'badge',
  'breadcrumb', 'button', 'calendar', 'card', 'carousel', 'chart', 'checkbox',
  'collapsible', 'command', 'context-menu', 'dialog', 'drawer', 'dropdown-menu',
  'form', 'hover-card', 'input', 'input-otp', 'label', 'menubar',
  'navigation-menu', 'pagination', 'popover', 'progress', 'radio-group',
  'resizable', 'scroll-area', 'select', 'separator', 'sheet', 'sidebar',
  'skeleton', 'slider', 'sonner', 'switch', 'table', 'tabs', 'textarea',
  'toggle', 'toggle-group', 'tooltip',
]

// Static list of utility module names (derived from TEMPLATE_FILES, src/lib/)
const UTILITY_FILES = ['utils', 'code-formatter', 'export', 'syntax-highlighter']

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
          language: file.language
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
