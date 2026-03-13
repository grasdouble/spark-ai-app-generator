import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sparkle } from '@phosphor-icons/react'
import type { ModelConfig } from '@/lib/model-router'

const EXAMPLE_PROMPTS = [
  'Todo list with categories and priorities',
  'Budget tracker with monthly charts',
  'Kanban board with columns',
  'Recipe manager with search and tags',
  'Habit tracker with daily streaks',
  'Pomodoro timer with session stats',
  'Markdown note editor with preview',
  'Flashcard quiz with spaced repetition',
  'Password generator with strength meter',
  'Expense split calculator for groups',
]

interface PromptCardProps {
  prompt: string
  onPromptChange: (value: string) => void
  onGenerate: () => void
  isGenerating: boolean
  isLoadingTemplate: boolean
  modelConfigs: ModelConfig[]
  selectedConfigId: string
  onConfigChange: (id: string) => void
  isLoadingConfigs: boolean
}

export function PromptCard({
  prompt,
  onPromptChange,
  onGenerate,
  isGenerating,
  isLoadingTemplate,
  modelConfigs,
  selectedConfigId,
  onConfigChange,
  isLoadingConfigs,
}: PromptCardProps) {
  return (
    <Card className="p-6 space-y-4">
      <div className="space-y-2">
        <label className="text-sm font-medium tracking-wide uppercase text-muted-foreground">
          Describe your application
        </label>
        <Textarea
          id="prompt-input"
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          placeholder="Build a todo list app with categories and due dates..."
          className="min-h-[120px] resize-none text-base"
          disabled={isGenerating}
        />
        <div className="flex flex-wrap gap-1.5 pt-1">
          {EXAMPLE_PROMPTS.map(p => (
            <button
              key={p}
              type="button"
              onClick={() => onPromptChange(p)}
              disabled={isGenerating}
              className="text-xs px-2.5 py-1 rounded-full bg-muted hover:bg-accent/20 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <label className="text-sm text-muted-foreground whitespace-nowrap">AI Model</label>
          <Select value={selectedConfigId} onValueChange={onConfigChange} disabled={isLoadingConfigs}>
            <SelectTrigger className="w-64">
              <SelectValue placeholder={isLoadingConfigs ? 'Loading configs…' : 'Select quality'} />
            </SelectTrigger>
            <SelectContent>
              {modelConfigs.map(c => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                  {c.description && (
                    <span className="ml-1.5 text-xs text-muted-foreground">— {c.description}</span>
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button
        onClick={onGenerate}
        disabled={isGenerating || !prompt.trim() || isLoadingTemplate}
        className="w-full gradient-accent"
        size="lg"
      >
        {isGenerating ? (
          <>
            <div className="w-5 h-5 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
            Generating...
          </>
        ) : isLoadingTemplate ? (
          <>
            <div className="w-5 h-5 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
            Loading template...
          </>
        ) : (
          <>
            <Sparkle size={20} weight="bold" className="mr-2" />
            Generate Application
          </>
        )}
      </Button>
    </Card>
  )
}
