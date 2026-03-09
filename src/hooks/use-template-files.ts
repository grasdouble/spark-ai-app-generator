/**
 * src/hooks/use-template-files.ts
 *
 * Encapsulates template loading logic (Story 2.6).
 * Updated in Story 3.1 to also expose templateManifest.
 *
 * Exposes:
 *   - templateFiles: TemplateFile[]         — loaded template files (for template merge)
 *   - templateManifest: TemplateManifest    — structured manifest (for prompt building)
 *   - isLoadingTemplate: boolean            — true until load resolves or rejects
 *   - error: Error | null                   — set on failure
 */

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { loadTemplateFiles, loadTemplateManifest, type TemplateFile, type TemplateManifest } from '@/lib/template-loader'

export function useTemplateFiles() {
  const [templateFiles, setTemplateFiles] = useState<TemplateFile[]>([])
  const [templateManifest] = useState<TemplateManifest>(() => loadTemplateManifest())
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

  return { templateFiles, templateManifest, isLoadingTemplate, error }
}
