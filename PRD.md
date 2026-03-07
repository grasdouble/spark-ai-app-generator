# Planning Guide

A platform that recreates GitHub Spark - allowing users to authenticate with GitHub, leverage Copilot API to generate full applications from text prompts, and iteratively improve generated code with AI-powered suggestions.

**Experience Qualities**: 
1. **Empowering** - Users feel like powerful creators, transforming ideas into working applications instantly
2. **Intelligent** - The AI assistance feels thoughtful and contextual, providing genuinely useful improvements
3. **Professional** - The interface inspires confidence with a polished, developer-focused aesthetic

**Complexity Level**: Complex Application (advanced functionality, likely with multiple views)
This is a sophisticated development tool that requires GitHub OAuth integration, API management, code generation orchestration, state management across multiple views (authentication, prompt input, generation progress, code display, suggestions), and real-time streaming of generated content.

## Essential Features

### GitHub Authentication
- **Functionality**: OAuth flow to connect user's GitHub account with appropriate Copilot API permissions
- **Purpose**: Securely access GitHub Copilot API for code generation capabilities
- **Trigger**: User clicks "Connect GitHub" button on landing screen
- **Progression**: Click button → Redirect to GitHub OAuth → Grant permissions → Return to app → Show authenticated state
- **Success criteria**: User sees their GitHub avatar/username and can make API calls to Copilot

### Prompt-Based App Generation
- **Functionality**: Accept natural language prompts and generate complete Spark applications using Copilot API
- **Purpose**: Enable non-technical and technical users to create functional web apps from ideas
- **Trigger**: User enters prompt in main text area and clicks "Generate"
- **Progression**: Enter prompt → Click generate → Show loading state with progress → Stream generated code files → Display complete application with preview
- **Success criteria**: User sees generated file structure based on spark-template, can view code, and preview works

### Code File Viewer
- **Functionality**: Display all generated files in an organized, browsable interface with syntax highlighting
- **Purpose**: Allow users to review and understand what was generated
- **Trigger**: After generation completes
- **Progression**: Generation completes → Show file tree → Click file → View syntax-highlighted code → Switch between files
- **Success criteria**: All files are viewable, properly formatted, and organized logically

### Live Preview
- **Functionality**: Render generated applications in real-time within an isolated iframe sandbox
- **Purpose**: Allow users to immediately see and interact with their generated application
- **Trigger**: When user switches to Preview tab after generation
- **Progression**: Click Preview tab → Load application in iframe → Interact with live app → Refresh if needed
- **Success criteria**: Generated React applications render correctly, user can interact with preview, errors are displayed clearly

### Split-Screen View
- **Functionality**: Display code and live preview side-by-side in a unified view
- **Purpose**: Enable simultaneous code review and preview interaction for efficient development workflow
- **Trigger**: When user switches to Split tab after generation
- **Progression**: Click Split tab → View code on left, preview on right → Select files to view → Interact with preview while viewing code
- **Success criteria**: Both panels are visible and functional, file selection updates code view while preview remains interactive

### AI Improvement Suggestions
- **Functionality**: Analyze generated application and provide 3-5 contextual suggestions for enhancements
- **Purpose**: Guide users to iteratively improve their application
- **Trigger**: Automatically after initial generation completes
- **Progression**: Generation completes → AI analyzes app → Display suggestion cards → User clicks suggestion → Re-generate with improvement → Update preview
- **Success criteria**: Suggestions are relevant, actionable, and actually improve the application when applied

### Generation History
- **Functionality**: Store and display previous generations with ability to view/restore/export
- **Purpose**: Allow users to iterate without losing previous versions and export any generation
- **Trigger**: User opens history panel or views "Versions" tab
- **Progression**: Open history → See list of generations with timestamps → Click to preview → Restore if desired → Export as ZIP
- **Success criteria**: Can access any previous generation, see what prompt created it, and download it as a ZIP file

### Export to ZIP
- **Functionality**: Download any generated application as a ZIP file containing all source files
- **Purpose**: Enable users to extract their generated applications for local development or deployment
- **Trigger**: User clicks "Export ZIP" button on current generation or individual export buttons in history
- **Progression**: Click Export ZIP → Application packages all files → Browser downloads ZIP with timestamped filename
- **Success criteria**: ZIP file contains all generated files with proper directory structure, can be extracted and used locally

## Edge Case Handling

- **Authentication Failures**: Display clear error message with retry option if OAuth fails or is cancelled
- **API Rate Limits**: Show friendly message when Copilot API limits reached, suggest trying again later
- **Invalid Prompts**: Detect nonsensical/empty prompts and provide examples of good prompts before calling API
- **Generation Errors**: If code generation fails mid-stream, save partial progress and allow retry
- **Large Codebases**: Implement pagination or lazy loading for file viewers if many files generated
- **Network Issues**: Auto-retry failed requests with exponential backoff, show connection status
- **Empty States**: Show helpful onboarding for first-time users with example prompts
- **Suggestion Failures**: If AI cannot generate suggestions, fall back to generic improvement ideas
- **Preview Failures**: Display clear error messages when preview cannot render, with refresh option
- **Missing Dependencies**: Preview system uses CDN imports for React and common libraries to avoid bundling issues
- **Complex Applications**: Preview may have limitations with advanced features like routing or complex state management
- **Export Failures**: Handle errors during ZIP generation gracefully with error toast notifications
- **Large File Exports**: JSZip handles compression asynchronously to prevent UI blocking on large applications

