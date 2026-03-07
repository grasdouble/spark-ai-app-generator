import { useEffect, useRef, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ArrowClockwise, Warning, CheckCircle } from '@phosphor-icons/react'
import type { GeneratedFile } from '@/types'

interface LivePreviewProps {
  files: GeneratedFile[]
}

export function LivePreview({ files }: LivePreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [previewStatus, setPreviewStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string>('')

  const refreshPreview = () => {
    setPreviewStatus('loading')
    setErrorMessage('')
    if (iframeRef.current) {
      iframeRef.current.src = 'about:blank'
      setTimeout(() => {
        generatePreview()
      }, 100)
    }
  }

  const generatePreview = () => {
    if (!iframeRef.current) return

    try {
      const appFile = files.find(f => f.path.includes('App.tsx') || f.path.endsWith('App.tsx'))
      const componentFiles = files.filter(f => 
        f.path.endsWith('.tsx') && 
        !f.path.includes('App.tsx') &&
        f.path.includes('components')
      )
      const cssFiles = files.filter(f => f.path.endsWith('.css'))

      if (!appFile) {
        setPreviewStatus('error')
        setErrorMessage('No App.tsx file found in generated code')
        return
      }

      const styleContent = cssFiles.map(f => f.content).join('\n')
      
      const allComponentCode = componentFiles
        .map(f => processTypescriptForPreview(f.content))
        .join('\n\n')
      
      const appCode = processTypescriptForPreview(appFile.content)

      const previewHTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Preview</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
    <style>
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      body {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', sans-serif;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        overflow: auto;
      }
      
      #root {
        width: 100%;
        min-height: 100vh;
      }

      ${styleContent}
    </style>
</head>
<body>
    <div id="root"></div>
    
    <script type="text/babel" data-type="module">
      (async () => {
        try {
          const React = await import('https://esm.sh/react@18.2.0');
          const ReactDOM = await import('https://esm.sh/react-dom@18.2.0/client');
          
          const { useState, useEffect, useRef, useCallback, useMemo } = React;
          const { createRoot } = ReactDOM;
          
          // Mock useKV implementation for preview
          const useKV = (key, defaultValue) => {
            const storageKey = \`preview_kv_\${key}\`;
            const [value, setValue] = useState(() => {
              try {
                const stored = localStorage.getItem(storageKey);
                return stored ? JSON.parse(stored) : defaultValue;
              } catch {
                return defaultValue;
              }
            });
            
            const setKVValue = useCallback((newValue) => {
              setValue(current => {
                const updated = typeof newValue === 'function' ? newValue(current) : newValue;
                try {
                  localStorage.setItem(storageKey, JSON.stringify(updated));
                } catch (error) {
                  console.warn('Failed to persist to localStorage:', error);
                }
                return updated;
              });
            }, [storageKey]);
            
            const deleteKVValue = useCallback(() => {
              try {
                localStorage.removeItem(storageKey);
              } catch (error) {
                console.warn('Failed to remove from localStorage:', error);
              }
              setValue(defaultValue);
            }, [storageKey, defaultValue]);
            
            return [value, setKVValue, deleteKVValue];
          };
          
          ${allComponentCode}
          
          ${appCode}
          
          const AppComponent = window.__DefaultComponent__ || 
                               (typeof App !== 'undefined' ? App : null);
          
          if (!AppComponent) {
            throw new Error('No App component found. Make sure to export a default component or define an App component.');
          }
          
          const root = createRoot(document.getElementById('root'));
          root.render(React.createElement(AppComponent));
          
          window.parent.postMessage({ type: 'preview-ready' }, '*');
        } catch (error) {
          console.error('Preview error:', error);
          const errorStack = error.stack || error.message;
          document.body.innerHTML = \`<div style="padding: 20px; font-family: monospace; background: #1e1e1e; color: #fff; height: 100vh; overflow: auto;">
            <h2 style="color: #ef4444; margin-bottom: 16px;">Preview Error</h2>
            <pre style="background: #2d2d2d; padding: 15px; border-radius: 8px; white-space: pre-wrap; line-height: 1.5; color: #fca5a5;">\${errorStack}</pre>
          </div>\`;
          window.parent.postMessage({ 
            type: 'preview-error', 
            error: error.message 
          }, '*');
        }
      })();
    </script>
</body>
</html>`

      const blob = new Blob([previewHTML], { type: 'text/html' })
      const url = URL.createObjectURL(blob)
      
      iframeRef.current.src = url

      setTimeout(() => {
        URL.revokeObjectURL(url)
      }, 1000)

    } catch (error) {
      setPreviewStatus('error')
      setErrorMessage(error instanceof Error ? error.message : 'Failed to generate preview')
      console.error('Preview generation error:', error)
    }
  }

  const processTypescriptForPreview = (code: string): string => {
    let processed = code

    processed = processed.replace(/import\s+.*?from\s+['"].*?['"]\s*;?\n?/g, '')

    processed = processed.replace(/interface\s+\w+\s*\{[^}]*\}/gs, '')
    processed = processed.replace(/type\s+\w+\s*=\s*[^;\n]+;?/g, '')

    processed = processed.replace(/\b(const|let|var)\s+(\w+)\s*:\s*[^=]+=/g, (match, keyword, varName) => {
      return `${keyword} ${varName} =`
    })

    processed = processed.replace(/\(([^)]+)\)\s*:\s*[^=>{]+\s*=>/g, (match, params) => {
      const cleanParams = params.replace(/(\w+)\s*:\s*[^,)]+/g, '$1')
      return `(${cleanParams}) =>`
    })
    
    processed = processed.replace(/:\s*React\.ReactNode\b/g, '')
    processed = processed.replace(/:\s*React\.\w+\b/g, '')
    processed = processed.replace(/:\s*JSX\.Element\b/g, '')
    processed = processed.replace(/:\s*(ChangeEvent|FormEvent|MouseEvent)<[^>]+>/g, '')
    processed = processed.replace(/:\s*(string|number|boolean|any)\b/g, '')
    processed = processed.replace(/:\s*\w+\[\]/g, '')
    
    processed = processed.replace(/\bfunction\s+(\w+)\s*\([^)]*\)\s*:\s*[^{]+\{/g, (match) => {
      return match.replace(/\([^)]*\)/, (params) => {
        return params.replace(/\w+\s*:\s*[^,)]+/g, (param) => {
          return param.split(':')[0].trim()
        })
      }).replace(/\)\s*:\s*[^{]+\{/, ') {')
    })
    
    processed = processed.replace(/const\s+(\w+)\s*=\s*\([^)]*\)\s*:\s*[^=]+\s*=>/g, (match) => {
      const funcName = match.match(/const\s+(\w+)/)?.[1] || ''
      const params = match.match(/\(([^)]*)\)/)?.[1] || ''
      const cleanParams = params.replace(/\w+\s*:\s*[^,)]+/g, (param) => {
        return param.split(':')[0].trim()
      })
      return `const ${funcName} = (${cleanParams}) =>`
    })

    processed = processed.replace(/export\s+default\s+function\s+(\w+)/g, 'function $1; window.__DefaultComponent__ = $1; function $1')
    processed = processed.replace(/export\s+default\s+(\w+)/g, 'window.__DefaultComponent__ = $1;')
    processed = processed.replace(/export\s+function\s+(\w+)/g, 'function $1')
    processed = processed.replace(/export\s+const\s+(\w+)/g, 'const $1')

    processed = processed.replace(/<Button(\s+[^>\/]*)?(\/)?>|<\/Button>/g, (match, attrs, selfClose) => {
      if (match === '</Button>') return '</button>'
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "px-4 py-2 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 font-medium transition-colors"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return selfClose 
        ? `<button${cleanedAttrs} className="${mergedClass}" />`
        : `<button${cleanedAttrs} className="${mergedClass}">`
    })
    
    processed = processed.replace(/<Card(\s+[^>\/]*)?(\/)?>|<\/Card>/g, (match, attrs, selfClose) => {
      if (match === '</Card>') return '</div>'
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "border border-gray-200 rounded-xl p-6 bg-white shadow-sm"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return selfClose 
        ? `<div${cleanedAttrs} className="${mergedClass}" />`
        : `<div${cleanedAttrs} className="${mergedClass}">`
    })
    
    processed = processed.replace(/<Input(\s+[^>\/]*)?\/>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "px-3 py-2 border border-gray-200 rounded-md w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<input${cleanedAttrs} className="${mergedClass}" />`
    })
    
    processed = processed.replace(/<Textarea(\s+[^>\/]*)?(\/)?>|<\/Textarea>/g, (match, attrs, selfClose) => {
      if (match === '</Textarea>') return '</textarea>'
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "px-3 py-2 border border-gray-200 rounded-md w-full min-h-[100px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return selfClose 
        ? `<textarea${cleanedAttrs} className="${mergedClass}" />`
        : `<textarea${cleanedAttrs} className="${mergedClass}">`
    })
    
    processed = processed.replace(/<Badge(\s+[^>\/]*)?(\/)?>|<\/Badge>/g, (match, attrs, selfClose) => {
      if (match === '</Badge>') return '</span>'
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return selfClose 
        ? `<span${cleanedAttrs} className="${mergedClass}" />`
        : `<span${cleanedAttrs} className="${mergedClass}">`
    })
    
    processed = processed.replace(/<Separator(\s+[^>\/]*)?\/>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "border-t border-gray-200 my-4"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<div${cleanedAttrs} className="${mergedClass}"></div>`
    })

    return processed
  }

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data.type === 'preview-ready') {
        setPreviewStatus('ready')
      } else if (event.data.type === 'preview-error') {
        setPreviewStatus('error')
        setErrorMessage(event.data.error || 'Unknown error occurred')
      }
    }

    window.addEventListener('message', handleMessage)
    
    const timeoutId = setTimeout(() => {
      if (previewStatus === 'loading') {
        setPreviewStatus('ready')
      }
    }, 3000)

    return () => {
      window.removeEventListener('message', handleMessage)
      clearTimeout(timeoutId)
    }
  }, [previewStatus])

  useEffect(() => {
    generatePreview()
  }, [files])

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
        <Button
          size="sm"
          variant="ghost"
          onClick={refreshPreview}
          className="gap-2"
        >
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
              <p className="text-sm text-muted-foreground">{errorMessage}</p>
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
