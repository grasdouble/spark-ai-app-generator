import { useEffect, useRef, useState, useCallback } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ArrowClockwise, Warning, CheckCircle } from '@phosphor-icons/react'
import type { GeneratedFile } from '@/types'
import * as esbuild from 'esbuild-wasm/esm/browser.min.js'

interface LivePreviewProps {
  files: GeneratedFile[]
}

// esbuild-wasm singleton initialisation
// Store on window so HMR module re-evaluation doesn't call initialize() twice.
declare global { interface Window { __esbuildReady__?: Promise<void> } }
function getEsbuild(): Promise<void> {
  if (!window.__esbuildReady__) {
    window.__esbuildReady__ = esbuild.initialize({
      wasmURL: '/esbuild.wasm',
    })
  }
  return window.__esbuildReady__!
}

// Compile TSX source to plain JS using esbuild-wasm
async function compileTSX(source: string): Promise<string> {
  await getEsbuild()
  try {
    const result = await esbuild.transform(source, {
      loader: 'tsx',
      jsx: 'transform',
      jsxFactory: 'React.createElement',
      jsxFragment: 'React.Fragment',
      target: 'es2020',
      format: 'esm',
    })
    return result.code
  } catch (err: unknown) {
    // Enrich error with the source lines around the failure so it's diagnosable
    const msg = err instanceof Error ? err.message : String(err)
    const loc = msg.match(/<stdin>:(\d+):(\d+)/)
    if (loc) {
      const ln = parseInt(loc[1])
      const srcLines = source.split('\n')
      // Lines around the error
      const from = Math.max(0, ln - 3)
      const to   = Math.min(srcLines.length, ln + 2)
      const snippet = srcLines
        .slice(from, to)
        .map((l, i) => `${String(from + i + 1).padStart(3)}: ${l}`)
        .join('\n')
      // Also include the first 30 lines so brace-imbalance root causes are visible
      const preamble = srcLines
        .slice(0, Math.min(30, from))
        .map((l, i) => `${String(i + 1).padStart(3)}: ${l}`)
        .join('\n')
      const preambleSection = preamble ? `\n\nSource preamble (lines 1-${Math.min(30, from)}):\n${preamble}` : ''
      throw new Error(`${msg}\n\nSource context:\n${snippet}${preambleSection}`)
    }
    throw err
  }
}

