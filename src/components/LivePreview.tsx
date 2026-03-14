import { Component, useEffect, useRef, useState, useCallback } from 'react'
import type { ComponentType, ReactNode } from 'react'
import * as React from 'react'
import * as AllIcons from '@phosphor-icons/react'
import { ArrowClockwise, Warning, CheckCircle } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

// shadcn/ui — namespace imports make every named export available as a preview global
import * as UIAccordion    from '@/components/ui/accordion'
import * as UIAlert        from '@/components/ui/alert'
import * as UIAlertDialog  from '@/components/ui/alert-dialog'
import * as UIAvatar       from '@/components/ui/avatar'
import * as UIBadge        from '@/components/ui/badge'
import * as UIButton       from '@/components/ui/button'
import * as UICard         from '@/components/ui/card'
import * as UICheckbox     from '@/components/ui/checkbox'
import * as UICollapsible  from '@/components/ui/collapsible'
import * as UIContextMenu  from '@/components/ui/context-menu'
import * as UIDialog       from '@/components/ui/dialog'
import * as UIDrawer       from '@/components/ui/drawer'
import * as UIDropdownMenu from '@/components/ui/dropdown-menu'
import * as UIHoverCard    from '@/components/ui/hover-card'
import * as UIInput        from '@/components/ui/input'
import * as UILabel        from '@/components/ui/label'
import * as UIPopover      from '@/components/ui/popover'
import * as UIProgress     from '@/components/ui/progress'
import * as UIRadioGroup   from '@/components/ui/radio-group'
import * as UIScrollArea   from '@/components/ui/scroll-area'
import * as UISelect       from '@/components/ui/select'
import * as UISeparator    from '@/components/ui/separator'
import * as UISheet        from '@/components/ui/sheet'
import * as UISkeleton     from '@/components/ui/skeleton'
import * as UISlider       from '@/components/ui/slider'
import * as UISonner       from '@/components/ui/sonner'
import * as UISwitch       from '@/components/ui/switch'
import * as UITable        from '@/components/ui/table'
import * as UITabs         from '@/components/ui/tabs'
import * as UITextarea     from '@/components/ui/textarea'
import * as UIToggle       from '@/components/ui/toggle'
import * as UIToggleGroup  from '@/components/ui/toggle-group'
import * as UITooltip      from '@/components/ui/tooltip'

// LivePreview's own UI
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import type { GeneratedFile } from '@/types'
import * as esbuild from 'esbuild-wasm/esm/browser.min.js'
import * as d3 from 'd3'

interface LivePreviewProps {
  files: GeneratedFile[]
}

// esbuild-wasm singleton initialisation
// Store on window so HMR module re-evaluation doesn't call initialize() twice.
declare global { interface Window { __esbuildReady__?: Promise<void> } }
function getEsbuild(): Promise<void> {
  if (!window.__esbuildReady__) {
    window.__esbuildReady__ = esbuild.initialize({
      wasmURL: `${import.meta.env.BASE_URL}esbuild.wasm`,
    })
  }
  return window.__esbuildReady__!
}

// Resolve a virtual-FS relative path (e.g. "./PriorityBadge" from "src/App.tsx")
function resolveVirtualPath(importer: string, importee: string): string {
  if (!importee.startsWith('.')) return importee
  const dir = importer.split('/').slice(0, -1).join('/')
  const parts = `${dir}/${importee}`.split('/')
  const out: string[] = []
  for (const p of parts) {
    if (p === '..') out.pop()
    else if (p !== '.') out.push(p)
  }
  return out.join('/')
}

// Enrich a build error with source context lines for easier debugging
function enrichBuildError(
  text: string,
  source: string,
  line: number,
): Error {
  const srcLines = source.split('\n')
  const from = Math.max(0, line - 3)
  const to   = Math.min(srcLines.length, line + 2)
  const snippet = srcLines
    .slice(from, to)
    .map((l, i) => `${String(from + i + 1).padStart(3)}: ${l}`)
    .join('\n')
  const preamble = srcLines
    .slice(0, Math.min(30, from))
    .map((l, i) => `${String(i + 1).padStart(3)}: ${l}`)
    .join('\n')
  const ps = preamble ? `\n\nSource preamble (lines 1-${Math.min(30, from)}):\n${preamble}` : ''
  return new Error(`Transform failed: ${text}\n\nSource context:\n${snippet}${ps}`)
}

// Bundle the LLM's code via esbuild.build() with a virtual-filesystem plugin.
// Import statements are resolved against SPARK_MODULES so shadcn/ui, React, etc.
// are provided from the host app — no network fetches, no duplicate React instances.
async function compileBundle(
  appCode: string,
  componentFiles: Array<{ path: string; code: string }>,
): Promise<string> {
  await getEsbuild()

  // Use `src/App.tsx` as the virtual entry path so that relative imports written
  // by the LLM (e.g. `from './components/TokenGraph'`) resolve correctly against
  // the virtual FS where components are stored under `src/components/`.
  // Using a synthetic name like `__spark_entry__.tsx` puts the entry at the root,
  // making `./components/Foo` resolve to `/components/Foo` (missing the `src/` prefix).
  const ENTRY = 'src/App.tsx'
  const virtualFiles = new Map<string, string>([[ENTRY, appCode]])
  for (const f of componentFiles) {
    virtualFiles.set(f.path, f.code)
    virtualFiles.set(f.path.replace(/\.[^.]+$/, ''), f.code) // also without extension
  }

  try {
    const result = await esbuild.build({
      entryPoints: [ENTRY],
      bundle: true,
      write: false,
      sourcemap: 'inline',
      sourcesContent: true,
      logLevel: 'silent',
      logLimit: 0,
      format: 'iife',
      globalName: '__sparkApp__',
      jsx: 'automatic',
      target: 'es2020',
      resolveExtensions: ['.tsx', '.ts', '.jsx', '.js', '.css', '.json'],
      define: { 'process.env.NODE_ENV': '"development"' },
      plugins: [{
        name: 'spark-resolver',
        setup(build) {
          // ── All import resolution goes through here ──────────────────
          build.onResolve({ filter: /.*/ }, args => {
            const raw = resolveVirtualPath(args.importer, args.path)

            // Candidate list: raw path + common extensions + index variants
            const candidates = [
              raw,
              raw.replace(/\.[^.]+$/, ''),
              `${raw}.tsx`,
              `${raw}.ts`,
              `${raw}.jsx`,
              `${raw}.js`,
              `${raw}/index.tsx`,
              `${raw}/index.ts`,
              `${raw}/index.jsx`,
              `${raw}/index.js`,
            ]

            // Defensive fallback: if the LLM generates an import like `from './components/Foo'`
            // from a file that is NOT under `src/`, `raw` may lack the `src/` prefix.
            // With ENTRY = 'src/App.tsx' this should never happen for normal LLM output,
            // but we keep the fallback as a safety net for edge cases.
            const srcPrefixed = raw.startsWith('src/') ? [] : [
              `src/${raw}`,
              `src/${raw}.tsx`,
              `src/${raw}.ts`,
              `src/${raw}.jsx`,
              `src/${raw}.js`,
              `src/${raw}/index.tsx`,
              `src/${raw}/index.ts`,
            ]

            for (const c of [...candidates, ...srcPrefixed]) {
              if (virtualFiles.has(c)) return { path: c, namespace: 'virtual' }
            }
            // Known external — served from SPARK_MODULES registry
            if (window.__sparkModules__?.[raw] !== undefined)
              return { path: raw, namespace: 'spark-ext' }
            // Fuzzy match: try any registry key that ends with the same component slug
            const slug = raw.split('/').pop() ?? ''
            const fuzzy = Object.keys(window.__sparkModules__ ?? {}).find(
              k => k.split('/').pop() === slug
            )
            if (fuzzy) return { path: fuzzy, namespace: 'spark-ext' }
            // Unknown CSS imports are ignored; everything else should fail loudly.
            if (/\.css(?:\?.*)?$/.test(raw)) return { path: raw, namespace: 'spark-empty' }
            return { path: raw, namespace: 'spark-missing' }
          })
          build.onLoad({ filter: /.*/, namespace: 'virtual' }, args => ({
            contents: virtualFiles.get(args.path) ?? '',
            loader: 'tsx',
          }))
          build.onLoad({ filter: /.*/, namespace: 'spark-ext' }, args => ({
            // Setting `__esModule: true` tells esbuild's __toESM interop helper to use
            // the module object as-is instead of wrapping it in `{ default: module.exports }`.
            // Without this flag, `import { useKV } from '...'` compiles to
            // `(0, import_hooks.default)(...)` which fails because the whole object (not
            // the function) ends up as `.default`.
            // With the flag: named exports resolve directly (import_hooks.useKV = fn) and
            // `import Mod from '...'` gets `import_hooks.default = _m.default ?? _m`.
            contents: [
              `const _m = window.__sparkModules__[${JSON.stringify(args.path)}] ?? {};`,
              `Object.defineProperty(module.exports, '__esModule', { value: true });`,
              `Object.assign(module.exports, _m);`,
              `if (module.exports.default === undefined) module.exports.default = _m;`,
            ].join('\n'),
            loader: 'js',
          }))
          build.onLoad({ filter: /.*/, namespace: 'spark-empty' }, () => ({
            contents: 'module.exports = {}',
            loader: 'js',
          }))
          build.onLoad({ filter: /.*/, namespace: 'spark-missing' }, args => ({
            contents: `throw new Error(${JSON.stringify('Unresolved import:')} + ' ' + ${JSON.stringify(args.path)})`,
            loader: 'js',
          }))
        },
      }],
    })
    return result.outputFiles![0].text
  } catch (err: unknown) {
    const errors = (err as { errors?: Array<{ text: string; location?: { line: number; file: string } }> }).errors
    if (errors?.length) {
      const e = errors[0]
      const src = e.location?.file === ENTRY
        ? appCode
        : (componentFiles.find(f => f.path === e.location?.file)?.code ?? appCode)
      throw enrichBuildError(e.text, src, e.location?.line ?? 1)
    }
    throw err
  }
}

