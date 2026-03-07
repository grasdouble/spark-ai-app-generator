import { useEffect, useRef, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ArrowClockwise, Warning, CheckCircle, Wrench } from '@phosphor-icons/react'
import type { GeneratedFile } from '@/types'
import { formatAndFixCode } from '@/lib/code-formatter'

interface LivePreviewProps {
  files: GeneratedFile[]
}

export function LivePreview({ files }: LivePreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [previewStatus, setPreviewStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [fixedIssues, setFixedIssues] = useState<string[]>([])
  const [showFixedIssues, setShowFixedIssues] = useState(false)

  const refreshPreview = () => {
    setPreviewStatus('loading')
    setErrorMessage('')
    if (iframeRef.current) {
      iframeRef.current.src = 'about:blank'
      setTimeout(() => {
        generatePreview()
      }, 100)
    }
  }

  const generatePreview = () => {
    if (!iframeRef.current) return

    setFixedIssues([])

    try {
      const appFile = files.find(f => f.path.includes('App.tsx') || f.path.endsWith('App.tsx'))
      const componentFiles = files.filter(f => 
        f.path.endsWith('.tsx') && 
        !f.path.includes('App.tsx') &&
        f.path.includes('components')
      )
      const cssFiles = files.filter(f => f.path.endsWith('.css'))

      if (!appFile) {
        setPreviewStatus('error')
        setErrorMessage('No App.tsx file found in generated code')
        return
      }

      const styleContent = cssFiles.map(f => f.content).join('\n')
      
      const allComponentCode = componentFiles
        .map(f => processTypescriptForPreview(f.content))
        .join('\n\n')
      
      const appCode = processTypescriptForPreview(appFile.content)

      const previewHTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Preview</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
    <style>
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      body {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', sans-serif;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        overflow: auto;
      }
      
      #root {
        width: 100%;
        min-height: 100vh;
      }

      ${styleContent}
    </style>
</head>
<body>
    <div id="root"></div>
    
    <script type="text/babel" data-type="module">
      (async () => {
        try {
          const React = await import('https://esm.sh/react@18.2.0');
          const ReactDOM = await import('https://esm.sh/react-dom@18.2.0/client');
          
          const { useState, useEffect, useRef, useCallback, useMemo } = React;
          const { createRoot } = ReactDOM;
          
          // Mock useKV implementation for preview
          const useKV = (key, defaultValue) => {
            const storageKey = \`preview_kv_\${key}\`;
            const [value, setValue] = useState(() => {
              try {
                const stored = localStorage.getItem(storageKey);
                return stored ? JSON.parse(stored) : defaultValue;
              } catch {
                return defaultValue;
              }
            });
            
            const setKVValue = useCallback((newValue) => {
              setValue(current => {
                const updated = typeof newValue === 'function' ? newValue(current) : newValue;
                try {
                  localStorage.setItem(storageKey, JSON.stringify(updated));
                } catch (error) {
                  console.warn('Failed to persist to localStorage:', error);
                }
                return updated;
              });
            }, [storageKey]);
            
            const deleteKVValue = useCallback(() => {
              try {
                localStorage.removeItem(storageKey);
              } catch (error) {
                console.warn('Failed to remove from localStorage:', error);
              }
              setValue(defaultValue);
            }, [storageKey, defaultValue]);
            
            return [value, setKVValue, deleteKVValue];
          };

          const DialogWrapper = ({ children, open, onOpenChange }) => {
            const [isOpen, setIsOpen] = useState(open ?? false);
            
            useEffect(() => {
              if (open !== undefined) setIsOpen(open);
            }, [open]);
            
            const handleOpenChange = (newOpen) => {
              setIsOpen(newOpen);
              if (onOpenChange) onOpenChange(newOpen);
            };
            
            return React.createElement(React.Fragment, null, 
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { isOpen, setIsOpen: handleOpenChange });
              })
            );
          };

          const DialogTriggerWrapper = ({ children, isOpen, setIsOpen, asChild }) => {
            const handleClick = () => setIsOpen && setIsOpen(true);
            
            if (asChild && React.isValidElement(children)) {
              return React.cloneElement(children, { onClick: handleClick });
            }
            
            return React.createElement('button', 
              { onClick: handleClick, type: 'button' },
              children
            );
          };

          const DialogContentWrapper = ({ children, isOpen, setIsOpen, className }) => {
            if (!isOpen) return null;
            
            return React.createElement('div', {
              className: 'fixed inset-0 z-50 flex items-center justify-center',
              onClick: () => setIsOpen && setIsOpen(false)
            },
              React.createElement('div', {
                className: 'fixed inset-0 bg-black/50'
              }),
              React.createElement('div', {
                className: \`relative bg-white rounded-lg shadow-lg p-6 max-w-lg w-full mx-4 z-10 \${className || ''}\`,
                onClick: (e) => e.stopPropagation()
              },
                React.createElement('button', {
                  onClick: () => setIsOpen && setIsOpen(false),
                  className: 'absolute top-4 right-4 text-gray-400 hover:text-gray-600'
                }, '✕'),
                children
              )
            );
          };

          const TabsWrapper = ({ children, defaultValue, value, onValueChange }) => {
            const [activeTab, setActiveTab] = useState(value ?? defaultValue ?? '');
            
            useEffect(() => {
              if (value !== undefined) setActiveTab(value);
            }, [value]);
            
            const handleValueChange = (newValue) => {
              setActiveTab(newValue);
              if (onValueChange) onValueChange(newValue);
            };
            
            return React.createElement('div', { className: 'tabs-wrapper' },
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { activeTab, setActiveTab: handleValueChange });
              })
            );
          };

          const TabsListWrapper = ({ children, activeTab, setActiveTab, className }) => {
            return React.createElement('div', { className, role: 'tablist' },
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { activeTab, setActiveTab });
              })
            );
          };

          const TabsTriggerWrapper = ({ children, value, activeTab, setActiveTab }) => {
            const isActive = activeTab === value;
            const baseClasses = 'px-4 py-2 font-medium transition-colors cursor-pointer';
            const activeClasses = isActive 
              ? 'border-b-2 border-indigo-600 text-indigo-600' 
              : 'text-gray-600 hover:text-gray-900';
            
            return React.createElement('button', {
              className: \`\${baseClasses} \${activeClasses}\`,
              onClick: () => setActiveTab && setActiveTab(value),
              role: 'tab',
              type: 'button'
            }, children);
          };

          const TabsContentWrapper = ({ children, value, activeTab }) => {
            if (activeTab !== value) return null;
            return React.createElement('div', { role: 'tabpanel' }, children);
          };

          const SelectWrapper = ({ children, value, onValueChange, defaultValue }) => {
            const [selectedValue, setSelectedValue] = useState(value ?? defaultValue ?? '');
            const [isOpen, setIsOpen] = useState(false);
            
            useEffect(() => {
              if (value !== undefined) setSelectedValue(value);
            }, [value]);
            
            const handleValueChange = (newValue) => {
              setSelectedValue(newValue);
              setIsOpen(false);
              if (onValueChange) onValueChange(newValue);
            };
            
            return React.createElement('div', { className: 'relative select-wrapper' },
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { 
                  selectedValue, 
                  setSelectedValue: handleValueChange,
                  isOpen,
                  setIsOpen
                });
              })
            );
          };

          const SelectTriggerWrapper = ({ children, selectedValue, isOpen, setIsOpen, className }) => {
            return React.createElement('button', {
              className,
              onClick: () => setIsOpen && setIsOpen(!isOpen),
              type: 'button'
            },
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { selectedValue });
              }),
              React.createElement('span', { className: 'ml-2' }, isOpen ? '▲' : '▼')
            );
          };

          const SelectValueWrapper = ({ placeholder, selectedValue }) => {
            return React.createElement('span', null, selectedValue || placeholder || 'Select...');
          };

          const SelectContentWrapper = ({ children, isOpen, setSelectedValue, className }) => {
            if (!isOpen) return null;
            
            return React.createElement('div', { className },
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { setSelectedValue });
              })
            );
          };

          const SelectItemWrapper = ({ children, value, setSelectedValue }) => {
            return React.createElement('div', {
              className: 'px-3 py-2 cursor-pointer hover:bg-indigo-50 text-sm',
              onClick: () => setSelectedValue && setSelectedValue(value)
            }, children);
          };

          const SheetWrapper = ({ children, open, onOpenChange }) => {
            const [isOpen, setIsOpen] = useState(open ?? false);
            
            useEffect(() => {
              if (open !== undefined) setIsOpen(open);
            }, [open]);
            
            const handleOpenChange = (newOpen) => {
              setIsOpen(newOpen);
              if (onOpenChange) onOpenChange(newOpen);
            };
            
            return React.createElement(React.Fragment, null, 
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { isOpen, setIsOpen: handleOpenChange });
              })
            );
          };

          const SheetTriggerWrapper = ({ children, isOpen, setIsOpen, asChild }) => {
            const handleClick = () => setIsOpen && setIsOpen(true);
            
            if (asChild && React.isValidElement(children)) {
              return React.cloneElement(children, { onClick: handleClick });
            }
            
            return React.createElement('button', 
              { onClick: handleClick, type: 'button' },
              children
            );
          };

          const SheetContentWrapper = ({ children, isOpen, setIsOpen, className, side = 'right' }) => {
            if (!isOpen) return null;
            
            const sideClasses = {
              right: 'right-0 top-0 h-full w-full sm:max-w-md',
              left: 'left-0 top-0 h-full w-full sm:max-w-md',
              top: 'top-0 left-0 w-full h-auto max-h-[50vh]',
              bottom: 'bottom-0 left-0 w-full h-auto max-h-[50vh]',
            };
            
            return React.createElement('div', {
              className: 'fixed inset-0 z-50',
              onClick: () => setIsOpen && setIsOpen(false)
            },
              React.createElement('div', {
                className: 'fixed inset-0 bg-black/50'
              }),
              React.createElement('div', {
                className: \`fixed \${sideClasses[side]} bg-white shadow-lg p-6 z-10 overflow-y-auto \${className || ''}\`,
                onClick: (e) => e.stopPropagation()
              },
                React.createElement('button', {
                  onClick: () => setIsOpen && setIsOpen(false),
                  className: 'absolute top-4 right-4 text-gray-400 hover:text-gray-600'
                }, '✕'),
                children
              )
            );
          };

          const PopoverWrapper = ({ children, open, onOpenChange }) => {
            const [isOpen, setIsOpen] = useState(open ?? false);
            
            useEffect(() => {
              if (open !== undefined) setIsOpen(open);
            }, [open]);
            
            const handleOpenChange = (newOpen) => {
              setIsOpen(newOpen);
              if (onOpenChange) onOpenChange(newOpen);
            };
            
            return React.createElement('div', { className: 'relative inline-block' },
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { isOpen, setIsOpen: handleOpenChange });
              })
            );
          };

          const PopoverTriggerWrapper = ({ children, isOpen, setIsOpen, asChild }) => {
            const handleClick = () => setIsOpen && setIsOpen(!isOpen);
            
            if (asChild && React.isValidElement(children)) {
              return React.cloneElement(children, { onClick: handleClick });
            }
            
            return React.createElement('button', 
              { onClick: handleClick, type: 'button' },
              children
            );
          };

          const PopoverContentWrapper = ({ children, isOpen, setIsOpen, className, align = 'center', side = 'bottom' }) => {
            if (!isOpen) return null;
            
            const alignClasses = {
              start: 'left-0',
              center: 'left-1/2 -translate-x-1/2',
              end: 'right-0',
            };
            
            const sideClasses = {
              top: 'bottom-full mb-2',
              bottom: 'top-full mt-2',
              left: 'right-full mr-2',
              right: 'left-full ml-2',
            };
            
            return React.createElement('div', {
              className: \`absolute z-50 \${sideClasses[side]} \${alignClasses[align]} bg-white rounded-lg shadow-lg border border-gray-200 p-4 min-w-[200px] \${className || ''}\`,
              onClick: (e) => e.stopPropagation()
            }, children);
          };

          const DropdownMenuWrapper = ({ children, open, onOpenChange }) => {
            const [isOpen, setIsOpen] = useState(open ?? false);
            
            useEffect(() => {
              if (open !== undefined) setIsOpen(open);
            }, [open]);
            
            const handleOpenChange = (newOpen) => {
              setIsOpen(newOpen);
              if (onOpenChange) onOpenChange(newOpen);
            };
            
            return React.createElement('div', { className: 'relative inline-block' },
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { isOpen, setIsOpen: handleOpenChange });
              })
            );
          };

          const DropdownMenuTriggerWrapper = ({ children, isOpen, setIsOpen, asChild }) => {
            const handleClick = () => setIsOpen && setIsOpen(!isOpen);
            
            if (asChild && React.isValidElement(children)) {
              return React.cloneElement(children, { onClick: handleClick });
            }
            
            return React.createElement('button', 
              { onClick: handleClick, type: 'button' },
              children
            );
          };

          const DropdownMenuContentWrapper = ({ children, isOpen, setIsOpen, className, align = 'start' }) => {
            if (!isOpen) return null;
            
            const alignClasses = {
              start: 'left-0',
              center: 'left-1/2 -translate-x-1/2',
              end: 'right-0',
            };
            
            return React.createElement('div', {
              className: \`absolute top-full mt-2 z-50 \${alignClasses[align]} bg-white rounded-lg shadow-lg border border-gray-200 py-1 min-w-[180px] \${className || ''}\`,
              onClick: (e) => e.stopPropagation()
            },
              React.Children.map(children, child => {
                if (!child) return null;
                return React.cloneElement(child, { setIsOpen });
              })
            );
          };

          const DropdownMenuItemWrapper = ({ children, onClick, setIsOpen, className }) => {
            const handleClick = (e) => {
              if (onClick) onClick(e);
              if (setIsOpen) setIsOpen(false);
            };
            
            return React.createElement('div', {
              className: \`px-3 py-2 text-sm cursor-pointer hover:bg-indigo-50 transition-colors \${className || ''}\`,
              onClick: handleClick
            }, children);
          };

          const DropdownMenuSeparatorWrapper = ({ className }) => {
            return React.createElement('div', {
              className: \`h-px bg-gray-200 my-1 \${className || ''}\`
            });
          };

          const DropdownMenuLabelWrapper = ({ children, className }) => {
            return React.createElement('div', {
              className: \`px-3 py-2 text-xs font-semibold text-gray-500 uppercase \${className || ''}\`
            }, children);
          };
          
          ${allComponentCode}
          
          ${appCode}
          
          const AppComponent = window.__DefaultComponent__ || 
                               (typeof App !== 'undefined' ? App : null);
          
          if (!AppComponent) {
            throw new Error('No App component found. Make sure to export a default component or define an App component.');
          }
          
          const root = createRoot(document.getElementById('root'));
          root.render(React.createElement(AppComponent));
          
          window.parent.postMessage({ type: 'preview-ready' }, '*');
        } catch (error) {
          console.error('Preview error:', error);
          const errorStack = error.stack || error.message;
          document.body.innerHTML = \`<div style="padding: 20px; font-family: monospace; background: #1e1e1e; color: #fff; height: 100vh; overflow: auto;">
            <h2 style="color: #ef4444; margin-bottom: 16px;">Preview Error</h2>
            <pre style="background: #2d2d2d; padding: 15px; border-radius: 8px; white-space: pre-wrap; line-height: 1.5; color: #fca5a5;">\${errorStack}</pre>
          </div>\`;
          window.parent.postMessage({ 
            type: 'preview-error', 
            error: error.message 
          }, '*');
        }
      })();
    </script>
</body>
</html>`

      const blob = new Blob([previewHTML], { type: 'text/html' })
      const url = URL.createObjectURL(blob)
      
      iframeRef.current.src = url

      setTimeout(() => {
        URL.revokeObjectURL(url)
      }, 1000)

    } catch (error) {
      setPreviewStatus('error')
      setErrorMessage(error instanceof Error ? error.message : 'Failed to generate preview')
      console.error('Preview generation error:', error)
    }
  }

  const processTypescriptForPreview = (code: string): string => {
    const formattingResult = formatAndFixCode(code, 'typescript')
    
    if (formattingResult.fixed && formattingResult.issues.length > 0) {
      setFixedIssues(prev => [...prev, ...formattingResult.issues])
    }
    
    let processed = formattingResult.code

    processed = processed.replace(/import\s+.*?from\s+['"].*?['"]\s*;?\n?/g, '')

    processed = processed.replace(/interface\s+\w+\s*\{[^}]*\}/gs, '')
    processed = processed.replace(/type\s+\w+\s*=\s*[^;\n]+;?/g, '')

    processed = processed.replace(/\b(const|let|var)\s+(\w+)\s*:\s*[^=]+=/g, (match, keyword, varName) => {
      return `${keyword} ${varName} =`
    })

    processed = processed.replace(/\(([^)]+)\)\s*:\s*[^=>{]+\s*=>/g, (match, params) => {
      const cleanParams = params.replace(/(\w+)\s*:\s*[^,)]+/g, '$1')
      return `(${cleanParams}) =>`
    })
    
    processed = processed.replace(/(\w+)<[^>]+>/g, (match, varName) => {
      if (['React', 'useState', 'useEffect', 'Array', 'Set', 'Map', 'Promise'].includes(varName)) {
        return match
      }
      return varName
    })
    
    processed = processed.replace(/:\s*React\.ReactNode\b/g, '')
    processed = processed.replace(/:\s*React\.\w+\b/g, '')
    processed = processed.replace(/:\s*JSX\.Element\b/g, '')
    processed = processed.replace(/:\s*(ChangeEvent|FormEvent|MouseEvent|KeyboardEvent|FocusEvent|SyntheticEvent)<[^>]+>/g, '')
    processed = processed.replace(/:\s*(string|number|boolean|any|void|null|undefined)\b/g, '')
    processed = processed.replace(/:\s*\w+\[\]/g, '')
    
    processed = processed.replace(/\bfunction\s+(\w+)\s*\([^)]*\)\s*:\s*[^{]+\{/g, (match) => {
      return match.replace(/\([^)]*\)/, (params) => {
        return params.replace(/\w+\s*:\s*[^,)]+/g, (param) => {
          return param.split(':')[0].trim()
        })
      }).replace(/\)\s*:\s*[^{]+\{/, ') {')
    })
    
    processed = processed.replace(/const\s+(\w+)\s*=\s*\([^)]*\)\s*:\s*[^=]+\s*=>/g, (match) => {
      const funcName = match.match(/const\s+(\w+)/)?.[1] || ''
      const params = match.match(/\(([^)]*)\)/)?.[1] || ''
      const cleanParams = params.replace(/\w+\s*:\s*[^,)]+/g, (param) => {
        return param.split(':')[0].trim()
      })
      return `const ${funcName} = (${cleanParams}) =>`
    })

    processed = processed.replace(/export\s+default\s+function\s+(\w+)/g, 'function $1; window.__DefaultComponent__ = $1; function $1')
    processed = processed.replace(/export\s+default\s+(\w+)/g, 'window.__DefaultComponent__ = $1;')
    processed = processed.replace(/export\s+function\s+(\w+)/g, 'function $1')
    processed = processed.replace(/export\s+const\s+(\w+)/g, 'const $1')

    processed = processed.replace(/<Button(\s+[^>\/]*)?(\/)?>|<\/Button>|<\/button>/gi, (match, attrs, selfClose) => {
      if (match.toLowerCase() === '</button>' || match === '</Button>') return '</button>'
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "px-4 py-2 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 font-medium transition-colors"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return selfClose 
        ? `<button${cleanedAttrs} className="${mergedClass}" />`
        : `<button${cleanedAttrs} className="${mergedClass}">`
    })
    
    processed = processed.replace(/<Card(\s+[^>\/]*)?(\/)?>|<\/Card>/g, (match, attrs, selfClose) => {
      if (match === '</Card>') return '</div>'
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "border border-gray-200 rounded-xl p-6 bg-white shadow-sm"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return selfClose 
        ? `<div${cleanedAttrs} className="${mergedClass}" />`
        : `<div${cleanedAttrs} className="${mergedClass}">`
    })
    
    processed = processed.replace(/<Input(\s+[^>\/]*)?\/>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "px-3 py-2 border border-gray-200 rounded-md w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<input${cleanedAttrs} className="${mergedClass}" />`
    })
    
    processed = processed.replace(/<Textarea(\s+[^>\/]*)?(\/)?>|<\/Textarea>/g, (match, attrs, selfClose) => {
      if (match === '</Textarea>') return '</textarea>'
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "px-3 py-2 border border-gray-200 rounded-md w-full min-h-[100px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return selfClose 
        ? `<textarea${cleanedAttrs} className="${mergedClass}" />`
        : `<textarea${cleanedAttrs} className="${mergedClass}">`
    })
    
    processed = processed.replace(/<Badge(\s+[^>\/]*)?(\/)?>|<\/Badge>/g, (match, attrs, selfClose) => {
      if (match === '</Badge>') return '</span>'
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return selfClose 
        ? `<span${cleanedAttrs} className="${mergedClass}" />`
        : `<span${cleanedAttrs} className="${mergedClass}">`
    })
    
    processed = processed.replace(/<Separator(\s+[^>\/]*)?\/>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "border-t border-gray-200 my-4"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<div${cleanedAttrs} className="${mergedClass}"></div>`
    })

    processed = processed.replace(/<Dialog(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<DialogWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/Dialog>/g, '</DialogWrapper>')
    
    processed = processed.replace(/<DialogTrigger(\s+[^>\/]*)?>/g, (match, attrs) => {
      const asChild = attrs?.includes('asChild')
      if (asChild) {
        const cleanedAttrs = attrs?.replace(/asChild\s*/g, '') || ''
        return `<DialogTriggerWrapper${cleanedAttrs}>`
      }
      return `<DialogTriggerWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/DialogTrigger>/g, '</DialogTriggerWrapper>')
    
    processed = processed.replace(/<DialogContent(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<DialogContentWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/DialogContent>/g, '</DialogContentWrapper>')
    
    processed = processed.replace(/<DialogHeader(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "mb-4"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<div${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/DialogHeader>/g, '</div>')
    
    processed = processed.replace(/<DialogTitle(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "text-lg font-semibold"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<h2${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/DialogTitle>/g, '</h2>')
    
    processed = processed.replace(/<DialogDescription(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "text-sm text-gray-600"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<p${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/DialogDescription>/g, '</p>')

    processed = processed.replace(/<Tabs(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<TabsWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/Tabs>/g, '</TabsWrapper>')
    
    processed = processed.replace(/<TabsList(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "flex gap-2 border-b border-gray-200 mb-4"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<TabsListWrapper${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/TabsList>/g, '</TabsListWrapper>')
    
    processed = processed.replace(/<TabsTrigger(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<TabsTriggerWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/TabsTrigger>/g, '</TabsTriggerWrapper>')
    
    processed = processed.replace(/<TabsContent(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<TabsContentWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/TabsContent>/g, '</TabsContentWrapper>')

    processed = processed.replace(/<Select(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<SelectWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/Select>/g, '</SelectWrapper>')
    
    processed = processed.replace(/<SelectTrigger(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "px-3 py-2 border border-gray-200 rounded-md w-full bg-white flex items-center justify-between focus:outline-none focus:ring-2 focus:ring-indigo-500"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<SelectTriggerWrapper${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/SelectTrigger>/g, '</SelectTriggerWrapper>')
    
    processed = processed.replace(/<SelectValue(\s+[^>\/]*)?\/>/g, (match, attrs) => {
      return `<SelectValueWrapper${attrs || ''} />`
    })
    
    processed = processed.replace(/<SelectContent(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "absolute mt-1 max-h-60 w-full overflow-auto rounded-md bg-white py-1 shadow-lg border border-gray-200 z-50"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<SelectContentWrapper${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/SelectContent>/g, '</SelectContentWrapper>')
    
    processed = processed.replace(/<SelectItem(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<SelectItemWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/SelectItem>/g, '</SelectItemWrapper>')

    processed = processed.replace(/<Sheet(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<SheetWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/Sheet>/g, '</SheetWrapper>')
    
    processed = processed.replace(/<SheetTrigger(\s+[^>\/]*)?>/g, (match, attrs) => {
      const asChild = attrs?.includes('asChild')
      if (asChild) {
        const cleanedAttrs = attrs?.replace(/asChild\s*/g, '') || ''
        return `<SheetTriggerWrapper${cleanedAttrs}>`
      }
      return `<SheetTriggerWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/SheetTrigger>/g, '</SheetTriggerWrapper>')
    
    processed = processed.replace(/<SheetContent(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<SheetContentWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/SheetContent>/g, '</SheetContentWrapper>')
    
    processed = processed.replace(/<SheetHeader(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "mb-4"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<div${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/SheetHeader>/g, '</div>')
    
    processed = processed.replace(/<SheetTitle(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "text-lg font-semibold"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<h2${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/SheetTitle>/g, '</h2>')
    
    processed = processed.replace(/<SheetDescription(\s+[^>\/]*)?>/g, (match, attrs) => {
      const existingClass = attrs?.match(/className="([^"]*)"/)
      const baseClasses = "text-sm text-gray-600"
      const mergedClass = existingClass 
        ? `${baseClasses} ${existingClass[1]}`
        : baseClasses
      const cleanedAttrs = attrs?.replace(/className="[^"]*"/, '') || ''
      return `<p${cleanedAttrs} className="${mergedClass}">`
    })
    processed = processed.replace(/<\/SheetDescription>/g, '</p>')

    processed = processed.replace(/<Popover(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<PopoverWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/Popover>/g, '</PopoverWrapper>')
    
    processed = processed.replace(/<PopoverTrigger(\s+[^>\/]*)?>/g, (match, attrs) => {
      const asChild = attrs?.includes('asChild')
      if (asChild) {
        const cleanedAttrs = attrs?.replace(/asChild\s*/g, '') || ''
        return `<PopoverTriggerWrapper${cleanedAttrs}>`
      }
      return `<PopoverTriggerWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/PopoverTrigger>/g, '</PopoverTriggerWrapper>')
    
    processed = processed.replace(/<PopoverContent(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<PopoverContentWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/PopoverContent>/g, '</PopoverContentWrapper>')

    processed = processed.replace(/<DropdownMenu(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<DropdownMenuWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/DropdownMenu>/g, '</DropdownMenuWrapper>')
    
    processed = processed.replace(/<DropdownMenuTrigger(\s+[^>\/]*)?>/g, (match, attrs) => {
      const asChild = attrs?.includes('asChild')
      if (asChild) {
        const cleanedAttrs = attrs?.replace(/asChild\s*/g, '') || ''
        return `<DropdownMenuTriggerWrapper${cleanedAttrs}>`
      }
      return `<DropdownMenuTriggerWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/DropdownMenuTrigger>/g, '</DropdownMenuTriggerWrapper>')
    
    processed = processed.replace(/<DropdownMenuContent(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<DropdownMenuContentWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/DropdownMenuContent>/g, '</DropdownMenuContentWrapper>')
    
    processed = processed.replace(/<DropdownMenuItem(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<DropdownMenuItemWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/DropdownMenuItem>/g, '</DropdownMenuItemWrapper>')
    
    processed = processed.replace(/<DropdownMenuSeparator(\s+[^>\/]*)?\/>/g, (match, attrs) => {
      return `<DropdownMenuSeparatorWrapper${attrs || ''} />`
    })
    
    processed = processed.replace(/<DropdownMenuLabel(\s+[^>\/]*)?>/g, (match, attrs) => {
      return `<DropdownMenuLabelWrapper${attrs || ''}>`
    })
    processed = processed.replace(/<\/DropdownMenuLabel>/g, '</DropdownMenuLabelWrapper>')

    return processed
  }

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data.type === 'preview-ready') {
        setPreviewStatus('ready')
      } else if (event.data.type === 'preview-error') {
        setPreviewStatus('error')
        setErrorMessage(event.data.error || 'Unknown error occurred')
      }
    }

    window.addEventListener('message', handleMessage)
    
    const timeoutId = setTimeout(() => {
      if (previewStatus === 'loading') {
        setPreviewStatus('ready')
      }
    }, 3000)

    return () => {
      window.removeEventListener('message', handleMessage)
      clearTimeout(timeoutId)
    }
  }, [previewStatus])

  useEffect(() => {
    generatePreview()
  }, [files])

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between p-4 border-b border-border bg-card/50">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium tracking-wide uppercase text-muted-foreground">
            Live Preview
          </span>
          {previewStatus === 'loading' && (
            <Badge variant="secondary" className="gap-1.5">
              <div className="w-2 h-2 bg-accent rounded-full animate-pulse" />
              Loading
            </Badge>
          )}
          {previewStatus === 'ready' && (
            <Badge variant="secondary" className="gap-1.5">
              <CheckCircle size={14} weight="fill" className="text-green-500" />
              Ready
            </Badge>
          )}
          {previewStatus === 'error' && (
            <Badge variant="destructive" className="gap-1.5">
              <Warning size={14} weight="fill" />
              Error
            </Badge>
          )}
          {fixedIssues.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowFixedIssues(!showFixedIssues)}
              className="gap-1.5 h-7"
            >
              <Wrench size={14} weight="fill" className="text-accent" />
              {fixedIssues.length} {fixedIssues.length === 1 ? 'fix' : 'fixes'}
            </Button>
          )}
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={refreshPreview}
          className="gap-2"
        >
          <ArrowClockwise size={16} weight="bold" />
          Refresh
        </Button>
      </div>

      {showFixedIssues && fixedIssues.length > 0 && (
        <div className="p-4 m-4 bg-accent/10 border border-accent/20 rounded-lg">
          <div className="flex items-start gap-3">
            <Wrench size={20} weight="fill" className="text-accent mt-0.5" />
            <div className="flex-1">
              <h4 className="font-semibold text-sm text-foreground mb-2">Auto-fixed {fixedIssues.length} {fixedIssues.length === 1 ? 'issue' : 'issues'}</h4>
              <ul className="text-sm text-muted-foreground space-y-1">
                {fixedIssues.map((issue, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <span className="text-accent mt-0.5">•</span>
                    <span>{issue}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {previewStatus === 'error' && errorMessage && (
        <div className="p-4 m-4 bg-destructive/10 border border-destructive/20 rounded-lg">
          <div className="flex items-start gap-3">
            <Warning size={20} weight="fill" className="text-destructive mt-0.5" />
            <div className="flex-1">
              <h4 className="font-semibold text-sm text-destructive mb-1">Preview Error</h4>
              <p className="text-sm text-muted-foreground">{errorMessage}</p>
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 relative bg-white">
        <iframe
          ref={iframeRef}
          className="w-full h-full border-0"
          sandbox="allow-scripts allow-same-origin"
          title="Live Preview"
        />
      </div>
    </div>
  )
}
