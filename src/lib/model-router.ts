/**
 * model-router.ts
 * Centralized model routing service for task-based model selection.
 * Uses named model configurations (quality / intermediate / fast) — each
 * configuration maps every task type to a specific modelId and tokenLimit.
 */

/** Task types supported by the generation pipeline */
export type TaskType = 'generate' | 'refine' | 'review' | 'suggest'

/** The modelId + tokenLimit pair for a specific task within a config */
export interface TaskConfig {
  modelId: string
  tokenLimit: number
}

/** A named model configuration entry (e.g. quality / intermediate / fast) */
export interface ModelConfig {
  id: string
  name: string
  description: string
  tasks: Record<TaskType, TaskConfig>
}

/**
 * Resolves the TaskConfig (modelId + tokenLimit) for a given config and task.
 * Returns null if the config or task is not found.
 */
export function resolveTaskConfig(
  configs: ModelConfig[],
  configId: string,
  task: TaskType,
): TaskConfig | null {
  const config = configs.find(c => c.id === configId)
  if (!config) return null
  return config.tasks[task] ?? null
}

/**
 * Returns the modelId for a given config and task.
 * Falls back to '' if not found.
 */
export function resolveModelId(
  configs: ModelConfig[],
  configId: string,
  task: TaskType,
): string {
  return resolveTaskConfig(configs, configId, task)?.modelId ?? ''
}

/**
 * Returns the tokenLimit for a given config and task.
 * Falls back to DEFAULT_TOKEN_LIMIT if not found.
 */
export const DEFAULT_TOKEN_LIMIT = 8000

export function resolveTokenLimit(
  configs: ModelConfig[],
  configId: string,
  task: TaskType,
): number {
  return resolveTaskConfig(configs, configId, task)?.tokenLimit ?? DEFAULT_TOKEN_LIMIT
}
