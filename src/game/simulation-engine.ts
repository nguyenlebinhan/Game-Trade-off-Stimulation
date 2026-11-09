export type Capacity = Readonly<{ readRps: number; writeRps: number }>
export type ShardDistribution = 'even' | readonly number[]

export type ScenarioConfiguration = Readonly<{
  requestsPerSecond: number
  readRatio: number
  dbCapacity: Capacity
  scaleUpCapacity: Capacity
  readReplicas: number
  shardCount: number
  shardDistribution: ShardDistribution
  flashSaleMultiplier?: number
  appServers?: number
  appServerCapacities?: readonly number[]
  cacheEnabled?: boolean
  /** Assumed fraction of cacheable reads served from cache when a cache mesh exists. */
  cacheHitRatio?: number
  cacheCapacityRps?: number
  queueWorkers?: number
  workerCapacityRps?: number
  queueCapacity?: number
  asyncWriteRatio?: number
  readReplicaCapacities?: readonly number[]
  loadBalancerEnabled?: boolean
  simulationWindowSeconds?: number
  databaseQueueCapacity?: number
  requestTimeoutMs?: number
}>

export type NodeLoad = Readonly<{
  id: string
  role: 'primary' | 'read-replica'
  shard: number
  readRps: number
  writeRps: number
  readCapacityRps: number
  writeCapacityRps: number
  utilization: number
  queueRps: number
  errorRps: number
}>

export type SimulationSummary = Readonly<{
  servedRps: number
  queueRps: number
  errorRps: number
  errorRate: number
  asyncQueueDepth: number
  queueDepth: number
}>

export type SimulationSnapshot = Readonly<{
  summary: SimulationSummary
  nodes: readonly NodeLoad[]
  latencyMs: number
  costUnits: number
  complexityScore: number
  replicationLagMs: number
  staleReadRate: number
  hotShardId: string | null
  queueWaitMs: number
}>

export type SimulationEvent = Readonly<{
  code: string
  severity: 'info' | 'warning' | 'critical'
  message: string
}>

export type SimulationResult = Readonly<{
  configuration: ScenarioConfiguration
  before: SimulationSnapshot
  after: SimulationSnapshot
  events: readonly SimulationEvent[]
  quickExplanation: string
  technicalExplanation: string
  assumptions: readonly string[]
  limitations: readonly string[]
}>

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach((item) => deepFreeze(item))
    Object.freeze(value)
  }
  return value
}

const round = (value: number, digits = 3) => Number(value.toFixed(digits))

function validate(configuration: ScenarioConfiguration) {
  if (configuration.requestsPerSecond < 0) throw new RangeError('requestsPerSecond must be non-negative')
  if (configuration.readRatio < 0 || configuration.readRatio > 1) throw new RangeError('readRatio must be between 0 and 1')
  if (configuration.cacheHitRatio !== undefined && (configuration.cacheHitRatio < 0 || configuration.cacheHitRatio > 1)) throw new RangeError('cacheHitRatio must be between 0 and 1')
  if (configuration.asyncWriteRatio !== undefined && (configuration.asyncWriteRatio < 0 || configuration.asyncWriteRatio > 1)) throw new RangeError('asyncWriteRatio must be between 0 and 1')
  if (configuration.simulationWindowSeconds !== undefined && (!Number.isFinite(configuration.simulationWindowSeconds) || configuration.simulationWindowSeconds <= 0)) throw new RangeError('simulationWindowSeconds must be greater than zero')
  if (configuration.requestTimeoutMs !== undefined && (!Number.isFinite(configuration.requestTimeoutMs) || configuration.requestTimeoutMs <= 0)) throw new RangeError('requestTimeoutMs must be greater than zero')
  const optionalCapacities = [...(configuration.appServerCapacities ?? []), ...(configuration.readReplicaCapacities ?? []), configuration.cacheCapacityRps ?? 0, configuration.workerCapacityRps ?? 0, configuration.queueCapacity ?? 0, configuration.databaseQueueCapacity ?? 0]
  if (optionalCapacities.some((capacity) => !Number.isFinite(capacity) || capacity < 0)) throw new RangeError('mesh capacities must be finite and non-negative')
  if (!Number.isInteger(configuration.readReplicas) || configuration.readReplicas < 0) throw new RangeError('readReplicas must be a non-negative integer')
  if (!Number.isInteger(configuration.shardCount) || configuration.shardCount < 0) throw new RangeError('shardCount must be a non-negative integer')
  const capacities = [configuration.dbCapacity.readRps, configuration.dbCapacity.writeRps, configuration.scaleUpCapacity.readRps, configuration.scaleUpCapacity.writeRps]
  if (capacities.some((capacity) => capacity < 0)) throw new RangeError('capacities must be non-negative')
  if (configuration.dbCapacity.readRps === 0 || configuration.dbCapacity.writeRps === 0) throw new RangeError('database capacity must be greater than zero')
  if (configuration.shardDistribution !== 'even') {
    if (configuration.shardDistribution.length !== Math.max(1, configuration.shardCount)) throw new RangeError('shardDistribution length must match the effective shard count')
    const total = configuration.shardDistribution.reduce((sum, weight) => sum + weight, 0)
    if (configuration.shardDistribution.some((weight) => weight < 0) || Math.abs(total - 1) > 0.0001) throw new RangeError('shardDistribution weights must be non-negative and sum to 1')
  }
}

