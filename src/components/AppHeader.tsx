import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu'
import { Sparkle, Key, ClockClockwise, Plus, PushPin, Code, Trash, Broom, ArrowsLeftRight, SignOut } from '@phosphor-icons/react'
import { TokenBadge } from '@/components/TokenBadge'
import { HISTORY_MAX_PINS, HISTORY_MAX_UNPINNED } from '@/hooks/use-generation-history'
import type { Generation } from '@/types'
import type { AuthenticatedUser, ProviderType } from '@/providers/types'

interface AppHeaderProps {
  user: AuthenticatedUser
  generations: Generation[]
  currentGeneration: Generation | null
  isGenerating: boolean
  enabledProviders: Array<{ info: { type: ProviderType; name: string } }>
  onNewProject: () => void
  onViewGeneration: (gen: Generation) => void
  onDeleteGeneration: (id: string) => void
  onPinGeneration: (id: string) => void
  onClearHistory: () => void
  onSwitchProvider: (type: ProviderType) => void
  onDisconnect: () => void
}

export function AppHeader({
  user,
  generations,
  currentGeneration,
  isGenerating,
  enabledProviders,
  onNewProject,
  onViewGeneration,
  onDeleteGeneration,
  onPinGeneration,
  onClearHistory,
  onSwitchProvider,
  onDisconnect,
}: AppHeaderProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmingClear, setConfirmingClear] = useState(false)

  const providerName = enabledProviders.find(p => p.info.type === user.provider)?.info.name ?? user.provider

  return (
    <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
      <div className="container mx-auto px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-accent rounded-lg flex items-center justify-center">
            <Sparkle size={24} weight="duotone" className="text-accent-foreground" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">Spark</h1>
        </div>

        <div className="flex items-center gap-3">
          {generations.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={isGenerating} className="gap-1.5">
                  <ClockClockwise size={15} weight="bold" />
                  History
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[440px] max-h-[500px] overflow-y-auto">
                <DropdownMenuLabel className="flex items-center justify-between">
                  <span>Project History</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {generations.filter(g => !g.pinned).length}/{HISTORY_MAX_UNPINNED} · {generations.filter(g => g.pinned).length}/{HISTORY_MAX_PINS} pinned
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {generations.map((gen) => (
                  <DropdownMenuItem
                    key={gen.id}
                    onSelect={(e) => e.preventDefault()}
                    className="flex flex-col items-start gap-1 py-3 cursor-pointer focus:bg-accent/10"
                  >
                    <div className="flex items-center gap-2 w-full">
                      {gen.pinned
                        ? <PushPin size={14} weight="fill" className="text-amber-500 shrink-0" />
                        : <Code size={14} weight="duotone" className="text-muted-foreground shrink-0" />
                      }
                      <span
                        className="text-sm font-medium truncate flex-1"
                        onClick={() => { onViewGeneration(gen); setDeletingId(null) }}
                      >
                        {gen.prompt.slice(0, 50)}{gen.prompt.length > 50 ? '...' : ''}
                      </span>
                      {currentGeneration?.id === gen.id && (
                        <span className="text-xs px-1.5 py-0.5 bg-accent text-accent-foreground rounded shrink-0">Current</span>
                      )}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setDeletingId(null); onPinGeneration(gen.id) }}
                          className={`p-1 rounded transition-colors ${gen.pinned ? 'text-amber-500 hover:text-amber-600 hover:bg-amber-500/10' : 'text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10'}`}
                          title={gen.pinned ? 'Unpin project' : 'Pin project'}
                        >
                          <PushPin size={14} weight={gen.pinned ? 'fill' : 'bold'} />
                        </button>
                        {!gen.pinned && (
                          deletingId === gen.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onDeleteGeneration(gen.id); setDeletingId(null) }}
                                className="text-xs px-2 py-0.5 rounded bg-destructive text-destructive-foreground hover:bg-destructive/80 transition-colors"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setDeletingId(null) }}
                                className="text-xs px-2 py-0.5 rounded bg-muted hover:bg-muted/80 transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setDeletingId(gen.id) }}
                              className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                              title="Delete project"
                            >
                              <Trash size={14} weight="bold" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-2 text-xs text-muted-foreground pl-6 w-full"
                      onClick={() => { onViewGeneration(gen); setDeletingId(null) }}
                    >
                      <span>{new Date(gen.timestamp).toLocaleDateString()}</span>
                      <span>•</span>
                      <span>{gen.files.length} files</span>
                      {gen.pinned && <span className="text-amber-500 font-medium">Pinned</span>}
                    </div>
                  </DropdownMenuItem>
                ))}
                {generations.some(g => !g.pinned) && (
                  <>
                    <DropdownMenuSeparator />
                    <div className="px-2 py-2">
                      {confirmingClear ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">Remove all unpinned projects?</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); onClearHistory(); setConfirmingClear(false) }}
                              className="text-xs px-2 py-1 rounded bg-destructive text-destructive-foreground hover:bg-destructive/80 transition-colors"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setConfirmingClear(false) }}
                              className="text-xs px-2 py-1 rounded bg-muted hover:bg-muted/80 transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setDeletingId(null); setConfirmingClear(true) }}
                          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive transition-colors w-full"
                        >
                          <Broom size={13} weight="bold" />
                          Clear history
                        </button>
                      )}
                    </div>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {currentGeneration && (
            <Button variant="outline" size="sm" onClick={onNewProject} disabled={isGenerating} className="gap-1.5">
              <Plus size={15} weight="bold" />
              New project
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-accent/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Avatar>
                  <AvatarImage src={user.avatar_url} alt={user.login} />
                  <AvatarFallback>{user.login[0].toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="flex flex-col items-start">
                  <span className="text-sm font-medium leading-tight">{user.login}</span>
                  <span className="text-xs text-muted-foreground leading-tight flex items-center gap-1">
                    <Key size={10} /> {providerName}
                  </span>
                </div>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Signed in via {providerName}
              </DropdownMenuLabel>
              {currentGeneration?.sessionTokenUsage && (
                <>
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1.5">
                    <p className="text-[10px] text-muted-foreground mb-1">Session tokens</p>
                    <TokenBadge usage={currentGeneration.sessionTokenUsage} />
                  </div>
                </>
              )}
              <DropdownMenuSeparator />
              {enabledProviders.filter(p => p.info.type !== user.provider).map(p => (
                <DropdownMenuItem
                  key={p.info.type}
                  onClick={() => onSwitchProvider(p.info.type)}
                  className="gap-2 cursor-pointer"
                >
                  <ArrowsLeftRight size={14} weight="bold" />
                  Switch to {p.info.name}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onDisconnect}
                className="gap-2 cursor-pointer text-destructive focus:text-destructive"
              >
                <SignOut size={14} weight="bold" />
                Disconnect
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