// ── useKV: localStorage-backed state hook (same API as spark's useKV) ─────────
function useKV<T>(key: string, defaultValue: T): [T, (v: T | ((prev: T) => T)) => void, () => void] {
  const storageKey = `spark_preview_kv_${key}`
  const [value, setValue] = React.useState<T>(() => {
    try {
      const s = localStorage.getItem(storageKey)
      return s !== null ? (JSON.parse(s) as T) : defaultValue
    } catch { return defaultValue }
  })
  const set = React.useCallback((v: T | ((prev: T) => T)) =>
    setValue(cur => {
      const next = typeof v === 'function' ? (v as (prev: T) => T)(cur) : v
      try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch {}
      return next
    }),
    [storageKey])
  const del = React.useCallback(() => {
    try { localStorage.removeItem(storageKey) } catch {}
    setValue(defaultValue) // eslint-disable-line react-hooks/exhaustive-deps
  }, [storageKey])
  return [value, set, del]
}

// ── SPARK_MODULES: the import registry served to the LLM's bundled code ────────
// Maps every import path the LLM might write to the real pre-loaded object.
// esbuild's spark-ext plugin resolves imports to `window.__sparkModules__['path']`.
declare global { interface Window { __sparkModules__?: Record<string, unknown> } }
const SPARK_MODULES: Record<string, unknown> = {
  // Core
  'react':                        React,
  // D3
  'd3':                           d3,
  'react/jsx-runtime':            { jsx: React.createElement, jsxs: React.createElement, Fragment: React.Fragment },
  'react/jsx-dev-runtime':        { jsxDEV: React.createElement, Fragment: React.Fragment },
  'react-dom':                    { createRoot: () => ({ render: () => {} }) },
  'react-dom/client':             { createRoot: () => ({ render: () => {} }) },
  'sonner':                       { toast, Toaster: UISonner.Toaster },
  '@phosphor-icons/react':        AllIcons,
  // Utilities
  '@/lib/utils':                  { cn, clsx: cn },
  // @github/spark/hooks — the canonical import the LLM is instructed to use
  // `default: useKV` handles `import useKV from '@github/spark/hooks'` (wrong but common LLM output)
  // named `useKV` handles the correct `import { useKV } from '@github/spark/hooks'`
  '@github/spark/hooks':          { useKV, default: useKV },
  '@github/spark':                { useKV, default: useKV },
  '@/hooks/useKV':                { useKV, default: useKV },
  '@/hooks/use-kv':               { useKV, default: useKV },
  '@/lib/useKV':                  { useKV, default: useKV },
  '@/lib/use-kv':                 { useKV, default: useKV },
  // shadcn/ui
  '@/components/ui/accordion':    UIAccordion,
  '@/components/ui/alert':        UIAlert,
  '@/components/ui/alert-dialog': UIAlertDialog,
  '@/components/ui/avatar':       UIAvatar,
  '@/components/ui/badge':        UIBadge,
  '@/components/ui/button':       UIButton,
  '@/components/ui/card':         UICard,
  '@/components/ui/checkbox':     UICheckbox,
  '@/components/ui/collapsible':  UICollapsible,
  '@/components/ui/context-menu': UIContextMenu,
  '@/components/ui/dialog':       UIDialog,
  '@/components/ui/drawer':       UIDrawer,
  '@/components/ui/dropdown-menu':UIDropdownMenu,
  '@/components/ui/hover-card':   UIHoverCard,
  '@/components/ui/input':        UIInput,
  '@/components/ui/label':        UILabel,
  '@/components/ui/popover':      UIPopover,
  '@/components/ui/progress':     UIProgress,
  '@/components/ui/radio-group':  UIRadioGroup,
  '@/components/ui/scroll-area':  UIScrollArea,
  '@/components/ui/select':       UISelect,
  '@/components/ui/separator':    UISeparator,
  '@/components/ui/sheet':        UISheet,
  '@/components/ui/skeleton':     UISkeleton,
  '@/components/ui/slider':       UISlider,
  '@/components/ui/sonner':       UISonner,
  '@/components/ui/switch':       UISwitch,
  '@/components/ui/table':        UITable,
  '@/components/ui/tabs':         UITabs,
  '@/components/ui/textarea':     UITextarea,
  '@/components/ui/toggle':       UIToggle,
  '@/components/ui/toggle-group': UIToggleGroup,
  '@/components/ui/tooltip':      UITooltip,
  // Barrel import fallback: `import { Card, Button } from '@/components/ui'`
  // The per-component imports above are preferred, but this catches barrel-style imports
  // that the LLM may generate. It's a shallow merge of all UI namespaces.
  '@/components/ui': {
    ...UIAccordion, ...UIAlert, ...UIAlertDialog, ...UIAvatar,
    ...UIBadge, ...UIButton, ...UICard, ...UICheckbox, ...UICollapsible,
    ...UIContextMenu, ...UIDialog, ...UIDrawer, ...UIDropdownMenu, ...UIHoverCard,
    ...UIInput, ...UILabel, ...UIPopover, ...UIProgress, ...UIRadioGroup,
    ...UIScrollArea, ...UISelect, ...UISeparator, ...UISheet, ...UISkeleton,
    ...UISlider, ...UISonner, ...UISwitch, ...UITable, ...UITabs,
    ...UITextarea, ...UIToggle, ...UIToggleGroup, ...UITooltip,
  },
}
// Expose on window so the esbuild plugin's `window.__sparkModules__[path]` lookups work.
window.__sparkModules__ = SPARK_MODULES

// ── Execute the IIFE bundle output; returns the default-exported component ─────
function executeIIFE(iife: string): ComponentType | null {
  // esbuild IIFE: `var __sparkApp__ = (() => { ... })();`
  // `var` in a `new Function()` body is scoped to that function, so the return works.
  // eslint-disable-next-line no-new-func
  const factory = new Function(`${iife}\nreturn typeof __sparkApp__ !== 'undefined' ? __sparkApp__ : null;`)
  const mod = factory() as Record<string, unknown> | null
  return (mod?.default as ComponentType) ?? null
}

