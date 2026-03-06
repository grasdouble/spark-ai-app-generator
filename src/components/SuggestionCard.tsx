import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Lightning } from '@phosphor-icons/react'
import type { Suggestion } from '@/types'
import { motion } from 'framer-motion'

interface SuggestionCardProps {
  suggestion: Suggestion
  onApply: (suggestion: Suggestion) => void
  disabled?: boolean
}

export function SuggestionCard({ suggestion, onApply, disabled }: SuggestionCardProps) {
  return (
    <motion.div
      whileHover={{ y: -4, scale: 1.02 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
    >
      <Card className="p-5 space-y-4 h-full flex flex-col hover:border-accent/50 transition-colors cursor-pointer">
        <div className="space-y-2 flex-1">
          <div className="flex items-start gap-2">
            <Lightning size={20} weight="fill" className="text-accent mt-0.5 flex-shrink-0" />
            <h3 className="font-semibold leading-tight">{suggestion.title}</h3>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {suggestion.description}
          </p>
        </div>
        <Button
          onClick={() => onApply(suggestion)}
          disabled={disabled}
          variant="secondary"
          size="sm"
          className="w-full"
        >
          Apply
        </Button>
      </Card>
    </motion.div>
  )
}