## Design Direction

The design should evoke the feeling of a professional developer environment - clean, focused, and powerful. Think of the intersection between GitHub's trusted interface and modern AI tools like ChatGPT. Dark-themed code editor aesthetic with vibrant accent colors that signal AI intelligence and creativity. The interface should feel like a command center for creation.

## Color Selection

A sophisticated dark theme with electric accent colors that convey cutting-edge AI technology.

- **Primary Color**: Deep space blue `oklch(0.25 0.05 250)` - Communicates professionalism, trust, and the "night mode" developer aesthetic
- **Secondary Colors**: 
  - Rich navy `oklch(0.20 0.04 250)` for cards and elevated surfaces
  - Charcoal `oklch(0.15 0.01 250)` for background depth
- **Accent Color**: Electric purple `oklch(0.65 0.25 300)` - Eye-catching highlight for CTAs, active states, and AI-powered features
- **Foreground/Background Pairings**: 
  - Background (Charcoal #1A1B23): Light gray text (#E8E9ED) - Ratio 12.8:1 ✓
  - Primary (Deep Space Blue #2D3142): White text (#FFFFFF) - Ratio 7.2:1 ✓
  - Secondary (Rich Navy #23252F): Light gray text (#E8E9ED) - Ratio 10.1:1 ✓
  - Accent (Electric Purple #A78BFA): Dark text (#0F0F14) - Ratio 8.4:1 ✓

## Font Selection

Typography should balance technical precision with modern sophistication, using fonts that feel both professional and innovative.

- **Typographic Hierarchy**: 
  - H1 (Main Heading): Space Grotesk Bold/32px/tight letter-spacing (-0.02em) - For main app title
  - H2 (Section Headers): Space Grotesk SemiBold/24px/normal letter-spacing - For major sections
  - H3 (Subsections): Space Grotesk Medium/18px/normal letter-spacing - For cards and panels
  - Body Text: Inter Regular/15px/relaxed line-height (1.6) - For descriptions and UI text
  - Code: JetBrains Mono Regular/14px/normal line-height (1.5) - For all code displays
  - Labels: Inter Medium/13px/wide letter-spacing (0.01em) - For form labels and buttons

## Animations

Animations should feel snappy and intelligent, reinforcing the sense of AI working behind the scenes. Use subtle pulsing effects on loading states to suggest "thinking", smooth slide transitions between views, and satisfying micro-interactions on buttons. Code generation should stream in with a typewriter effect to show real-time creation. Keep animations under 300ms except for generation streaming which should feel naturally paced.

## Component Selection

- **Components**: 
  - `Button` - Primary CTA for "Generate" with electric purple gradient, secondary for suggestions with subtle hover lift
  - `Card` - For displaying suggestions, file items, and generation history with subtle shadow and border glow
  - `Tabs` - To switch between Code view, Preview, and History
  - `ScrollArea` - For file tree and code viewer to handle long content
  - `Avatar` - To display user's GitHub profile picture once authenticated
  - `Dialog` - For authentication prompts and error messages
  - `Sheet` - For slide-out panels like settings or detailed file information
  - `Popover` - For contextual tooltips and quick actions on hover
  - `DropdownMenu` - For user menu, file actions, and other contextual options
  - `Badge` - To show generation status, file types, and timestamps
  - `Textarea` - For prompt input with auto-expanding height
  - `Skeleton` - For loading states during generation
  - `Separator` - To divide sections cleanly
  - `Progress` - To show generation progress percentage
  - `Select` - For choosing AI model and other configuration options

- **Customizations**: 
  - Custom code editor component with syntax highlighting using a dark theme
  - Custom file tree component with folder/file icons from Phosphor
  - Custom suggestion cards with hover effect that lifts and glows
  - Streaming text component for generation progress messages

- **States**: 
  - Buttons: Default (solid), Hover (brightness increase + slight scale), Active (scale down), Disabled (reduced opacity)
  - Inputs: Default (subtle border), Focus (electric purple ring), Filled (border color change), Error (red ring)
  - Cards: Default (subtle shadow), Hover (lift with larger shadow + glow), Selected (purple border)

- **Icon Selection**: 
  - `GitBranch` for GitHub connection
  - `Sparkle` for AI generation button
  - `Code` for code view tab
  - `Eye` for preview tab
  - `ClockCounterClockwise` for history
  - `File` and `Folder` for file tree
  - `ArrowClockwise` for regeneration
  - `Lightning` for quick actions
  - `DownloadSimple` for export to ZIP functionality

- **Spacing**: 
  - Container padding: p-6 (desktop), p-4 (mobile)
  - Card padding: p-6
  - Section gaps: gap-8 (major), gap-4 (minor)
  - Button padding: px-6 py-3 (primary), px-4 py-2 (secondary)

- **Mobile**: 
  - Stack file tree above code viewer on mobile
  - Convert tabs to bottom navigation on mobile
  - Full-width prompt input with floating generate button
  - Suggestion cards in vertical scroll instead of grid
  - Collapsible sections for better space management
  - Split view converts to vertical stack on mobile with code panel on top
