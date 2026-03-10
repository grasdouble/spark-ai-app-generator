import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Copy, Check, PencilSimple, FloppyDisk, X } from '@phosphor-icons/react'
import { useState, useMemo, useEffect } from 'react'
import { toast } from 'sonner'
import type { GeneratedFile } from '@/types'
import { highlightCode } from '@/lib/syntax-highlighter'

interface CodeViewerProps {
  file: GeneratedFile
  onSave?: (newContent: string) => void
}

export function CodeViewer({ file, onSave }: CodeViewerProps) {
  const [copied, setCopied] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [editContent, setEditContent] = useState(file.content)

  useEffect(() => {
    setEditContent(file.content)
    setIsEditing(false)
  }, [file.path])

  const highlightedCode = useMemo(() => {
    return highlightCode(file.content, file.language)
  }, [file.content, file.language])

  const lineCount = useMemo(() => {
    return file.content.split('\n').length
  }, [file.content])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(isEditing ? editContent : file.content)
      setCopied(true)
      toast.success('Code copied to clipboard')
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      toast.error('Failed to copy code')
    }
  }

  const handleSave = () => {
    onSave?.(editContent)
    setIsEditing(false)
    toast.success('File saved — preview will refresh')
  }

  const handleCancelEdit = () => {
    setEditContent(file.content)
    setIsEditing(false)
  }

  return (
    <div className="h-full flex flex-col font-mono">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card/50">
        <div className="flex items-center gap-2 min-w-0">
          <code className="text-sm font-medium truncate">{file.path}</code>
          <Badge variant="secondary" className="text-xs shrink-0">
            {file.language}
          </Badge>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isEditing ? (
            <>
              <Button variant="ghost" size="sm" onClick={handleCancelEdit} className="gap-1.5 text-muted-foreground">
                <X size={14} weight="bold" />
                Cancel
              </Button>
              <Button size="sm" onClick={handleSave} className="gap-1.5 gradient-accent">
                <FloppyDisk size={14} weight="bold" />
                Save
              </Button>
            </>
          ) : (
            <>
              {onSave && (
                <Button variant="ghost" size="sm" onClick={() => setIsEditing(true)} className="gap-1.5">
                  <PencilSimple size={14} weight="bold" />
                  Edit
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={handleCopy} className="gap-2">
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
            </>
          )}
        </div>
      </div>

      {isEditing ? (
        <textarea
          value={editContent}
          onChange={(e) => setEditContent(e.target.value)}
          className="flex-1 w-full p-4 resize-none font-mono text-sm bg-background text-foreground focus:outline-none border-0 leading-relaxed"
          spellCheck={false}
        />
      ) : (
        <div className="flex-1 min-h-0 overflow-auto bg-background">
          <div className="flex min-w-max min-h-full">
            <div className="sticky left-0 shrink-0 py-4 pl-4 pr-3 select-none text-muted-foreground/50 text-sm leading-relaxed text-right border-r border-border/50 bg-card/80 backdrop-blur-sm z-10 font-mono">
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i + 1}>{i + 1}</div>
              ))}
            </div>
            <pre className="flex-1 p-4 text-sm leading-relaxed overflow-visible">
              <code
                className={`language-${file.language} block`}
                dangerouslySetInnerHTML={{ __html: highlightedCode }}
              />
            </pre>
          </div>
        </div>
      )}
    </div>
  )
}
