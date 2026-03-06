export interface GitHubUser {
  login: string
  avatar_url: string
  name: string
  email?: string
  pat?: string
  authMethod: 'oauth' | 'pat'
}

export interface GeneratedFile {
  path: string
  content: string
  language: string
}

export interface Generation {
  id: string
  prompt: string
  files: GeneratedFile[]
  timestamp: number
  suggestions?: string[]
}

export interface Suggestion {
  id: string
  title: string
  description: string
}
