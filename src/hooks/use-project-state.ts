/**
 * src/hooks/use-project-state.ts
 *
 * Manages the state of the currently active project:
 *   - prompt, selectedFile, activeTab, refinementInput, activeHistoryItemId, rawEditorTarget
 *   - LLM generation / refinement / suggestion actions
 *   - File editing, export, rollback
 *   - Auto-restore of the last generation when the user connects
 *
 * Depends on useAuth (for callLLM) and useGenerationHistory (for persisting generations).
 */

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { useGenerationEngine } from '@/hooks/use-generation-engine'
import { useTemplateFiles } from '@/hooks/use-template-files'
import { useSuggestionsEngine } from '@/hooks/use-suggestions-engine'
import { exportAsZip } from '@/lib/export'
import type { Generation, Suggestion, RefinementHistoryItem } from '@/types'
import type { AuthenticatedUser } from '@/providers/types'
import type { RawResponseEditorTarget } from '@/components/RawResponseEditor'
import type { UseAuthReturn } from '@/hooks/use-auth'
import type { UseGenerationHistoryReturn } from '@/hooks/use-generation-history'

export interface UseProjectStateReturn {
  // State
  prompt: string
  selectedFile: string | null
  activeTab: string
  refinementInput: string
  activeHistoryItemId: string | null
  rawEditorTarget: RawResponseEditorTarget | null
  isLoadingTemplate: boolean
  currentGeneration: Generation | null
  suggestions: Suggestion[]
  isLoadingSuggestions: boolean
  // From generation engine
  isGenerating: boolean
  isReplaying: boolean
  rateLimitRetryAt: number | null
  cancelGeneration: () => void
  replayResponse: (rawResponse: string, targetItemId: string) => Promise<void>
  // Setters
  setPrompt: (v: string) => void
  setSelectedFile: (v: string | null) => void
  setActiveTab: (v: string) => void
  setRefinementInput: (v: string) => void
  setActiveHistoryItemId: (v: string | null) => void
  setRawEditorTarget: (v: RawResponseEditorTarget | null) => void
  setSuggestions: (v: Suggestion[]) => void
  // Handlers
  handleGenerate: () => void
  handleRefine: () => void
  handleApplySuggestion: (suggestion: Suggestion) => void
  handleFileEdit: (path: string, content: string) => void
  handleViewGeneration: (gen: Generation) => void
  handleRollback: (item: RefinementHistoryItem, index: number) => void
  handleExport: () => Promise<void>
  resetProject: () => void
  generateSuggestions: (gen: Generation) => void
}

export function useProjectState(
  auth: UseAuthReturn,
  history: UseGenerationHistoryReturn
): UseProjectStateReturn {
  const { user, callLLM, modelConfigs, selectedConfigId } = auth
  const { saveGeneration } = history

  const [prompt, setPrompt] = useState('')
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState('code')
  const [refinementInput, setRefinementInput] = useState('')
  const [activeHistoryItemId, setActiveHistoryItemId] = useState<string | null>(null)
  const [rawEditorTarget, setRawEditorTarget] = useState<RawResponseEditorTarget | null>(null)

  const { templateFiles, templateManifest, isLoadingTemplate } = useTemplateFiles()

  const { suggestions, setSuggestions, generateSuggestions, isLoadingSuggestions } = useSuggestionsEngine({
    callLLM,
    modelConfigs,
    selectedConfigId,
  })

  const {
    generate,
    refine,
    applySuggestion,
    replayResponse,
    isGenerating,
    isReplaying,
    rateLimitRetryAt,
    cancelGeneration,
    currentGeneration,
    setCurrentGeneration,
  } = useGenerationEngine({
    callLLM,
    templateFiles,
    templateManifest,
    modelConfigs,
    selectedConfigId,
    activeHistoryItemId,
    onGenerationSaved: (generation: Generation) => {
      saveGeneration(generation)
      setActiveHistoryItemId(null)
      if (generation.files.length > 0) setSelectedFile(generation.files[0].path)
      setSuggestions([])
      generateSuggestions(generation)
    },
  })

  const resetProject = () => {
    setCurrentGeneration(null)
    setPrompt('')
    setSuggestions([])
    setSelectedFile(null)
    setRefinementInput('')
    setActiveHistoryItemId(null)
  }

  // Auto-restore last generation when a user connects
  useEffect(() => {
    if (!user || currentGeneration) return
    const raw = localStorage.getItem(`spark-generations-${user.provider}`)
    const providerGenerations: Generation[] = raw ? JSON.parse(raw) : []
    if (providerGenerations.length > 0) {
      const last = providerGenerations[0]
      setCurrentGeneration(last)
      setPrompt(last.prompt)
      if (last.files.length > 0) setSelectedFile(last.files[0].path)
      toast.info(`Session restored: "${last.prompt.slice(0, 60)}${last.prompt.length > 60 ? '…' : ''}"`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const handleGenerate = () => {
    if (!user) {
      toast.error('Please connect first')
      return
    }
    generate(prompt)
  }

  const handleRefine = () => {
    if (!currentGeneration || !refinementInput.trim()) return
    const refinement = refinementInput.trim()
    setRefinementInput('')
    refine(refinement)
  }

  const handleApplySuggestion = (suggestion: Suggestion) => {
    const newPrompt = currentGeneration
      ? `${currentGeneration.prompt}\n\nImprovement: ${suggestion.title} - ${suggestion.description}`
      : prompt
    setPrompt(newPrompt)
    applySuggestion(suggestion)
  }

  const handleFileEdit = (path: string, newContent: string) => {
    if (!currentGeneration) return
    const updatedFiles = currentGeneration.files.map(f =>
      f.path === path ? { ...f, content: newContent } : f
    )
    const updated = { ...currentGeneration, files: updatedFiles }
    setCurrentGeneration(updated)
    saveGeneration(updated)
  }

  const handleViewGeneration = (generation: Generation) => {
    setCurrentGeneration(generation)
    setPrompt(generation.prompt)
    if (generation.files.length > 0) setSelectedFile(generation.files[0].path)
    setActiveHistoryItemId(null)
    setActiveTab('code')
    setSuggestions([])
  }

  const handleRollback = (item: RefinementHistoryItem, _index: number) => {
    if (!currentGeneration) return
    setActiveHistoryItemId(item.id)
    setCurrentGeneration(prev => prev ? { ...prev, files: item.files } : prev)
    if (item.files.length > 0) setSelectedFile(item.files[0].path)
    toast.success(`Viewing version: "${item.prompt.slice(0, 50)}${item.prompt.length > 50 ? '…' : ''}"`)
  }

  const handleExport = async () => {
    if (!currentGeneration) return
    try {
      await exportAsZip(currentGeneration)
      toast.success('Application exported successfully!')
    } catch (error) {
      console.error('Export error:', error)
      toast.error('Failed to export application')
    }
  }

  return {
    prompt,
    selectedFile,
    activeTab,
    refinementInput,
    activeHistoryItemId,
    rawEditorTarget,
    isLoadingTemplate,
    currentGeneration,
    suggestions,
    isLoadingSuggestions,
    isGenerating,
    isReplaying,
    rateLimitRetryAt,
    cancelGeneration,
    replayResponse,
    setPrompt,
    setSelectedFile,
    setActiveTab,
    setRefinementInput,
    setActiveHistoryItemId,
    setRawEditorTarget,
    setSuggestions,
    handleGenerate,
    handleRefine,
    handleApplySuggestion,
    handleFileEdit,
    handleViewGeneration,
    handleRollback,
    handleExport,
    resetProject,
    generateSuggestions,
  }
}
