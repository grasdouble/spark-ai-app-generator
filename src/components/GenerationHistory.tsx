import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ClockCounterClockwise, File } from '@phosphor-icons/react'
import type { Generation } from '@/types'
import { format } from 'date-fns'

interface GenerationHistoryProps {
  generations: Generation[]
  onSelect: (generation: Generation) => void
  currentId: string
}

export function GenerationHistory({ generations, onSelect, currentId }: GenerationHistoryProps) {
  if (generations.length === 0) {
    return (
      <Card className="p-12 text-center space-y-4">
        <ClockCounterClockwise size={64} weight="duotone" className="mx-auto text-muted-foreground" />
        <div className="space-y-2">
          <h3 className="text-xl font-semibold">No history yet</h3>
          <p className="text-muted-foreground max-w-md mx-auto">
            Your generation history will appear here
          </p>
        </div>
      </Card>
    )
  }

  return (
    <ScrollArea className="h-[600px]">
      <div className="space-y-4 p-1">
        {generations.map((generation) => (
          <Card
            key={generation.id}
            className={`p-5 space-y-3 cursor-pointer transition-all hover:border-accent/50 ${
              currentId === generation.id ? 'border-accent' : ''
            }`}
            onClick={() => onSelect(generation)}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <p className="font-medium leading-tight line-clamp-2 mb-2">
                  {generation.prompt}
                </p>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <File size={14} weight="duotone" />
                    {generation.files.length} files
                  </div>
                  <span>•</span>
                  <time>{format(generation.timestamp, 'MMM d, h:mm a')}</time>
                </div>
              </div>
              {currentId === generation.id && (
                <Badge variant="default" className="bg-accent text-accent-foreground">
                  Current
                </Badge>
              )}
            </div>
          </Card>
        ))}
      </div>
    </ScrollArea>
  )
}
