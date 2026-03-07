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
   WRONG: (e<HTMLFormElement>) => {}
   CORRECT: const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {}
   CORRECT: const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {}
   CORRECT: (e: React.FormEvent<HTMLFormElement>) => {}

2. ❌ Arrow functions in JSX must use => not =:
   WRONG: <button onClick={() = doSomething()}>
   WRONG: <button onClick={() = className="..."> doSomething()}>
   WRONG: onClick={() = setOpen(true)}
   CORRECT: <button onClick={() => doSomething()}>
   CORRECT: onClick={() => setOpen(true)}

3. ❌ JSX attributes must be properly spaced:
   WRONG: <button onClick={handleClick}className="btn">
   WRONG: <div className="container"style={{color: 'red'}}>
   WRONG: <Input value={name}onChange={handleChange} />
   CORRECT: <button onClick={handleClick} className="btn">
   CORRECT: <div className="container" style={{color: 'red'}}>
   CORRECT: <Input value={name} onChange={handleChange} />

4. ❌ Self-closing tags must end with />:
   WRONG: <input type="text">
   WRONG: <br>
   WRONG: <Input>
   CORRECT: <input type="text" />
   CORRECT: <br />
   CORRECT: <Input />

5. ❌ JSX nesting rules - headings and paragraphs can ONLY contain inline elements:
   WRONG: <h1>Title<p>Text</p></h1>
   WRONG: <h1>Title<div>Text</div></h1>
   WRONG: <p>Text<div>More</div></p>
   WRONG: <label>Name<input /></label>
   CORRECT: <h1>Title</h1><p>Text</p>
   CORRECT: <div><h1>Title</h1><p>Text</p></div>
   CORRECT: <label>Name</label><input />

6. ❌ Every opening tag MUST have a matching closing tag with SAME tag name:
   WRONG: <h1>Title</p>
   WRONG: <Button>Click</button>
   WRONG: <div>Content</i>
   WRONG: <Button>Text</Button />
   CORRECT: <h1>Title</h1>
   CORRECT: <Button>Click</Button>
   CORRECT: <div>Content</div>
   CORRECT: <button>Text</button>

7. ❌ Missing or incorrect imports:
   - If code uses Input, Button, Card, etc. → MUST import from '@/components/ui/...'
   - If code uses useKV → MUST import from '@github/spark/hooks'
   - If code uses useState, useEffect → MUST import from 'react'
   - If code uses toast → MUST import from 'sonner'

8. ❌ Try-catch blocks must be complete:
   WRONG: try { code }
   WRONG: try { code } catch (e) {}
   CORRECT: try { code } catch (error) { handleError(error) }
   CORRECT: try { code } catch (error) { console.error(error) } finally { cleanup() }

9. ❌ Conditional JSX must not break syntax:
   WRONG: <div>{ condition && <Component> }</div>
   CORRECT: <div>{condition && <Component />}</div>
   CORRECT: <div>{condition ? <Component /> : null}</div>

YOUR TASK:
1. Scan the entire code for ALL of the above issues
2. FIX every issue you find
3. Return the COMPLETE corrected code
4. Ensure the code is valid TypeScript/TSX that will compile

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
- Do NOT truncate or abbreviate the code in fixedCode
- Preserve all comments, formatting, and whitespace while fixing errors`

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
    console.log(`Starting review pass ${passNumber}/${maxPasses}`)
    
    let hadFixesThisPass = false
    const reviewedFiles = []

    for (const file of currentFiles) {
      if (file.language === 'typescript' || file.language === 'tsx' || file.path.endsWith('.tsx') || file.path.endsWith('.ts')) {
        const review = await reviewCodeWithLLM(file.content, file.path, callLLM)
        
        if (review.hasErrors && review.fixedCode) {
          console.log(`Pass ${passNumber}: Fixed ${review.issues.length} issue(s) in ${file.path}`)
          reviewedFiles.push({
            ...file,
            content: review.fixedCode
          })
          fixedFiles.add(file.path)
          totalIssues += review.issues.length
          hadFixesThisPass = true
        } else {
          reviewedFiles.push(file)
        }
      } else {
        reviewedFiles.push(file)
      }
    }

    currentFiles = reviewedFiles

    if (!hadFixesThisPass) {
      console.log(`No issues found in pass ${passNumber}. Code is clean.`)
      break
    }
  }

  return {
    files: currentFiles,
    totalIssues,
    fixedFiles: Array.from(fixedFiles),
    passes: passNumber
  }
}
