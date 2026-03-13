import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Sparkle, Key } from '@phosphor-icons/react'
import type { ProviderType } from '@/providers/types'
import { readCredentialForProvider, clearSessionForProvider } from '@/lib/session'

interface LoginScreenProps {
  enabledProviders: Array<{
    info: {
      type: ProviderType
      name: string
      credentialLabel: string
      credentialPlaceholder: string
      credentialHint: string
    }
    authenticate: (cred: string) => Promise<unknown>
  }>
  loginInputs: Record<ProviderType, string>
  onLoginInputChange: (provider: ProviderType, value: string) => void
  onConnect: (provider: ProviderType) => void
  onConnectWithCredential: (cred: string, provider: ProviderType, silent?: boolean) => void
  onForget: (provider: ProviderType) => void
  isConnecting: boolean
  connectingProvider: ProviderType | null
  /** Incrementing version counter — triggers re-render when stored credentials change */
  storedCredsVersion: number
}

export function LoginScreen({
  enabledProviders,
  loginInputs,
  onLoginInputChange,
  onConnect,
  onConnectWithCredential,
  onForget,
  isConnecting,
  connectingProvider,
}: LoginScreenProps) {
  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-8 text-center space-y-6 glow-accent">
        <div className="flex justify-center">
          <div className="w-16 h-16 bg-accent rounded-full flex items-center justify-center">
            <Sparkle size={32} weight="duotone" className="text-accent-foreground" />
          </div>
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">Spark</h1>
          <p className="text-muted-foreground">AI-powered application generator</p>
        </div>

        <Tabs defaultValue={enabledProviders[0].info.type}>
          <TabsList className="w-full">
            {enabledProviders.map(provider => (
              <TabsTrigger key={provider.info.type} value={provider.info.type} className="flex-1">
                {provider.info.name}
              </TabsTrigger>
            ))}
          </TabsList>

          {enabledProviders.map(provider => {
            const savedCred = readCredentialForProvider(provider.info.type)
            const isThisConnecting = connectingProvider === provider.info.type

            return (
              <TabsContent key={provider.info.type} value={provider.info.type} className="mt-4">
                {savedCred ? (
                  <div className="space-y-3 text-left">
                    <p className="text-sm text-muted-foreground">
                      A credential is already saved for {provider.info.name}.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        className="flex-1 gradient-accent"
                        size="lg"
                        disabled={isConnecting}
                        onClick={() => onConnectWithCredential(savedCred, provider.info.type, false)}
                      >
                        {isThisConnecting ? (
                          <>
                            <div className="w-4 h-4 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
                            Connecting…
                          </>
                        ) : (
                          <>
                            <Key size={18} weight="bold" className="mr-2" />
                            Connect
                          </>
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        size="lg"
                        disabled={isConnecting}
                        onClick={() => onForget(provider.info.type)}
                      >
                        Forget
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 text-left">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">{provider.info.credentialLabel}</label>
                      <Input
                        type="password"
                        placeholder={provider.info.credentialPlaceholder}
                        value={loginInputs[provider.info.type]}
                        onChange={(e) => onLoginInputChange(provider.info.type, e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && onConnect(provider.info.type)}
                        autoFocus
                      />
                      <p className="text-xs text-muted-foreground">{provider.info.credentialHint}</p>
                    </div>
                    <Button
                      className="w-full gradient-accent"
                      size="lg"
                      disabled={isConnecting || !loginInputs[provider.info.type].trim()}
                      onClick={() => onConnect(provider.info.type)}
                    >
                      {isThisConnecting ? (
                        <>
                          <div className="w-4 h-4 border-2 border-accent-foreground/20 border-t-accent-foreground rounded-full animate-spin mr-2" />
                          Connecting…
                        </>
                      ) : (
                        <>
                          <Key size={18} weight="bold" className="mr-2" />
                          Connect with {provider.info.credentialLabel}
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </TabsContent>
            )
          })}
        </Tabs>
      </Card>
    </div>
  )
}