function distributionFor(shardCount: number, distribution: ShardDistribution) {
  if (distribution !== 'even') return [...distribution]
  return Array.from({ length: shardCount }, () => 1 / shardCount)
}

function calculateSnapshot(configuration: ScenarioConfiguration, applyStrategies: boolean): SimulationSnapshot {
  const shardCount = applyStrategies ? Math.max(1, configuration.shardCount) : 1
  const readReplicas = applyStrategies ? configuration.readReplicas : 0
  const scaleUp = applyStrategies ? configuration.scaleUpCapacity : { readRps: 0, writeRps: 0 }
  const distribution = distributionFor(shardCount, applyStrategies ? configuration.shardDistribution : 'even')
  const readCapacity = configuration.dbCapacity.readRps + scaleUp.readRps
  const writeCapacity = configuration.dbCapacity.writeRps + scaleUp.writeRps
  const flashSaleMultiplier = configuration.flashSaleMultiplier ?? 1
  const appServers = applyStrategies ? Math.max(1, configuration.appServers ?? 1) : 1
  const cacheEnabled = applyStrategies && Boolean(configuration.cacheEnabled)
  const cacheHitRatio = cacheEnabled ? Math.min(1, Math.max(0, configuration.cacheHitRatio ?? 0.42)) : 0
  const queueWorkers = applyStrategies ? Math.max(0, configuration.queueWorkers ?? 0) : 0
  const loadBalancerEnabled = applyStrategies && configuration.loadBalancerEnabled !== false
  const totalRequests = configuration.requestsPerSecond * flashSaleMultiplier
  const appCapacities = applyStrategies ? configuration.appServerCapacities ?? [] : []
  const appCapacity = appCapacities.length
    ? (loadBalancerEnabled ? appCapacities.reduce((sum, capacity) => sum + capacity, 0) : Math.max(...appCapacities))
    : applyStrategies && configuration.appServers === 0 ? 0 : Number.POSITIVE_INFINITY
  const appServedRequests = Math.min(totalRequests, appCapacity)
  const appRejectedRequests = totalRequests - appServedRequests
  const routedRequests = appServedRequests
  const routedRead = routedRequests * configuration.readRatio
  const configuredCacheHits = routedRead * cacheHitRatio
  const totalRead = routedRead - Math.min(configuredCacheHits, applyStrategies ? configuration.cacheCapacityRps ?? 250 : 0)
  // Cache hits reduce database reads; they do not turn those requests into writes.
  const totalWrite = routedRequests * (1 - configuration.readRatio)
  const queueCapacityConfigured = applyStrategies && configuration.queueCapacity !== undefined
  const asyncWriteRatio = applyStrategies && queueWorkers > 0 && queueCapacityConfigured ? configuration.asyncWriteRatio ?? 0 : 0
  const asyncWriteDemand = totalWrite * asyncWriteRatio
  const synchronousWrite = totalWrite - asyncWriteDemand
  const workerCapacity = applyStrategies ? configuration.workerCapacityRps ?? queueWorkers * 300 : 0
  const dbWriteCapacity = writeCapacity * shardCount
  const workerCompletions = Math.min(asyncWriteDemand, workerCapacity, Math.max(0, dbWriteCapacity - synchronousWrite))
  const processedWriteDemand = synchronousWrite + workerCompletions
  const nodes: NodeLoad[] = []

  distribution.forEach((weight, index) => {
    const shard = index + 1
    const shardRead = totalRead * weight
    const shardWrite = processedWriteDemand * weight
    // App servers distribute application work; adding them alone does not reduce DB requests.
    const replicaCapacities = Array.from({ length: readReplicas }, (_, index) => configuration.readReplicaCapacities?.[index] ?? readCapacity)
    const readPoolCapacity = readCapacity + replicaCapacities.reduce((sum, capacity) => sum + capacity, 0)
    const primaryRead = readPoolCapacity > 0 ? shardRead * readCapacity / readPoolCapacity : shardRead
    const replicaReads = replicaCapacities.map((capacity) => readPoolCapacity > 0 ? shardRead * capacity / readPoolCapacity : 0)
    const readPerNode = primaryRead
    const primaryReadExcess = Math.max(0, readPerNode - readCapacity)
    const primaryWriteExcess = Math.max(0, shardWrite - writeCapacity)
    const primaryQueue = primaryReadExcess + primaryWriteExcess
    nodes.push({
      id: `primary-${shard}`, role: 'primary', shard,
      readRps: round(readPerNode), writeRps: round(shardWrite),
      readCapacityRps: readCapacity, writeCapacityRps: writeCapacity,
      utilization: round(Math.max(readPerNode / readCapacity, shardWrite / writeCapacity)),
      queueRps: round(primaryQueue), errorRps: round(primaryQueue),
    })
    for (let replica = 1; replica <= readReplicas; replica += 1) {
      const replicaCapacity = replicaCapacities[replica - 1]
      const replicaRead = replicaReads[replica - 1]
      const queue = Math.max(0, replicaRead - replicaCapacity)
      nodes.push({
        id: `replica-${shard}-${replica}`, role: 'read-replica', shard,
        readRps: round(replicaRead), writeRps: 0,
        readCapacityRps: replicaCapacity, writeCapacityRps: 0,
        utilization: round(replicaRead / Math.max(1, replicaCapacity)),
        queueRps: round(queue), errorRps: round(queue),
      })
    }
  })

  const dbQueueRps = round(nodes.reduce((sum, node) => sum + node.queueRps, 0))
  const errorRps = round(nodes.reduce((sum, node) => sum + node.errorRps, 0))
  const queueRps = round(Math.max(0, asyncWriteDemand - workerCompletions))
  const queueDepthLimit = queueCapacityConfigured ? configuration.queueCapacity! : 0
  const queueHorizonSeconds = configuration.simulationWindowSeconds ?? 60
  const asyncQueueDepth = Math.min(queueDepthLimit, queueRps * queueHorizonSeconds)
  const droppedAsyncRps = queueCapacityConfigured ? Math.max(0, queueRps - queueDepthLimit / queueHorizonSeconds) : 0
  const databaseQueueCapacity = applyStrategies ? configuration.databaseQueueCapacity ?? 0 : 0
  const databaseQueueDepth = Math.min(databaseQueueCapacity, dbQueueRps * queueHorizonSeconds)
  const aggregateDbServiceRps = nodes.reduce((sum, node) => sum + node.readCapacityRps + (node.role === 'primary' ? node.writeCapacityRps : 0), 0)
  const queueWaitMs = databaseQueueDepth === 0 ? 0 : Math.round(databaseQueueDepth / Math.max(1, aggregateDbServiceRps) * 1000)
  const dbOverflowRps = Math.max(0, dbQueueRps - databaseQueueCapacity / queueHorizonSeconds)
  const dbRejectedRps = queueWaitMs > (configuration.requestTimeoutMs ?? 3000) ? dbQueueRps : dbOverflowRps
  const allErrors = dbRejectedRps + droppedAsyncRps + appRejectedRequests
  const effectiveNodes = nodes.map((node) => ({ ...node, errorRps: dbQueueRps > 0 ? round(node.errorRps / dbQueueRps * dbRejectedRps) : 0 }))
  const errorRate = totalRequests === 0 ? 0 : round(allErrors / totalRequests)
  const maxUtilization = Math.max(0, ...effectiveNodes.map((node) => node.utilization), appCapacity === Number.POSITIVE_INFINITY ? 0 : routedRequests / Math.max(1, appCapacity))
  const hottestWeight = Math.max(...distribution)
  const evenWeight = 1 / shardCount
  const hotShardIndex = distribution.findIndex((weight) => weight === hottestWeight)
  const hotShardId = shardCount > 1 && hottestWeight > evenWeight * 1.25 ? `shard-${hotShardIndex + 1}` : null
  const writeUtilization = totalWrite / Math.max(1, writeCapacity * shardCount)
  const replicationLagMs = readReplicas > 0 ? Math.round(40 + (writeUtilization / Math.max(0.05, 1 - Math.min(writeUtilization, 0.95))) * 20) : 0

  return {
    summary: {
      servedRps: round(Math.max(0, totalRequests - allErrors)),
      queueRps: round(dbQueueRps + queueRps), errorRps: round(allErrors), errorRate,
      asyncQueueDepth: round(asyncQueueDepth), queueDepth: round(databaseQueueDepth + asyncQueueDepth),
    },
    nodes: effectiveNodes,
    // M/M/1 response-time approximation; response time rises sharply near saturation.
    latencyMs: Math.round(Math.min(configuration.requestTimeoutMs ?? 3000, (maxUtilization >= 1 ? 1000 : 20 / Math.max(0.02, 1 - maxUtilization)) + queueWaitMs)),
    costUnits: applyStrategies ? round((scaleUp.readRps + scaleUp.writeRps) / 500 * shardCount * (readReplicas + 1) + readReplicas * shardCount * 1.5 + Math.max(0, shardCount - 1) * 2 + Math.max(0, appServers - 1) * .8 + (cacheEnabled ? 1.5 : 0) + queueWorkers * .4) : 0,
    complexityScore: applyStrategies ? round(1 + readReplicas * 0.5 + Math.max(0, shardCount - 1) * 2 + (cacheEnabled ? 1.5 : 0) + (queueWorkers > 0 ? 1.5 : 0) + (loadBalancerEnabled ? .5 : 0)) : 1,
    replicationLagMs,
    staleReadRate: readReplicas > 0 ? round(Math.min(1, (replicationLagMs / 1000) * configuration.readRatio)) : 0,
    hotShardId,
    queueWaitMs,
  }
}

