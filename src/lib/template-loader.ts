export interface TemplateFile {
  path: string
  content: string
  language: string
}

const TEMPLATE_BASE = '/spark-template-main-70614e8'

const TEMPLATE_FILES = [
  { path: 'src/App.tsx', language: 'typescript' },
  { path: 'src/index.css', language: 'css' },
  { path: 'src/main.tsx', language: 'typescript' },
  { path: 'src/main.css', language: 'css' },
  { path: 'src/ErrorFallback.tsx', language: 'typescript' },
  { path: 'src/vite-end.d.ts', language: 'typescript' },
  { path: 'src/lib/utils.ts', language: 'typescript' },
  { path: 'src/hooks/use-mobile.ts', language: 'typescript' },
  { path: 'src/styles/theme.css', language: 'css' },
  { path: 'index.html', language: 'html' },
  { path: 'package.json', language: 'json' },
  { path: 'vite.config.ts', language: 'typescript' },
  { path: 'tsconfig.json', language: 'json' },
  { path: 'tailwind.config.js', language: 'javascript' },
  { path: 'components.json', language: 'json' },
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
