import { Card } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { GitBranch, Sparkle, ClockCounterClockwise, ArrowRight, Code } from '@phosphor-icons/react'
import type { RefinementHistoryItem } from '@/types'
import type { RawResponseEditorTarget } from '@/components/RawResponseEditor'
import { targetFromHistoryItem } from '@/components/RawResponseEditor'

interface RefinementHistoryProps {
  items: RefinementHistoryItem[]
  /** Id of the history item currently shown. Defaults to the last item. */
  activeItemId?: string
  /**
   * Called when the user navigates to a different version (back or forward).
   * The index is the position in the items array.
   */
  onNavigate?: (item: RefinementHistoryItem, index: number) => void
  /** Opens the RawResponseEditor for the given target */
  onOpenRawEditor?: (target: RawResponseEditorTarget) => void
}

export function RefinementHistory({ items, activeItemId, onNavigate, onOpenRawEditor }: RefinementHistoryProps) {
  if (!items || items.length === 0) {
    return (
      <Card className="p-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <GitBranch size={32} weight="duotone" className="text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            No refinements yet. Use the refinement input or apply suggestions to see changes tracked here.
          </p>
        </div>
      </Card>
    )
  }

  // Determine the active index: default to the last item
  const resolvedActiveId = activeItemId ?? items[items.length - 1]?.id
  const activeIndex = items.findIndex(i => i.id === resolvedActiveId)

  return (
    <Card className="overflow-hidden">
      <div className="p-4 border-b border-border bg-card/50">
        <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
          <GitBranch size={16} weight="duotone" />
          Project History ({items.length} version{items.length > 1 ? 's' : ''})
        </h3>
      </div>
      <ScrollArea className="h-[400px]">
        <div className="p-4 space-y-3">
          {items.map((item, index) => {
            const isActive = item.id === resolvedActiveId
            const isFuture = activeIndex !== -1 && index > activeIndex

            return (
              <div
                key={item.id}
                className={[
                  'flex gap-3 p-3 rounded-lg border transition-colors',
                  isActive
                    ? 'bg-accent/10 border-accent/40'
                    : isFuture
                      ? 'bg-muted/20 border-border border-dashed'
                      : 'bg-muted/30 border-border hover:bg-muted/50',
                ].join(' ')}
              >
                {/* Timeline dot + connector */}
                <div className="shrink-0 flex flex-col items-center">
                  <div className={[
                    'w-8 h-8 rounded-full flex items-center justify-center',
                    isActive ? 'bg-accent' : isFuture ? 'bg-muted/50' : 'bg-muted',
                  ].join(' ')}>
                    {item.type === 'suggestion' ? (
                      <Sparkle size={16} weight="fill" className={isActive ? 'text-accent-foreground' : 'text-muted-foreground'} />
                    ) : item.type === 'initial' ? (
                      <Sparkle size={16} weight="duotone" className={isActive ? 'text-accent-foreground' : 'text-muted-foreground'} />
                    ) : (
                      <GitBranch size={16} weight="duotone" className={isActive ? 'text-accent-foreground' : 'text-muted-foreground'} />
                    )}
                  </div>
                  {index < items.length - 1 && (
                    <div className={['w-0.5 flex-1 min-h-[20px] mt-2', isFuture ? 'bg-border/40' : 'bg-border'].join(' ')} />
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant={item.type === 'initial' ? 'outline' : item.type === 'suggestion' ? 'default' : 'secondary'}
                        className={['shrink-0', isFuture ? 'opacity-50' : ''].join(' ')}
                      >
                        {item.type === 'initial' ? 'Initial' : item.type === 'suggestion' ? 'Suggestion' : 'Refinement'}
                      </Badge>
                      {isActive && (
                        <Badge variant="outline" className="shrink-0 text-accent border-accent">
                          Current
                        </Badge>
                      )}
                      {isFuture && (
                        <Badge variant="outline" className="shrink-0 text-muted-foreground opacity-50">
                          Future
                        </Badge>
                      )}
                    </div>
                    <span className={['text-xs text-muted-foreground shrink-0', isFuture ? 'opacity-50' : ''].join(' ')}>
                      {new Date(item.timestamp).toLocaleString()}
                    </span>
                  </div>

                  <p className={['text-sm text-foreground break-words mb-2', isFuture ? 'opacity-50' : ''].join(' ')}>
                    {item.prompt}
                  </p>

                  {!isActive && onNavigate && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1.5"
                      onClick={() => onNavigate(item, index)}
                    >
                      {isFuture ? (
                        <>
                          <ArrowRight size={12} weight="bold" />
                          Re-apply this version
                        </>
                      ) : (
                        <>
                          <ClockCounterClockwise size={12} weight="bold" />
                          Restore this version
                        </>
                      )}
                    </Button>
                  )}
                  {item.rawResponse && onOpenRawEditor && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs gap-1.5 text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        const target = targetFromHistoryItem(item)
                        if (target) onOpenRawEditor(target)
                      }}
                    >
                      <Code size={12} weight="bold" />
                      Raw response
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </ScrollArea>
    </Card>
  )
}
