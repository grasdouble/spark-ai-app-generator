import { File, Folder } from '@phosphor-icons/react'
import type { GeneratedFile } from '@/types'
import { cn } from '@/lib/utils'

interface FileTreeProps {
  files: GeneratedFile[]
  selectedFile: string | null
  onSelectFile: (path: string) => void
}

export function FileTree({ files, selectedFile, onSelectFile }: FileTreeProps) {
  const organizedFiles = files.reduce((acc, file) => {
    const parts = file.path.split('/')
    const folder = parts.length > 1 ? parts[0] : 'root'
    if (!acc[folder]) {
      acc[folder] = []
    }
    acc[folder].push(file)
    return acc
  }, {} as Record<string, GeneratedFile[]>)

  return (
    <div className="py-2">
      {Object.entries(organizedFiles).map(([folder, folderFiles]) => (
        <div key={folder} className="mb-2">
          {folder !== 'root' && (
            <div className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-muted-foreground">
              <Folder size={16} weight="fill" />
              {folder}
            </div>
          )}
          <div className={folder !== 'root' ? 'pl-4' : ''}>
            {folderFiles.map(file => (
              <button
                key={file.path}
                onClick={() => onSelectFile(file.path)}
                className={cn(
                  'w-full flex items-center gap-2 px-4 py-2 text-sm hover:bg-accent/10 transition-colors',
                  selectedFile === file.path && 'bg-accent/20 text-accent font-medium'
                )}
              >
                <File size={16} weight={selectedFile === file.path ? 'fill' : 'regular'} />
                <span className="truncate">{file.path.split('/').pop()}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
