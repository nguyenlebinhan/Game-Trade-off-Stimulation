import type { ScenarioConfiguration } from './simulation-engine'

export type ScenarioId = 'flash-sale' | 'chat' | 'video'
export const availableScenarioIds: readonly ScenarioId[] = ['flash-sale']
export type LearningStage = 'General' | 'Guided trade-offs' | 'Self-configure' | 'Deep dive'

export type LearningLevel = Readonly<{
  id: string
  number: number
  stage: LearningStage
  title: string
  description: string
  status: 'playable' | 'locked'
  workload: ScenarioConfiguration
}>

export type LearningScenario = Readonly<{
  id: ScenarioId
  title: string
  description: string
  mission: string
  workload: ScenarioConfiguration
  levels: readonly LearningLevel[]
}>

const levels = (prefix: string, firstTitle: string, firstDescription: string, workload: ScenarioConfiguration): readonly LearningLevel[] => {
  const elevated = (factor: number): ScenarioConfiguration => ({ ...workload, requestsPerSecond: Math.round(workload.requestsPerSecond * factor) })
  return [
    { id: `${prefix}-general`, number: 1, stage: 'General', title: firstTitle, description: firstDescription, status: 'playable', workload },
    { id: `${prefix}-guided`, number: 2, stage: 'Guided trade-offs', title: 'Compare architecture choices', description: 'A higher request rate tests how architectural choices change the bottleneck.', status: 'locked', workload: elevated(1.5) },
    { id: `${prefix}-configure`, number: 3, stage: 'Self-configure', title: 'Design within constraints', description: 'Choose components and capacity for a larger workload.', status: 'locked', workload: elevated(2.2) },
    { id: `${prefix}-deep-dive`, number: 4, stage: 'Deep dive', title: 'Handle production failure modes', description: 'A skewed shard workload adds a bounded queue and tighter request timeout.', status: 'locked', workload: { ...elevated(2.5), shardCount: 2, shardDistribution: [0.7, 0.3], databaseQueueCapacity: 400, requestTimeoutMs: 1000 } },
  ]
}

const base = (requestsPerSecond: number, readRatio: number, readRps: number, writeRps: number): ScenarioConfiguration => ({
  requestsPerSecond, readRatio, dbCapacity: { readRps, writeRps }, scaleUpCapacity: { readRps: 0, writeRps: 0 },
  readReplicas: 0, shardCount: 0, shardDistribution: 'even', simulationWindowSeconds: 60,
  databaseQueueCapacity: 0, requestTimeoutMs: 3000,
})

export const learningScenarios: readonly LearningScenario[] = [
  {
    id: 'flash-sale', title: 'Flash sale', description: 'Keep product browsing and checkout available under an elevated request rate.',
    mission: 'Stabilize the store before the flash sale starts.', workload: { ...base(1240, .75, 500, 180), flashSaleMultiplier: 1.8 },
    levels: levels('flash-sale', 'Database overload', 'Find the bottleneck in a preconfigured flash-sale system.', { ...base(1240, .75, 500, 180), flashSaleMultiplier: 1.8 }),
  },
  {
    id: 'chat', title: 'Team chat', description: 'Balance fast message delivery, durable writes, and growing connections.',
    mission: 'Keep team messages flowing as usage grows.', workload: base(900, .35, 700, 420),
    levels: levels('chat', 'Message delivery bottleneck', 'Inspect a preconfigured chat workload and identify its constrained tier.', base(900, .35, 700, 420)),
  },
  {
    id: 'video', title: 'Video platform', description: 'Serve read-heavy catalog traffic while controlling origin load.',
    mission: 'Protect the video catalog during a popular release.', workload: base(1800, .94, 650, 120),
    levels: levels('video', 'Catalog traffic surge', 'Inspect a preconfigured, read-heavy video catalog workload.', base(1800, .94, 650, 120)),
  },
]

export const defaultScenario = learningScenarios[0]
export const getLearningScenario = (id: ScenarioId) => learningScenarios.find((scenario) => scenario.id === id) ?? defaultScenario