function cloneConfiguration(configuration: ScenarioConfiguration): ScenarioConfiguration {
  return {
    ...configuration,
    dbCapacity: { ...configuration.dbCapacity },
    scaleUpCapacity: { ...configuration.scaleUpCapacity },
    ...(configuration.appServerCapacities ? { appServerCapacities: [...configuration.appServerCapacities] } : {}),
    ...(configuration.readReplicaCapacities ? { readReplicaCapacities: [...configuration.readReplicaCapacities] } : {}),
    shardDistribution: configuration.shardDistribution === 'even' ? 'even' : [...configuration.shardDistribution],
  }
}

export function simulateScenario(configuration: ScenarioConfiguration): SimulationResult {
  validate(configuration)
  const queueWorkers = Math.max(0, configuration.queueWorkers ?? 0)
  const before = calculateSnapshot(configuration, false)
  const after = calculateSnapshot(configuration, true)
  const healthy = after.summary.errorRps === 0 && after.summary.queueRps === 0
  const writeBottleneck = after.nodes.some((node) => node.role === 'primary' && node.writeRps > node.writeCapacityRps)
  const events: SimulationEvent[] = []
  if (configuration.scaleUpCapacity.readRps > 0 || configuration.scaleUpCapacity.writeRps > 0) events.push({
    code: 'scaled-up', severity: 'info',
    message: `Each database node gains ${configuration.scaleUpCapacity.readRps} read rps and ${configuration.scaleUpCapacity.writeRps} write rps capacity.`,
  })
  if (configuration.shardCount > 1) {
    if (configuration.shardDistribution === 'even') events.push({
      code: 'even-sharding', severity: 'info',
      message: `Traffic is distributed evenly across ${configuration.shardCount} shards.`,
    })
    events.push({
      code: 'cross-shard-complexity', severity: 'warning',
      message: 'Cross-shard queries and transactions require coordination outside a single primary.',
    })
    if (after.hotShardId) events.push({
      code: 'hot-shard', severity: 'critical',
      message: `${after.hotShardId} receives a disproportionate share of traffic and remains overloaded.`,
    })
  }
  if (configuration.readReplicas > 0) {
    events.push({ code: 'read-replica-added', severity: 'info', message: `${configuration.readReplicas} read replica(s) share read traffic but do not accept writes.` })
    events.push({ code: 'replication-lag', severity: 'warning', message: `Estimated replication lag is ${after.replicationLagMs}ms, creating a ${round(after.staleReadRate * 100, 1)}% stale-read risk.` })
  }
  if (configuration.cacheEnabled) events.push({ code: 'cache-hit-assumption', severity: 'info', message: `Cache serves up to ${round((configuration.cacheHitRatio ?? .42) * 100, 1)}% of eligible reads, limited by its configured request capacity.` })
  if (queueWorkers > 0 && (configuration.asyncWriteRatio ?? 0) > 0) events.push({ code: 'async-backlog', severity: after.summary.asyncQueueDepth > 0 ? 'warning' : 'info', message: `${after.summary.asyncQueueDepth} async job(s) remain queued at the end of the ${configuration.simulationWindowSeconds ?? 60}-second simulation window.` })
  if (configuration.queueCapacity !== undefined && configuration.requestsPerSecond > 0 && (configuration.asyncWriteRatio ?? 0) > 0 && after.summary.asyncQueueDepth >= configuration.queueCapacity) events.push({ code: 'queue-capacity', severity: 'critical', message: 'The queue reaches its configured backlog limit; additional async jobs are rejected.' })
  if ((configuration.databaseQueueCapacity ?? 0) > 0 && after.summary.queueDepth > 0) events.push({ code: 'database-backpressure', severity: 'warning', message: `Database requests build up in the configured ${configuration.databaseQueueCapacity}-job buffer; estimated queue wait is ${after.queueWaitMs}ms.` })
  if (configuration.appServerCapacities?.length && configuration.appServerCapacities.reduce((sum, capacity) => sum + capacity, 0) < configuration.requestsPerSecond * (configuration.flashSaleMultiplier ?? 1)) events.push({ code: 'app-capacity-overload', severity: 'critical', message: 'Incoming traffic exceeds the aggregate capacity of the app tier and load is rejected before reaching the database.' })
  if (after.summary.errorRps > 0) events.push({
    code: 'capacity-overload', severity: 'critical',
    message: `${after.summary.errorRps} requests/sec are rejected by one or more saturated tiers or a full queue.`,
  })
  if (writeBottleneck) events.push({
    code: 'write-bottleneck', severity: 'critical',
    message: 'Writes exceed primary capacity; read replicas cannot absorb write traffic.',
  })
  return deepFreeze({
    configuration: cloneConfiguration(configuration),
    before,
    after,
    events,
    quickExplanation: healthy
      ? 'Traffic is within capacity after the selected architecture changes.'
      : after.hotShardId
        ? `A hot shard (${after.hotShardId}) remains overloaded despite sufficient aggregate capacity.`
        : writeBottleneck
        ? 'The remaining bottleneck is writes on the shard primary; read replicas only help reads.'
        : 'Traffic exceeds capacity and produces queued or failed requests.',
    technicalExplanation: `Traffic is evaluated over a ${configuration.simulationWindowSeconds ?? 60}-second steady arrival window with a ${configuration.requestTimeoutMs ?? 3000}ms request timeout. Aggregate configured app capacity is ${configuration.appServerCapacities?.reduce((sum, capacity) => sum + capacity, 0) ?? 'unconfigured'} rps. Read traffic follows each database node's configured read capacity. Cache hits are limited by hit ratio and cache RPS capacity. The final modeled backlog is ${after.summary.queueDepth} jobs, including ${after.summary.asyncQueueDepth} async job(s); estimated DB queue wait is ${after.queueWaitMs}ms. The topology models ${Math.max(1, configuration.shardCount)} effective partition(s), ${configuration.readReplicas} read replica(s) per partition, and ${configuration.dbCapacity.readRps + configuration.scaleUpCapacity.readRps} read / ${configuration.dbCapacity.writeRps + configuration.scaleUpCapacity.writeRps} write RPS per primary.`,
    assumptions: [`Traffic and mesh capacities remain constant during the ${configuration.simulationWindowSeconds ?? 60}-second window.`, 'Requests are independent and distributed according to shardDistribution.', `Cache hit ratio is ${round((configuration.cacheEnabled ? configuration.cacheHitRatio ?? 0.42 : 0) * 100, 1)}% and limited by configured cache RPS capacity.`, 'Read replicas serve reads only and use capacity-weighted read routing; all writes reach primaries eventually.', 'Async and database queue backlog is estimated from sustained excess arrival rate over the configured window; timeout and queue wait are aggregate approximations.'],
    limitations: ['Queueing is a fixed-window aggregate, not a per-request discrete-event simulation; retry, timeout, duplicate delivery and latency distribution are not modeled.', 'Read/write RPS capacities are user estimates and omit query cost, CPU, memory, storage IOPS, connections, locks and network.', 'Replication lag and latency remain heuristic indicators; prices are separate estimates, not production sizing.'],
  })
}
