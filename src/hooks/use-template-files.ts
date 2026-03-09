/**
 * src/hooks/use-template-files.ts
 *
 * Encapsulates template loading logic (Story 2.6).
 * Previously scattered across App.tsx as useState + useEffect.
 *
 * Exposes:
 *   - templateFiles: TemplateFile[]   — loaded template files
 *   - isLoadingTemplate: boolean      — true until load resolves or rejects
 *   - error: Error | null             — set on failure
 */

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { loadTemplateFiles, type TemplateFile } from '@/lib/template-loader'

export function useTemplateFiles() {
  const [templateFiles, setTemplateFiles] = useState<TemplateFile[]>([])
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    loadTemplateFiles()
      .then(files => {
        setTemplateFiles(files)
        setIsLoadingTemplate(false)
      })
      .catch(err => {
        setError(err instanceof Error ? err : new Error(String(err)))
        setIsLoadingTemplate(false)
        toast.error('Failed to load Spark template')
      })
  }, [])

  return { templateFiles, isLoadingTemplate, error }
}
