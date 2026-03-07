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
}

export async function reviewCodeWithLLM(
  code: string,
  filePath: string,
  callLLM: (prompt: string, large: boolean) => Promise<string>
): Promise<CodeReviewResult> {
  try {
    const reviewPrompt = `You are a code reviewer specialized in React/TypeScript. Review the following code and identify syntax errors.

File: ${filePath}

Code:
\`\`\`typescript
${code}
\`\`\`

Check for these common issues:
1. Event handler syntax: MUST use (e: React.EventType<HTMLElement>) NOT (e<HTMLElement>)
2. Arrow function syntax in JSX: MUST use => NOT =
3. JSX attribute spacing: Each attribute must be separated with spaces
4. Self-closing tags: Must end with />
5. JSX nesting: No <p> or <div> inside <h1>-<h6>, no block elements in <p>
6. Matching tags: All opening tags must have matching closing tags with SAME tag name
7. Missing imports: All components/hooks must be imported
8. Label/input structure: <label> cannot wrap <input>

Return a JSON object with this structure:
{
  "hasErrors": boolean,
  "issues": [
    {
      "line": number (optional),
      "severity": "error" | "warning",
      "message": "description of the issue",
      "suggestion": "how to fix it (optional)"
    }
  ],
  "fixedCode": "complete fixed code if errors were found, null otherwise"
}

If no errors are found, set hasErrors to false and fixedCode to null.
If errors are found, provide the complete corrected code in fixedCode.`

    const result = await callLLM(reviewPrompt, false)
    const parsed = JSON.parse(result) as CodeReviewResult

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
      fixedCode: undefined
    }
  }
}

export async function reviewGeneratedFiles(
  files: Array<{ path: string; content: string; language: string }>,
  callLLM: (prompt: string, large: boolean) => Promise<string>
): Promise<{
  files: Array<{ path: string; content: string; language: string }>
  totalIssues: number
  fixedFiles: string[]
}> {
  const fixedFiles: string[] = []
  let totalIssues = 0
  const reviewedFiles = []

  for (const file of files) {
    if (file.language === 'typescript' || file.language === 'tsx' || file.path.endsWith('.tsx') || file.path.endsWith('.ts')) {
      const review = await reviewCodeWithLLM(file.content, file.path, callLLM)
      
      if (review.hasErrors && review.fixedCode) {
        console.log(`Fixed ${review.issues.length} issues in ${file.path}`)
        reviewedFiles.push({
          ...file,
          content: review.fixedCode
        })
        fixedFiles.push(file.path)
        totalIssues += review.issues.length
      } else {
        reviewedFiles.push(file)
      }
    } else {
      reviewedFiles.push(file)
    }
  }

  return {
    files: reviewedFiles,
    totalIssues,
    fixedFiles
  }
}