// ── Catches runtime errors thrown by the rendered component ───────────────────
interface EBState { error: string | null }
class PreviewErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  state: EBState = { error: null }
  static getDerivedStateFromError(e: Error): EBState { return { error: e.message } }
  componentDidCatch(e: Error) { console.error('Preview runtime error:', e) }
  render() {
    if (this.state.error) {
      return (
        <div className="p-4 m-4 bg-destructive/10 border border-destructive/20 rounded-lg font-mono text-sm text-destructive whitespace-pre-wrap">
          <strong className="block mb-2">Runtime Error</strong>
          {this.state.error}
        </div>
      )
    }
    return this.props.children as React.ReactElement
  }
}

export function LivePreview({ files }: LivePreviewProps) {
  const [previewStatus, setPreviewStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [UserComponent, setUserComponent] = useState<ComponentType | null>(null)
  const [componentKey, setComponentKey] = useState(0)
  const [preprocessEnabled, setPreprocessEnabled] = useState(true)
  const styleElRef = useRef<HTMLStyleElement | null>(null)

  const generatePreview = useCallback(async () => {
    setPreviewStatus('loading')
    setErrorMessage('')
    setUserComponent(null)

    try {
      const appFile = files.find(f => f.path.includes('App.tsx') || f.path.endsWith('App.tsx'))
      // Only compile custom user components — never the pre-installed shadcn/ui components
      // (those are stubbed inside the preview HTML)
      const componentFiles = files.filter(f =>
        f.path.endsWith('.tsx') &&
        !f.path.includes('App.tsx') &&
        f.path.startsWith('src/components/') &&
        !f.path.startsWith('src/components/ui/')
      )
      const cssFiles = files.filter(f => f.path.endsWith('.css'))

      if (!appFile) {
        setPreviewStatus('error')
        setErrorMessage('No App.tsx file found in generated code')
        return
      }

      // Inject custom CSS scoped to the preview container only.
      // @scope prevents any rule — including `*`, `body`, `:root` resets — from
      // leaking into the rest of the app because those elements are never
      // descendants of `.spark-preview-scope`.
      const css = cssFiles.map(f => f.content).join('\n')
      if (css) {
        if (!styleElRef.current) {
          styleElRef.current = document.createElement('style')
          styleElRef.current.setAttribute('data-spark-preview', 'true')
          document.head.appendChild(styleElRef.current)
        }
        styleElRef.current.textContent = `@scope (.spark-preview-scope) {\n${css}\n}`
      }

      // Fix LLM-generated malformed object type definitions that are missing the opening brace.
      // Pattern: `type Foo =  field: Type;` (two+ spaces before first prop, no `{`)
      // Only matches when the content looks like an object property (identifier + colon),
      // NOT union types, primitives, or other non-object type aliases.
      // ⚠️ FRAGILE: regex on `type X = ` — set FIXERS.malformedTypes = false to disable.
      const fixMalformedTypes = (code: string): string => {
        if (!FIXERS.malformedTypes) return code
        // Step 1: insert the missing opening `{` — only when the first "property"
        // starts with an identifier immediately followed by `?:` or `:` (object member),
        // and NOT when it starts with `"`, `'`, a digit, or `(` (union/primitive/tuple).
        let result = code.replace(
          /^(type\s+\w+(?:<[^>]*>)?\s*=)\s{2,}(?!\{)([a-zA-Z_$\[]\w*\??:\s*.+)$/gm,
          (_match, header, firstProp) => `${header} {\n  ${firstProp}`
        )
        // Step 2: collapse duplicate close-braces left by the LLM (`}\n};` → `};`)
        result = result.replace(/^([ \t]*)}\s*\n\1};\s*$/gm, '$1};')
        return result
      }

      // Fix LLM-generated lines where a comment and a code statement were merged
      // onto the same line, e.g.:
      //   `// Utilitiesfunction getPriorityBadge(...)` →
      //   `// Utilities\nfunction getPriorityBadge(...)`
      // When this happens the opening `{` is swallowed by the comment, creating an
      // unmatched `}` later that breaks esbuild's brace counting.
      // ✅ SAFE: pattern is non-ambiguous.
      const fixMergedComments = (code: string): string => {
        if (!FIXERS.mergedComments) return code
        return code.replace(
          /^(\/\/[^\n]*?)((?:export\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|return|if|for|while|switch)\s+\w)/gm,
          '$1\n$2'
        )
      }

      // Fix LLM-generated `//` comments split mid-sentence by a spurious `\n`.
      // When a LLM encodes a long comment inside a JSON string it sometimes inserts
      // a literal newline mid-line, e.g.:
      //   `// Minimum WCAG contrast \nfor web is:` (JSON-decoded)
      // After JSON.parse the `\n` becomes a real line break, leaving `for web is:`
      // as a bare statement — which is a syntax error (`for` without `(`).
      // Fix: if a `//` comment line is immediately followed by a line that does NOT
      // start with a recognised TypeScript statement opener, rejoin the two lines.
      // ✅ SAFE: the pattern (comment line + bare fragment) is non-ambiguous.
      const fixBrokenLineComments = (code: string): string => {
        if (!FIXERS.brokenLineComments) return code
        // Whitelist: a line is a valid TS opener if it starts with one of these.
        // Anything else following a `//` line is treated as a broken continuation.
        const VALID_OPENER =
          /^(\/\/|\/\*|\*|import |export |const |let |var |function |class |type |interface |async |return |if \(|else|switch |case |for \(|while \(|try|catch|finally|throw |new |await |yield |@|\{|\}|\(|\)|\[|<|\.|\d|'|"|`|!|=|\+|-|\?|:|\s*$)/
        const lines = code.split('\n')
        const out: string[] = []
        for (const line of lines) {
          const prev = out[out.length - 1]
          const prevTrimmed = prev?.trimStart() ?? ''
          const currTrimmed = line.trimStart()
          if (
            prev !== undefined &&
            prevTrimmed.startsWith('//') &&
            currTrimmed !== '' &&
            !VALID_OPENER.test(currTrimmed)
          ) {
            // Continuation fragment — rejoin with a space
            out[out.length - 1] = prev.trimEnd() + ' ' + currTrimmed
          } else {
            out.push(line)
          }
        }
        return out.join('\n')
      }

      // Fix JSX opening tags where the LLM forgot the space between the component
      // name and the first attribute, e.g.:
      //   <BadgeclassName={...}  →  <Badge className={...}
      //   <ButtononClick={...}   →  <Button onClick={...}
      // ⚠️ FRAGILE: relies on a hardcoded prop list — set FIXERS.mergedJSXProps = false to disable.
      const fixMergedJSXProps = (code: string): string => {
        if (!FIXERS.mergedJSXProps) return code
        // Pass 1 – prop starts with a lowercase letter (known common props).
        // Uses a lazy quantifier so it splits at the *last* plausible boundary.
        const knownProps = [
          'className','style','onClick','onChange','onSubmit','onBlur','onFocus',
          'onKeyDown','onKeyUp','onMouseEnter','onMouseLeave','onInput','onScroll',
          'htmlFor','defaultValue','placeholder','autoFocus','autoComplete',
          'readOnly','tabIndex','disabled','checked','value','type','href',
          'src','alt','name','ref','role',
        ].sort((a, b) => b.length - a.length) // longest first avoids partial matches
        let result = code.replace(
          new RegExp(`(<[A-Z][a-zA-Z0-9]*?)(${knownProps.join('|')})(?=[={])`, 'g'),
          '$1 $2'
        )
        // Pass 2 – prop starts with an uppercase letter (e.g. <BadgeName={).
        result = result.replace(/<([A-Z][a-z]+)([A-Z][a-zA-Z]*)(?=[={])/g, '<$1 $2')
        return result
      }

      // Fix LLM-generated array destructuring where `const [` was written as `const`
      // (both the space and `[` dropped), e.g.:
      //   `consttodos, setTodos] =`  →  `const [todos, setTodos] =`
      // ✅ SAFE: pattern is non-ambiguous.
      const fixMergedDestructuring = (code: string): string => {
        if (!FIXERS.mergedDestructuring) return code
        return code.replace(
          /\bconst([a-z_$]\w*)(,\s*\w+\]\s*=)/g,
          'const [$1$2'
        )
      }

      // Fix LLM-generated generic function calls where `>(` + the opening `"` were
      // dropped between the generic type and the first string argument, e.g.:
      //   `useKV<Todo[]todos"`  →  `useKV<Todo[]>("todos"`
      // ⚠️ FRAGILE: regex may misfire on unusual generics — set FIXERS.mergedGenericCall = false to disable.
      const fixMergedGenericCall = (code: string): string => {
        if (!FIXERS.mergedGenericCall) return code
        return code.replace(
          /(\w)<([A-Z]\w*(?:\[\])?)([a-z_$]\w*)(")/g,
          '$1<$2>("$3$4'
        )
      }

      // Fix LLM-generated lines where a string argument was not closed and a
      // comment was merged into it, e.g.:
      //   `useState<string>("All  // Dialog state`
      //   → `useState<string>("All");  // Dialog state`
      // ⚠️ FRAGILE: heuristic on double-space before `//` — set FIXERS.stringMergedWithComment = false to disable.
      const fixStringMergedWithComment = (code: string): string => {
        if (!FIXERS.stringMergedWithComment) return code
        return code.replace(
          /\("([^"\n]*?)\s{2,}(\/\/[^\n]*)$/gm,
          '("$1");  $2'
        )
      }

      // Remove stray `);` lines that appear immediately after an arrow-function
      // opening brace, e.g.:
      //   `todos.filter((todo) => {`
      //   `);`                        ← LLM emitted the outer close too early
      //   `  const matchesCategory…`  ← actual body follows
      // ✅ SAFE: `);` right after `=> {` is never valid — the body hasn't been written yet.
      const fixPrematureCallbackClose = (code: string): string => {
        if (!FIXERS.prematureCallbackClose) return code
        return code.replace(/(=>[ \t]*\{)\n([ \t]*\);\n)/g, '$1\n')
      }

      // Fix LLM-generated generic type arguments where the closing `>` was
      // emitted as ` />` (JSX self-close style), e.g.:
      //   `React.ChangeEvent<HTMLInputElement />` → `React.ChangeEvent<HTMLInputElement>`
      //   `Array<string />` → `Array<string>`
      //   `Promise<void />` → `Promise<void>`
      // The pattern is `<Word />` or `<Word[]  />` where `Word` starts with an
      // uppercase letter (TypeScript type) or is a known lowercase builtin type.
      // ✅ SAFE: `<Foo />` inside a generic context (preceded by another `<` opener
      //   with no intervening `>`) is never valid JSX — it would be a nested tag.
      const fixSpuriousGenericSelfClose = (code: string): string => {
        if (!FIXERS.spuriousGenericSelfClose) return code
        // Match `<TypeArg />` where TypeArg is a TS type (uppercase start, or
        // lowercase builtin, optionally followed by `[]`, `| ...`, `& ...` etc.)
        // We look for `/>` that closes a type-argument position, identified by the
        // preceding `<` belonging to a generic context (an identifier before `<`).
        return code.replace(
          /(\w)<([^<>]*?)\s+\/>/g,
          (match, prefix, inner) => {
            // Only fix if it looks like a type argument:
            // The inner content should be a plausible TS type (starts with uppercase,
            // or is a known lowercase type keyword, or contains | & []).
            const looksLikeType = /^[A-Z]|^(string|number|boolean|void|null|undefined|never|any|unknown|object)\b/.test(inner.trim())
            return looksLikeType ? `${prefix}<${inner}>` : match
          }
        )
      }

      // Fix LLM-generated import statements where the space and/or opening quote
      // between `from` and the module path were dropped.
      // ✅ SAFE: all four cases are non-ambiguous.
      const fixMergedImports = (code: string): string => {
        if (!FIXERS.mergedImports) return code
        // Case 1: `from"` or `from'` — only the space is missing.
        let result = code.replace(/\bfrom(["'])/g, 'from $1')
        // Case 2: `frommodule"` — both the space and the opening quote are missing.
        result = result.replace(
          /\bfrom([a-zA-Z@][a-zA-Z0-9/_\-.@]*)(["'])/g,
          (_, mod, q) => `from ${q}${mod}${q}`,
        )
        // Case 3: `import Foo }` — missing opening `{` in named import.
        result = result.replace(
          /^(import\s+)([A-Za-z_$][\w$,\s]*})/gm,
          (_, prefix, body) => {
            const trimmed = body.trim()
            return trimmed.includes('}') && !trimmed.includes('{')
              ? `${prefix}{ ${trimmed}`
              : `${prefix}${body}`
          },
        )
        // Case 4: `import { } from '...'` — empty named import, remove the line entirely.
        result = result.replace(/^import\s*\{\s*\}\s*from\s*['"][^'"]*['"]\s*;?\n?/gm, '')
        return result
      }

      // Rewrites barrel-style UI imports to per-component imports so esbuild can
      // resolve them via the SPARK_MODULES registry.
      // e.g. `import { Card, CardHeader, Button } from '@/components/ui'`
      //   → `import { Card, CardHeader } from '@/components/ui/card'`
      //      `import { Button } from '@/components/ui/button'`
      // The mapping is derived dynamically from SPARK_MODULES keys that start with
      // `@/components/ui/`, so it stays in sync automatically.
      // ✅ SAFE: only targets `from '@/components/ui'` (exact, no trailing slash).
      const fixBarrelUIImport = (code: string): string => {
        // Build a map: exported symbol → sub-path (e.g. "Button" → "@/components/ui/button")
        const symbolToPath = new Map<string, string>()
        for (const [path, mod] of Object.entries(SPARK_MODULES)) {
          if (path.startsWith('@/components/ui/') && typeof mod === 'object' && mod !== null) {
            for (const key of Object.keys(mod as Record<string, unknown>)) {
              if (!symbolToPath.has(key)) symbolToPath.set(key, path)
            }
          }
        }

        return code.replace(
          /^import\s*\{([^}]+)\}\s*from\s*['"]@\/components\/ui['"]\s*;?/gm,
          (_match, namedStr: string) => {
            // Parse the named imports (handles `Foo as Bar` aliases)
            const named = namedStr.split(',').map(s => s.trim()).filter(Boolean)

            // Group by resolved sub-path
            const byPath = new Map<string, string[]>()
            const unresolved: string[] = []
            for (const spec of named) {
              const baseName = spec.split(/\s+as\s+/)[0].trim()
              const resolved = symbolToPath.get(baseName)
              if (resolved) {
                const arr = byPath.get(resolved) ?? []
                arr.push(spec)
                byPath.set(resolved, arr)
              } else {
                unresolved.push(spec)
              }
            }

            const lines: string[] = []
            for (const [path, specs] of byPath.entries()) {
              lines.push(`import { ${specs.join(', ')} } from '${path}'`)
            }
            // Keep unresolved symbols as a barrel import (will surface the original error
            // instead of silently dropping them, which is easier to debug)
            if (unresolved.length > 0) {
              lines.push(`import { ${unresolved.join(', ')} } from '@/components/ui'`)
            }
            return lines.join('\n')
          }
        )
      }

      // ── Preprocessor feature flags ─────────────────────────────────────────
      // SAFE fixers: always active (non-ambiguous patterns, no false-positive risk)
      // FRAGILE fixers: can be individually disabled below if they cause regressions
      //   Set to `false` to disable a specific fixer while keeping all others active.
      const FIXERS = {
        // ✅ SAFE — always on
        mergedImports:              true,  // `from"react"` → `from "react"`, missing `{`, empty imports
        mergedComments:             true,  // `// Foofunction bar()` → split comment from declaration
        brokenLineComments:         true,  // `// comment\nfragment` → rejoin spurious mid-comment newline
        mergedDestructuring:        true,  // `consttodos, setTodos] =` → `const [todos, setTodos] =`
        prematureCallbackClose:     true,  // removes stray `);` immediately after `=> {`
        spuriousGenericSelfClose:   true,  // `React.ChangeEvent<HTMLInputElement />` → `<HTMLInputElement>`
        // ⚠️ FRAGILE — disable if they cause regressions
        malformedTypes:          true,  // `type Foo =  field: Type` → adds missing `{`
        mergedJSXProps:          true,  // `<ButtonclassName=` → `<Button className=`
        mergedGenericCall:       true,  // `useKV<Todo[]todos"` → `useKV<Todo[]>("todos"`
        stringMergedWithComment: true,  // `useState("All  // state` → closes the string
      }

      // Syntax-only fixers applied in order (safe first, fragile last).
      // ❌ REMOVED: fixMissingComparisonOperator — too risky, broke `value as 'Type'` patterns
      // ❌ REMOVED: fixUnclosedBracketsBeforeStatement — heuristic too aggressive, caused false positives
      const applyFixes = (code: string) => [
        fixBarrelUIImport,             // ✅ safe — rewrites barrel `@/components/ui` imports
        fixMergedImports,              // ✅ safe
        fixMergedComments,             // ✅ safe
        fixBrokenLineComments,         // ✅ safe
        fixSpuriousGenericSelfClose,   // ✅ safe
        fixMalformedTypes,             // ⚠️ fragile
        fixStringMergedWithComment,    // ⚠️ fragile
        fixPrematureCallbackClose,     // ✅ safe
        fixMergedDestructuring,        // ✅ safe
        fixMergedGenericCall,          // ⚠️ fragile
        fixMergedJSXProps,             // ⚠️ fragile
      ].reduce((c, fix) => fix(c), code)

      // If auto-fix is disabled, pass code through unchanged.
      const preprocess = (code: string) => preprocessEnabled ? applyFixes(code) : code

      const bundle = await compileBundle(
        preprocess(appFile.content),
        componentFiles.map(f => ({ path: f.path, code: preprocess(f.content) })),
      )
      const Component = executeIIFE(bundle)
      if (!Component) {
        setPreviewStatus('error')
        setErrorMessage('No default export found in App.tsx')
        return
      }
      setUserComponent(() => Component)
      setComponentKey(k => k + 1)
      setPreviewStatus('ready')

    } catch (error) {
      setPreviewStatus('error')
      setErrorMessage(error instanceof Error ? error.message : 'Compilation failed')
      console.error('Preview generation error:', error)
    }
  }, [files, preprocessEnabled])

  // Clean up injected CSS on unmount
  useEffect(() => () => { styleElRef.current?.remove(); styleElRef.current = null }, [])

  useEffect(() => { generatePreview() }, [generatePreview])

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between p-4 border-b border-border bg-card/50">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium tracking-wide uppercase text-muted-foreground">
            Live Preview
          </span>
          {previewStatus === 'loading' && (
            <Badge variant="secondary" className="gap-1.5">
              <div className="w-2 h-2 bg-accent rounded-full animate-pulse" />
              Loading
            </Badge>
          )}
          {previewStatus === 'ready' && (
            <Badge variant="secondary" className="gap-1.5">
              <CheckCircle size={14} weight="fill" className="text-green-500" />
              Ready
            </Badge>
          )}
          {previewStatus === 'error' && (
            <Badge variant="destructive" className="gap-1.5">
              <Warning size={14} weight="fill" />
              Error
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <Switch
              id="preprocess-toggle"
              checked={preprocessEnabled}
              onCheckedChange={setPreprocessEnabled}
            />
            <Label htmlFor="preprocess-toggle" className="text-xs text-muted-foreground cursor-pointer">
              Auto-fix
            </Label>
          </div>
          <Button size="sm" variant="ghost" onClick={generatePreview} className="gap-2">
            <ArrowClockwise size={16} weight="bold" />
            Refresh
          </Button>
        </div>
      </div>

      {previewStatus === 'error' && errorMessage && (
        <div className="p-4 m-4 bg-destructive/10 border border-destructure/20 rounded-lg">
          <div className="flex items-start gap-3">
            <Warning size={20} weight="fill" className="text-destructive mt-0.5" />
            <div className="flex-1">
              <h4 className="font-semibold text-sm text-destructive mb-1">Preview Error</h4>
              <p className="text-sm text-muted-foreground font-mono whitespace-pre-wrap">{errorMessage}</p>
            </div>
          </div>
        </div>
      )}

      <div className="spark-preview-scope flex-1 relative bg-background overflow-auto p-4">
        {UserComponent && (
          <PreviewErrorBoundary key={componentKey}>
            <UserComponent />
          </PreviewErrorBoundary>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// HTML template
// ---------------------------------------------------------------------------

function buildPreviewHTML(
  styleContent: string,
  compiledComponents: string[],
  compiledApp: string,
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Preview</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
      -webkit-font-smoothing: antialiased;
      overflow: auto;
    }
    #root { width: 100%; min-height: 100vh; }
    ${styleContent}
  </style>
</head>
<body>
  <div id="root"></div>
  <script type="module">
    import * as React from 'https://esm.sh/react@18.3.1';
    import { createRoot } from 'https://esm.sh/react-dom@18.3.1/client';
    import * as d3 from 'https://esm.sh/d3@7';
    const { useState, useEffect, useRef, useCallback, useMemo, useContext, createContext, forwardRef, Fragment } = React;

    // ── UI component stubs ────────────────────────────────────────────────
    const Button = ({ children, className, variant, size, asChild, type = 'button', ...props }) =>
      React.createElement('button', { type, className: className || '', ...props }, children);

    const Card = ({ children, className, ...props }) =>
      React.createElement('div', { className: \`border border-gray-200 rounded-xl bg-white shadow-sm \${className||''}\`, ...props }, children);
    const CardHeader = ({ children, className, ...props }) =>
      React.createElement('div', { className: \`p-6 pb-2 \${className||''}\`, ...props }, children);
    const CardTitle = ({ children, className, ...props }) =>
      React.createElement('h3', { className: \`text-lg font-semibold \${className||''}\`, ...props }, children);
    const CardDescription = ({ children, className, ...props }) =>
      React.createElement('p', { className: \`text-sm text-gray-500 \${className||''}\`, ...props }, children);
    const CardContent = ({ children, className, ...props }) =>
      React.createElement('div', { className: \`p-6 pt-0 \${className||''}\`, ...props }, children);
    const CardFooter = ({ children, className, ...props }) =>
      React.createElement('div', { className: \`p-6 pt-0 flex items-center \${className||''}\`, ...props }, children);

    const Input = ({ className, ...props }) =>
      React.createElement('input', { className: \`px-3 py-2 border border-gray-200 rounded-md w-full focus:outline-none focus:ring-2 focus:ring-indigo-500 \${className||''}\`, ...props });

    const Textarea = ({ className, ...props }) =>
      React.createElement('textarea', { className: \`px-3 py-2 border border-gray-200 rounded-md w-full min-h-[100px] focus:outline-none focus:ring-2 focus:ring-indigo-500 \${className||''}\`, ...props });

    const Badge = ({ children, className, variant, ...props }) =>
      React.createElement('span', { className: \`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 \${className||''}\`, ...props }, children);

    const Separator = ({ className, ...props }) =>
      React.createElement('div', { className: \`border-t border-gray-200 my-4 \${className||''}\`, ...props });

    const Label = ({ children, className, ...props }) =>
      React.createElement('label', { className: \`text-sm font-medium \${className||''}\`, ...props }, children);

    // ── useKV stub ────────────────────────────────────────────────────────
    const useKV = (key, defaultValue) => {
      const storageKey = \`preview_kv_\${key}\`;
      const [value, setValue] = useState(() => {
        try { const s = localStorage.getItem(storageKey); return s ? JSON.parse(s) : defaultValue; } catch { return defaultValue; }
      });
      const set = useCallback(v => {
        setValue(cur => {
          const next = typeof v === 'function' ? v(cur) : v;
          try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
          return next;
        });
      }, [storageKey]);
      const del = useCallback(() => {
        try { localStorage.removeItem(storageKey); } catch {}
        setValue(defaultValue);
      }, [storageKey, defaultValue]);
      return [value, set, del];
    };

    // ── Dialog ────────────────────────────────────────────────────────────
    const Dialog = ({ children, open, onOpenChange }) => {
      const [isOpen, setIsOpen] = useState(open ?? false);
      useEffect(() => { if (open !== undefined) setIsOpen(open); }, [open]);
      const toggle = v => { setIsOpen(v); onOpenChange?.(v); };
      return React.createElement(Fragment, null,
        React.Children.map(children, c => c ? React.cloneElement(c, { isOpen, setIsOpen: toggle }) : null)
      );
    };
    const DialogTrigger = ({ children, isOpen, setIsOpen, asChild }) => {
      const handle = () => setIsOpen?.(true);
      if (asChild && React.isValidElement(children)) return React.cloneElement(children, { onClick: handle });
      return React.createElement('button', { onClick: handle, type: 'button' }, children);
    };
    const DialogContent = ({ children, isOpen, setIsOpen, className }) => {
      if (!isOpen) return null;
      return React.createElement('div', { className: 'fixed inset-0 z-50 flex items-center justify-center', onClick: () => setIsOpen?.(false) },
        React.createElement('div', { className: 'fixed inset-0 bg-black/50' }),
        React.createElement('div', { className: \`relative bg-white rounded-lg shadow-lg p-6 max-w-lg w-full mx-4 z-10 \${className||''}\`, onClick: e => e.stopPropagation() },
          React.createElement('button', { onClick: () => setIsOpen?.(false), className: 'absolute top-4 right-4 text-gray-400 hover:text-gray-600' }, '✕'),
          children
        )
      );
    };
    const DialogHeader = ({ children, className, ...p }) => React.createElement('div', { className: \`mb-4 \${className||''}\`, ...p }, children);
    const DialogTitle = ({ children, className, ...p }) => React.createElement('h2', { className: \`text-lg font-semibold \${className||''}\`, ...p }, children);
    const DialogDescription = ({ children, className, ...p }) => React.createElement('p', { className: \`text-sm text-gray-600 \${className||''}\`, ...p }, children);

    // ── Tabs ──────────────────────────────────────────────────────────────
    const Tabs = ({ children, defaultValue, value, onValueChange }) => {
      const [active, setActive] = useState(value ?? defaultValue ?? '');
      useEffect(() => { if (value !== undefined) setActive(value); }, [value]);
      const change = v => { setActive(v); onValueChange?.(v); };
      return React.createElement('div', null,
        React.Children.map(children, c => c ? React.cloneElement(c, { activeTab: active, setActiveTab: change }) : null)
      );
    };
    const TabsList = ({ children, activeTab, setActiveTab, className }) =>
      React.createElement('div', { className: \`flex gap-2 border-b border-gray-200 mb-4 \${className||''}\`, role: 'tablist' },
        React.Children.map(children, c => c ? React.cloneElement(c, { activeTab, setActiveTab }) : null)
      );
    const TabsTrigger = ({ children, value, activeTab, setActiveTab }) =>
      React.createElement('button', {
        className: \`px-4 py-2 font-medium transition-colors cursor-pointer \${activeTab === value ? 'border-b-2 border-indigo-600 text-indigo-600' : 'text-gray-600 hover:text-gray-900'}\`,
        onClick: () => setActiveTab?.(value), role: 'tab', type: 'button',
      }, children);
    const TabsContent = ({ children, value, activeTab }) =>
      activeTab === value ? React.createElement('div', { role: 'tabpanel' }, children) : null;

    // ── Select ────────────────────────────────────────────────────────────
    const Select = ({ children, value, onValueChange, defaultValue }) => {
      const [sel, setSel] = useState(value ?? defaultValue ?? '');
      const [open, setOpen] = useState(false);
      useEffect(() => { if (value !== undefined) setSel(value); }, [value]);
      const change = v => { setSel(v); setOpen(false); onValueChange?.(v); };
      return React.createElement('div', { className: 'relative' },
        React.Children.map(children, c => c ? React.cloneElement(c, { selectedValue: sel, setSelectedValue: change, isOpen: open, setIsOpen: setOpen }) : null)
      );
    };
    const SelectTrigger = ({ children, selectedValue, isOpen, setIsOpen, className }) =>
      React.createElement('button', { className: \`px-3 py-2 border border-gray-200 rounded-md w-full bg-white flex items-center justify-between focus:outline-none \${className||''}\`, onClick: () => setIsOpen?.(!isOpen), type: 'button' },
        React.Children.map(children, c => c ? React.cloneElement(c, { selectedValue }) : null),
        React.createElement('span', { className: 'ml-2' }, isOpen ? '▲' : '▼')
      );
    const SelectValue = ({ placeholder, selectedValue }) =>
      React.createElement('span', null, selectedValue || placeholder || 'Select…');
    const SelectContent = ({ children, isOpen, setSelectedValue, className }) =>
      isOpen ? React.createElement('div', { className: \`absolute mt-1 max-h-60 w-full overflow-auto rounded-md bg-white py-1 shadow-lg border border-gray-200 z-50 \${className||''}\` },
        React.Children.map(children, c => c ? React.cloneElement(c, { setSelectedValue }) : null)
      ) : null;
    const SelectItem = ({ children, value, setSelectedValue }) =>
      React.createElement('div', { className: 'px-3 py-2 cursor-pointer hover:bg-indigo-50 text-sm', onClick: () => setSelectedValue?.(value) }, children);

    // ── Sheet ─────────────────────────────────────────────────────────────
    const Sheet = ({ children, open, onOpenChange }) => {
      const [isOpen, setIsOpen] = useState(open ?? false);
      useEffect(() => { if (open !== undefined) setIsOpen(open); }, [open]);
      const toggle = v => { setIsOpen(v); onOpenChange?.(v); };
      return React.createElement(Fragment, null,
        React.Children.map(children, c => c ? React.cloneElement(c, { isOpen, setIsOpen: toggle }) : null)
      );
    };
    const SheetTrigger = ({ children, isOpen, setIsOpen, asChild }) => {
      const handle = () => setIsOpen?.(true);
      if (asChild && React.isValidElement(children)) return React.cloneElement(children, { onClick: handle });
      return React.createElement('button', { onClick: handle, type: 'button' }, children);
    };
    const SheetContent = ({ children, isOpen, setIsOpen, className, side = 'right' }) => {
      if (!isOpen) return null;
      const sides = { right: 'right-0 top-0 h-full w-full sm:max-w-md', left: 'left-0 top-0 h-full w-full sm:max-w-md', top: 'top-0 left-0 w-full max-h-[50vh]', bottom: 'bottom-0 left-0 w-full max-h-[50vh]' };
      return React.createElement('div', { className: 'fixed inset-0 z-50', onClick: () => setIsOpen?.(false) },
        React.createElement('div', { className: 'fixed inset-0 bg-black/50' }),
        React.createElement('div', { className: \`fixed \${sides[side]} bg-white shadow-lg p-6 z-10 overflow-y-auto \${className||''}\`, onClick: e => e.stopPropagation() },
          React.createElement('button', { onClick: () => setIsOpen?.(false), className: 'absolute top-4 right-4 text-gray-400 hover:text-gray-600' }, '✕'),
          children
        )
      );
    };
    const SheetHeader = ({ children, className, ...p }) => React.createElement('div', { className: \`mb-4 \${className||''}\`, ...p }, children);
    const SheetTitle = ({ children, className, ...p }) => React.createElement('h2', { className: \`text-lg font-semibold \${className||''}\`, ...p }, children);
    const SheetDescription = ({ children, className, ...p }) => React.createElement('p', { className: \`text-sm text-gray-600 \${className||''}\`, ...p }, children);

    // ── Popover ───────────────────────────────────────────────────────────
    const Popover = ({ children, open, onOpenChange }) => {
      const [isOpen, setIsOpen] = useState(open ?? false);
      useEffect(() => { if (open !== undefined) setIsOpen(open); }, [open]);
      const toggle = v => { setIsOpen(v); onOpenChange?.(v); };
      return React.createElement('div', { className: 'relative inline-block' },
        React.Children.map(children, c => c ? React.cloneElement(c, { isOpen, setIsOpen: toggle }) : null)
      );
    };
    const PopoverTrigger = ({ children, isOpen, setIsOpen, asChild }) => {
      const handle = () => setIsOpen?.(!isOpen);
      if (asChild && React.isValidElement(children)) return React.cloneElement(children, { onClick: handle });
      return React.createElement('button', { onClick: handle, type: 'button' }, children);
    };
    const PopoverContent = ({ children, isOpen, className }) =>
      isOpen ? React.createElement('div', { className: \`absolute top-full mt-2 z-50 left-1/2 -translate-x-1/2 bg-white rounded-lg shadow-lg border border-gray-200 p-4 min-w-[200px] \${className||''}\` }, children) : null;

    // ── DropdownMenu ──────────────────────────────────────────────────────
    const DropdownMenu = ({ children, open, onOpenChange }) => {
      const [isOpen, setIsOpen] = useState(open ?? false);
      useEffect(() => { if (open !== undefined) setIsOpen(open); }, [open]);
      const toggle = v => { setIsOpen(v); onOpenChange?.(v); };
      return React.createElement('div', { className: 'relative inline-block' },
        React.Children.map(children, c => c ? React.cloneElement(c, { isOpen, setIsOpen: toggle }) : null)
      );
    };
    const DropdownMenuTrigger = ({ children, isOpen, setIsOpen, asChild }) => {
      const handle = () => setIsOpen?.(!isOpen);
      if (asChild && React.isValidElement(children)) return React.cloneElement(children, { onClick: handle });
      return React.createElement('button', { onClick: handle, type: 'button' }, children);
    };
    const DropdownMenuContent = ({ children, isOpen, setIsOpen, className, align = 'start' }) => {
      const aligns = { start: 'left-0', center: 'left-1/2 -translate-x-1/2', end: 'right-0' };
      if (!isOpen) return null;
      return React.createElement('div', { className: \`absolute top-full mt-2 z-50 \${aligns[align]} bg-white rounded-lg shadow-lg border border-gray-200 py-1 min-w-[180px] \${className||''}\`, onClick: e => e.stopPropagation() },
        React.Children.map(children, c => c ? React.cloneElement(c, { setIsOpen }) : null)
      );
    };
    const DropdownMenuItem = ({ children, onClick, setIsOpen, className }) =>
      React.createElement('div', { className: \`px-3 py-2 text-sm cursor-pointer hover:bg-indigo-50 \${className||''}\`, onClick: e => { onClick?.(e); setIsOpen?.(false); } }, children);
    const DropdownMenuSeparator = ({ className }) =>
      React.createElement('div', { className: \`h-px bg-gray-200 my-1 \${className||''}\` });
    const DropdownMenuLabel = ({ children, className }) =>
      React.createElement('div', { className: \`px-3 py-2 text-xs font-semibold text-gray-500 uppercase \${className||''}\` }, children);

    // ── Avatar ────────────────────────────────────────────────────────────
    const Avatar = ({ children, className, ...props }) =>
      React.createElement('span', { className: \`relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full \${className||''}\`, ...props }, children);
    const AvatarImage = ({ src, alt, className, ...props }) =>
      React.createElement('img', { src, alt: alt||'', className: \`aspect-square h-full w-full object-cover \${className||''}\`, ...props });
    const AvatarFallback = ({ children, className, ...props }) =>
      React.createElement('span', { className: \`flex h-full w-full items-center justify-center rounded-full bg-gray-200 text-sm font-medium \${className||''}\`, ...props }, children);

    // ── ScrollArea ────────────────────────────────────────────────────────
    const ScrollArea = ({ children, className, ...props }) =>
      React.createElement('div', { className: \`overflow-auto \${className||''}\`, ...props }, children);
    const ScrollBar = () => null;

    // ── Switch ────────────────────────────────────────────────────────────
    const Switch = ({ checked, onCheckedChange, disabled, className, id, ...props }) => {
      const [val, setVal] = useState(checked ?? false);
      useEffect(() => { if (checked !== undefined) setVal(checked); }, [checked]);
      const toggle = () => { if (disabled) return; const next = !val; setVal(next); onCheckedChange?.(next); };
      return React.createElement('button', { id, role: 'switch', type: 'button', 'aria-checked': val, disabled, onClick: toggle,
        className: \`relative inline-flex h-6 w-11 cursor-pointer rounded-full border-2 border-transparent transition-colors \${val ? 'bg-indigo-600' : 'bg-gray-200'} \${disabled ? 'opacity-50 cursor-not-allowed' : ''} \${className||''}\` },
        React.createElement('span', { className: \`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform \${val ? 'translate-x-5' : 'translate-x-0'}\` })
      );
    };

    // ── Checkbox ──────────────────────────────────────────────────────────
    const Checkbox = ({ checked, onCheckedChange, disabled, className, id, ...props }) => {
      const [val, setVal] = useState(checked ?? false);
      useEffect(() => { if (checked !== undefined) setVal(checked); }, [checked]);
      const toggle = () => { if (disabled) return; const next = !val; setVal(next); onCheckedChange?.(next); };
      return React.createElement('button', { id, role: 'checkbox', type: 'button', 'aria-checked': val, disabled, onClick: toggle,
        className: \`h-4 w-4 rounded border border-gray-300 flex items-center justify-center \${val ? 'bg-indigo-600 border-indigo-600' : 'bg-white'} \${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} \${className||''}\` },
        val ? React.createElement('span', { className: 'text-white text-xs leading-none' }, '✓') : null
      );
    };

    // ── RadioGroup ────────────────────────────────────────────────────────
    const RadioGroup = ({ children, value, onValueChange, defaultValue, className, ...props }) => {
      const [sel, setSel] = useState(value ?? defaultValue ?? '');
      useEffect(() => { if (value !== undefined) setSel(value); }, [value]);
      const change = v => { setSel(v); onValueChange?.(v); };
      return React.createElement('div', { role: 'radiogroup', className: \`flex flex-col gap-2 \${className||''}\`, ...props },
        React.Children.map(children, c => c ? React.cloneElement(c, { selectedValue: sel, setSelectedValue: change }) : null)
      );
    };
    const RadioGroupItem = ({ value, selectedValue, setSelectedValue, disabled, className, id }) =>
      React.createElement('button', { id, type: 'button', role: 'radio', 'aria-checked': selectedValue === value, disabled,
        onClick: () => !disabled && setSelectedValue?.(value),
        className: \`h-4 w-4 rounded-full border border-gray-300 flex items-center justify-center \${selectedValue === value ? 'border-indigo-600' : ''} \${disabled ? 'opacity-50' : 'cursor-pointer'} \${className||''}\` },
        selectedValue === value ? React.createElement('span', { className: 'h-2 w-2 rounded-full bg-indigo-600 block' }) : null
      );

    // ── Progress ──────────────────────────────────────────────────────────
    const Progress = ({ value = 0, className, ...props }) =>
      React.createElement('div', { className: \`relative h-2 w-full overflow-hidden rounded-full bg-gray-200 \${className||''}\`, ...props },
        React.createElement('div', { className: 'h-full bg-indigo-600 transition-all', style: { width: \`\${Math.min(100, Math.max(0, value))}%\` } })
      );

    // ── Slider ────────────────────────────────────────────────────────────
    const Slider = ({ value, defaultValue, onValueChange, min = 0, max = 100, step = 1, disabled, className }) => {
      const init = value ?? defaultValue ?? [0];
      const [val, setVal] = useState(Array.isArray(init) ? init : [init]);
      useEffect(() => { if (value !== undefined) setVal(Array.isArray(value) ? value : [value]); }, [value]);
      return React.createElement('input', { type: 'range', min, max, step, disabled, value: val[0],
        onChange: e => { const next = [Number(e.target.value)]; setVal(next); onValueChange?.(next); },
        className: \`w-full accent-indigo-600 \${className||''}\`
      });
    };

    // ── Tooltip ───────────────────────────────────────────────────────────
    const TooltipProvider = ({ children }) => children;
    const Tooltip = ({ children }) => React.createElement('div', { className: 'relative inline-block group' }, children);
    const TooltipTrigger = ({ children, asChild }) => asChild && React.isValidElement(children) ? children : React.createElement('span', null, children);
    const TooltipContent = ({ children, className }) =>
      React.createElement('div', { className: \`absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 text-xs bg-gray-900 text-white rounded shadow pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-50 \${className||''}\` }, children);

    // ── Alert ─────────────────────────────────────────────────────────────
    const Alert = ({ children, variant, className, ...props }) =>
      React.createElement('div', { role: 'alert', className: \`flex gap-3 rounded-lg border p-4 \${variant === 'destructive' ? 'border-red-200 bg-red-50 text-red-800' : 'border-gray-200 bg-gray-50'} \${className||''}\`, ...props }, children);
    const AlertTitle = ({ children, className, ...props }) =>
      React.createElement('div', { className: \`font-semibold leading-none tracking-tight \${className||''}\`, ...props }, children);
    const AlertDescription = ({ children, className, ...props }) =>
      React.createElement('div', { className: \`text-sm mt-1 \${className||''}\`, ...props }, children);

    // ── Accordion ─────────────────────────────────────────────────────────
    const Accordion = ({ children, type = 'single', collapsible, value, onValueChange, defaultValue, className }) => {
      const [open, setOpen] = useState(value ?? defaultValue ?? (type === 'multiple' ? [] : ''));
      useEffect(() => { if (value !== undefined) setOpen(value); }, [value]);
      const toggle = v => {
        if (type === 'multiple') {
          const arr = Array.isArray(open) ? open : [];
          const next = arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
          setOpen(next); onValueChange?.(next);
        } else {
          const next = (collapsible && open === v) ? '' : v;
          setOpen(next); onValueChange?.(next);
        }
      };
      return React.createElement('div', { className: \`divide-y divide-gray-200 \${className||''}\` },
        React.Children.map(children, c => c ? React.cloneElement(c, { openValue: open, onToggle: toggle, accordionType: type }) : null)
      );
    };
    const AccordionItem = ({ children, value, openValue, onToggle, accordionType, className }) => {
      const isOpen = accordionType === 'multiple' ? (Array.isArray(openValue) && openValue.includes(value)) : openValue === value;
      return React.createElement('div', { className: \`border-b \${className||''}\` },
        React.Children.map(children, c => c ? React.cloneElement(c, { isOpen, onToggle: () => onToggle?.(value) }) : null)
      );
    };
    const AccordionTrigger = ({ children, isOpen, onToggle, className }) =>
      React.createElement('button', { type: 'button', onClick: onToggle,
        className: \`flex w-full items-center justify-between py-4 font-medium hover:underline \${className||''}\` },
        children, React.createElement('span', { className: \`transition-transform \${isOpen ? 'rotate-180' : ''}\` }, '▾')
      );
    const AccordionContent = ({ children, isOpen, className }) =>
      isOpen ? React.createElement('div', { className: \`pb-4 pt-0 text-sm \${className||''}\` }, children) : null;

    // ── Collapsible ───────────────────────────────────────────────────────
    const Collapsible = ({ children, open, onOpenChange, defaultOpen, className }) => {
      const [isOpen, setIsOpen] = useState(open ?? defaultOpen ?? false);
      useEffect(() => { if (open !== undefined) setIsOpen(open); }, [open]);
      const toggle = v => { setIsOpen(v); onOpenChange?.(v); };
      return React.createElement('div', { className: className||'' },
        React.Children.map(children, c => c ? React.cloneElement(c, { isOpen, setIsOpen: toggle }) : null)
      );
    };
    const CollapsibleTrigger = ({ children, isOpen, setIsOpen, asChild }) => {
      const handle = () => setIsOpen?.(!isOpen);
      if (asChild && React.isValidElement(children)) return React.cloneElement(children, { onClick: handle });
      return React.createElement('button', { type: 'button', onClick: handle }, children);
    };
    const CollapsibleContent = ({ children, isOpen, className }) =>
      isOpen ? React.createElement('div', { className: className||'' }, children) : null;

    // ── Table ─────────────────────────────────────────────────────────────
    const Table = ({ children, className, ...props }) =>
      React.createElement('div', { className: 'w-full overflow-auto' },
        React.createElement('table', { className: \`w-full caption-bottom text-sm \${className||''}\`, ...props }, children));
    const TableHeader = ({ children, className, ...props }) => React.createElement('thead', { className: \`[&_tr]:border-b \${className||''}\`, ...props }, children);
    const TableBody = ({ children, className, ...props }) => React.createElement('tbody', { className: \`[&_tr:last-child]:border-0 \${className||''}\`, ...props }, children);
    const TableFooter = ({ children, className, ...props }) => React.createElement('tfoot', { className: \`border-t font-medium \${className||''}\`, ...props }, children);
    const TableRow = ({ children, className, ...props }) => React.createElement('tr', { className: \`border-b transition-colors hover:bg-gray-50 \${className||''}\`, ...props }, children);
    const TableHead = ({ children, className, ...props }) => React.createElement('th', { className: \`h-10 px-4 text-left align-middle font-medium text-gray-500 \${className||''}\`, ...props }, children);
    const TableCell = ({ children, className, ...props }) => React.createElement('td', { className: \`p-4 align-middle \${className||''}\`, ...props }, children);
    const TableCaption = ({ children, className, ...props }) => React.createElement('caption', { className: \`mt-4 text-sm text-gray-500 \${className||''}\`, ...props }, children);

    // ── Skeleton ──────────────────────────────────────────────────────────
    const Skeleton = ({ className, ...props }) =>
      React.createElement('div', { className: \`animate-pulse rounded-md bg-gray-200 \${className||''}\`, ...props });

    // ── HoverCard ─────────────────────────────────────────────────────────
    const HoverCard = ({ children }) => React.createElement('div', { className: 'relative inline-block group' }, children);
    const HoverCardTrigger = ({ children, asChild }) => asChild && React.isValidElement(children) ? children : React.createElement('span', null, children);
    const HoverCardContent = ({ children, className }) =>
      React.createElement('div', { className: \`absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 rounded-lg border border-gray-200 bg-white p-4 shadow-md pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity \${className||''}\` }, children);

    // ── ContextMenu (no-op passthrough) ───────────────────────────────────
    const ContextMenu = ({ children }) => React.createElement(Fragment, null, children);
    const ContextMenuTrigger = ({ children }) => React.createElement(Fragment, null, children);
    const ContextMenuContent = () => null;
    const ContextMenuItem = ({ children, onClick, className }) =>
      React.createElement('div', { className: \`px-2 py-1.5 text-sm cursor-pointer hover:bg-gray-100 \${className||''}\`, onClick }, children);

    // ── Sonner toast stub ─────────────────────────────────────────────────
    const toast = Object.assign(
      (msg) => console.log('[toast]', msg),
      { success: msg => console.log('[toast:success]', msg), error: msg => console.error('[toast:error]', msg),
        info: msg => console.info('[toast:info]', msg), warning: msg => console.warn('[toast:warning]', msg) }
    );
    const Toaster = () => null;

    // ── Component code compiled by esbuild ────────────────────────────────
    ${compiledComponents.map(c => `
    (() => {
      let __default__;
      ${c}
      if (typeof __default__ !== 'undefined') window.__components__ = window.__components__ || {};
    })()`).join('\n')}

    // ── App code compiled by esbuild ──────────────────────────────────────
    let __AppComponent__;
    (() => {
      let __default__;
      ${compiledApp}
      __AppComponent__ = __default__;
    })();

    if (!__AppComponent__) {
      document.body.innerHTML = '<div style="padding:20px;color:red;font-family:monospace">No default export found in App.tsx</div>';
    } else {
      try {
        createRoot(document.getElementById('root')).render(React.createElement(__AppComponent__));
        window.parent.postMessage({ type: 'preview-ready' }, '*');
      } catch (err) {
        document.body.innerHTML = \`<div style="padding:20px;font-family:monospace;background:#1e1e1e;color:#fff;min-height:100vh">
          <h2 style="color:#ef4444;margin-bottom:16px">Runtime Error</h2>
          <pre style="background:#2d2d2d;padding:15px;border-radius:8px;white-space:pre-wrap;color:#fca5a5">\${err.stack || err.message}</pre>
        </div>\`;
        window.parent.postMessage({ type: 'preview-error', error: err.message }, '*');
      }
    }
  </script>
</body>
</html>`
}

