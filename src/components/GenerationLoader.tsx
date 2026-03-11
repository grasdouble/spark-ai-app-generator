/**
 * src/components/GenerationLoader.tsx
 *
 * Animated loader displayed during LLM generation (replaces streaming content counter).
 * Shows rotating status messages to give the user feedback while waiting.
 * When rateLimitRetryAt is set, switches to a rate-limit countdown mode.
 */

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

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
  /**
   * When a 429 rate-limit retry is in progress, the timestamp (ms) at which
   * the next attempt will be made (Date.now() + waitMs). Null/undefined otherwise.
   */
  rateLimitRetryAt?: number | null
  /** Called when the user clicks Cancel during a rate-limit wait. */
  onCancel?: () => void
}

export function GenerationLoader({ mode = 'generate', rateLimitRetryAt, onCancel }: GenerationLoaderProps) {
  const messages = mode === 'refine' ? REFINEMENT_MESSAGES : GENERATION_MESSAGES
  const [messageIndex, setMessageIndex] = useState(0)
  const [visible, setVisible] = useState(true)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)

  // Rotate status messages every 2.5s (normal mode only)
  useEffect(() => {
    if (rateLimitRetryAt != null) return
    const interval = setInterval(() => {
      setVisible(false)
      setTimeout(() => {
        setMessageIndex(prev => (prev + 1) % messages.length)
        setVisible(true)
      }, 300)
    }, 2500)
    return () => clearInterval(interval)
  }, [messages.length, rateLimitRetryAt])

  // Countdown ticker for rate-limit mode
  useEffect(() => {
    if (rateLimitRetryAt == null) {
      setSecondsLeft(null)
      return
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((rateLimitRetryAt - Date.now()) / 1000))
      setSecondsLeft(remaining)
    }
    tick()
    const interval = setInterval(tick, 500)
    return () => clearInterval(interval)
  }, [rateLimitRetryAt])

  if (rateLimitRetryAt != null) {
    return (
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* Pulsing dots to indicate waiting */}
            <div className="flex gap-1">
              {[0, 1, 2].map(i => (
                <div
                  key={i}
                  className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse"
                  style={{ animationDelay: `${i * 0.2}s` }}
                />
              ))}
            </div>
            <span className="text-sm text-muted-foreground">
              {secondsLeft != null && secondsLeft > 0
                ? `Rate limited — retrying in ${secondsLeft}s...`
                : 'Rate limited — retrying now...'}
            </span>
          </div>
          {onCancel && (
            <Button variant="outline" size="sm" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </Card>
    )
  }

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
