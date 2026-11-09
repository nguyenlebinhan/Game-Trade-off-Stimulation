import { describe, expect, it } from 'vitest'
import { isLearningLevelComplete, isLearningLevelUnlocked, type LearningLevelEvidence } from './campaign-progression'

const healthyEvidence: LearningLevelEvidence = {
  baselineObserved: true,
  diagnosisCorrect: true,
  hasArchitectureAction: true,
  hasResult: true,
  guidedComparisonComplete: true,
  afterErrorRps: 0,
  afterQueueRps: 0,
  afterCostUnits: 20,
  databaseQueueCapacity: 400,
  requestTimeoutMs: 1000,
  shardCount: 2,
  evenShardRouting: true,
}

describe('learning level completion', () => {
  it('requires observation, correct diagnosis, an architecture change, and a healthy after-state for General', () => {
    expect(isLearningLevelComplete(1, healthyEvidence)).toBe(true)
    expect(isLearningLevelComplete(1, { ...healthyEvidence, diagnosisCorrect: false })).toBe(false)
    expect(isLearningLevelComplete(1, { ...healthyEvidence, hasArchitectureAction: false })).toBe(false)
    expect(isLearningLevelComplete(1, { ...healthyEvidence, afterErrorRps: 1 })).toBe(false)
    expect(isLearningLevelComplete(1, { ...healthyEvidence, afterQueueRps: 1 })).toBe(false)
  })

  it('requires all guided trials, a reviewed comparison, and a run even if errors remain', () => {
    expect(isLearningLevelComplete(2, healthyEvidence)).toBe(true)
    expect(isLearningLevelComplete(2, { ...healthyEvidence, afterErrorRps: 100 })).toBe(true)
    expect(isLearningLevelComplete(2, { ...healthyEvidence, guidedComparisonComplete: false })).toBe(false)
    expect(isLearningLevelComplete(2, { ...healthyEvidence, hasResult: false })).toBe(false)
  })

  it('enforces zero errors, zero queue, and the inclusive 20-unit budget for Self-configure', () => {
    expect(isLearningLevelComplete(3, healthyEvidence)).toBe(true)
    expect(isLearningLevelComplete(3, { ...healthyEvidence, afterCostUnits: 20.01 })).toBe(false)
    expect(isLearningLevelComplete(3, { ...healthyEvidence, afterErrorRps: 1 })).toBe(false)
    expect(isLearningLevelComplete(3, { ...healthyEvidence, afterQueueRps: 1 })).toBe(false)
  })

  it('requires the configured production failure profile and a healthy run for Deep dive', () => {
    expect(isLearningLevelComplete(4, healthyEvidence)).toBe(true)
    expect(isLearningLevelComplete(4, { ...healthyEvidence, databaseQueueCapacity: 0 })).toBe(false)
    expect(isLearningLevelComplete(4, { ...healthyEvidence, requestTimeoutMs: 1001 })).toBe(false)
    expect(isLearningLevelComplete(4, { ...healthyEvidence, shardCount: 1 })).toBe(false)
    expect(isLearningLevelComplete(4, { ...healthyEvidence, evenShardRouting: false })).toBe(false)
    expect(isLearningLevelComplete(4, { ...healthyEvidence, afterErrorRps: 1 })).toBe(false)
  })

  it('only unlocks a level after its immediate predecessor is complete', () => {
    expect(isLearningLevelUnlocked(1, [])).toBe(true)
    expect(isLearningLevelUnlocked(2, [])).toBe(false)
    expect(isLearningLevelUnlocked(2, [1])).toBe(true)
    expect(isLearningLevelUnlocked(4, [1, 2])).toBe(false)
    expect(isLearningLevelUnlocked(4, [1, 2, 3])).toBe(true)
  })
})
