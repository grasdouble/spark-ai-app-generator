/**
 * src/components/RawResponseEditor.tsx
 *
 * Sheet panel that lets the user inspect, edit, and replay a raw LLM response
 * without triggering a new API call.
 *
 * Used from two entry points:
 *   1. RefinementHistory — one button per history item that has a rawResponse
 *   2. Main toolbar — always visible when the current generation has a rawResponse,
 *      as a fallback when the app is too broken to use the normal UI
 */

import { useState, useEffect } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ArrowCounterClockwise, Play, Copy, Check, Warning } from '@phosphor-icons/react'
import type { RefinementHistoryItem, Generation } from '@/types'

export interface RawResponseEditorTarget {
  /** The raw LLM response string to edit */
  rawResponse: string
  /** ID of the RefinementHistoryItem, or the Generation id for the initial entry */
  targetItemId: string
  /** Human-readable label shown in the sheet header */
  label: string
  /** Type badge */
  type: 'initial' | 'refinement' | 'suggestion'
}

interface RawResponseEditorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: RawResponseEditorTarget | null
  onReplay: (raw: string, targetItemId: string) => Promise<void>
  isReplaying: boolean
}

/** Attempt to pretty-print a JSON string; returns as-is if it fails */
function tryPrettyPrint(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

const TYPE_LABELS: Record<string, string> = {
  initial: 'Initial generation',
  refinement: 'Refinement',
  suggestion: 'Suggestion',
}

export function RawResponseEditor({
  open,
  onOpenChange,
  target,
  onReplay,
  isReplaying,
}: RawResponseEditorProps) {
  const [editedRaw, setEditedRaw] = useState('')
  const [copied, setCopied] = useState(false)
  const [isDirty, setIsDirty] = useState(false)

  // Reset editor content when target changes
  useEffect(() => {
    if (target) {
      const pretty = tryPrettyPrint(target.rawResponse)
      setEditedRaw(pretty)
      setIsDirty(false)
    }
  }, [target])

  const handleChange = (value: string) => {
    setEditedRaw(value)
    setIsDirty(value !== tryPrettyPrint(target?.rawResponse ?? ''))
  }

  const handleReset = () => {
    if (target) {
      setEditedRaw(tryPrettyPrint(target.rawResponse))
      setIsDirty(false)
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(editedRaw)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const handleReplay = async () => {
    if (!target) return
    await onReplay(editedRaw, target.targetItemId)
  }

  // Lightweight JSON validity check for the warning banner
  const isValidJSON = (() => {
    try { JSON.parse(editedRaw); return true } catch { return false }
  })()

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[600px] sm:w-[700px] sm:max-w-none flex flex-col gap-0 p-0">
        {/* Header */}
        <SheetHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <div className="flex items-center gap-2">
            <SheetTitle className="text-base">Raw Response Editor</SheetTitle>
            {target && (
              <Badge variant="outline" className="text-xs font-normal">
                {TYPE_LABELS[target.type] ?? target.type}
              </Badge>
            )}
          </div>
          <SheetDescription className="text-xs truncate">
            {target?.label ?? 'No item selected'}
          </SheetDescription>
        </SheetHeader>

        {/* Invalid JSON warning */}
        {!isValidJSON && editedRaw.length > 0 && (
          <div className="flex items-center gap-2 px-6 py-2 bg-amber-500/10 border-b border-amber-500/20 shrink-0">
            <Warning size={14} weight="fill" className="text-amber-500 shrink-0" />
            <span className="text-xs text-amber-600 dark:text-amber-400">
              Invalid JSON — replay will attempt auto-repair
            </span>
          </div>
        )}

        {/* Dirty indicator */}
        {isDirty && (
          <div className="flex items-center gap-2 px-6 py-2 bg-blue-500/10 border-b border-blue-500/20 shrink-0">
            <span className="text-xs text-blue-600 dark:text-blue-400">
              Unsaved changes — replay will use the edited version
            </span>
          </div>
        )}

        {/* Textarea */}
        <div className="flex-1 min-h-0 px-6 py-4">
          <Textarea
            value={editedRaw}
            onChange={(e) => handleChange(e.target.value)}
            className="h-full min-h-0 resize-none font-mono text-xs leading-relaxed"
            placeholder="Raw LLM response will appear here…"
            spellCheck={false}
          />
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between gap-2 px-6 py-4 border-t shrink-0">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopy}
              className="gap-1.5"
            >
              {copied
                ? <><Check size={13} weight="bold" /> Copied</>
                : <><Copy size={13} weight="bold" /> Copy</>
              }
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleReset}
              disabled={!isDirty}
              className="gap-1.5 text-muted-foreground"
            >
              <ArrowCounterClockwise size={13} weight="bold" />
              Reset
            </Button>
          </div>
          <Button
            size="sm"
            onClick={handleReplay}
            disabled={isReplaying || !target || editedRaw.trim() === ''}
            className="gap-1.5"
          >
            <Play size={13} weight="bold" />
            {isReplaying ? 'Replaying…' : isDirty ? 'Save & Replay' : 'Replay'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/**
 * Builds a RawResponseEditorTarget from a RefinementHistoryItem.
 */
export function targetFromHistoryItem(item: RefinementHistoryItem): RawResponseEditorTarget | null {
  if (!item.rawResponse) return null
  return {
    rawResponse: item.rawResponse,
    targetItemId: item.id,
    label: item.prompt.slice(0, 80) + (item.prompt.length > 80 ? '…' : ''),
    type: item.type,
  }
}

/**
 * Builds a RawResponseEditorTarget from the top-level Generation (initial entry fallback).
 */
export function targetFromGeneration(generation: Generation): RawResponseEditorTarget | null {
  if (!generation.rawResponse) return null
  const initialItem = generation.refinementHistory?.find(i => i.type === 'initial')
  return {
    rawResponse: generation.rawResponse,
    targetItemId: initialItem?.id ?? generation.id,
    label: generation.prompt.slice(0, 80) + (generation.prompt.length > 80 ? '…' : ''),
    type: 'initial',
  }
}
