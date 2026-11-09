import type { ScenarioConfiguration } from './simulation-engine'

export const scenarioStorageKey = 'architecture-run:scenario'
export const completionStorageKey = 'architecture-run:completion'
export const selectedLearningScenarioKey = 'architecture-run:selected-learning-scenario'

export function loadSelectedLearningScenario(storage: Storage | undefined, validIds: readonly string[], fallback: string): string {
  const selected = storage?.getItem(selectedLearningScenarioKey)
  return selected && validIds.includes(selected) ? selected : fallback
}

export function saveSelectedLearningScenario(storage: Storage | undefined, id: string) {
  storage?.setItem(selectedLearningScenarioKey, id)
}

const scenarioCompletionKey = (id: string) => `${completionStorageKey}:${id}`
export function loadScenarioCompletion(storage: Storage | undefined, id: string): boolean {
  try { return JSON.parse(storage?.getItem(scenarioCompletionKey(id)) ?? 'false') === true } catch { return false }
}
export function saveScenarioCompletion(storage: Storage | undefined, id: string) {
  storage?.setItem(scenarioCompletionKey(id), 'true')
}
export function clearScenarioCompletion(storage: Storage | undefined, id: string) {
  storage?.removeItem(scenarioCompletionKey(id))
  for (let level = 1; level <= 4; level++) storage?.removeItem(`${scenarioCompletionKey(id)}:${level}`)
}

const levelCompletionKey = (id: string, level: number) => `${scenarioCompletionKey(id)}:${level}`
export function loadLearningLevelCompletion(storage: Storage | undefined, id: string, level: number): boolean {
  if (level === 1) return loadScenarioCompletion(storage, id)
  try { return JSON.parse(storage?.getItem(levelCompletionKey(id, level)) ?? 'false') === true } catch { return false }
}
export function saveLearningLevelCompletion(storage: Storage | undefined, id: string, level: number) {
  if (level === 1) saveScenarioCompletion(storage, id)
  else storage?.setItem(levelCompletionKey(id, level), 'true')
}

function isValidScenario(value: unknown): value is ScenarioConfiguration {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  const capacity = (entry: unknown): entry is { readRps: number; writeRps: number } => {
    if (!entry || typeof entry !== 'object') return false
    const current = entry as Record<string, unknown>
    return typeof current.readRps === 'number' && Number.isFinite(current.readRps) && current.readRps >= 0 && typeof current.writeRps === 'number' && Number.isFinite(current.writeRps) && current.writeRps >= 0
  }
  const distribution = candidate.shardDistribution
  const validDistribution = distribution === 'even' || (Array.isArray(distribution) && distribution.every((weight) => typeof weight === 'number' && Number.isFinite(weight) && weight >= 0) && Math.abs(distribution.reduce((sum, weight) => sum + weight, 0) - 1) < 0.0001)
  return typeof candidate.requestsPerSecond === 'number' && Number.isFinite(candidate.requestsPerSecond) && candidate.requestsPerSecond >= 0 && typeof candidate.readRatio === 'number' && Number.isFinite(candidate.readRatio) && candidate.readRatio >= 0 && candidate.readRatio <= 1 && capacity(candidate.dbCapacity) && capacity(candidate.scaleUpCapacity) && Number.isInteger(candidate.readReplicas) && (candidate.readReplicas as number) >= 0 && Number.isInteger(candidate.shardCount) && (candidate.shardCount as number) >= 0 && validDistribution && (distribution === 'even' || distribution.length === candidate.shardCount)
}

export function loadScenario(storage: Storage | undefined, fallback: ScenarioConfiguration): ScenarioConfiguration {
  if (!storage) return fallback
  try {
    const value = JSON.parse(storage.getItem(scenarioStorageKey) ?? 'null') as ScenarioConfiguration | null
    return isValidScenario(value) ? value : fallback
  } catch { return fallback }
}

export function saveScenario(storage: Storage | undefined, scenario: ScenarioConfiguration) {
  storage?.setItem(scenarioStorageKey, JSON.stringify(scenario))
}

export function clearScenario(storage: Storage | undefined) { storage?.removeItem(scenarioStorageKey) }
export function loadCompletion(storage: Storage | undefined): boolean { try { return JSON.parse(storage?.getItem(completionStorageKey) ?? 'false') === true } catch { return false } }
export function saveCompletion(storage: Storage | undefined) { storage?.setItem(completionStorageKey, 'true') }
export function clearCompletion(storage: Storage | undefined) { storage?.removeItem(completionStorageKey) }