export function LivePreview({ files }: LivePreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [previewStatus, setPreviewStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string>('')

  const generatePreview = useCallback(async () => {
    if (!iframeRef.current) return
    setPreviewStatus('loading')
    setErrorMessage('')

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

      const styleContent = cssFiles.map(f => f.content).join('\n')

      // Strip import/export statements before compiling.
      //
      // Two-pass strategy:
      //   Pass 1 (regex): removes all syntactically valid imports (single & multi-line).
      //     Key insight: import bodies never contain quote characters, so [^'"]* safely
      //     crosses line boundaries without mis-matching into the component body.
      //   Pass 2 (state machine): removes any remaining `import` lines that pass 1 missed
      //     (malformed imports where `from 'module'` is garbled by the LLM).
      const stripImports = (code: string): string => {
        // ── Pass 1: valid import statements ──────────────────────────────
        let result = code
          // import … from 'module'  (all forms, single-line & multi-line)
          .replace(/^import\b[^'"]*from\s+['"][^'"]*['"]\s*;?\s*\n?/gms, '')
          // import 'side-effect'
          .replace(/^import\s+['"][^'"]*['"]\s*;?\s*\n?/gm, '')

        // ── Pass 2: broken import lines that pass 1 couldn't match ───────
        // After pass 1, any remaining `import` line must be broken/malformed.
        // We also need to discard:
        //   - continuation lines of multi-line broken imports (indented, or just identifiers)
        //   - stray `} from 'module'` / `from 'module'` remnants left by partial matching
        const isImportLine = (l: string) => /^import\b/.test(l.trimStart())
        const isStrayFrom  = (l: string) =>
          /^(?:\}\s*)?from\s+['"][^'"]*['"]\s*;?\s*$/.test(l.trimStart())

        const lines = result.split('\n')
        const out: string[] = []
        let inBrokenImport = false

        for (const line of lines) {
          if (inBrokenImport) {
            // Continuation: empty line, indented line, closing bracket, or stray `from`
            const isContinuation =
              line.length === 0 ||
              /^[ \t]/.test(line) ||
              /^[}\])]/.test(line.trimStart()) ||
              isStrayFrom(line)
            if (isContinuation) continue

            // Non-continuation — check before pushing
            if (isImportLine(line)) continue // another broken import, stay discarding
            inBrokenImport = false
            out.push(line)
          } else {
            if (isImportLine(line)) { inBrokenImport = true; continue }
            if (isStrayFrom(line))  continue // stray remnant outside any import block
            out.push(line)
          }
        }
        result = out.join('\n')

        // ── Pass 3: export transformations ───────────────────────────────
        return result
          // export default X  →  __default__ = X
          .replace(/^export\s+default\s+/gm, '__default__ = ')
          // export function/class/const/let/var  →  strip export keyword
          .replace(/^export\s+(function|class|const|let|var)\s+/gm, '$1 ')
          // export { Foo, Bar } or export type { Foo } (with optional from '...')
          .replace(/^export\s+(?:type\s*)?\{[^}]*\}\s*(?:from\s+['"][^'"]*['"]\s*)?;?\s*\n?/gms, '')
          // export * from '...' and export * as ns from '...'
          .replace(/^export\s+\*\s*(?:as\s+\w+\s+)?from\s+['"][^'"]*['"]\s*;?\s*\n?/gm, '')
      }

      // Fix LLM-generated malformed object type definitions that are missing the opening brace.
      // Pattern: `type Foo =  field: Type;` (two+ spaces before first prop, no `{`)
      // Only matches when the content looks like an object property (identifier + colon),
      // NOT union types, primitives, or other non-object type aliases.
      const fixMalformedTypes = (code: string): string => {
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
      const fixMergedComments = (code: string): string =>
        code.replace(
          // A `//` comment line that contains an embedded keyword starting a new declaration.
          // Group 1: everything up to (not including) the embedded keyword.
          // Group 2: the keyword + the rest of the declaration.
          /^(\/\/[^\n]*?)((?:export\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|return|if|for|while|switch)\s+\w)/gm,
          '$1\n$2'
        )

      // Fix JSX opening tags where the LLM forgot the space between the component
      // name and the first attribute, e.g.:
      //   <BadgeclassName={...}  →  <Badge className={...}
      //   <BadgeName={...}       →  <Badge Name={...}
      //   <ButtononClick={...}   →  <Button onClick={...}
      const fixMergedJSXProps = (code: string): string => {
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
        // Splits at the last PascalCase word boundary before `=` or `{`.
        result = result.replace(/<([A-Z][a-z]+)([A-Z][a-zA-Z]*)(?=[={])/g, '<$1 $2')
        return result
      }

      // Fix LLM-generated array destructuring where `const [` was written as `const`
      // (both the space and `[` dropped), e.g.:
      //   `consttodos, setTodos] =`  →  `const [todos, setTodos] =`
      // Detectable because the line still has `xxx] =` (the closing bracket is present).
      const fixMergedDestructuring = (code: string): string =>
        code.replace(
          /\bconst([a-z_$]\w*)(,\s*\w+\]\s*=)/g,
          'const [$1$2'
        )

      // Fix LLM-generated generic function calls where `>(` + the opening `"` were
      // dropped between the generic type and the first string argument, e.g.:
      //   `useKV<Todo[]todos"`  →  `useKV<Todo[]>("todos"`
      // The guard `(\w)<` ensures we only match generic calls (preceded by a word char),
      // not JSX opening tags (which start with `<` after whitespace / punctuation).
      const fixMergedGenericCall = (code: string): string =>
        code.replace(
          /(\w)<([A-Z]\w*(?:\[\])?)([a-z_$]\w*)(")/g,
          '$1<$2>("$3$4'
        )

      // Fix LLM-generated lines where a string argument was not closed and a
      // comment was merged into it, e.g.:
      //   `useState<string>("All  // Dialog state`
      //   → `useState<string>("All");  // Dialog state`
      // Guard: `[^"\n]*?` ensures the content has no closing `"` before the `//`.
      const fixStringMergedWithComment = (code: string): string =>
        code.replace(
          /\("([^"\n]*?)\s{2,}(\/\/[^\n]*)$/gm,
          '("$1");  $2'
        )

      // Fix LLM code where a `[` or `(` opened on one line (e.g. array default
      // value in a hook call) was never closed, causing a later `const`/`let`/`var`
      // at statement level to appear inside the unclosed expression.
      // Tracks bracket depth (only `[` and `(` — not `{` which wraps function bodies)
      // and inserts the reverse-ordered closers + `;` before the unexpected statement.
      const fixUnclosedBracketsBeforeStatement = (code: string): string => {
        const lines = code.split('\n')
        const out: string[] = []
        const stack: Array<'(' | '['> = []

        for (const line of lines) {
          const trimmed = line.trimStart()

          if (stack.length > 0 && /^(?:const|let|var|function|class)\b/.test(trimmed)) {
            const closers = [...stack].reverse().map(b => b === '(' ? ')' : ']').join('') + ';'
            out.push('  ' + closers)
            stack.length = 0
          }

          // Scan the line for bracket changes, honoring strings and line comments
          let inStr = false, strCh = '', escaped = false
          for (let i = 0; i < line.length; i++) {
            const c = line[i]
            if (escaped)           { escaped = false; continue }
            if (inStr) {
              if (c === '\\')      { escaped = true; continue }
              if (c === strCh)       inStr = false
            } else if (c === '"' || c === "'" || c === '`') {
              inStr = true; strCh = c
            } else if (c === '/' && line[i + 1] === '/') {
              break // rest of line is a comment
            } else if (c === '(' || c === '[') {
              stack.push(c as '(' | '[')
            } else if (c === ')' || c === ']') {
              if (stack.length > 0) stack.pop()
            }
          }

          out.push(line)
        }
        return out.join('\n')
      }

      // Remove stray `);` lines that appear immediately after an arrow-function
      // opening brace, e.g.:
      //   `todos.filter((todo) => {`
      //   `);`                        ← LLM emitted the outer close too early
      //   `  const matchesCategory…`  ← actual body follows
      // `);` right after `=> {` is never valid — the body hasn't been written yet.
      const fixPrematureCallbackClose = (code: string): string =>
        code.replace(/(=>[ \t]*\{)\n([ \t]*\);\n)/g, '$1\n')

      const preprocess = (code: string) =>
        fixMergedJSXProps(
          fixMergedGenericCall(
            fixMergedDestructuring(
              fixUnclosedBracketsBeforeStatement(
                fixPrematureCallbackClose(
                  fixStringMergedWithComment(
                    fixMalformedTypes(fixMergedComments(stripImports(code)))))))))

      const compiledComponents = await Promise.all(
        componentFiles.map(f => compileTSX(preprocess(f.content)))
      )
      const compiledApp = await compileTSX(preprocess(appFile.content))

      const previewHTML = buildPreviewHTML(styleContent, compiledComponents, compiledApp)

      const blob = new Blob([previewHTML], { type: 'text/html' })
      const url = URL.createObjectURL(blob)
      iframeRef.current.src = url
      setTimeout(() => URL.revokeObjectURL(url), 2000)

    } catch (error) {
      setPreviewStatus('error')
      setErrorMessage(error instanceof Error ? error.message : 'Compilation failed')
      console.error('Preview generation error:', error)
    }
  }, [files])

  const refreshPreview = () => {
    if (iframeRef.current) {
      iframeRef.current.src = 'about:blank'
      setTimeout(() => generatePreview(), 50)
    }
  }

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data.type === 'preview-ready') setPreviewStatus('ready')
      else if (event.data.type === 'preview-error') {
        setPreviewStatus('error')
        setErrorMessage(event.data.error || 'Unknown error occurred')
      }
    }
    window.addEventListener('message', handleMessage)
    const timeoutId = setTimeout(() => {
      if (previewStatus === 'loading') setPreviewStatus('ready')
    }, 5000)
    return () => {
      window.removeEventListener('message', handleMessage)
      clearTimeout(timeoutId)
    }
  }, [previewStatus])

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
        <Button size="sm" variant="ghost" onClick={refreshPreview} className="gap-2">
          <ArrowClockwise size={16} weight="bold" />
          Refresh
        </Button>
      </div>

      {previewStatus === 'error' && errorMessage && (
        <div className="p-4 m-4 bg-destructive/10 border border-destructive/20 rounded-lg">
          <div className="flex items-start gap-3">
            <Warning size={20} weight="fill" className="text-destructive mt-0.5" />
            <div className="flex-1">
              <h4 className="font-semibold text-sm text-destructive mb-1">Preview Error</h4>
              <p className="text-sm text-muted-foreground font-mono whitespace-pre-wrap">{errorMessage}</p>
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 relative bg-white">
        <iframe
          ref={iframeRef}
          className="w-full h-full border-0"
          sandbox="allow-scripts allow-same-origin"
          title="Live Preview"
        />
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

