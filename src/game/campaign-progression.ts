export type LearningLevelEvidence = Readonly<{
  baselineObserved: boolean
  diagnosisCorrect: boolean
  hasArchitectureAction: boolean
  hasResult: boolean
  guidedComparisonComplete: boolean
  afterErrorRps: number
  afterQueueRps: number
  afterCostUnits: number
  databaseQueueCapacity: number
  requestTimeoutMs: number
  shardCount: number
  evenShardRouting: boolean
}>

export function isLearningLevelComplete(level: number, evidence: LearningLevelEvidence): boolean {
  if (level === 1) return evidence.baselineObserved && evidence.diagnosisCorrect && evidence.hasArchitectureAction && evidence.hasResult && evidence.afterErrorRps === 0 && evidence.afterQueueRps === 0
  if (level === 2) return evidence.guidedComparisonComplete && evidence.hasResult
  if (level === 3) return evidence.hasResult && evidence.afterErrorRps === 0 && evidence.afterQueueRps === 0 && evidence.afterCostUnits <= 20
  if (level === 4) return evidence.hasResult && evidence.afterErrorRps === 0 && evidence.afterQueueRps === 0 && evidence.databaseQueueCapacity > 0 && evidence.requestTimeoutMs <= 1000 && evidence.shardCount >= 2 && evidence.evenShardRouting
  return false
}

export function isLearningLevelUnlocked(level: number, completedLevels: readonly number[]): boolean {
  return level === 1 || completedLevels.includes(level - 1)
}
