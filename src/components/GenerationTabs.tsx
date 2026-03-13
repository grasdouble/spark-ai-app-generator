import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable'
import { Code, Eye, ClockCounterClockwise, SplitHorizontal, DownloadSimple, FileCode } from '@phosphor-icons/react'
import { FileTree } from '@/components/FileTree'
import { CodeViewer } from '@/components/CodeViewer'
import { LivePreview } from '@/components/LivePreview'
import { RefinementHistory } from '@/components/RefinementHistory'
import { TokenBadge } from '@/components/TokenBadge'
import { targetFromGeneration } from '@/components/RawResponseEditor'
import type { RawResponseEditorTarget } from '@/components/RawResponseEditor'
import type { Generation, RefinementHistoryItem } from '@/types'

interface GenerationTabsProps {
  currentGeneration: Generation
  activeTab: string
  onTabChange: (tab: string) => void
  selectedFile: string | null
  onSelectFile: (path: string) => void
  onFileEdit: (path: string, content: string) => void
  onExport: () => void
  isGenerating: boolean
  isReplaying: boolean
  activeHistoryItemId: string | null
  onRollback: (item: RefinementHistoryItem, index: number) => void
  onOpenRawEditor: (target: RawResponseEditorTarget) => void
  setRawEditorTarget: (target: RawResponseEditorTarget | null) => void
}

export function GenerationTabs({
  currentGeneration,
  activeTab,
  onTabChange,
  selectedFile,
  onSelectFile,
  onFileEdit,
  onExport,
  isGenerating,
  isReplaying,
  activeHistoryItemId,
  onRollback,
  onOpenRawEditor,
  setRawEditorTarget,
}: GenerationTabsProps) {
  return (
    <Tabs value={activeTab} onValueChange={onTabChange}>
      <div className="flex items-center justify-between mb-4">
        <TabsList className="grid w-full max-w-2xl grid-cols-4">
          <TabsTrigger value="code">
            <Code size={18} weight="duotone" className="mr-2" />
            Code
          </TabsTrigger>
          <TabsTrigger value="preview">
            <Eye size={18} weight="duotone" className="mr-2" />
            Preview
          </TabsTrigger>
          <TabsTrigger value="split">
            <SplitHorizontal size={18} weight="duotone" className="mr-2" />
            Split
          </TabsTrigger>
          <TabsTrigger value="history">
            <ClockCounterClockwise size={18} weight="duotone" className="mr-2" />
            History
          </TabsTrigger>
        </TabsList>

        <div className="flex items-center gap-2 ml-4">
          {currentGeneration.sessionTokenUsage && (
            <TokenBadge usage={currentGeneration.sessionTokenUsage} />
          )}
          {currentGeneration.rawResponse && (
            <Button
              variant="outline"
              onClick={() => {
                const target = targetFromGeneration(currentGeneration)
                if (target) setRawEditorTarget(target)
              }}
              disabled={isGenerating || isReplaying}
              title="Inspect and replay the raw LLM response"
            >
              <FileCode size={18} weight="bold" className="mr-2" />
              Raw response
            </Button>
          )}
          <Button onClick={onExport} variant="outline">
            <DownloadSimple size={18} weight="bold" className="mr-2" />
            Export ZIP
          </Button>
        </div>
      </div>

      <TabsContent value="code" className="mt-6">
        <Card className="overflow-hidden">
          <ResizablePanelGroup direction="horizontal" className="h-[700px]">
            <ResizablePanel defaultSize={25} minSize={15} maxSize={40}>
              <div className="bg-card/50 flex flex-col h-full">
                <div className="p-4 border-b border-border shrink-0">
                  <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
                    <Code size={16} weight="duotone" />
                    Files
                  </h3>
                </div>
                <ScrollArea className="flex-1">
                  <FileTree
                    files={currentGeneration.files}
                    selectedFile={selectedFile}
                    onSelectFile={onSelectFile}
                  />
                </ScrollArea>
              </div>
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={75}>
              <div className="flex-1 min-w-0 overflow-hidden flex flex-col h-full">
                {selectedFile ? (
                  <CodeViewer
                    file={currentGeneration.files.find(f => f.path === selectedFile)!}
                    onSave={(newContent) => onFileEdit(selectedFile, newContent)}
                  />
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground">
                    Select a file to view its contents
                  </div>
                )}
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </Card>
      </TabsContent>

      <TabsContent value="preview" className="mt-6">
        <Card className="overflow-hidden h-[700px]">
          <LivePreview files={currentGeneration.files} />
        </Card>
      </TabsContent>

      <TabsContent value="split" className="mt-6">
        <div className="grid lg:grid-cols-2 gap-4 h-[700px]">
          <Card className="overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-border bg-card/50">
              <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
                <Code size={18} weight="duotone" />
                Code
              </h3>
            </div>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="shrink-0 max-h-[200px] overflow-y-auto border-b border-border">
                <FileTree
                  files={currentGeneration.files}
                  selectedFile={selectedFile}
                  onSelectFile={onSelectFile}
                />
              </div>
              <div className="flex-1 min-h-0 overflow-hidden">
                {selectedFile ? (
                  <CodeViewer
                    file={currentGeneration.files.find(f => f.path === selectedFile)!}
                    onSave={(newContent) => onFileEdit(selectedFile, newContent)}
                  />
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground">
                    Select a file to view its contents
                  </div>
                )}
              </div>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <LivePreview files={currentGeneration.files} />
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="history" className="mt-6">
        <RefinementHistory
          items={currentGeneration.refinementHistory || []}
          activeItemId={activeHistoryItemId ?? currentGeneration.refinementHistory?.at(-1)?.id}
          onNavigate={onRollback}
          onOpenRawEditor={onOpenRawEditor}
        />
      </TabsContent>
    </Tabs>
  )
}
