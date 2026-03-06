import Prism from 'prismjs'
import 'prismjs/components/prism-typescript'
import 'prismjs/components/prism-jsx'
import 'prismjs/components/prism-tsx'
import 'prismjs/components/prism-css'
import 'prismjs/components/prism-json'
import 'prismjs/components/prism-markdown'
import 'prismjs/components/prism-bash'

const languageMap: Record<string, string> = {
  typescript: 'typescript',
  tsx: 'tsx',
  ts: 'typescript',
  javascript: 'javascript',
  jsx: 'jsx',
  js: 'javascript',
  css: 'css',
  html: 'markup',
  json: 'json',
  markdown: 'markdown',
  md: 'markdown',
  bash: 'bash',
  sh: 'bash',
}

export function highlightCode(code: string, language: string): string {
  const prismLanguage = languageMap[language.toLowerCase()] || 'typescript'
  
  try {
    if (Prism.languages[prismLanguage]) {
      return Prism.highlight(code, Prism.languages[prismLanguage], prismLanguage)
    }
  } catch (error) {
    console.error('Syntax highlighting error:', error)
  }
  
  return code
}
