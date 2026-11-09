import { describe, expect, it } from 'vitest'
import { clearCompletion, clearScenario, clearScenarioCompletion, loadCompletion, loadLearningLevelCompletion, loadScenario, saveCompletion, saveLearningLevelCompletion, saveScenario } from './persistence'
import type { ScenarioConfiguration } from './simulation-engine'

const scenario: ScenarioConfiguration = { requestsPerSecond: 900, readRatio: 0.6, dbCapacity: { readRps: 500, writeRps: 180 }, scaleUpCapacity: { readRps: 100, writeRps: 0 }, readReplicas: 1, shardCount: 1, shardDistribution: 'even' }

describe('scenario persistence', () => {
  it('round-trips campaign configuration through local storage', () => {
    const storage = new StorageMock()
    saveScenario(storage, scenario)
    expect(loadScenario(storage, scenario)).toEqual(scenario)
  })
  it('falls back safely and clears persisted progress', () => {
    const storage = new StorageMock()
    storage.setItem('architecture-run:scenario', '{bad json')
    expect(loadScenario(storage, scenario)).toBe(scenario)
    saveScenario(storage, scenario); clearScenario(storage)
    expect(storage.getItem('architecture-run:scenario')).toBeNull()
  })

  it.each([
    '{}',
    '{"requestsPerSecond":900}',
    '{"requestsPerSecond":900,"readRatio":2,"dbCapacity":{"readRps":500,"writeRps":180},"scaleUpCapacity":{"readRps":0,"writeRps":0},"readReplicas":0,"shardCount":1,"shardDistribution":"even"}',
  ])('falls back when saved JSON has an invalid scenario shape: %s', (saved) => {
    const storage = new StorageMock()
    storage.setItem('architecture-run:scenario', saved)
    expect(loadScenario(storage, scenario)).toBe(scenario)
  })
})

describe('level completion persistence', () => {
  it('round-trips completion and tolerates malformed state', () => {
    const storage = new StorageMock()
    expect(loadCompletion(storage)).toBe(false)
    saveCompletion(storage)
    expect(loadCompletion(storage)).toBe(true)
    storage.setItem('architecture-run:completion', '{bad json')
    expect(loadCompletion(storage)).toBe(false)
    storage.setItem('architecture-run:completion', '"true"')
    expect(loadCompletion(storage)).toBe(false)
  })
  it('clears completion state for reset', () => {
    const storage = new StorageMock()
    saveCompletion(storage)
    clearCompletion(storage)
    expect(loadCompletion(storage)).toBe(false)
  })

  it('stores each scenario stage independently and keeps General backward-compatible', () => {
    const storage = new StorageMock()
    saveLearningLevelCompletion(storage, 'flash-sale', 1)
    saveLearningLevelCompletion(storage, 'flash-sale', 2)
    expect(loadLearningLevelCompletion(storage, 'flash-sale', 1)).toBe(true)
    expect(loadLearningLevelCompletion(storage, 'flash-sale', 2)).toBe(true)
    expect(loadLearningLevelCompletion(storage, 'flash-sale', 3)).toBe(false)
    expect(loadLearningLevelCompletion(storage, 'chat', 2)).toBe(false)
  })

  it('treats malformed stage completion as incomplete', () => {
    const storage = new StorageMock()
    storage.setItem('architecture-run:completion:flash-sale:3', '{bad json')
    expect(loadLearningLevelCompletion(storage, 'flash-sale', 3)).toBe(false)
    storage.setItem('architecture-run:completion:flash-sale:3', '"true"')
    expect(loadLearningLevelCompletion(storage, 'flash-sale', 3)).toBe(false)
  })

  it('clears all four stage completions for the selected scenario on reset', () => {
    const storage = new StorageMock()
    for (let level = 1; level <= 4; level++) saveLearningLevelCompletion(storage, 'flash-sale', level)
    saveLearningLevelCompletion(storage, 'chat', 2)
    clearScenarioCompletion(storage, 'flash-sale')
    expect([1, 2, 3, 4].map((level) => loadLearningLevelCompletion(storage, 'flash-sale', level))).toEqual([false, false, false, false])
    expect(loadLearningLevelCompletion(storage, 'chat', 2)).toBe(true)
  })
})

class StorageMock implements Storage {
  private values = new Map<string, string>()
  get length() { return this.values.size }
  clear() { this.values.clear() }
  getItem(key: string) { return this.values.get(key) ?? null }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  removeItem(key: string) { this.values.delete(key) }
  setItem(key: string, value: string) { this.values.set(key, value) }
}
