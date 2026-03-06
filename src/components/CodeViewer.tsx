import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Copy, Check } from '@phosphor-icons/react'
import { useState, useMemo } from 'react'
import { toast } from 'sonner'
import type { GeneratedFile } from '@/types'
import { highlightCode } from '@/lib/syntax-highlighter'

interface CodeViewerProps {
  file: GeneratedFile
}

export function CodeViewer({ file }: CodeViewerProps) {
  const [copied, setCopied] = useState(false)

  const highlightedCode = useMemo(() => {
    return highlightCode(file.content, file.language)
  }, [file.content, file.language])

  const lineCount = useMemo(() => {
    return file.content.split('\n').length
  }, [file.content])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(file.content)
      setCopied(true)
      toast.success('Code copied to clipboard')
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      toast.error('Failed to copy code')
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card/50">
        <div className="flex items-center gap-2 min-w-0">
          <code className="text-sm font-medium truncate">{file.path}</code>
          <Badge variant="secondary" className="text-xs flex-shrink-0">
            {file.language}
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleCopy}
          className="gap-2 flex-shrink-0"
        >
          {copied ? (
            <>
              <Check size={16} weight="bold" />
              Copied
            </>
          ) : (
            <>
              <Copy size={16} />
              Copy
            </>
          )}
        </Button>
      </div>
      <ScrollArea className="flex-1">
        <div className="flex">
          <div className="flex-shrink-0 py-4 pl-4 pr-3 select-none text-muted-foreground/50 text-sm leading-relaxed text-right border-r border-border/50 bg-muted/20">
            {Array.from({ length: lineCount }, (_, i) => (
              <div key={i + 1}>{i + 1}</div>
            ))}
          </div>
          <pre className="flex-1 p-4 text-sm leading-relaxed">
            <code 
              className={`language-${file.language}`}
              dangerouslySetInnerHTML={{ __html: highlightedCode }}
            />
          </pre>
        </div>
      </ScrollArea>
    </div>
  )
}
