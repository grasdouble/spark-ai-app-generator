import { buildReviewPrompt } from '@/lib/prompt-builders'
import { extractJSON } from '@/lib/response-parser'

export interface CodeReviewIssue {
  file: string
  line?: number
  severity: 'error' | 'warning'
  message: string
  suggestion?: string
}

export interface CodeReviewResult {
  hasErrors: boolean
  issues: CodeReviewIssue[]
  fixedCode?: string
  reviewSkipped?: boolean
}

function autoFixCommonSyntaxErrors(code: string, filePath: string): {
  fixed: string
  issues: CodeReviewIssue[]
} {
  const issues: CodeReviewIssue[] = []
  let fixed = code

  // Fix: (e<HTMLInputElement>) => becomes (e: React.ChangeEvent<HTMLInputElement>) =>
  fixed = fixed.replace(/\(\s*e\s*<\s*(HTML\w+)\s*>\s*\)/g, (match, elementType) => {
    issues.push({
      file: filePath,
      severity: 'error',
      message: `Invalid event handler syntax: ${match}`,
      suggestion: `Use (e: React.ChangeEvent<${elementType}>) or appropriate event type`
    })
    return `(e: React.ChangeEvent<${elementType}>)`
  })

  // Fix: (e<HTMLInputElement | HTMLTextAreaElement>) => becomes (e: React.ChangeEvent<...>) =>
  fixed = fixed.replace(/\(\s*e\s*<\s*(HTML\w+)\s*\|\s*(HTML\w+)\s*>\s*\)/g, (match, type1, type2) => {
    issues.push({
      file: filePath,
      severity: 'error',
      message: `Invalid event handler syntax: ${match}`,
      suggestion: `Use (e: React.ChangeEvent<${type1} | ${type2}>)`
    })
    return `(e: React.ChangeEvent<${type1} | ${type2}>)`
  })

  // Fix: Arrow function with = instead of =>
  // Pattern: onClick={() = instead of onClick={() =>
  fixed = fixed.replace(/onClick=\{([^}]*)\(\s*\)\s*=\s+/g, (match, prefix) => {
    issues.push({
      file: filePath,
      severity: 'error',
      message: `Invalid arrow function in onClick: ${match}`,
      suggestion: 'Use onClick={() => instead of onClick={() ='
    })
    return `onClick={${prefix}() => `
  })

  fixed = fixed.replace(/onChange=\{([^}]*)\(\s*\)\s*=\s+/g, (match, prefix) => {
    issues.push({
      file: filePath,
      severity: 'error',
      message: `Invalid arrow function in onChange: ${match}`,
      suggestion: 'Use onChange={() => instead of onChange={() ='
    })
    return `onChange={${prefix}() => `
  })

  fixed = fixed.replace(/onSubmit=\{([^}]*)\(\s*\)\s*=\s+/g, (match, prefix) => {
    issues.push({
      file: filePath,
      severity: 'error',
      message: `Invalid arrow function in onSubmit: ${match}`,
      suggestion: 'Use onSubmit={() => instead of onSubmit={() ='
    })
    return `onSubmit={${prefix}() => `
  })

  // Additional fix for inline arrow functions with = instead of =>
  fixed = fixed.replace(/\{([^}]*)\(\s*\)\s*=\s+className=/g, (match, prefix) => {
    issues.push({
      file: filePath,
      severity: 'error',
      message: `Invalid arrow function syntax: ${match}`,
      suggestion: 'Use () => not () = followed by className'
    })
    return `{${prefix}() => `
  })

  // Fix: Missing space between JSX attributes with {}
  fixed = fixed.replace(/(\w+)=\{([^}]+)\}(\w+)=/g, (match, attr1, value, attr2) => {
    issues.push({
      file: filePath,
      severity: 'error',
      message: `Missing space between JSX attributes: ${match}`,
      suggestion: `Add space: ${attr1}={${value}} ${attr2}=`
    })
    return `${attr1}={${value}} ${attr2}=`
  })

  // Fix: Missing space between JSX attributes with ""
  fixed = fixed.replace(/(\w+)="([^"]+)"(\w+)=/g, (match, attr1, value, attr2) => {
    issues.push({
      file: filePath,
      severity: 'error',
      message: `Missing space between JSX attributes: ${match}`,
      suggestion: `Add space: ${attr1}="${value}" ${attr2}=`
    })
    return `${attr1}="${value}" ${attr2}=`
  })

  // Fix: Self-closing tags missing />
  const selfClosingPattern = /<(input|br|hr|img|meta|link|Input|Separator)\s+([^>]*[^/])>/gi
  fixed = fixed.replace(selfClosingPattern, (match, tag, attrs) => {
    if (!match.endsWith('/>')) {
      issues.push({
        file: filePath,
        severity: 'error',
        message: `Self-closing tag ${tag} must end with />`,
        suggestion: `<${tag} ${attrs} />`
      })
      return `<${tag} ${attrs.trim()} />`
    }
    return match
  })

  return { fixed, issues }
}

