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
    const reviewPrompt = `You are a code reviewer and fixer specialized in React/TypeScript. Your job is to identify AND FIX syntax errors in the code.

File: ${filePath}

Code:
\`\`\`typescript
${code}
\`\`\`

CRITICAL SYNTAX RULES TO CHECK AND FIX:

1. ❌ Event handler syntax (e<Type>) is INVALID:
   WRONG: const handleClick = (e<HTMLButtonElement>) => {}
   WRONG: const handleChange = (e<HTMLInputElement>) => {}
   CORRECT: const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {}
   CORRECT: const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {}

2. ❌ Arrow functions in JSX must use => not =:
   WRONG: <button onClick={() = doSomething()}>
   WRONG: <button onClick={() = className="..."> doSomething()}>
   CORRECT: <button onClick={() => doSomething()}>

3. ❌ JSX attributes must be properly spaced:
   WRONG: <button onClick={handleClick}className="btn">
   WRONG: <div className="container"style={{color: 'red'}}>
   CORRECT: <button onClick={handleClick} className="btn">
   CORRECT: <div className="container" style={{color: 'red'}}>

4. ❌ Self-closing tags must end with />:
   WRONG: <input type="text">
   WRONG: <br>
   CORRECT: <input type="text" />
   CORRECT: <br />

5. ❌ JSX nesting rules - headings and paragraphs can ONLY contain inline elements:
   WRONG: <h1>Title<p>Text</p></h1>
   WRONG: <h1>Title<div>Text</div></h1>
   WRONG: <p>Text<div>More</div></p>
   CORRECT: <h1>Title</h1><p>Text</p>
   CORRECT: <div><h1>Title</h1><p>Text</p></div>

6. ❌ Every opening tag MUST have a matching closing tag with SAME tag name:
   WRONG: <h1>Title</p>
   WRONG: <Button>Click</button>
   WRONG: <div>Content</i>
   CORRECT: <h1>Title</h1>
   CORRECT: <Button>Click</Button>
   CORRECT: <div>Content</div>

7. ❌ Labels cannot wrap inputs:
   WRONG: <label>Name<input /></label>
   CORRECT: <label>Name</label><input />

8. ❌ Missing imports - check for:
   - Components used but not imported (Input, Button, Card, etc.)
   - Hooks used but not imported (useKV from '@github/spark/hooks')
   - React hooks (useState, useEffect from 'react')

YOUR TASK:
1. Scan the entire code for ALL of the above issues
2. FIX every issue you find
3. Return the COMPLETE corrected code

Return ONLY a valid JSON object with this EXACT structure:
{
  "hasErrors": true/false,
  "issues": [
    {
      "line": 10,
      "severity": "error",
      "message": "Event handler uses invalid syntax (e<Type>)",
      "suggestion": "Change to (e: React.ChangeEvent<HTMLInputElement>)"
    }
  ],
  "fixedCode": "THE COMPLETE CORRECTED CODE HERE - include ALL lines, not just the changed parts"
}

IMPORTANT:
- If hasErrors is true, fixedCode MUST contain the COMPLETE corrected code
- fixedCode should be null ONLY if hasErrors is false
- fixedCode must be a string with the entire file content, properly escaped for JSON
- Do NOT truncate or abbreviate the code in fixedCode`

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
