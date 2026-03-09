---
stepsCompleted: ["step-01-validate-prerequisites", "step-02-design-epics", "step-03-create-stories", "step-04-final-validation"]
inputDocuments: ["FEEDBACK.md"]
---

# github-spark-clone - Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for github-spark-clone, decomposing the requirements from FEEDBACK.md into implementable stories. The requirements describe optimizations to the LLM pipeline of the Spark application generator.

## Requirements Inventory

### Functional Requirements

FR1: The system MUST use structured JSON output from LLM calls instead of markdown-based file blocks for file generation responses.
FR2: The system MUST implement a prompt builder layer with dedicated functions: buildSystemPrompt(), buildGeneratePrompt(), buildRefinePrompt(), buildSuggestionPrompt(), buildReviewPrompt().
FR3: The system MUST separate the generation pipeline into discrete, named steps: intent classification, model routing, prompt building, LLM call, output parsing, local validation, repair pass, template merge.
FR4: The system MUST support model routing per task type (generation, refinement, review, suggestions).
FR5: The system MUST provide a Template Manifest declaring the stack, allowed output files, forbidden output files, and allowed imports — instead of injecting full file contents into prompts.
FR6: The system MUST reduce repeated codegen rules in prompts by centralizing shared constants (CODEGEN_RULES, JSX_RULES, OUTPUT_FORMAT_RULES) and injecting them dynamically.
FR7: The system MUST perform local validation after generation to check: allowed files, allowed imports, forbidden imports, valid output format, presence of export default in App.tsx.
FR8: The system MUST support multiple callLLM() modes: text, json, streaming, review — with retries, backoff, and logs.
FR9: The system MUST support non-streamed JSON generation with a UI progress indicator as an alternative to streaming for multi-file generation.
FR10: The system MUST send minimal context to the LLM based on the task level: minimal (app summary), standard (impacted files), full (complete context for refactoring).
FR11: The system MUST generate an app analysis summary (APP_ANALYSIS) before producing suggestions, to improve their relevance.
FR12: The system MUST extract generation logic out of App.tsx into dedicated hooks: useGenerationEngine, useSuggestionsEngine, useTemplateFiles — and services: prompt-builders.ts, model-router.ts, response-parser.ts, output-validator.ts.
FR13: The system MUST validate after generation that: App.tsx is present, forbidden files were not modified, no forbidden external imports exist.
FR14: The system MUST improve the template loader to produce a manifest, list available components, available utilities, and allowed imports.
FR15: The system MUST trace and expose observability data per LLM call: model used, prompt size, response size, duration, number of generated files.
FR16: The system MUST define a default model assignment per task type (generation, review, suggestions) based on capability level, not hardcoded model names.
FR17: The system MUST clarify persistence: useKV for generated apps, useLocalStorage reserved for the builder tool itself.
FR18: The system MUST support incremental change format for refinements: { "changes": [{ "path": "...", "content": "..." }] }.
FR19: The system MUST implement fallback strategies on generation failure: retry strict JSON, repair pass, user-facing diagnostic.
FR20: The implementation MUST prioritize in this order: (1) Structured JSON output, (2) Prompt builders, (3) Model routing, (4) Template manifest, (5) Strong local validation.

### NonFunctional Requirements

NFR1: Prompt size MUST be reduced — large narrative prompts cause high token cost, high latency, and dilution of important instructions.
NFR2: LLM output parsing MUST be reliable — heuristic markdown parsing is fragile and a root cause of generation failures.
NFR3: callLLM() MUST handle rate limiting (HTTP 429) with iterative exponential backoff — the current recursive retry is a stack overflow risk.
NFR4: The system MUST NOT use streaming for multi-file JSON generation — streaming is incompatible with reliable structured output parsing.
NFR5: Context sent to LLM MUST be proportional to task complexity — sending the full template for a minor refinement is wasteful.
NFR6: All generation logic MUST be testable in isolation — it cannot remain embedded in a React component (App.tsx).
NFR7: The system MUST be maintainable — repeated prompt blocks copy-pasted 3 times across handlers are a maintenance liability.

### Additional Requirements

