import type { TokenUsage } from '@/types'

export function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

export function TokenBadge({ usage, className = '' }: { usage: TokenUsage; className?: string }) {
  const total = usage.inputTokens + usage.outputTokens
  const label = `${formatTokenCount(usage.inputTokens)}↑ ${formatTokenCount(usage.outputTokens)}↓ (${formatTokenCount(total)} total${usage.estimated ? ', est.' : ''})`
  return (
    <span
      title={`Input: ${usage.inputTokens.toLocaleString()} tokens, Output: ${usage.outputTokens.toLocaleString()} tokens${usage.estimated ? ' (estimated)' : ''} — Model: ${usage.model}`}
      className={`inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground font-mono select-none ${className}`}
    >
      {label}
    </span>
  )
}
