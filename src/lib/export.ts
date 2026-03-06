import JSZip from 'jszip'
import type { Generation } from '@/types'

export async function exportAsZip(generation: Generation): Promise<void> {
  const zip = new JSZip()
  
  generation.files.forEach((file) => {
    zip.file(file.path, file.content)
  })

  const content = await zip.generateAsync({ type: 'blob' })
  
  const sanitizedPrompt = generation.prompt
    .slice(0, 30)
    .replace(/[^a-z0-9]/gi, '-')
    .toLowerCase()
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  
  const timestamp = new Date(generation.timestamp).toISOString().slice(0, 10)
  const filename = `spark-app-${sanitizedPrompt}-${timestamp}.zip`
  
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
