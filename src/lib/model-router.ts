/**
 * model-router.ts
 * Centralized model routing service for task-based model selection.
 * Uses capability tags (large/mini) inferred from model IDs — never hardcoded model names.
 */

/** Task types supported by the generation pipeline */
export type TaskType = 'generate' | 'refine' | 'review' | 'suggest'

/** Capability level tags for model classification */
export type CapabilityTag = 'large' | 'mini'

/** A model entry from the GitHub Models catalog */
export interface ModelEntry {
  id: string
  name: string
  publisher: string
  tags?: CapabilityTag[]
}

/** Maps each task type to the desired capability tag */
export type ModelRoutingTable = Readonly<Record<TaskType, CapabilityTag>>

/**
 * Default routing table mapping tasks to model capability levels.
 * Uses capability tags, not model names, to remain stable as catalog changes.
 */
export const DEFAULT_ROUTING_TABLE: ModelRoutingTable = Object.freeze({
  /** Full app generation requires maximum capability for best output quality */
  generate: 'large',
  /** Code review requires strong reasoning to detect subtle bugs */
  review: 'large',
  /** Suggestion prompts are lightweight (file paths only) — mini model is cost-effective */
  suggest: 'mini',
  /** Incremental refinements target specific files — mini is sufficient and configurable */
  refine: 'mini',
})

/**
 * Infers the capability tag for a model based on its id/name heuristics.
 * If explicit tags are present on the model, they take priority over heuristics.
 * The GitHub Models API does not include capability tags, so we derive them.
 *
 * Priority: explicit model.tags[0] → keyword heuristics (mini/large)
 * Mini model keywords: 'mini', 'small', '3.5', 'flash', 'haiku', 'phi', 'nano'
 * Everything else is considered 'large'.
 */
export function inferCapabilityTag(model: ModelEntry): CapabilityTag {
  // Prefer explicit tags over heuristics when available
  if (model.tags && model.tags.length > 0) {
    return model.tags[0]
  }
  const lowerIdName = (model.id + ' ' + model.name).toLowerCase()
  const miniKeywords = ['mini', 'small', '3.5', 'flash', 'haiku', 'phi', 'nano']
  return miniKeywords.some((kw) => lowerIdName.includes(kw)) ? 'mini' : 'large'
}

/**
 * Selects the appropriate model ID for a given task type.
 *
 * Resolution order:
 * 1. Find first model whose inferred capability tag matches the routing table entry for `task`
 * 2. If no match found, fall back to availableModels[0].id
 * 3. If availableModels is empty, return ''
 *
 * @param task - The task type to route
 * @param availableModels - List of available models from the catalog
 * @param routingTable - Optional custom routing table (defaults to DEFAULT_ROUTING_TABLE)
 * @returns The resolved model ID string
 */
export function selectModel(
  task: TaskType,
  availableModels: ModelEntry[],
  routingTable: ModelRoutingTable = DEFAULT_ROUTING_TABLE,
): string {
  const desiredTag = routingTable[task]
  const match = availableModels.find((m) => inferCapabilityTag(m) === desiredTag)
  return match?.id ?? availableModels[0]?.id ?? ''
}
