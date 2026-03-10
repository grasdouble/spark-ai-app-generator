/**
 * src/components/GenerationLoader.tsx
 *
 * Animated loader displayed during LLM generation (replaces streaming content counter).
 * Shows rotating status messages to give the user feedback while waiting.
 */

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'

const GENERATION_MESSAGES = [
  "Analysing your request...",
  "Designing the component architecture...",
  "Writing React components...",
  "Applying Tailwind styles...",
  "Setting up state management...",
  "Connecting the pieces together...",
  "Reviewing the generated code...",
  "Almost there...",
  "Finalising your application...",
]

const REFINEMENT_MESSAGES = [
  "Reading your current code...",
  "Understanding the changes needed...",
  "Applying your refinements...",
  "Updating components...",
  "Almost done...",
]

interface GenerationLoaderProps {
  mode?: 'generate' | 'refine'
}

export function GenerationLoader({ mode = 'generate' }: GenerationLoaderProps) {
  const messages = mode === 'refine' ? REFINEMENT_MESSAGES : GENERATION_MESSAGES
  const [messageIndex, setMessageIndex] = useState(0)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    // Rotate messages every 2.5 seconds with a fade effect
    const interval = setInterval(() => {
      setVisible(false)
      setTimeout(() => {
        setMessageIndex(prev => (prev + 1) % messages.length)
        setVisible(true)
      }, 300)
    }, 2500)

    return () => clearInterval(interval)
  }, [messages.length])

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center gap-3">
        {/* Animated dots */}
        <div className="flex gap-1">
          {[0, 1, 2].map(i => (
            <div
              key={i}
              className="w-2 h-2 rounded-full bg-accent animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
        {/* Rotating message */}
        <span
          className="text-sm text-muted-foreground transition-opacity duration-300"
          style={{ opacity: visible ? 1 : 0 }}
        >
          {messages[messageIndex]}
        </span>
      </div>
    </Card>
  )
}