export async function reviewCodeWithLLM(
  code: string,
  filePath: string,
  callLLM: (prompt: string, large: boolean) => Promise<string>
): Promise<CodeReviewResult> {
  try {
    const reviewPrompt = buildReviewPrompt({ code, filePath })

    const result = await callLLM(reviewPrompt, false)
    const parsed = JSON.parse(extractJSON(result)) as CodeReviewResult

    return {
      hasErrors: parsed.hasErrors || false,
      issues: parsed.issues || [],
      fixedCode: parsed.fixedCode || undefined
    }
  } catch (error) {
    console.error('Code review failed:', error)
    return {
      hasErrors: false,
      issues: [],
      fixedCode: undefined,
      reviewSkipped: true,
    }
  }
}

export async function reviewGeneratedFiles(
  files: Array<{ path: string; content: string; language: string }>,
  callLLM: (prompt: string, large: boolean) => Promise<string>,
  maxPasses: number = 3
): Promise<{
  files: Array<{ path: string; content: string; language: string }>
  totalIssues: number
  fixedFiles: string[]
  passes: number
}> {
  const fixedFiles: Set<string> = new Set()
  let totalIssues = 0
  let currentFiles = [...files]
  let passNumber = 0

  for (passNumber = 1; passNumber <= maxPasses; passNumber++) {
    console.debug(`Starting review pass ${passNumber}/${maxPasses}`)
    
    let hadFixesThisPass = false
    const reviewedFiles: Array<{ path: string; content: string; language: string }> = []

    for (const file of currentFiles) {
      if (file.language === 'typescript' || file.language === 'tsx' || file.path.endsWith('.tsx') || file.path.endsWith('.ts')) {
        const autoFix = autoFixCommonSyntaxErrors(file.content, file.path)
        
        if (autoFix.issues.length > 0) {
          console.debug(`Pass ${passNumber}: Auto-fixed ${autoFix.issues.length} issue(s) in ${file.path}`)
          totalIssues += autoFix.issues.length
          fixedFiles.add(file.path)
          hadFixesThisPass = true
        }
        
        const codeToReview = autoFix.issues.length > 0 ? autoFix.fixed : file.content
        const review = await reviewCodeWithLLM(codeToReview, file.path, callLLM)
        
        if (review.hasErrors && review.fixedCode) {
          console.debug(`Pass ${passNumber}: LLM fixed ${review.issues.length} additional issue(s) in ${file.path}`)
          reviewedFiles.push({
            ...file,
            content: review.fixedCode
          })
          fixedFiles.add(file.path)
          totalIssues += review.issues.length
          hadFixesThisPass = true
        } else if (autoFix.issues.length > 0) {
          reviewedFiles.push({
            ...file,
            content: autoFix.fixed
          })
        } else {
          reviewedFiles.push(file)
        }
      } else {
        reviewedFiles.push(file)
      }
    }

    currentFiles = reviewedFiles

    if (!hadFixesThisPass) {
      console.debug(`No issues found in pass ${passNumber}. Code is clean.`)
      break
    }
  }

  return {
    files: currentFiles,
    totalIssues,
    fixedFiles: Array.from(fixedFiles),
    passes: Math.min(passNumber, maxPasses),
  }
}
