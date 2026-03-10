import { useState } from 'react'
import { File, Folder, FolderOpen, CaretRight } from '@phosphor-icons/react'
import type { GeneratedFile } from '@/types'
import { cn } from '@/lib/utils'

interface FileTreeProps {
  files: GeneratedFile[]
  selectedFile: string | null
  onSelectFile: (path: string) => void
}

interface TreeNode {
  name: string
  path: string
  type: 'file' | 'folder'
  children?: TreeNode[]
  file?: GeneratedFile
}

function buildTree(files: GeneratedFile[]): TreeNode[] {
  const root: TreeNode[] = []
  
  files.forEach(file => {
    const parts = file.path.split('/')
    let currentLevel = root
    
    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1
      const fullPath = parts.slice(0, index + 1).join('/')
      
      let existingNode = currentLevel.find(node => node.name === part)
      
      if (!existingNode) {
        existingNode = {
          name: part,
          path: fullPath,
          type: isFile ? 'file' : 'folder',
          children: isFile ? undefined : [],
          file: isFile ? file : undefined
        }
        currentLevel.push(existingNode)
      }
      
      if (!isFile && existingNode.children) {
        currentLevel = existingNode.children
      }
    })
  })
  
  return root
}

function TreeNodeComponent({
  node,
  selectedFile,
  onSelectFile,
  depth = 0
}: {
  node: TreeNode
  selectedFile: string | null
  onSelectFile: (path: string) => void
  depth?: number
}) {
  const [isOpen, setIsOpen] = useState(true)
  
  if (node.type === 'file') {
    return (
      <button
        onClick={() => onSelectFile(node.path)}
        className={cn(
          'w-full flex items-center gap-2 px-4 py-1.5 text-sm hover:bg-accent/10 transition-colors',
          selectedFile === node.path && 'bg-accent/20 text-accent font-medium'
        )}
        style={{ paddingLeft: `${depth * 16 + 16}px` }}
      >
        <File size={16} weight={selectedFile === node.path ? 'fill' : 'regular'} />
        <span className="truncate">{node.name}</span>
      </button>
    )
  }
  
  return (
    <div>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-2 px-4 py-1.5 text-sm hover:bg-accent/10 transition-colors text-muted-foreground"
        style={{ paddingLeft: `${depth * 16 + 16}px` }}
      >
        <CaretRight 
          size={12} 
          weight="bold"
          className={cn('transition-transform', isOpen && 'rotate-90')}
        />
        {isOpen ? <FolderOpen size={16} weight="fill" /> : <Folder size={16} weight="fill" />}
        <span className="font-medium">{node.name}</span>
      </button>
      {isOpen && node.children && (
        <div>
          {node.children.map(child => (
            <TreeNodeComponent
              key={child.path}
              node={child}
              selectedFile={selectedFile}
              onSelectFile={onSelectFile}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export function FileTree({ files, selectedFile, onSelectFile }: FileTreeProps) {
  const tree = buildTree(files)
  
  return (
    <div className="py-2">
      {tree.map(node => (
        <TreeNodeComponent
          key={node.path}
          node={node}
          selectedFile={selectedFile}
          onSelectFile={onSelectFile}
        />
      ))}
    </div>
  )
}
