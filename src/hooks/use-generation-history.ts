/**
 * src/hooks/use-generation-history.ts
 *
 * Manages the persisted list of past generations per provider:
 *   - CRUD: view, delete, pin, clear
 *   - Eviction: keeps at most HISTORY_MAX_UNPINNED unpinned items
 *   - Notifies the caller when the active project should be reset
 *     (e.g. the current generation was deleted or history was cleared)
 */

import { toast } from 'sonner'
import { useLocalStorage } from '@/hooks/use-local-storage'
import type { Generation } from '@/types'
import type { AuthenticatedUser } from '@/providers/types'

/** Max non-pinned projects kept in history. Oldest unpinned items are evicted when exceeded. */
export const HISTORY_MAX_UNPINNED = 10
/** Max number of projects that can be pinned simultaneously. */
export const HISTORY_MAX_PINS = 2

export interface UseGenerationHistoryReturn {
  generations: Generation[]
  saveGeneration: (generation: Generation) => void
  handleDeleteGeneration: (id: string, currentId: string | undefined, onReset: () => void) => void
  handleClearHistory: (currentGeneration: Generation | null, onReset: () => void) => void
  handlePinGeneration: (id: string) => void
}

export function useGenerationHistory(user: AuthenticatedUser | null): UseGenerationHistoryReturn {
  const [generations, setGenerations] = useLocalStorage<Generation[]>(
    `spark-generations-${user?.provider ?? 'github-models'}`,
    []
  )

  const saveGeneration = (generation: Generation) => {
    setGenerations(prev => {
      const list = prev || []
      const exists = list.some(g => g.id === generation.id)
      if (exists) {
        return list.map(g => g.id === generation.id ? { ...generation, pinned: g.pinned } : g)
      }
      const newList = [generation, ...list]
      const pinned = newList.filter(g => g.pinned)
      const unpinned = newList.filter(g => !g.pinned)
      return [...pinned, ...unpinned.slice(0, HISTORY_MAX_UNPINNED)]
    })
  }

  const handleDeleteGeneration = (id: string, currentId: string | undefined, onReset: () => void) => {
    const target = (generations || []).find(g => g.id === id)
    if (target?.pinned) return
    setGenerations(prev => (prev || []).filter(g => g.id !== id))
    if (currentId === id) onReset()
    toast.success('Project deleted from history')
  }

  const handleClearHistory = (currentGeneration: Generation | null, onReset: () => void) => {
    const pinnedItems = (generations || []).filter(g => g.pinned)
    const removedCount = (generations || []).filter(g => !g.pinned).length
    if (currentGeneration && !currentGeneration.pinned) onReset()
    setGenerations(pinnedItems)
    if (removedCount > 0) {
      toast.success(
        `History cleared — ${removedCount} project${removedCount > 1 ? 's' : ''} removed` +
        `${pinnedItems.length > 0 ? `, ${pinnedItems.length} pinned kept` : ''}`
      )
    }
  }

  const handlePinGeneration = (id: string) => {
    setGenerations(prev => {
      const list = prev || []
      const target = list.find(g => g.id === id)
      if (!target) return list

      const isCurrentlyPinned = target.pinned
      if (!isCurrentlyPinned && list.filter(g => g.pinned).length >= HISTORY_MAX_PINS) {
        toast.error(`You can pin at most ${HISTORY_MAX_PINS} projects`)
        return list
      }

      const updated = list.map(g => g.id === id ? { ...g, pinned: !g.pinned } : g)
      const pinned = updated.filter(g => g.pinned).sort((a, b) => b.timestamp - a.timestamp)
      const unpinned = updated.filter(g => !g.pinned).sort((a, b) => b.timestamp - a.timestamp)
      toast.success(isCurrentlyPinned ? 'Project unpinned' : 'Project pinned')
      return [...pinned, ...unpinned]
    })
  }

  return {
    generations: generations || [],
    saveGeneration,
    handleDeleteGeneration,
    handleClearHistory,
    handlePinGeneration,
  }
}
