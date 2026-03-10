import { Card } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { GitBranch, Sparkle } from '@phosphor-icons/react'
import type { RefinementHistoryItem } from '@/types'

interface RefinementHistoryProps {
  items: RefinementHistoryItem[]
}

export function RefinementHistory({ items }: RefinementHistoryProps) {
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

  return (
    <Card className="overflow-hidden">
      <div className="p-4 border-b border-border bg-card/50">
        <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
          <GitBranch size={16} weight="duotone" />
          Project Refinement History ({items.length})
        </h3>
      </div>
      <ScrollArea className="h-[400px]">
        <div className="p-4 space-y-3">
          {items.map((item, index) => (
            <div
              key={item.id}
              className="flex gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors border border-border"
            >
              <div className="shrink-0 flex flex-col items-center">
                <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center">
                  {item.type === 'suggestion' ? (
                    <Sparkle size={16} weight="fill" className="text-accent-foreground" />
                  ) : (
                    <GitBranch size={16} weight="duotone" className="text-accent-foreground" />
                  )}
                </div>
                {index < items.length - 1 && (
                  <div className="w-0.5 flex-1 min-h-[20px] bg-border mt-2" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <Badge variant={item.type === 'suggestion' ? 'default' : 'secondary'} className="shrink-0">
                    {item.type === 'suggestion' ? 'Suggestion' : 'Refinement'}
                  </Badge>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {new Date(item.timestamp).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm text-foreground break-words">{item.prompt}</p>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </Card>
  )
}
