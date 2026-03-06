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
      const htmlFile = files.find(f => f.path.endsWith('.html') || f.path === 'index.html')
      const tsxFiles = files.filter(f => f.path.endsWith('.tsx') || f.path.endsWith('.ts'))
      const cssFiles = files.filter(f => f.path.endsWith('.css'))
      const appFile = files.find(f => f.path.includes('App.tsx'))

      if (!appFile) {
        setPreviewStatus('error')
        setErrorMessage('No App.tsx file found in generated code')
        return
      }

      let htmlContent = htmlFile?.content || `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Preview</title>
</head>
<body>
    <div id="root"></div>
</body>
</html>`

      const styleContent = cssFiles.map(f => f.content).join('\n')
      
      const processedCode = processTypescriptForPreview(appFile.content)

      const previewHTML = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Preview</title>
    <script type="importmap">
    {
      "imports": {
        "react": "https://esm.sh/react@19.2.0",
        "react-dom": "https://esm.sh/react-dom@19.2.0",
        "react-dom/client": "https://esm.sh/react-dom@19.2.0/client",
        "react/jsx-runtime": "https://esm.sh/react@19.2.0/jsx-runtime",
        "@phosphor-icons/react": "https://esm.sh/@phosphor-icons/react@2.1.10",
        "framer-motion": "https://esm.sh/framer-motion@12.23.25",
        "clsx": "https://esm.sh/clsx@2.1.1",
        "tailwind-merge": "https://esm.sh/tailwind-merge@3.4.0"
      }
    }
    </script>
    <style>
      ${styleContent}
      
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      body {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', sans-serif;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
      }
      
      #root {
        width: 100%;
        min-height: 100vh;
      }
    </style>
</head>
<body>
    <div id="root"></div>
    <script type="module">
      import React from 'react';
      import ReactDOM from 'react-dom/client';
      
      ${processedCode}
      
      try {
        const root = ReactDOM.createRoot(document.getElementById('root'));
        root.render(React.createElement(App));
        window.parent.postMessage({ type: 'preview-ready' }, '*');
      } catch (error) {
        console.error('Preview error:', error);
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

    processed = processed.replace(/import\s+.*?from\s+['"]react['"]/g, '')
    processed = processed.replace(/import\s+.*?from\s+['"]react-dom['"]/g, '')
    processed = processed.replace(/import\s+.*?from\s+['"]react\/jsx-runtime['"]/g, '')

    processed = processed.replace(/import\s+.*?from\s+['"]@\/components\/ui\/.*?['"]/g, (match) => {
      return `// ${match} - UI component mock`
    })

    processed = processed.replace(/import\s+.*?from\s+['"]@\/.*?['"]/g, (match) => {
      return `// ${match} - Local import`
    })

    processed = processed.replace(/<Button/g, '<button')
    processed = processed.replace(/<\/Button>/g, '</button>')
    processed = processed.replace(/<Card([^>]*)>/g, '<div$1 style="border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px;">')
    processed = processed.replace(/<\/Card>/g, '</div>')
    processed = processed.replace(/<Input/g, '<input')
    processed = processed.replace(/<\/Input>/g, '')
    processed = processed.replace(/<Textarea/g, '<textarea')
    processed = processed.replace(/<\/Textarea>/g, '</textarea>')

    processed = processed.replace(/export\s+default\s+function\s+(\w+)/g, 'function $1')

    processed = processed.replace(/interface\s+\w+\s*{[^}]*}/g, '')
    processed = processed.replace(/type\s+\w+\s*=\s*[^;]+;/g, '')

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