- The project uses React + TypeScript + Vite + Tailwind CSS + shadcn/ui as its stack — all generated code must remain compatible.
- Persistence for generated apps uses useKV (@github/spark/hooks); persistence for the builder tool itself uses useLocalStorage.
- The LLM API is GitHub Models (https://models.github.ai/inference/chat/completions) accessed via PAT authentication.
- The template loader currently fetches 50+ files including all shadcn/ui components — this must be replaced with a manifest to reduce context size.
- The code reviewer (reviewGeneratedFiles) is currently commented out for initial generation — it must be re-enabled.
- No external CDN links or icon libraries should appear in generated code — emoji/Unicode only.
- The architecture target is: UI → generation engine → [intent classifier → model router → prompt builder → callLLM → parse output → validate → repair → merge template].

### FR Coverage Map

| FR | Epic | Story |
|----|------|-------|
| FR1 | EP-01 | 1.1, 1.2, 1.3 |
| FR2 | EP-02 | 2.1, 2.2, 2.3, 2.4, 2.5, 2.6 |
| FR3 | EP-05 | 5.1, 5.2 |
| FR4 | EP-06 ⚪ | 6.1, 6.2, 6.3 |
| FR5 | EP-03 | 3.1, 3.2, 3.3 |
| FR6 | EP-02 | 2.7 |
| FR7 | EP-04 | 4.1, 4.2, 4.3, 4.4 |
| FR8 | EP-01 | 1.4, 1.5 |
| FR9 | EP-07 ⚪ | 7.1, 7.2 |
| FR10 | EP-03 | 3.4 |
| FR11 | EP-08 ⚪ | 8.1, 8.2 |
| FR12 | EP-02 | 2.1 (hooks) |
| FR13 | EP-04 | 4.3 |
| FR14 | EP-03 | 3.1 (manifest + dynamic loader), 3.2 |
| FR15 | EP-05 | 5.3 |
| FR16 | EP-06 ⚪ | 6.2 |
| FR17 | EP-03 | 3.5 |
| FR18 | EP-05 | 5.4 |
| FR19 | EP-01 | 1.5 |
| FR20 | All epics (ordering) | — |
| NFR1 | EP-02, EP-03 | — |
| NFR2 | EP-01 | — |
| NFR3 | EP-01 | 1.5 |
| NFR4 | EP-07 ⚪ | 7.1 |
| NFR5 | EP-03 | 3.4 |
| NFR6 | EP-02 | 2.1 |
| NFR7 | EP-02 | 2.7 |

## Epic List

- **EP-01**: Structured JSON Output & Robust callLLM *(Priority 1 — Critical)*
- **EP-02**: Prompt Builder Layer & Architecture Refactor *(Priority 2 — Critical)*
- **EP-03**: Template Manifest & Context Management *(Priority 3 — High)*
- **EP-04**: Local Validation & File Contract Enforcement *(Priority 4 — High)*
- **EP-05**: Observability, Pipeline & Incremental Changes *(Priority 5 — Medium)*
- **EP-06**: Model Routing *(Priority 6 — Optional ⚪)*
- **EP-07**: Streaming UX Rework *(Priority 7 — Optional ⚪)*
- **EP-08**: App Analysis for Suggestions *(Priority 8 — Optional ⚪)*

---

## Epic 1: Structured JSON Output & Robust callLLM

**Goal:** Replace the fragile markdown-based file parser with structured JSON output from the LLM, and make callLLM() robust with proper modes, iterative backoff, and logging. This is the highest-priority change as it eliminates the root cause of most generation failures.

**FRs covered:** FR1, FR8, FR19 | **NFRs covered:** NFR2, NFR3

---

### Story 1.1: Define the JSON output schema for file generation

As a developer,
I want a clear TypeScript interface for the LLM JSON output,
So that the parser has a well-defined contract and generated files are consistently structured.

**Acceptance Criteria:**

**Given** the project has a `src/types/index.ts` file
**When** I look for LLM output types
**Then** I find a `GenerationOutput` type: `{ files: Array<{ path: string; content: string }> }`
**And** I find a `RefinementOutput` type: `{ changes: Array<{ path: string; content: string }> }`
**And** both types are exported from `src/types/index.ts`

---

### Story 1.2: Update all generation prompts to request JSON output

As the system,
I want all LLM generation prompts to instruct the model to return a JSON object,
So that file extraction is deterministic and does not rely on markdown heuristics.

**Acceptance Criteria:**

**Given** a generation, refinement, or suggestion call is made
**When** the prompt is sent to the LLM
**Then** the prompt instructs the model to return `{ "files": [...] }` format for generation
**And** the prompt instructs the model to return `{ "changes": [...] }` format for refinements
**And** `response_format: { type: 'json_object' }` is set when the model publisher supports it
**And** no markdown file block format instruction (`### File: \`path\``) remains in any prompt

---

### Story 1.3: Replace parseFileBlocks() with a JSON response parser

As a developer,
I want `parseFileBlocks()` removed and replaced with a JSON parser,
So that file extraction has zero regex heuristics and fails clearly when the LLM response is malformed.

**Acceptance Criteria:**

**Given** an LLM response is received
**When** `parseGenerationOutput(raw)` is called
**Then** it calls `JSON.parse()` on the response (after stripping optional markdown fences via `extractJSON()`)
**And** it returns a `TemplateFile[]` array
**And** it throws a descriptive error if `files` is missing or empty
**And** it auto-normalizes `.ts` files containing JSX to `.tsx` (preserving existing logic)
**And** the old `parseFileBlocks()` function is deleted from App.tsx

---

### Story 1.4: Refactor callLLM() to support explicit modes

As the system,
I want `callLLM()` to accept a `mode` parameter (`'text' | 'json' | 'streaming'`),
So that each call type is explicit and the function does not mix concerns.

**Acceptance Criteria:**

**Given** a caller invokes `callLLM()`
**When** `mode: 'json'` is passed
**Then** the call is non-streamed and `response_format` is set when supported
**When** `mode: 'streaming'` is passed
**Then** the call uses SSE and calls `onChunk` with each delta
**When** `mode: 'text'` is passed
**Then** the call is non-streamed with no special format
**And** all existing callers are updated to use the new signature
**And** no behavior regression occurs on generation, refinement, or suggestion flows

---

### Story 1.5: Replace recursive 429 retry with iterative exponential backoff

As the system,
I want `callLLM()` to retry with exponential backoff instead of recursing,
So that rate limit handling is safe and predictable without risk of stack overflow.

**Acceptance Criteria:**

**Given** the LLM API returns HTTP 429
**When** `callLLM()` handles the response
**Then** it retries with delays: 1s → 2s → 4s → 8s (max 3 retries)
**And** it respects the `Retry-After` header when present
**And** it does NOT call itself recursively
**Given** the API returns HTTP 401 or 400
**When** `callLLM()` handles the response
**Then** it fails immediately without retrying
**And** it logs a structured error: `{ model, status, durationMs }`

---

## Epic 2: Prompt Builder Layer & Architecture Refactor

**Goal:** Extract all inline prompt strings from App.tsx into a dedicated `prompt-builders.ts` service, and decompose the monolithic App.tsx (1300+ lines) into focused hooks and services. This eliminates copy-pasted rule blocks and makes the codebase testable.

**FRs covered:** FR2, FR6, FR12 | **NFRs covered:** NFR1, NFR6, NFR7

---

### Story 2.1: Create the prompt-builders.ts service

As a developer,
I want a dedicated `src/lib/prompt-builders.ts` file,
So that all prompt construction is centralized and App.tsx contains zero prompt strings.

**Acceptance Criteria:**

**Given** the project structure
**When** I look for prompt construction logic
**Then** I find it exclusively in `src/lib/prompt-builders.ts`
**And** the file exports: `buildSystemPrompt`, `buildGeneratePrompt`, `buildRefinePrompt`, `buildSuggestionPrompt`, `buildReviewPrompt`
**And** it defines shared constants: `CODEGEN_RULES`, `JSX_RULES`, `OUTPUT_FORMAT_RULES`
**And** it has zero UI or React imports

---

### Story 2.2: Implement buildSystemPrompt()

As the system,
I want a `buildSystemPrompt()` function that contains only the role, template contract, and output format,
So that every LLM call shares a consistent system-level context without task-specific content.

**Acceptance Criteria:**

**Given** `buildSystemPrompt({ role, templateManifest, outputFormat })` is called
**When** the result is used as the system message
**Then** it contains the model's role definition
**And** it contains the template contract (stack, allowed/forbidden files, allowed imports)
**And** it contains the output format specification
**And** it does NOT contain task-specific instructions (those belong in task prompts)

---

### Story 2.3: Implement buildGeneratePrompt(), buildRefinePrompt(), buildSuggestionPrompt(), buildReviewPrompt()

As the system,
I want dedicated builder functions for each task type,
So that each prompt contains only the minimal context needed for its specific task.

**Acceptance Criteria:**

**Given** `buildGeneratePrompt({ userRequest, coreFilesContext })` is called
**When** the result is sent to the LLM
**Then** it contains the user request and minimal context only
**And** it does NOT repeat rule blocks already present in the system prompt

**Given** `buildRefinePrompt({ originalPrompt, refinement, currentFiles })` is called
**When** the result is sent to the LLM
**Then** it contains the original context, the refinement request, and the JSON output instruction
**And** it instructs the model to return ONLY modified files

**Given** `buildSuggestionPrompt({ originalPrompt, fileList })` is called
**When** the result is sent to the LLM
**Then** it requests exactly 3 suggestions in JSON format
**And** it does NOT include file contents

**Given** `buildReviewPrompt({ code, filePath })` is called
**When** the result is sent to the LLM
**Then** it contains the code to review and a validation checklist

---

### Story 2.4: Replace all inline prompts in App.tsx with builder calls

As a developer,
I want all inline prompt template strings removed from App.tsx,
So that App.tsx contains zero prompt logic and becomes a pure UI orchestrator.

**Acceptance Criteria:**

**Given** App.tsx
**When** I search for inline prompt strings (multi-line template literals with LLM instructions)
**Then** I find none — all prompt strings are replaced by builder function calls
**And** `handleGenerate` calls `buildGeneratePrompt()`
**And** `handleRefine` calls `buildRefinePrompt()`
**And** `handleApplySuggestion` calls `buildRefinePrompt()` with suggestion context
**And** `generateSuggestions` calls `buildSuggestionPrompt()`
**And** `code-reviewer.ts` calls `buildReviewPrompt()`

---

### Story 2.5: Create useGenerationEngine hook

As a developer,
I want a `useGenerationEngine` hook containing all generation/refinement/suggestion orchestration,
So that App.tsx is reduced to UI concerns only.

**Acceptance Criteria:**

**Given** `useGenerationEngine()` is called in App.tsx
**When** the hook is initialized
**Then** it exposes: `{ generate, refine, applySuggestion, isGenerating, streamingContent, currentGeneration }`
**And** it contains all logic from `handleGenerate`, `handleRefine`, `handleApplySuggestion`
**And** it uses prompt builders from `prompt-builders.ts`
**And** App.tsx does not contain any LLM orchestration logic

---

### Story 2.6: Create useTemplateFiles and useSuggestionsEngine hooks

As a developer,
I want `useTemplateFiles` and `useSuggestionsEngine` hooks,
So that template loading and suggestion logic are each encapsulated and independently testable.

**Acceptance Criteria:**

**Given** `useTemplateFiles()` is called
**When** the hook mounts
**Then** it exposes `{ templateFiles, isLoadingTemplate, error }`
**And** it calls `loadTemplateFiles()` internally

**Given** `useSuggestionsEngine()` is called
**When** `generateSuggestions(generation)` is invoked
**Then** it exposes `{ suggestions, generateSuggestions, isLoadingSuggestions }`
**And** it handles the 3s delay and fallback suggestions internally
**And** App.tsx does not contain any suggestion logic

---

### Story 2.7: Create response-parser.ts service

As a developer,
I want a `src/lib/response-parser.ts` service,
So that all LLM response parsing is centralized and App.tsx contains zero parsing logic.

**Acceptance Criteria:**

**Given** an LLM generation response
**When** `parseGenerationOutput(raw)` is called
**Then** it returns a `TemplateFile[]` array parsed from JSON

**Given** an LLM refinement response
**When** `parseRefinementOutput(raw)` is called
**Then** it returns only the changed files as a `TemplateFile[]`

**Given** an LLM suggestion response
**When** `parseSuggestions(raw)` is called
**Then** it returns a `Suggestion[]` array
**And** all three parsers are imported by hooks — not by App.tsx directly

---

## Epic 3: Template Manifest & Context Management

**Goal:** Replace the injection of 50+ full template files into LLM prompts with a compact Template Manifest, and implement context level management so only the relevant context is sent per task type.

**FRs covered:** FR5, FR10, FR14, FR17 | **NFRs covered:** NFR5

---

### Story 3.1: Define the Template Manifest with dynamic component and utility listing

As a developer,
I want a `TEMPLATE_MANIFEST` constant in `src/lib/template-manifest.ts` and an updated `template-loader.ts` that produces a structured manifest at runtime,
So that the LLM receives a compact, declarative description of the template — including the list of available components and utilities — instead of 50+ raw file contents.

**Acceptance Criteria:**

**Given** `src/lib/template-manifest.ts` exists
**When** I inspect `TEMPLATE_MANIFEST`
**Then** it is a plain string describing: stack, main app file, CSS file, components folder, persistence method
**And** it is human-readable and injectable into prompts as-is

**Given** `src/lib/template-loader.ts` is updated
**When** `loadTemplateManifest()` is called
**Then** it returns a structured object containing:
  - `availableComponents: string[]` — list of filenames found under `src/components/ui/`
  - `availableUtilities: string[]` — list of filenames found under `src/lib/`
  - `allowedImports: string[]` — the `ALLOWED_IMPORTS` constant from `template-manifest.ts`
  - `manifest: string` — the human-readable `TEMPLATE_MANIFEST` string
**And** this structured object is passed to `buildSystemPrompt()` instead of raw file contents
**And** `template-loader.ts` no longer serializes full file contents into the prompt context

---

### Story 3.2: Define ALLOWED_OUTPUT_FILES, FORBIDDEN_OUTPUT_FILES, and ALLOWED_IMPORTS

As the system,
I want explicit lists for allowed outputs and imports,
So that both the prompt builder and the output validator share the same contract.

**Acceptance Criteria:**

**Given** `src/lib/template-manifest.ts`
**When** I look for file and import contracts
**Then** I find `ALLOWED_OUTPUT_FILES: string[]` containing `src/App.tsx`, `src/index.css`, `src/components/*.tsx`
**And** I find `FORBIDDEN_OUTPUT_FILES: string[]` containing `src/main.tsx`, `src/main.css`, `vite.config.ts`, `src/components/ui/*`
**And** I find `ALLOWED_IMPORTS: string[]` containing `react`, `sonner`, `@/components/ui/`, `@/lib/utils`, `@/hooks/`, `@github/spark/hooks`
**And** these constants are exported and used by both `prompt-builders.ts` and `output-validator.ts`

---

### Story 3.3: Inject Template Manifest into system prompt (replace full file content injection)

As the system,
I want `buildSystemPrompt()` to use the Template Manifest instead of serialized file contents,
So that prompt size is reduced by ~60-70% for non-refinement calls.

**Acceptance Criteria:**

**Given** a generation call is made
**When** the system prompt is constructed
**Then** it uses `TEMPLATE_MANIFEST` text — not raw file contents
**And** the `coreFilesContext` block (App.tsx + index.css full content) is removed from the system prompt
**And** prompt size is measurably smaller (observable via observability logs from EP-05)
**And** no regression in generation quality (manual smoke test on 3 prompts)

---

### Story 3.4: Implement context levels for LLM calls (minimal / standard / full)

As the system,
I want a context level selector that determines how much context is sent per task type,
So that token usage is proportional to task complexity.

**Acceptance Criteria:**

**Given** a suggestion call is made
**When** `selectContextLevel('suggest')` is called
**Then** it returns `'minimal'` — only app summary, no file contents

**Given** a refinement call is made
**When** `selectContextLevel('refine')` is called
**Then** it returns `'standard'` — only App.tsx + index.css + modified components

**Given** a full rewrite is requested
**When** `selectContextLevel('generate')` is called
**Then** it returns `'full'` — complete custom file context

---

### Story 3.5: Clarify and enforce useKV vs useLocalStorage usage

As a developer,
I want clear documentation and enforcement of the persistence boundary,
So that generated apps use useKV and the builder tool uses useLocalStorage — with no cross-contamination.

**Acceptance Criteria:**

**Given** prompts are built for app generation
**When** I inspect the persistence instructions
**Then** they explicitly say: "Use useKV for data persistence in the generated app"
**And** they explicitly say: "NEVER use useLocalStorage in generated apps"
**Given** the builder tool's own state (history, session)
**When** I inspect the hooks used
**Then** `useLocalStorage` is used for `spark-generations` history and session state
**And** no `useKV` calls exist in the builder tool's own code

---

## Epic 4: Local Validation & File Contract Enforcement

**Goal:** Add robust local validation after generation — checking allowed files, forbidden imports, and code correctness — without requiring an additional LLM call. Re-enable the code reviewer that was commented out.

**FRs covered:** FR7, FR13 | **NFRs covered:** NFR2

---

### Story 4.1: Create output-validator.ts service

As a developer,
I want a `src/lib/output-validator.ts` service,
So that post-generation validation is centralized, fast, and LLM-free.

**Acceptance Criteria:**

**Given** `output-validator.ts` exists
**When** `validateOutput(files)` is called
**Then** it returns `{ valid: boolean; errors: string[]; warnings: string[] }`
**And** it has zero LLM calls
**And** it has zero external dependencies beyond the manifest constants

---

### Story 4.2: Implement allowed files check and forbidden imports check

As the system,
I want generated files validated against the allowed list and scanned for forbidden imports,
So that the LLM cannot write forbidden files or import forbidden packages.

**Acceptance Criteria:**

**Given** the LLM returns a file not in `ALLOWED_OUTPUT_FILES`
**When** `validateOutput()` runs
**Then** the file is filtered out and a warning is logged: `"File ${path} is not in allowed output files — skipped"`

**Given** a generated file contains `import ... from '@phosphor-icons/react'`
**When** `validateOutput()` runs
**Then** it adds an error: `"Forbidden import '@phosphor-icons/react' found in ${path}"`
**And** a toast warning is shown to the user

---

### Story 4.3: Implement export default check and file contract validation

As the system,
I want `src/App.tsx` validated for the presence of `export default` and the absence of modifications to forbidden files,
So that the preview iframe never silently fails due to a missing export.

**Acceptance Criteria:**

**Given** the LLM returns an `src/App.tsx` without `export default`
**When** `validateOutput()` runs
**Then** it adds an error: `"App.tsx is missing export default — preview will not work"`
**And** a toast error is shown to the user

**Given** the LLM attempts to return `src/main.tsx` or `vite.config.ts`
**When** `validateOutput()` runs
**Then** those files are stripped and a warning is logged

---

### Story 4.4: Re-enable code reviewer for initial generation

As the system,
I want the LLM-powered `reviewGeneratedFiles()` to run after initial generation,
So that syntax errors are caught and fixed before the preview is shown.

**Acceptance Criteria:**

**Given** initial generation completes in `handleGenerate` (or `useGenerationEngine`)
**When** the review step runs
**Then** the commented-out `reviewGeneratedFiles()` block is re-enabled
**And** if no issues are found: no toast is shown (silent pass)
**And** if issues are fixed: toast shows `"Fixed N syntax issue(s) in M file(s)"`
**And** the review does not block the success toast — it runs inline before setting generation state

---

## Epic 5: Observability, Pipeline & Incremental Changes

**Goal:** Add structured observability to all LLM calls, formalize the generation pipeline as explicit named steps, and support incremental JSON changes for refinements to reduce token usage.

**FRs covered:** FR3, FR15, FR18 | **NFRs covered:** NFR5

---

### Story 5.1: Create observability logger

As a developer,
I want a `src/lib/observability.ts` logger,
So that every LLM call emits structured metrics I can use to diagnose failures and optimize costs.

**Acceptance Criteria:**

**Given** `src/lib/observability.ts` exists
**When** an LLM call is made
**Then** `logLLMCall(event)` is called with: `{ model, task, promptLengthChars, responseLengthChars, durationMs, filesGenerated?, error? }`
**And** the log is emitted as `console.debug` (non-intrusive in production)
**And** token estimate is approximated as `Math.ceil(chars / 4)`

---

### Story 5.2: Wire observability to all callLLM() calls

As the system,
I want all LLM calls to emit observability events automatically,
So that no call goes untracked.

**Acceptance Criteria:**

**Given** any call to `callLLM()` is made
**When** the call completes (success or error)
**Then** `logLLMCall()` is called with the full event data
**And** duration is measured with `performance.now()`
**And** file count is included for generation task calls
**And** errors are captured and included in the log event

---

### Story 5.3: Define explicit pipeline interface and intent classification

As a developer,
I want the generation pipeline defined as named, discrete async functions,
So that each step is independently testable and the flow is self-documenting.

**Acceptance Criteria:**

**Given** a generation request arrives
**When** `runGenerationPipeline(input)` is called
**Then** it executes these named steps in order: `classifyIntent` → `buildPrompt` → `callLLM` → `parseOutput` → `validateOutput` → `repairIfNeeded` → `mergeTemplate` → `compilePreview`
**And** each step is an independently importable async function
**And** `classifyIntent(prompt, hasCurrentGeneration)` returns `'new' | 'refine' | 'suggest'` using rule-based logic (no LLM call)
**And** `compilePreview(files)` triggers the preview iframe refresh after the template merge is complete
**And** `compilePreview` is the last step — if it fails, a toast error is shown but the generated files are still saved

---

### Story 5.4: Implement incremental JSON change format for refinements

As the system,
I want refinement calls to use an incremental `{ "changes": [...] }` format,
So that only modified files are returned and response tokens are minimized.

**Acceptance Criteria:**

**Given** a refinement or suggestion application call is made
**When** `buildRefinePrompt()` constructs the prompt
**Then** it requests `{ "changes": [{ "path": "...", "content": "..." }] }` format
**And** the prompt explicitly states: "Return ONLY the files you are modifying"
**Given** the LLM returns a changes-format response
**When** `mergeTemplate(baseFiles, changes)` is called
**Then** it merges only the changed files into the existing generation
**And** it falls back to full `{ "files": [...] }` format if `changes` key is absent

---

## Epic 6: Model Routing ⚪ OPTIONAL

**Goal:** Use different models for different task types (generation, refinement, review, suggestions) to optimize cost and quality. Model selection must be configurable — never hardcoded by name.

**FRs covered:** FR4, FR16 | **Depends on:** EP-01, EP-05

> ⚪ **This epic is OPTIONAL.** It should only be started after Epics 1–5 are complete and validated. Model names (`gpt-5`, `gpt-4.1`) are volatile — implementation must use capability tags, not hardcoded identifiers.

---

### Story 6.1: Create model-router.ts service

As the system,
I want a `src/lib/model-router.ts` service,
So that model selection per task type is centralized and configurable.

**Acceptance Criteria:**

**Given** `model-router.ts` exists
**When** `selectModel(task, availableModels)` is called
**Then** it returns the appropriate model ID for the task
**And** it uses a configurable routing table based on capability tags (`large`, `mini`), not model names
**And** it falls back to the user-selected model if no routing match is found

---

### Story 6.2: Define default model routing table

As the system,
I want a default routing table mapping tasks to model capability levels,
So that sensible defaults exist without hardcoding volatile model identifiers.

**Acceptance Criteria:**

**Given** the routing table in `model-router.ts`
**When** I inspect its structure
**Then** `generate` → first model tagged as `large` in the catalog
**And** `review` → first model tagged as `large`
**And** `suggest` → first model tagged as `mini`
**And** `refine` → first model tagged as `mini` or `large` (configurable)
**And** the table is overridable via a config object

---

### Story 6.3: Wire model router to callLLM() calls

As the system,
I want all `callLLM()` invocations to resolve model via the model router,
So that the correct model is used automatically per task type.

**Acceptance Criteria:**

**Given** `callLLM({ task, mode, messages })` is called
**When** model resolution runs
**Then** `selectModel(task, availableModels)` is called to resolve the model
**And** the user-selected model in the UI acts as an explicit override
**And** no regression in behavior when model router returns the same model as before

---

## Epic 7: Streaming UX Rework ⚪ OPTIONAL

**Goal:** Replace streaming-based generation with non-streamed JSON + a UI progress indicator, making multi-file generation more reliable while maintaining perceived responsiveness.

**FRs covered:** FR9 | **NFRs covered:** NFR4 | **Depends on:** EP-01, EP-01 (Story 1.4)

> ⚪ **This epic is OPTIONAL.** It involves a product UX decision — streaming provides perceived responsiveness. Removing it without a replacement progress indicator will degrade the user experience. Only implement after EP-01 is fully stable and a UX replacement is agreed upon.

---

### Story 7.1: Replace streaming generation with non-streamed JSON + step progress UI

As a user,
I want to see generation progress through a step indicator instead of streaming text,
So that generation is both reliable (JSON) and feels responsive.

**Acceptance Criteria:**

**Given** a generation is triggered
**When** the generation is in progress
**Then** initial generation uses `mode: 'json'` (non-streamed)
**And** the UI displays animated step indicators: "Connecting…" → "Generating…" → "Validating…" → "Done"
**And** no streaming text appears in the generation card
**And** the `streamingContent` state and `detectedFiles` useMemo are removed from App.tsx

---

### Story 7.2: Preserve streaming option for large full-context refinements

As the system,
I want streaming to remain available as a fallback for full-context calls,
So that long waits on large refinements do not appear frozen.

**Acceptance Criteria:**

**Given** a full-context (`'full'`) generation call is made
**When** `selectContextLevel()` returns `'full'`
**Then** `callLLM()` may use `mode: 'streaming'` at the hook's discretion
**Given** a minimal or standard context call is made
**When** `selectContextLevel()` returns `'minimal'` or `'standard'`
**Then** `callLLM()` uses `mode: 'json'` (non-streamed)

---

## Epic 8: App Analysis for Suggestions ⚪ OPTIONAL

**Goal:** Add a lightweight app analysis step before suggestion generation to produce a structured APP_ANALYSIS summary, improving suggestion relevance for complex apps.

**FRs covered:** FR11 | **Depends on:** EP-02, EP-02 (Story 2.6)

> ⚪ **This epic is OPTIONAL.** It adds an extra LLM call before suggestion generation. Useful for complex apps; may be overkill for simple ones. Implement only if suggestion quality is identified as a recurring issue after the roadmap is complete.

---

### Story 8.1: Implement APP_ANALYSIS pre-step for suggestions

As the system,
I want an app analysis step that runs before suggestion generation,
So that the suggestion prompt has structured context about the app's characteristics.

**Acceptance Criteria:**

**Given** a generation completes and suggestions are being prepared
**When** `analyzeApp(files)` is called
**Then** it returns `AppAnalysis: { app_type, persistence, filters, settings, charts }`
**And** it uses `mode: 'json'` with a mini model (minimal tokens)
**And** the analysis result is passed to `buildSuggestionPrompt()`

---

### Story 8.2: Pass app analysis to suggestion prompt builder

As the system,
I want `buildSuggestionPrompt()` to accept an optional `appAnalysis` parameter,
So that suggestions are enriched with structural context when available.

**Acceptance Criteria:**

**Given** `buildSuggestionPrompt({ originalPrompt, fileList, appAnalysis })` is called with analysis
**When** the prompt is constructed
**Then** it includes a structured `APP_ANALYSIS` context block
**Given** `appAnalysis` is not provided
**When** the prompt is constructed
**Then** it falls back to the current behavior (backward compatible)
