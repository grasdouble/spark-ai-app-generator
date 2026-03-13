import { Card } from '@/components/ui/card'
import { Sparkle } from '@phosphor-icons/react'
import { GenerationLoader } from '@/components/GenerationLoader'
import { RawResponseEditor } from '@/components/RawResponseEditor'
import { LoginScreen } from '@/components/LoginScreen'
import { AppHeader } from '@/components/AppHeader'
import { PromptCard } from '@/components/PromptCard'
import { RefinementPanel } from '@/components/RefinementPanel'
import { GenerationTabs } from '@/components/GenerationTabs'
import { useAuth, ENABLED_PROVIDERS } from '@/hooks/use-auth'
import { useGenerationHistory } from '@/hooks/use-generation-history'
import { useProjectState } from '@/hooks/use-project-state'

export default function App() {
  const auth = useAuth()
  const history = useGenerationHistory(auth.user)
  const project = useProjectState(auth, history)

  if (!auth.user) {
    void auth.storedCredsVersion
    return (
      <LoginScreen
        enabledProviders={ENABLED_PROVIDERS}
        loginInputs={auth.loginInputs}
        onLoginInputChange={(provider, value) =>
          auth.setLoginInputs(prev => ({ ...prev, [provider]: value }))
        }
        onConnect={auth.handleConnectProvider}
        onConnectWithCredential={auth.connectWithCredential}
        onForget={auth.handleForget}
        isConnecting={auth.isConnecting}
        connectingProvider={auth.connectingProvider}
        storedCredsVersion={auth.storedCredsVersion}
      />
    )
  }

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        user={auth.user}
        generations={history.generations}
        currentGeneration={project.currentGeneration}
        isGenerating={project.isGenerating}
        enabledProviders={ENABLED_PROVIDERS}
        onNewProject={() => project.resetProject()}
        onViewGeneration={project.handleViewGeneration}
        onDeleteGeneration={(id) =>
          history.handleDeleteGeneration(id, project.currentGeneration?.id, project.resetProject)
        }
        onPinGeneration={history.handlePinGeneration}
        onClearHistory={() => history.handleClearHistory(project.currentGeneration, project.resetProject)}
        onSwitchProvider={(type) => auth.handleSwitchProvider(type, project.resetProject)}
        onDisconnect={() => auth.handleDisconnect(project.resetProject)}
      />

      <main className="flex-1 container mx-auto px-4 py-6 space-y-6">
        <PromptCard
          prompt={project.prompt}
          onPromptChange={project.setPrompt}
          onGenerate={project.handleGenerate}
          isGenerating={project.isGenerating}
          isLoadingTemplate={project.isLoadingTemplate}
          modelConfigs={auth.modelConfigs}
          selectedConfigId={auth.selectedConfigId}
          onConfigChange={auth.setSelectedConfigId}
          isLoadingConfigs={auth.isLoadingConfigs}
        />

        {project.isGenerating && (
          <GenerationLoader
            mode={project.currentGeneration ? 'refine' : 'generate'}
            rateLimitRetryAt={project.rateLimitRetryAt}
            onCancel={project.rateLimitRetryAt != null ? project.cancelGeneration : undefined}
          />
        )}

        {project.currentGeneration && (
          <RefinementPanel
            currentGeneration={project.currentGeneration}
            refinementInput={project.refinementInput}
            onRefinementInputChange={project.setRefinementInput}
            onRefine={project.handleRefine}
            isGenerating={project.isGenerating}
            suggestions={project.suggestions}
            isLoadingSuggestions={project.isLoadingSuggestions}
            onApplySuggestion={project.handleApplySuggestion}
            onRegenerateSuggestions={() => {
              project.setSuggestions([])
              project.generateSuggestions(project.currentGeneration!)
            }}
            setSuggestions={project.setSuggestions}
          />
        )}

        {project.currentGeneration && (
          <GenerationTabs
            currentGeneration={project.currentGeneration}
            activeTab={project.activeTab}
            onTabChange={project.setActiveTab}
            selectedFile={project.selectedFile}
            onSelectFile={project.setSelectedFile}
            onFileEdit={project.handleFileEdit}
            onExport={project.handleExport}
            isGenerating={project.isGenerating}
            isReplaying={project.isReplaying}
            activeHistoryItemId={project.activeHistoryItemId}
            onRollback={project.handleRollback}
            onOpenRawEditor={project.setRawEditorTarget}
            setRawEditorTarget={project.setRawEditorTarget}
          />
        )}

        {!project.currentGeneration && !project.isGenerating && (
          <Card className="p-12 text-center space-y-4">
            <Sparkle size={64} weight="duotone" className="mx-auto text-muted-foreground animate-pulse-glow" />
            <div className="space-y-2">
              <h3 className="text-xl font-semibold">Ready to create</h3>
              <p className="text-muted-foreground max-w-md mx-auto">
                Enter a description above and click Generate to create your application with AI
              </p>
            </div>
          </Card>
        )}
      </main>

      <RawResponseEditor
        open={project.rawEditorTarget !== null}
        onOpenChange={(open) => { if (!open) project.setRawEditorTarget(null) }}
        target={project.rawEditorTarget}
        onReplay={project.replayResponse}
        isReplaying={project.isReplaying}
      />
    </div>
  )
}
