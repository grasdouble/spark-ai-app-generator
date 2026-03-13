import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Lightning, ClockClockwise, PaperPlaneTilt } from '@phosphor-icons/react'
import { SuggestionCard } from '@/components/SuggestionCard'
import type { Generation, Suggestion } from '@/types'

interface RefinementPanelProps {
  currentGeneration: Generation
  refinementInput: string
  onRefinementInputChange: (value: string) => void
  onRefine: () => void
  isGenerating: boolean
  suggestions: Suggestion[]
  isLoadingSuggestions: boolean
  onApplySuggestion: (suggestion: Suggestion) => void
  onRegenerateSuggestions: () => void
  setSuggestions: (suggestions: Suggestion[]) => void
}

export function RefinementPanel({
  refinementInput,
  onRefinementInputChange,
  onRefine,
  isGenerating,
  suggestions,
  isLoadingSuggestions,
  onApplySuggestion,
  onRegenerateSuggestions,
}: RefinementPanelProps) {
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex gap-2">
          <Input
            placeholder="Refine your app... (e.g. 'add dark mode', 'show data as a chart')"
            value={refinementInput}
            onChange={(e) => onRefinementInputChange(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !isGenerating && onRefine()}
            disabled={isGenerating}
          />
          <Button
            onClick={onRefine}
            disabled={isGenerating || !refinementInput.trim()}
            size="sm"
            className="gap-1.5 gradient-accent shrink-0"
          >
            <PaperPlaneTilt size={15} weight="bold" />
            Refine
          </Button>
        </div>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lightning size={16} weight="fill" className="text-accent" />
            <span className="text-sm font-medium text-muted-foreground">Suggested improvements</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={isGenerating || isLoadingSuggestions}
            onClick={onRegenerateSuggestions}
            className="gap-1.5 text-muted-foreground hover:text-foreground"
          >
            {isLoadingSuggestions ? (
              <div className="w-3.5 h-3.5 border-2 border-current/20 border-t-current rounded-full animate-spin" />
            ) : (
              <ClockClockwise size={14} weight="bold" />
            )}
            {isLoadingSuggestions ? 'Generating…' : suggestions.length > 0 ? 'Regenerate' : 'Generate suggestions'}
          </Button>
        </div>

        {isLoadingSuggestions && suggestions.length === 0 ? (
          <div className="grid md:grid-cols-3 gap-3">
            {[1, 2, 3].map(i => (
              <Card key={i} className="p-5 h-[130px] animate-pulse bg-muted/40" />
            ))}
          </div>
        ) : suggestions.length > 0 ? (
          <div className="grid md:grid-cols-3 gap-3">
            {suggestions.map(suggestion => (
              <SuggestionCard
                key={suggestion.id}
                suggestion={suggestion}
                onApply={onApplySuggestion}
                disabled={isGenerating}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
