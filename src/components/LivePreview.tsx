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
      const cssFiles = files.filter(f => f.path.endsWith('.css'))

      if (!appFile) {
        setPreviewStatus('error')
        setErrorMessage('No App.tsx file found in generated code')
        return
      }

      const styleContent = cssFiles.map(f => f.content).join('\n')
      
      const processedCode = processTypescriptForPreview(appFile.content)

      const tailwindStyles = `
        @import url('https://cdn.jsdelivr.net/npm/tailwindcss@3.4.1/base.min.css');
      `

      const previewHTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Preview</title>
    <script src="https://cdn.tailwindcss.com"></script>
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
    <script type="module">
      const { createElement: h, useState, useEffect, useRef, useCallback, useMemo } = await import('https://esm.sh/react@18.2.0');
      const { createRoot } = await import('https://esm.sh/react-dom@18.2.0/client');
      
      const React = { createElement: h, useState, useEffect, useRef, useCallback, useMemo };
      
      let App;
      
      try {
        ${processedCode}
        
        if (typeof App === 'undefined') {
          throw new Error('App component not found in generated code');
        }
        
        const root = createRoot(document.getElementById('root'));
        root.render(h(App));
        
        window.parent.postMessage({ type: 'preview-ready' }, '*');
      } catch (error) {
        console.error('Preview error:', error);
        document.body.innerHTML = '<div style="padding: 20px; font-family: monospace;"><h2 style="color: #ef4444;">Preview Error</h2><pre style="background: #fee; padding: 15px; border-radius: 8px; margin-top: 10px; white-space: pre-wrap;">' + error.message + '</pre></div>';
        window.parent.postMessage({ 
          type: 'preview-error', 
          error: error.message 
        }, '*');
      }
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

    processed = processed.replace(/import\s+React\s*,?\s*{[^}]*}\s+from\s+['"]react['"]\s*;?/g, '')
    processed = processed.replace(/import\s+React\s+from\s+['"]react['"]\s*;?/g, '')
    processed = processed.replace(/import\s+{[^}]*}\s+from\s+['"]react['"]\s*;?/g, '')
    processed = processed.replace(/import\s+.*?from\s+['"]react-dom['"]\s*;?/g, '')
    processed = processed.replace(/import\s+.*?from\s+['"]react-dom\/client['"]\s*;?/g, '')
    processed = processed.replace(/import\s+.*?from\s+['"]react\/jsx-runtime['"]\s*;?/g, '')

    processed = processed.replace(/import\s+{[^}]*}\s+from\s+['"]@\/components\/ui\/button['"]\s*;?/g, '')
    processed = processed.replace(/import\s+{[^}]*}\s+from\s+['"]@\/components\/ui\/card['"]\s*;?/g, '')
    processed = processed.replace(/import\s+{[^}]*}\s+from\s+['"]@\/components\/ui\/input['"]\s*;?/g, '')
    processed = processed.replace(/import\s+{[^}]*}\s+from\s+['"]@\/components\/ui\/textarea['"]\s*;?/g, '')
    processed = processed.replace(/import\s+{[^}]*}\s+from\s+['"]@\/components\/ui\/.*?['"]\s*;?/g, '')

    processed = processed.replace(/import\s+.*?from\s+['"]@\/.*?['"]\s*;?/g, '')

    processed = processed.replace(/<Button(\s+[^>]*)?>/g, (match, attrs) => {
      return `<button${attrs || ''} style="padding: 8px 16px; border-radius: 6px; background: #6366f1; color: white; border: none; cursor: pointer; font-weight: 500;">`
    })
    processed = processed.replace(/<\/Button>/g, '</button>')
    
    processed = processed.replace(/<Card(\s+[^>]*)?>/g, (match, attrs) => {
      return `<div${attrs || ''} style="border: 1px solid #e5e7eb; border-radius: 12px; padding: 24px; background: white; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">`
    })
    processed = processed.replace(/<\/Card>/g, '</div>')
    
    processed = processed.replace(/<Input(\s+[^>]*)?\/>/g, (match, attrs) => {
      return `<input${attrs || ''} style="padding: 8px 12px; border: 1px solid #e5e7eb; border-radius: 6px; width: 100%;" />`
    })
    
    processed = processed.replace(/<Textarea(\s+[^>]*)?>/g, (match, attrs) => {
      return `<textarea${attrs || ''} style="padding: 8px 12px; border: 1px solid #e5e7eb; border-radius: 6px; width: 100%; min-height: 100px;">`
    })
    processed = processed.replace(/<\/Textarea>/g, '</textarea>')

    processed = processed.replace(/export\s+default\s+function\s+(\w+)/g, 'function $1')
    processed = processed.replace(/export\s+default\s+(\w+)/g, 'const App = $1')

    processed = processed.replace(/interface\s+\w+\s*{[^}]*}/gs, '')
    processed = processed.replace(/type\s+\w+\s*=\s*[^;\n]+;?/g, '')

    processed = processed.replace(/const\s+{\s*useState\s*}\s*=\s*React\s*;?/g, 'const { useState } = React;')
    processed = processed.replace(/const\s+{\s*useEffect\s*}\s*=\s*React\s*;?/g, 'const { useEffect } = React;')
    processed = processed.replace(/const\s+{\s*useState,\s*useEffect\s*}\s*=\s*React\s*;?/g, 'const { useState, useEffect } = React;')

    if (!processed.includes('const { useState') && processed.includes('useState')) {
      processed = 'const { useState, useEffect, useRef, useCallback, useMemo } = React;\n\n' + processed
    }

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
