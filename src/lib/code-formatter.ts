export interface FormattingResult {
  code: string
  fixed: boolean
  issues: string[]
}

export function formatAndFixCode(code: string, language: string): FormattingResult {
  const issues: string[] = []
  let fixedCode = code
  let fixed = false

  if (language === 'typescript' || language === 'tsx' || language === 'javascript' || language === 'jsx') {
    const fixes = [
      fixEventHandlerTypes,
      fixGenericSyntax,
      fixMissingImports,
      fixJSXNesting,
      fixNestedComponents,
      fixMismatchedClosingTags,
      fixMalformedJSX,
      fixIncorrectArrowFunctions,
      fixTypeAnnotations,
      fixComponentNesting,
      fixMultipleNestedElements,
    ]

    for (const fix of fixes) {
      const result = fix(fixedCode)
      if (result.fixed) {
        fixedCode = result.code
        fixed = true
        issues.push(...result.issues)
      }
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixEventHandlerTypes(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const patterns = [
    {
      regex: /\(e<HTML(\w+)Element>\)/g,
      replacement: '(e: React.ChangeEvent<HTML$1Element>)',
      issue: 'Fixed incorrect event handler generic syntax'
    },
    {
      regex: /\(event<HTML(\w+)Element>\)/g,
      replacement: '(event: React.ChangeEvent<HTML$1Element>)',
      issue: 'Fixed incorrect event handler generic syntax'
    },
    {
      regex: /\(e<React\.ChangeEvent<HTML(\w+)Element>>\)/g,
      replacement: '(e: React.ChangeEvent<HTML$1Element>)',
      issue: 'Fixed double generic syntax'
    },
    {
      regex: /\(e\s*:\s*ChangeEvent<HTML(\w+)Element>\)/g,
      replacement: '(e: React.ChangeEvent<HTML$1Element>)',
      issue: 'Added React namespace to ChangeEvent'
    },
    {
      regex: /\(e\s*:\s*FormEvent<HTML(\w+)Element>\)/g,
      replacement: '(e: React.FormEvent<HTML$1Element>)',
      issue: 'Added React namespace to FormEvent'
    },
    {
      regex: /\(e\s*:\s*MouseEvent<HTML(\w+)Element>\)/g,
      replacement: '(e: React.MouseEvent<HTML$1Element>)',
      issue: 'Added React namespace to MouseEvent'
    },
  ]

  for (const pattern of patterns) {
    if (pattern.regex.test(fixedCode)) {
      fixedCode = fixedCode.replace(pattern.regex, pattern.replacement)
      issues.push(pattern.issue)
      fixed = true
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixGenericSyntax(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const genericTypeInParens = /\((\w+)<([^)>]+)>\)/g
  const matches = [...fixedCode.matchAll(genericTypeInParens)]
  
  for (const match of matches) {
    const paramName = match[1]
    const typeName = match[2]
    
    if (!typeName.includes(':') && !typeName.includes('=')) {
      const replacement = `(${paramName}: ${typeName})`
      fixedCode = fixedCode.replace(match[0], replacement)
      issues.push(`Fixed generic syntax: ${match[0]} → ${replacement}`)
      fixed = true
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixMissingImports(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const imports: string[] = []
  const importSection: string[] = []

  const existingImports = fixedCode.match(/^import\s+.+$/gm) || []
  const importEnd = existingImports.length > 0 
    ? fixedCode.indexOf(existingImports[existingImports.length - 1]) + existingImports[existingImports.length - 1].length
    : 0

  const hasReactImport = /import.*React.*from\s+['"]react['"]/.test(fixedCode)
  const hasUseState = /useState/.test(fixedCode)
  const hasUseEffect = /useEffect/.test(fixedCode)
  const hasUseRef = /useRef/.test(fixedCode)
  const hasUseCallback = /useCallback/.test(fixedCode)
  const hasUseMemo = /useMemo/.test(fixedCode)
  
  if (!hasReactImport && (hasUseState || hasUseEffect || hasUseRef || hasUseCallback || hasUseMemo)) {
    const hooks: string[] = []
    if (hasUseState) hooks.push('useState')
    if (hasUseEffect) hooks.push('useEffect')
    if (hasUseRef) hooks.push('useRef')
    if (hasUseCallback) hooks.push('useCallback')
    if (hasUseMemo) hooks.push('useMemo')
    
    imports.push(`import { ${hooks.join(', ')} } from 'react'`)
    issues.push(`Added missing React hooks import: ${hooks.join(', ')}`)
    fixed = true
  }

  const hasUseKV = /\buseKV\b/.test(fixedCode)
  const hasUseKVImport = /import.*useKV.*from\s+['"]@github\/spark\/hooks['"]/.test(fixedCode)
  
  if (hasUseKV && !hasUseKVImport) {
    imports.push(`import { useKV } from '@github/spark/hooks'`)
    issues.push('Added missing useKV import')
    fixed = true
  }

  const hasToast = /\btoast\.\w+/.test(fixedCode)
  const hasToastImport = /import.*toast.*from\s+['"]sonner['"]/.test(fixedCode)
  
  if (hasToast && !hasToastImport) {
    imports.push(`import { toast } from 'sonner'`)
    issues.push('Added missing toast import')
    fixed = true
  }

  const componentRegex = /\b(Button|Card|Input|Textarea|Select|SelectContent|SelectItem|SelectTrigger|SelectValue|Dialog|DialogContent|DialogHeader|DialogTitle|DialogDescription|DialogFooter|Sheet|SheetContent|SheetHeader|SheetTitle|SheetDescription|Popover|PopoverContent|PopoverTrigger|DropdownMenu|DropdownMenuContent|DropdownMenuItem|DropdownMenuTrigger|Tabs|TabsList|TabsTrigger|TabsContent|Badge|Avatar|AvatarImage|AvatarFallback|ScrollArea|Separator)\b/g
  const componentMatches = [...new Set([...fixedCode.matchAll(componentRegex)].map(m => m[1]))]
  
  const componentImports: { [key: string]: string[] } = {}
  
  for (const comp of componentMatches) {
    const kebabCase = comp.replace(/([A-Z])/g, '-$1').toLowerCase().slice(1)
    const importPath = `@/components/ui/${kebabCase}`
    
    const hasImport = new RegExp(`import.*${comp}.*from\\s+['"]${importPath.replace(/[/]/g, '\\/')}['"]`).test(fixedCode)
    
    if (!hasImport) {
      if (!componentImports[importPath]) {
        componentImports[importPath] = []
      }
      componentImports[importPath].push(comp)
    }
  }

  for (const [path, comps] of Object.entries(componentImports)) {
    imports.push(`import { ${comps.join(', ')} } from '${path}'`)
    issues.push(`Added missing component imports: ${comps.join(', ')}`)
    fixed = true
  }

  if (imports.length > 0) {
    importSection.push(...imports)
    importSection.push('')
    
    if (importEnd > 0) {
      fixedCode = fixedCode.slice(0, importEnd) + '\n' + importSection.join('\n') + fixedCode.slice(importEnd)
    } else {
      fixedCode = importSection.join('\n') + fixedCode
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixJSXNesting(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const blockElements = ['div', 'p', 'section', 'article', 'header', 'footer', 'nav', 'main', 'aside', 'form', 'ul', 'ol', 'li', 'table', 'tr', 'td', 'th', 'thead', 'tbody', 'button', 'a', 'span', 'label', 'input', 'textarea', 'select']
  const headingTags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']
  
  for (const heading of headingTags) {
    for (const blockElement of blockElements) {
      const pattern = new RegExp(`<${heading}([^>]*)>([^<]*)<${blockElement}([^>]*)>`, 'gi')
      
      if (pattern.test(fixedCode)) {
        fixedCode = fixedCode.replace(
          new RegExp(`<${heading}([^>]*)>([^<]*)<${blockElement}([^>]*)>`, 'gi'),
          (match, headingAttrs, headingContent, blockAttrs) => {
            const trimmedContent = headingContent.trim()
            return `<${heading}${headingAttrs}>${trimmedContent}</${heading}>\n        <${blockElement}${blockAttrs}>`
          }
        )
        issues.push(`Fixed <${heading}> containing <${blockElement}>`)
        fixed = true
      }
    }
  }

  const specificPatterns = [
    {
      pattern: /<(h[1-6])([^>]*)>([^<]*)\s*<Card([^>]*)>/gi,
      replacement: '<$1$2>$3</$1>\n        <Card$4>',
      issue: 'Fixed heading containing Card component'
    },
    {
      pattern: /<(h[1-6])([^>]*)>([^<]*)\s*<Button([^>]*)>/gi,
      replacement: '<$1$2>$3</$1>\n        <Button$4>',
      issue: 'Fixed heading containing Button component'
    },
    {
      pattern: /<p([^>]*)>([^<]*)\s*<(div|p|section|article|header|footer|ul|ol|table)([^>]*)>/gi,
      replacement: '<p$1>$2</p>\n        <$3$4>',
      issue: 'Fixed paragraph containing block element'
    },
    {
      pattern: /<span([^>]*)>([^<]*)\s*<(div|p|section|article|header|footer|ul|ol|table|h[1-6])([^>]*)>/gi,
      replacement: '<span$1>$2</span>\n        <$3$4>',
      issue: 'Fixed span containing block element'
    },
    {
      pattern: /<a([^>]*)>([^<]*)\s*<(div|p|section|article|header|footer|ul|ol|table|h[1-6])([^>]*)>/gi,
      replacement: '<a$1>$2</a>\n        <$3$4>',
      issue: 'Fixed anchor containing block element'
    },
    {
      pattern: /<label([^>]*)>([^<]*)\s*<(div|p|section|article|header|footer|ul|ol|table)([^>]*)>/gi,
      replacement: '<label$1>$2</label>\n        <$3$4>',
      issue: 'Fixed label containing block element'
    },
  ]

  for (const { pattern, replacement, issue } of specificPatterns) {
    if (pattern.test(fixedCode)) {
      fixedCode = fixedCode.replace(pattern, replacement)
      issues.push(issue)
      fixed = true
    }
  }

  const nestedSameTags = [
    { tag: 'p', pattern: /<p([^>]*)>([^<]*)<p([^>]*)>/gi },
    { tag: 'span', pattern: /<span([^>]*)>([^<]*)<span([^>]*)>/gi },
    { tag: 'button', pattern: /<button([^>]*)>([^<]*)<button([^>]*)>/gi },
  ]

  for (const { tag, pattern } of nestedSameTags) {
    if (pattern.test(fixedCode)) {
      fixedCode = fixedCode.replace(
        pattern,
        `<${tag}$1>$2</${tag}>\n        <${tag}$3>`
      )
      issues.push(`Fixed nested ${tag} tags`)
      fixed = true
    }
  }

  const componentBlockPattern = /<([A-Z]\w+)([^>]*)>([^<]*)\s*<(div|p|section|Card|Button|Input|[A-Z]\w+)([^>]*)>/g
  const matches = [...fixedCode.matchAll(componentBlockPattern)]
  
  for (const match of matches) {
    const [fullMatch, outerComp, outerAttrs, content, innerElement, innerAttrs] = match
    
    if (content.trim() && !content.includes('{') && !content.includes('<')) {
      const replacement = `<${outerComp}${outerAttrs}>${content.trim()}</${outerComp}>\n        <${innerElement}${innerAttrs}>`
      fixedCode = fixedCode.replace(fullMatch, replacement)
      issues.push(`Fixed unclosed ${outerComp} component`)
      fixed = true
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixMismatchedClosingTags(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const htmlTags = ['div', 'span', 'section', 'article', 'header', 'footer', 'nav', 'main', 'aside', 'form', 'ul', 'ol', 'li', 'table', 'tr', 'td', 'th', 'thead', 'tbody', 'button', 'a', 'label', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'i', 'b', 'u', 'code', 'pre']
  
  for (let i = 0; i < htmlTags.length; i++) {
    for (let j = 0; j < htmlTags.length; j++) {
      if (i !== j) {
        const openTag = htmlTags[i]
        const wrongCloseTag = htmlTags[j]
        
        const pattern = new RegExp(`<${openTag}([^>]*)>([^]*?)<\\/${wrongCloseTag}>`, 'gi')
        const matches = [...fixedCode.matchAll(pattern)]
        
        for (const match of matches) {
          const fullMatch = match[0]
          const attrs = match[1]
          const content = match[2]
          
          const hasCorrectClose = content.includes(`</${openTag}>`)
          
          if (!hasCorrectClose) {
            const replacement = `<${openTag}${attrs}>${content}</${openTag}>`
            fixedCode = fixedCode.replace(fullMatch, replacement)
            issues.push(`Fixed mismatched closing tag: <${openTag}> closed with </${wrongCloseTag}>`)
            fixed = true
          }
        }
      }
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixMalformedJSX(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const mismatchedButtonTags = /<Button([^>]*)>([^]*?)<\/button>/gi
  if (mismatchedButtonTags.test(fixedCode)) {
    fixedCode = fixedCode.replace(mismatchedButtonTags, '<Button$1>$2</Button>')
    issues.push('Fixed mismatched Button/button closing tag')
    fixed = true
  }

  const mismatchedCardTags = /<Card([^>]*)>([^]*?)<\/div>/gi
  const cardMatches = [...fixedCode.matchAll(mismatchedCardTags)]
  for (const match of cardMatches) {
    const fullMatch = match[0]
    const afterDiv = fixedCode.indexOf(fullMatch) + fullMatch.length
    const nextChars = fixedCode.slice(afterDiv, afterDiv + 50)
    if (!nextChars.includes('</Card>')) {
      fixedCode = fixedCode.replace(fullMatch, fullMatch.replace('</div>', '</Card>'))
      issues.push('Fixed mismatched Card/div closing tag')
      fixed = true
    }
  }

  const malformedOnClick = /onClick\s*=\s*\(\s*\)\s*=\s*className=/g
  if (malformedOnClick.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      /onClick\s*=\s*\(\s*\)\s*=\s*className="([^"]+)"\s*>\s*([^<]+)\(([^)]+)\)}/g,
      'onClick={() => $3()} className="$1">$2'
    )
    issues.push('Fixed malformed onClick with className')
    fixed = true
  }

  const headingWithParagraphPattern = /<(h[1-6])([^>]*)>([^<]*)\s*<p([^>]*)>/gi
  if (headingWithParagraphPattern.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      /<(h[1-6])([^>]*)>([^<]*)\s*<p([^>]*)>/gi,
      '<$1$2>$3</$1>\n        <p$4>'
    )
    issues.push('Fixed unclosed heading tag with paragraph inside')
    fixed = true
  }

  const headingWithDiv = /<(h[1-6])([^>]*)>([^<]*)\s*<div([^>]*)>/gi
  if (headingWithDiv.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      /<(h[1-6])([^>]*)>([^<]*)\s*<div([^>]*)>/gi,
      '<$1$2>$3</$1>\n        <div$4>'
    )
    issues.push('Fixed unclosed heading tag with div inside')
    fixed = true
  }

  const paragraphWithParagraph = /<p([^>]*)>([^<]*)\s*<p([^>]*)>/gi
  if (paragraphWithParagraph.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      /<p([^>]*)>([^<]*)\s*<p([^>]*)>/gi,
      '<p$1>$2</p>\n        <p$3>'
    )
    issues.push('Fixed unclosed paragraph tag')
    fixed = true
  }

  const labelWithInput = /<label([^>]*)>([^<]*)\s*<input([^>]*)\/?>\s*<\/div>/gi
  if (labelWithInput.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      /<label([^>]*)>([^<]*)\s*<input([^>]*)\/?>\s*<\/div>/gi,
      '<label$1>$2</label>\n                    <input$3 />\n                </div>'
    )
    issues.push('Fixed unclosed label tag before closing div')
    fixed = true
  }

  const labelBeforeDiv = /<label([^>]*)>([^<]*)\s*<\/div>/gi
  if (labelBeforeDiv.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      /<label([^>]*)>([^<]*)\s*<\/div>/gi,
      '<label$1>$2</label>\n                </div>'
    )
    issues.push('Fixed unclosed label tag before closing div')
    fixed = true
  }

  const labelWithInputAndDiv = /<label([^>]*)>([^<]*)\s*<input([^>]*?)\/?>(?!\s*<\/label>)/gi
  if (labelWithInputAndDiv.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      /<label([^>]*)>([^<]*)\s*<input([^>]*?)\/?>/gi,
      (match, labelAttrs, labelText, inputAttrs) => {
        return `<label${labelAttrs}>${labelText}</label>\n                    <input${inputAttrs} />`
      }
    )
    issues.push('Fixed label tag containing input without closing tag')
    fixed = true
  }

  const unclosedTags = /<(\w+)([^>]*)>(?!.*<\/\1>)/g
  const selfClosingTags = ['img', 'input', 'br', 'hr', 'meta', 'link', 'area', 'base', 'col', 'embed', 'param', 'source', 'track', 'wbr']
  
  let match
  while ((match = unclosedTags.exec(fixedCode)) !== null) {
    const tagName = match[1]
    if (selfClosingTags.includes(tagName.toLowerCase()) && !match[0].endsWith('/>')) {
      const newTag = match[0].slice(0, -1) + ' />'
      fixedCode = fixedCode.replace(match[0], newTag)
      issues.push(`Fixed self-closing tag: ${tagName}`)
      fixed = true
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixIncorrectArrowFunctions(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const arrowFunctionPattern = /(\w+)\s*=>\s*className=/g
  if (arrowFunctionPattern.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      /(\w+)\s*=>\s*className="([^"]+)"\s*>\s*{([^}]+)}/g,
      '$1 => { $3 }'
    )
    issues.push('Fixed arrow function with misplaced className')
    fixed = true
  }

  return { code: fixedCode, fixed, issues }
}

function fixTypeAnnotations(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const bareTypeAnnotations = /\b(number|string|boolean|any)\s+(\w+)\s*=/g
  const matches = [...fixedCode.matchAll(bareTypeAnnotations)]
  
  for (const match of matches) {
    const type = match[1]
    const varName = match[2]
    
    if (!/:\s*\w+\s*=/.test(match[0])) {
      const precedingContext = fixedCode.slice(Math.max(0, match.index! - 10), match.index!)
      
      if (!/const|let|var/.test(precedingContext)) {
        const replacement = match[0].replace(`${type} ${varName}`, `${varName}: ${type}`)
        fixedCode = fixedCode.replace(match[0], replacement)
        issues.push(`Fixed type annotation for ${varName}`)
        fixed = true
      }
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixNestedComponents(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const shadowComponents = ['Card', 'Button', 'Input', 'Select', 'Dialog', 'Sheet', 'Popover', 'DropdownMenu', 'Tabs', 'Badge', 'Avatar']
  
  for (const comp of shadowComponents) {
    const nestedPattern = new RegExp(`<${comp}([^>]*)>([^<]*)<${comp}([^>]*)>`, 'g')
    
    if (nestedPattern.test(fixedCode)) {
      fixedCode = fixedCode.replace(
        nestedPattern,
        `<${comp}$1>$2</${comp}>\n        <${comp}$3>`
      )
      issues.push(`Fixed nested ${comp} components`)
      fixed = true
    }
  }

  const componentInHeading = /<(h[1-6])([^>]*)>([^<]*)<([A-Z]\w+)([^>]*)>/g
  const matches = [...fixedCode.matchAll(componentInHeading)]
  
  for (const match of matches) {
    const [fullMatch, heading, headingAttrs, content, component, compAttrs] = match
    
    if (content.trim()) {
      const replacement = `<${heading}${headingAttrs}>${content.trim()}</${heading}>\n        <${component}${compAttrs}>`
      fixedCode = fixedCode.replace(fullMatch, replacement)
      issues.push(`Fixed ${component} nested in <${heading}>`)
      fixed = true
    }
  }

  const componentInParagraph = /<p([^>]*)>([^<]*)<([A-Z]\w+)([^>]*)>/g
  const pMatches = [...fixedCode.matchAll(componentInParagraph)]
  
  for (const match of pMatches) {
    const [fullMatch, pAttrs, content, component, compAttrs] = match
    
    if (content.trim() && shadowComponents.includes(component)) {
      const replacement = `<p${pAttrs}>${content.trim()}</p>\n        <${component}${compAttrs}>`
      fixedCode = fixedCode.replace(fullMatch, replacement)
      issues.push(`Fixed ${component} nested in <p>`)
      fixed = true
    }
  }

  return { code: fixedCode, fixed, issues }
}

function fixComponentNesting(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const inlineElements = ['span', 'a', 'label', 'strong', 'em', 'i', 'b', 'u', 'code']
  const blockComponents = ['Card', 'CardHeader', 'CardContent', 'CardFooter', 'Button', 'Input', 'Textarea', 'Select', 'Dialog', 'Sheet']
  
  for (const inline of inlineElements) {
    for (const blockComp of blockComponents) {
      const pattern = new RegExp(`<${inline}([^>]*)>([^<]*)<${blockComp}([^>]*)>`, 'g')
      
      if (pattern.test(fixedCode)) {
        fixedCode = fixedCode.replace(
          pattern,
          `<${inline}$1>$2</${inline}>\n        <${blockComp}$3>`
        )
        issues.push(`Fixed ${blockComp} nested inside <${inline}>`)
        fixed = true
      }
    }
  }

  const buttonInButton = /<Button([^>]*)>([^<]*)<Button([^>]*)>/g
  if (buttonInButton.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      buttonInButton,
      '<Button$1>$2</Button>\n        <Button$3>'
    )
    issues.push('Fixed Button nested inside Button')
    fixed = true
  }

  const cardInCard = /<Card([^>]*)>([^<]*)<Card([^>]*)>/g
  if (cardInCard.test(fixedCode)) {
    fixedCode = fixedCode.replace(
      cardInCard,
      '<Card$1>$2</Card>\n        <Card$3>'
    )
    issues.push('Fixed Card nested inside Card')
    fixed = true
  }

  return { code: fixedCode, fixed, issues }
}

function fixMultipleNestedElements(code: string): FormattingResult {
  const issues: string[] = []
  let fixed = false
  let fixedCode = code

  const headingWithMultiple = /<(h[1-6])([^>]*)>([^<]*)<(\w+)([^>]*)>([^<]*)<(\w+)([^>]*)>/g
  const matches = [...fixedCode.matchAll(headingWithMultiple)]
  
  for (const match of matches) {
    const [fullMatch, heading, headingAttrs, headingContent, elem1, elem1Attrs, , elem2, elem2Attrs] = match
    
    if (headingContent.trim()) {
      const replacement = `<${heading}${headingAttrs}>${headingContent.trim()}</${heading}>\n        <${elem1}${elem1Attrs}>`
      fixedCode = fixedCode.replace(
        new RegExp(`<${heading}${headingAttrs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}>([^<]*)<${elem1}`, 'g'),
        `<${heading}${headingAttrs}>$1</${heading}>\n        <${elem1}`
      )
      issues.push(`Fixed multiple elements nested in <${heading}>`)
      fixed = true
    }
  }

  const deeplyNestedComponents = /<([A-Z]\w+)([^>]*)>\s*<([A-Z]\w+)([^>]*)>\s*<([A-Z]\w+)([^>]*)>/g
  const deepMatches = [...fixedCode.matchAll(deeplyNestedComponents)]
  
  for (const match of deepMatches) {
    const [, comp1, attrs1, comp2, attrs2, comp3] = match
    
    const validNesting = [
      ['Card', 'CardHeader'],
      ['Card', 'CardContent'],
      ['Card', 'CardFooter'],
      ['Dialog', 'DialogContent'],
      ['Sheet', 'SheetContent'],
      ['Popover', 'PopoverContent'],
      ['Select', 'SelectContent'],
      ['DropdownMenu', 'DropdownMenuContent'],
      ['Tabs', 'TabsList'],
      ['Tabs', 'TabsContent'],
    ]
    
    const isValidNesting = validNesting.some(([parent, child]) => 
      comp1 === parent && comp2 === child
    )
    
    if (!isValidNesting && comp1 === comp2) {
      issues.push(`Warning: Potentially invalid nesting of ${comp1} > ${comp2} > ${comp3}`)
    }
  }

  const unclosedTagsWithChildren = /<([A-Z]\w+)([^>]*)>([^<]+)<([A-Z]\w+)([^>]*)>/g
  const unclosedMatches = [...fixedCode.matchAll(unclosedTagsWithChildren)]
  
  for (const match of unclosedMatches) {
    const [fullMatch, parent, parentAttrs, content, child, childAttrs] = match
    
    const hasClosingTag = new RegExp(`</${parent}>`, 'g').test(
      fixedCode.slice(fixedCode.indexOf(fullMatch))
    )
    
    if (!hasClosingTag && content.trim() && !/\{.*\}/.test(content)) {
      const replacement = `<${parent}${parentAttrs}>${content.trim()}</${parent}>\n        <${child}${childAttrs}>`
      fixedCode = fixedCode.replace(fullMatch, replacement)
      issues.push(`Fixed unclosed <${parent}> before <${child}>`)
      fixed = true
    }
  }

  return { code: fixedCode, fixed, issues }
}
