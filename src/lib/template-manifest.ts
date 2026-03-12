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

UI Components — import from '@/components/ui/<name>' (exact exports shown):
button: Button | card: Card,CardHeader,CardTitle,CardDescription,CardContent,CardFooter
input: Input | textarea: Textarea | label: Label | checkbox: Checkbox | switch: Switch
select: Select,SelectTrigger,SelectValue,SelectContent,SelectItem
badge: Badge | separator: Separator | skeleton: Skeleton | progress: Progress | slider: Slider
dialog: Dialog,DialogTrigger,DialogContent,DialogHeader,DialogFooter,DialogTitle,DialogDescription
sheet: Sheet,SheetTrigger,SheetContent,SheetHeader,SheetFooter,SheetTitle,SheetDescription
tabs: Tabs,TabsList,TabsTrigger,TabsContent | scroll-area: ScrollArea,ScrollBar
table: Table,TableHeader,TableBody,TableHead,TableRow,TableCell
dropdown-menu: DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem,DropdownMenuSeparator
accordion: Accordion,AccordionItem,AccordionTrigger,AccordionContent
tooltip: Tooltip,TooltipTrigger,TooltipContent,TooltipProvider | popover: Popover,PopoverTrigger,PopoverContent
avatar: Avatar,AvatarImage,AvatarFallback | radio-group: RadioGroup,RadioGroupItem
alert: Alert,AlertTitle,AlertDescription | sonner: Toaster (+ import toast from 'sonner')
Also: alert-dialog,breadcrumb,calendar,carousel,chart,collapsible,command,context-menu,
  drawer,form,hover-card,input-otp,menubar,navigation-menu,pagination,resizable,sidebar,toggle

Data Visualization: d3 (v7) — import { select, scaleLinear, axisBottom, ... } from 'd3'

Utilities: cn (from @/lib/utils), code-formatter, export, syntax-highlighter
Persistence: useKV('@github/spark/hooks') | Never use useLocalStorage
Allowed: react,d3,sonner,@/components/ui/*,@/lib/utils,@/hooks/*,@github/spark/hooks
Forbidden: no CDN, no icon libs (use emoji), no edits to src/main.tsx or src/components/ui/*`

export const ALLOWED_IMPORTS: string[] = [
  'react',
  'd3',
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
