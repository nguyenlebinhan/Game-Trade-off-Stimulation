import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Activity, CircleHelp, Database, Gauge, GitBranch, HardDrive, LockKeyhole, Map, MousePointer2, Pause, Play, RotateCcw, Server, Settings, ShieldCheck, StepForward, Users, X } from 'lucide-react'
import { availableScenarioIds, defaultScenario, getLearningScenario, learningScenarios, type ScenarioId } from '../game/level'
import { isLearningLevelComplete, isLearningLevelUnlocked } from '../game/campaign-progression'
import { ScenarioConfiguration, simulateScenario } from '../game/simulation-engine'
import { clearScenario, clearScenarioCompletion, loadLearningLevelCompletion, loadScenario, loadScenarioCompletion, loadSelectedLearningScenario, saveLearningLevelCompletion, saveScenario, saveSelectedLearningScenario } from '../game/persistence'
import { createInitialSystemState, systemStateReducer } from '../game/system-model'
import { ArchitecturePalette } from './ArchitecturePalette'
import { MeshWorkloadFields } from './MeshWorkloadFields'
import { lazy, Suspense } from 'react'

const ThreeMeshWorld = lazy(() => import('./ThreeMeshWorld').then(({ ThreeMeshWorld: component }) => ({ default: component })))
import './simulation.css'
import './tradeoff-signals.css'

const iconFor = (id: string) => id === 'client' ? Users : id === 'database' ? Database : Server
const sceneNodes = [
  { id: 'client', label: 'CLIENT', kind: 'TRAFFIC', className: 'scene-client', status: 'healthy' as const },
  { id: 'app-server', label: 'APP SERVER', kind: 'COMPUTE', className: 'scene-app', status: 'warning' as const },
  { id: 'database', label: 'DATABASE', kind: 'PRIMARY', className: 'scene-database', status: 'critical' as const },
  { id: 'database', label: 'REPLICA', kind: 'READ COPY', className: 'scene-replica', status: 'healthy' as const },
  { id: 'database', label: 'SHARD 01', kind: 'PARTITION', className: 'scene-shard shard-one', status: 'warning' as const },
  { id: 'database', label: 'SHARD 02', kind: 'PARTITION', className: 'scene-shard shard-two', status: 'healthy' as const },
] as const
const percent = (value: number) => `${(value * 100).toFixed(1)}%`
const fmt = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 1 })
type PredictionDirection = 'better' | 'same' | 'worse'
type PredictionMetric = 'latency' | 'errors' | 'cost' | 'complexity'
type Predictions = Record<PredictionMetric, PredictionDirection | ''>
type GuidedChoice = 'scale-up' | 'replica' | 'sharding'
type GuidedTrialResult = Readonly<{ servedRps: number; errorRps: number; queueRps: number; latencyMs: number; costUnits: number }>
const predictionMetrics: readonly { key: PredictionMetric; label: string }[] = [
  { key: 'latency', label: 'Latency' }, { key: 'errors', label: 'Errors' },
  { key: 'cost', label: 'Cost' }, { key: 'complexity', label: 'Complexity' },
]
const initialPredictions: Predictions = { latency: '', errors: '', cost: '', complexity: '' }
const missionIntroSeenKey = 'architecture-run:mission-intro-seen'
const baselineInstances = [
  { id: 'client-1', kind: 'client', x: -1.4, z: -.8 },
  { id: 'app-server-1', kind: 'app-server', capacity: 500, x: 0, z: 0 },
  { id: 'database-1', kind: 'database', x: 1.4, z: .8 },
]
const baselineRelations = [
  { source: 'client-1', target: 'app-server-1', type: 'request-flow' },
  { source: 'app-server-1', target: 'database-1', type: 'data-flow' },
]
function dispatchBaselineArchitecture(configuration: ScenarioConfiguration) {
  const replicas = Array.from({ length: configuration.readReplicas }, (_, index) => ({ id: `replica-${index + 1}`, kind: 'replica', label: 'Read replica', capacity: 400, x: 1.4 + (index + 1) * 1.8, z: .8 - (index + 1) * 1.1 }))
  const shards = Array.from({ length: configuration.shardCount }, (_, index) => ({ id: `shard-${index + 1}`, kind: 'shard', label: 'Shard partition', capacity: 350, x: -1.4 + (index + 1) * 1.8, z: .8 + (index + 1) * 1.1 }))
  const instances = [...baselineInstances.map((item) => item.kind === 'client' ? { ...item, capacity: configuration.requestsPerSecond * (configuration.flashSaleMultiplier ?? 1) } : item.kind === 'database' ? { ...item, capacity: configuration.dbCapacity.writeRps, readCapacity: configuration.dbCapacity.readRps } : item), ...replicas, ...shards]
  const additions = [...replicas, ...shards].map((item) => ({ source: 'app-server-1', target: item.id, type: `app-server-to-${item.kind}` }))
  window.dispatchEvent(new CustomEvent('architecture:instances', { detail: instances }))
  window.dispatchEvent(new CustomEvent('architecture:relations', { detail: [...baselineRelations, ...additions] }))
}
const missionDurationSeconds = 18 * 60 + 42
const missionDeadlineKey = 'architecture-run:mission-deadline'
const ensureMissionDeadline = () => {
  const stored = Number(window.localStorage.getItem(missionDeadlineKey))
  if (Number.isFinite(stored) && stored > Date.now()) return stored
  const deadline = Date.now() + missionDurationSeconds * 1000
  window.localStorage.setItem(missionDeadlineKey, String(deadline))
  return deadline
}
const actualDirection = (before: number, after: number): PredictionDirection => after < before ? 'better' : after > before ? 'worse' : 'same'
const actualFor = (metric: PredictionMetric, result: ReturnType<typeof simulateScenario>) => {
  const values = { latency: [result.before.latencyMs, result.after.latencyMs], errors: [result.before.summary.errorRps, result.after.summary.errorRps], cost: [result.before.costUnits, result.after.costUnits], complexity: [result.before.complexityScore, result.after.complexityScore] } as const
  return actualDirection(...values[metric])
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail: string }) { return <div className="metric-card"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div> }

function ScenarioOption({ item, selected, onSelect }: { item: (typeof learningScenarios)[number]; selected: boolean; onSelect: (id: ScenarioId) => void }) {
  const available = availableScenarioIds.includes(item.id)
  return <button type="button" key={item.id} className={`scenario-choice ${selected ? 'selected' : ''} ${available ? '' : 'unavailable'}`} aria-pressed={selected} disabled={!available} onClick={() => onSelect(item.id)}><strong>{item.title}</strong><span>{item.description}</span>{!available && <small>Not available yet</small>}</button>
}

function WorkloadVisuals({ scenario, snapshot, fmt }: { scenario: ScenarioConfiguration; snapshot: ReturnType<typeof simulateScenario>['after']; fmt: (value: number) => string }) {
  const stages = [
    { label: 'CLIENT', detail: `${fmt(scenario.requestsPerSecond * (scenario.flashSaleMultiplier ?? 1))} req/s`, show: true },
    { label: 'LOAD BALANCER', detail: 'routes traffic', show: scenario.loadBalancerEnabled !== false },
    { label: 'APP TIER', detail: `${scenario.appServers ?? 1} instance(s)`, show: (scenario.appServers ?? 1) > 0 },
    { label: 'CACHE', detail: `${Math.round((scenario.cacheHitRatio ?? 0.42) * 100)}% assumed hit`, show: Boolean(scenario.cacheEnabled) },
    { label: 'DATABASE', detail: `${snapshot.nodes.filter((node) => node.role === 'primary').length} primary · ${scenario.readReplicas} replica(s)`, show: true },
    { label: 'ASYNC WORKERS', detail: `${scenario.queueWorkers ?? 0} worker(s)`, show: (scenario.queueWorkers ?? 0) > 0 },
  ].filter((stage) => stage.show)
  return <div className="workload-visuals">
    <section className="visual-card traffic-card" aria-label="Request flow overview">
      <div className="visual-heading"><div><span className="eyebrow">TRAFFIC PATH</span><h3>How requests move</h3></div><span className="visual-live"><i /> MODEL</span></div>
      <div className="traffic-flow">{stages.map((stage, index) => <div className="traffic-step-wrap" key={stage.label}><div className={`traffic-step ${stage.label === 'DATABASE' && snapshot.summary.errorRps > 0 ? 'is-hot' : ''}`}><strong>{stage.label}</strong><small>{stage.detail}</small></div>{index < stages.length - 1 && <span className="traffic-arrow" aria-hidden="true">→</span>}</div>)}</div>
      <div className="traffic-mix"><span><i className="mix-read" /> Read {fmt(scenario.requestsPerSecond * (scenario.flashSaleMultiplier ?? 1) * scenario.readRatio)} req/s</span><span><i className="mix-write" /> Write {fmt(scenario.requestsPerSecond * (scenario.flashSaleMultiplier ?? 1) * (1 - scenario.readRatio))} req/s</span></div>
    </section>
    <section className="visual-card node-load-card" aria-label="Database node capacity chart">
      <div className="visual-heading"><div><span className="eyebrow">DATABASE CAPACITY</span><h3>Load per node</h3></div><span className="chart-unit">RPS / capacity</span></div>
      <div className="node-load-chart">{snapshot.nodes.map((node) => <div className="node-load-row" key={node.id}>
        <div className="node-load-label"><strong>{node.id}</strong><span>{Math.round(node.utilization * 100)}% peak utilization</span></div>
        <div className="load-lane"><span>READ</span><div className="load-track"><i className="load-read" style={{ width: `${Math.min(100, node.readCapacityRps ? node.readRps / node.readCapacityRps * 100 : 100)}%` }} /><b style={{ left: `${Math.min(100, node.readCapacityRps ? node.readRps / node.readCapacityRps * 100 : 100)}%` }} /></div><small>{fmt(node.readRps)} / {fmt(node.readCapacityRps)}</small></div>
        {node.role === 'primary' && <div className="load-lane"><span>WRITE</span><div className="load-track"><i className="load-write" style={{ width: `${Math.min(100, node.writeCapacityRps ? node.writeRps / node.writeCapacityRps * 100 : 100)}%` }} /><b style={{ left: `${Math.min(100, node.writeCapacityRps ? node.writeRps / node.writeCapacityRps * 100 : 100)}%` }} /></div><small>{fmt(node.writeRps)} / {fmt(node.writeCapacityRps)}</small></div>}
      </div>)}</div>
      <div className="chart-legend"><span><i className="mix-read" /> Read utilization</span><span><i className="mix-write" /> Write utilization</span><span>100% = capacity limit</span></div>
    </section>
  </div>
}

export function GameShell() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>(() => loadSelectedLearningScenario(window.localStorage, availableScenarioIds, defaultScenario.id) as ScenarioId)
  const learningScenario = getLearningScenario(scenarioId)
  const [scenarioPickerOpen, setScenarioPickerOpen] = useState(true)
  const [activeLevelNumber, setActiveLevelNumber] = useState(1)
  const activeLevel = learningScenario.levels.find((level) => level.number === activeLevelNumber) ?? learningScenario.levels[0]
  const [workloadOpen, setWorkloadOpen] = useState(false)
  const [objectivesOpen, setObjectivesOpen] = useState(true)
  const [hintOpen, setHintOpen] = useState(false)
  const [placedKinds, setPlacedKinds] = useState<string[]>([])
  const [baselineObserved, setBaselineObserved] = useState(false)
  const [diagnosis, setDiagnosis] = useState('')
  const [guidedChoice, setGuidedChoice] = useState<GuidedChoice | null>(null)
  const [guidedResults, setGuidedResults] = useState<Partial<Record<GuidedChoice, GuidedTrialResult>>>({})
  const [guidedComparisonReviewed, setGuidedComparisonReviewed] = useState(false)
  const [missionStage, setMissionStage] = useState<'observe' | 'redesign'>('observe')
  const [introOpen, setIntroOpen] = useState(() => window.localStorage.getItem(missionIntroSeenKey) !== 'true')
  const [completionPromptOpen, setCompletionPromptOpen] = useState(false)
  const [introRunning, setIntroRunning] = useState(false)
  const [systemState, dispatch] = useReducer(systemStateReducer, createInitialSystemState())
  const [scenario, setScenario] = useState<ScenarioConfiguration>(() => {
    const savedId = loadSelectedLearningScenario(window.localStorage, availableScenarioIds, defaultScenario.id) as ScenarioId
    const levelWorkload = getLearningScenario(savedId).levels[0].workload
    const saved = loadScenario(window.localStorage, levelWorkload)
    return { ...saved, requestsPerSecond: levelWorkload.requestsPerSecond, readRatio: levelWorkload.readRatio, dbCapacity: levelWorkload.dbCapacity, flashSaleMultiplier: levelWorkload.flashSaleMultiplier }
  })
  const [phase, setPhase] = useState<'before' | 'after'>('before')
  const [running, setRunning] = useState(false)
  const [hasResult, setHasResult] = useState(false)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [inspectMessage, setInspectMessage] = useState('')
  const [speed, setSpeed] = useState(1)
  const [mapOpen, setMapOpen] = useState(false)
  const [levelCompleted, setLevelCompleted] = useState(() => loadScenarioCompletion(window.localStorage, loadSelectedLearningScenario(window.localStorage, availableScenarioIds, defaultScenario.id)))
  const [secondsRemaining, setSecondsRemaining] = useState(() => Math.max(0, Math.ceil((ensureMissionDeadline() - Date.now()) / 1000)))
  const [predictionEnabled, setPredictionEnabled] = useState(false)
  const [predictions, setPredictions] = useState<Predictions>(initialPredictions)
  const mapRef = useRef<HTMLElement>(null)
  const mapOpenerRef = useRef<HTMLButtonElement>(null)
  const baselineInitialized = useRef(false)
  const result = useMemo(() => simulateScenario(scenario), [scenario])
  const snapshot = result[phase]
  const predictionsComplete = predictionMetrics.every(({ key }) => predictions[key] !== '')
  const selected = systemState.nodes.find((node) => node.id === systemState.selectedNodeId) ?? systemState.nodes[0]
  useEffect(() => {
    if (baselineInitialized.current) return
    baselineInitialized.current = true
    dispatchBaselineArchitecture(scenario)
  }, [])
  useEffect(() => { if (introOpen) window.localStorage.setItem(missionIntroSeenKey, 'true') }, [introOpen])
  useEffect(() => { saveScenario(window.localStorage, scenario) }, [scenario])
  useEffect(() => { saveSelectedLearningScenario(window.localStorage, scenarioId) }, [scenarioId])
  useEffect(() => {
    const syncStrategies = (event: Event) => {
      const items = (event as CustomEvent<{ kind: string; capacity?: number; readCapacity?: number }[]>).detail ?? []
      setPlacedKinds(items.map((item) => item.kind))
      const appMeshes = items.filter((item) => item.kind === 'app-server')
      const workers = items.filter((item) => item.kind === 'worker')
      const queues = items.filter((item) => item.kind === 'queue')
      const caches = items.filter((item) => item.kind === 'cache')
      const replicaMeshes = items.filter((item) => item.kind === 'replica')
      const appServers = appMeshes.length
      const queueWorkers = workers.length
      const clientRate = items.find((item) => item.kind === 'client')?.capacity
      const primaryDatabase = items.find((item) => item.kind === 'database') as { capacity?: number; readCapacity?: number } | undefined
      const readReplicas = items.filter((item) => item.kind === 'replica').length
      const shardCount = items.filter((item) => item.kind === 'shard').length
      setScenario((current) => {
        return { ...current, ...(clientRate === undefined ? {} : { requestsPerSecond: clientRate / (current.flashSaleMultiplier ?? 1) }), ...(primaryDatabase?.capacity === undefined ? {} : { dbCapacity: { ...current.dbCapacity, writeRps: primaryDatabase.capacity, readRps: primaryDatabase.readCapacity ?? current.dbCapacity.readRps } }), readReplicas, readReplicaCapacities: replicaMeshes.map((item) => item.capacity ?? 400), shardCount, shardDistribution: shardCount <= 1 ? 'even' : current.shardDistribution, appServers, appServerCapacities: appMeshes.map((item) => item.capacity ?? 500), cacheEnabled: caches.length > 0, cacheCapacityRps: caches.reduce((sum, item) => sum + (item.capacity ?? 250), 0), queueWorkers, workerCapacityRps: workers.reduce((sum, item) => sum + (item.capacity ?? 300), 0), queueCapacity: queues.length ? queues.reduce((sum, item) => sum + (item.capacity ?? 250), 0) : undefined, asyncWriteRatio: queues.length && workers.length ? current.asyncWriteRatio ?? 0 : 0, loadBalancerEnabled: items.some((item) => item.kind === 'load-balancer') }
      })
      setPhase('before'); setHasResult(false); setRunning(false)
    }
    window.addEventListener('architecture:instances', syncStrategies)
    return () => window.removeEventListener('architecture:instances', syncStrategies)
  }, [])
  const hasArchitectureAction = scenario.scaleUpCapacity.readRps > 0 || scenario.scaleUpCapacity.writeRps > 0 || scenario.readReplicas > 0 || scenario.shardCount > 0 || Boolean(scenario.cacheEnabled) || (scenario.queueWorkers ?? 0) > 0 || (scenario.appServers ?? 1) > 1 || scenario.loadBalancerEnabled === true
  const diagnosisCorrect = baselineObserved && diagnosis === 'database'
  const levelEvidence = {
    baselineObserved, diagnosisCorrect, hasArchitectureAction, hasResult, guidedComparisonComplete: Object.keys(guidedResults).length === 3 && guidedComparisonReviewed,
    afterErrorRps: result.after.summary.errorRps, afterQueueRps: result.after.summary.queueRps,
    afterCostUnits: result.after.costUnits, databaseQueueCapacity: scenario.databaseQueueCapacity ?? 0,
    requestTimeoutMs: scenario.requestTimeoutMs ?? 3000, shardCount: scenario.shardCount,
    evenShardRouting: scenario.shardDistribution === 'even',
  }
  const levelOneSuccess = isLearningLevelComplete(1, levelEvidence)
  const levelTwoSuccess = isLearningLevelComplete(2, levelEvidence)
  const levelThreeSuccess = isLearningLevelComplete(3, levelEvidence)
  const levelFourSuccess = isLearningLevelComplete(4, levelEvidence)
  const levelSuccess = isLearningLevelComplete(activeLevelNumber, levelEvidence)
  const guidedTrialCount = Object.keys(guidedResults).length
  const objectiveItems = activeLevelNumber === 1 ? [
    { text: 'Run the default workload and inspect its bottleneck', done: baselineObserved },
    { text: 'Identify the primary database as the bottleneck', done: diagnosisCorrect },
    { text: 'Test an architecture change and clear modeled errors', done: levelOneSuccess },
  ] : activeLevelNumber === 2 ? [
    { text: 'Run scale-up, read replica, and sharding trials', done: guidedTrialCount === 3 },
    { text: 'Review the comparison before continuing', done: levelTwoSuccess },
  ] : activeLevelNumber === 3 ? [
    { text: 'Configure components and capacity within the cost budget', done: hasArchitectureAction },
    { text: 'Run the design with no errors or queued work', done: levelThreeSuccess },
  ] : [
    { text: 'Configure a bounded queue, timeout, and even shard routing', done: (scenario.databaseQueueCapacity ?? 0) > 0 && (scenario.requestTimeoutMs ?? 3000) <= 1000 && scenario.shardCount >= 2 && scenario.shardDistribution === 'even' },
    { text: 'Run the failure scenario with no errors or queued work', done: levelFourSuccess },
  ]
  const activeObjective = objectiveItems.findIndex((item) => !item.done)
  const progress = Math.round(objectiveItems.filter((item) => item.done).length / objectiveItems.length * 100)
  const formattedTime = `${Math.floor(secondsRemaining / 60).toString().padStart(2, '0')}:${(secondsRemaining % 60).toString().padStart(2, '0')}`
  useEffect(() => {
    const timer = window.setInterval(() => setSecondsRemaining(Math.max(0, Math.ceil((Number(window.localStorage.getItem(missionDeadlineKey)) - Date.now()) / 1000))), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const missionHint = activeLevelNumber === 2
    ? 'Compare scale-up, a read replica, and sharding. Observe which metrics each strategy changes.'
    : activeLevelNumber === 3
      ? 'Build enough app and database capacity to serve the larger workload while keeping cost at or below 20 units.'
      : activeLevelNumber === 4
        ? 'Rebalance the hot shard, preserve the bounded queue and short timeout, then provision enough capacity for the spike.'
        : activeObjective === 0
    ? 'Run one simulation with the default settings. Compare the incoming read/write load with each tier’s capacity.'
    : activeObjective === 1
      ? 'The App Server mesh is shown at 500 req/s. Compare database demand with the configured read and write capacity.'
      : 'Try an architecture change, then run again. Check whether errors fall and what cost or complexity was added.'
  useEffect(() => { if (!running) return; const timer = window.setTimeout(() => { setRunning(false); if (introRunning) setIntroRunning(false); setPhase('after'); setHasResult(true); setBaselineObserved(true); setWorkloadOpen(true) }, (introRunning ? 1400 : 900) / speed); return () => window.clearTimeout(timer) }, [result, running, speed, introRunning])
  useEffect(() => { if (running && missionStage === 'observe' && !hasResult) { setIntroRunning(true); setIntroOpen(false) } }, [running, missionStage, hasResult])
  useEffect(() => { if (running && introRunning) window.dispatchEvent(new Event('architecture:incident-start')) }, [running, introRunning])
  useEffect(() => {
    if (activeLevelNumber !== 2 || !hasResult || phase !== 'after' || !guidedChoice) return
    setGuidedResults((current) => ({
      ...current,
      [guidedChoice]: {
        servedRps: result.after.summary.servedRps,
        errorRps: result.after.summary.errorRps,
        queueRps: result.after.summary.queueRps,
        latencyMs: result.after.latencyMs,
        costUnits: result.after.costUnits,
      },
    }))
    setGuidedComparisonReviewed(false)
  }, [activeLevelNumber, guidedChoice, hasResult, phase, result])
  useEffect(() => { if (levelSuccess) { saveLearningLevelCompletion(window.localStorage, scenarioId, activeLevelNumber); setLevelCompleted(true) } }, [levelSuccess, scenarioId, activeLevelNumber])
  useEffect(() => { if (levelSuccess) setCompletionPromptOpen(true) }, [levelSuccess])
  useEffect(() => {
    if (!mapOpen) return
    const dialog = mapRef.current
    const focusable = () => Array.from(dialog?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])
    focusable()[0]?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setMapOpen(false); return }
      if (event.key !== 'Tab') return
      const elements = focusable()
      if (!elements.length) return
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    dialog?.addEventListener('keydown', onKeyDown)
    return () => { dialog?.removeEventListener('keydown', onKeyDown); mapOpenerRef.current?.focus() }
  }, [mapOpen])
  useEffect(() => {
    const connectButton = document.querySelector<HTMLButtonElement>('.model-toolbar button[aria-label="Connect"]')
    if (!connectButton) return
    const enterConnectMode = () => window.dispatchEvent(new Event('architecture:connect-mode'))
    connectButton.addEventListener('click', enterConnectMode)
    return () => connectButton.removeEventListener('click', enterConnectMode)
  }, [])
  const changeScenario = (change: (current: ScenarioConfiguration) => ScenarioConfiguration) => { setScenario(change); setPhase('before'); setHasResult(false); setRunning(false) }
  const update = (key: keyof ScenarioConfiguration, value: number) => {
    changeScenario((current) => ({ ...current, [key]: value }))
    if (key === 'requestsPerSecond') window.dispatchEvent(new CustomEvent('architecture:client-request-rate', { detail: { value: value * (scenario.flashSaleMultiplier ?? 1) } }))
  }
  const previousTopology = useRef({ readReplicas: scenario.readReplicas, shardCount: scenario.shardCount })
  useLayoutEffect(() => {
    if (previousTopology.current.readReplicas !== scenario.readReplicas || previousTopology.current.shardCount !== scenario.shardCount) {
      previousTopology.current = { readReplicas: scenario.readReplicas, shardCount: scenario.shardCount }
      window.dispatchEvent(new CustomEvent('architecture:scenario-topology', { detail: previousTopology.current }))
    }
  }, [scenario.readReplicas, scenario.shardCount])
  const reset = () => { const baseline = learningScenario.levels[0].workload; clearScenario(window.localStorage); clearScenarioCompletion(window.localStorage, scenarioId); window.localStorage.setItem(missionDeadlineKey, String(Date.now() + missionDurationSeconds * 1000)); setLevelCompleted(false); setActiveLevelNumber(1); setBaselineObserved(false); setDiagnosis(''); setSecondsRemaining(missionDurationSeconds); setScenario(baseline); setPhase('before'); setHasResult(false); setRunning(false); setPredictionEnabled(false); setPredictions(initialPredictions); setSelectedNodeId(null); setMissionStage('observe'); setCompletionPromptOpen(false); dispatch({ type: 'reset' }); dispatchBaselineArchitecture(baseline) }
  const resetActions = () => changeScenario((current) => ({ ...current, scaleUpCapacity: { readRps: 0, writeRps: 0 }, readReplicas: 0, shardCount: 0, shardDistribution: 'even' }))
  const setDistribution = (kind: 'even' | 'hot-spot') => changeScenario((current) => ({ ...current, shardDistribution: kind === 'even' || current.shardCount <= 1 ? 'even' : [0.6, ...Array.from({ length: current.shardCount - 1 }, () => 0.4 / (current.shardCount - 1))] }))
  const chooseScenario = (id: ScenarioId) => { if (!availableScenarioIds.includes(id)) return; const chosen = getLearningScenario(id); setScenarioId(id); setActiveLevelNumber(1); setGuidedChoice(null); setGuidedResults({}); setGuidedComparisonReviewed(false); setScenario(chosen.levels[0].workload); setLevelCompleted(loadScenarioCompletion(window.localStorage, id)); setBaselineObserved(false); setDiagnosis(''); setPhase('before'); setHasResult(false); setRunning(false); setMissionStage('observe'); setIntroOpen(false); setCompletionPromptOpen(false); setMapOpen(false); dispatchBaselineArchitecture(chosen.levels[0].workload) }
  const chooseEntryScenario = (id: ScenarioId) => { chooseScenario(id); setScenarioPickerOpen(false) }
  const startLearningLevel = (number: number) => {
    const nextLevel = learningScenario.levels.find((level) => level.number === number)
    const completedLevels = learningScenario.levels.filter((level) => loadLearningLevelCompletion(window.localStorage, scenarioId, level.number)).map((level) => level.number)
    if (!nextLevel || !isLearningLevelUnlocked(number, completedLevels)) return
    setActiveLevelNumber(number); setGuidedChoice(null); setGuidedResults({}); setGuidedComparisonReviewed(false); setLevelCompleted(loadLearningLevelCompletion(window.localStorage, scenarioId, number)); setBaselineObserved(false); setDiagnosis(''); setPhase('before'); setHasResult(false); setRunning(false); setMissionStage(number === 1 ? 'observe' : 'redesign'); setIntroOpen(false); setCompletionPromptOpen(false); setWorkloadOpen(number > 1); setScenario(nextLevel.workload); dispatchBaselineArchitecture(nextLevel.workload)
  }
  const startNextLevel = () => { setCompletionPromptOpen(false); if (activeLevelNumber < learningScenario.levels.length) startLearningLevel(activeLevelNumber + 1); else setMapOpen(true) }
  const selectGuidedChoice = (choice: GuidedChoice) => {
    const workload = learningScenario.levels[1].workload
    const selectedWorkload: ScenarioConfiguration = choice === 'scale-up'
      ? { ...workload, scaleUpCapacity: { readRps: 300, writeRps: 200 } }
      : choice === 'replica'
        ? { ...workload, readReplicas: 1, readReplicaCapacities: [700] }
        : { ...workload, shardCount: 2, shardDistribution: 'even' }
    setGuidedChoice(choice); setGuidedComparisonReviewed(false); setScenario(selectedWorkload); setPhase('before'); setHasResult(false); setRunning(false); dispatchBaselineArchitecture(selectedWorkload)
  }
  const startIncident = () => { if (placedKinds.length === 0) { window.dispatchEvent(new CustomEvent('architecture:instances', { detail: baselineInstances })); window.dispatchEvent(new CustomEvent('architecture:relations', { detail: baselineRelations })) } setIntroOpen(false); setIntroRunning(true); setMissionStage('observe'); setPhase('before'); setHasResult(false); setRunning(true) }
  const inspectSelectedComponent = () => {
    const instanceId = `${selected.id}-1`
    const request = { id: instanceId, handled: false }
    window.dispatchEvent(new CustomEvent('architecture:inspect-instance', { detail: request }))
    if (!request.handled) {
      setInspectMessage(`${selected.label} is not currently placed in the architecture.`)
      return
    }
    window.dispatchEvent(new CustomEvent('architecture:focus-instance', { detail: { id: instanceId } }))
    setInspectMessage(`Focused ${selected.label} in the architecture inspector.`)
    window.setTimeout(() => {
      const inspector = document.querySelector<HTMLElement>('.inspector')
      inspector?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
      inspector?.querySelector<HTMLElement>('input, button:not([disabled])')?.focus()
    }, 0)
  }
  return <main className={`game-shell ${activeLevelNumber === 1 ? 'general-level' : 'advanced-level'} level-${activeLevelNumber} ${running ? 'simulation-running' : ''} ${workloadOpen ? 'workload-open' : ''} mission-${missionStage}`}>
    {introRunning && <div className="incident-live-hud"><span className="live-dot" /> LIVE INCIDENT <strong>Traffic spike in progress</strong><i /></div>}
    {scenarioPickerOpen && <div className="scenario-picker-backdrop"><section className="scenario-picker" role="dialog" aria-modal="true" aria-labelledby="scenario-picker-title"><span className="intro-kicker">CHOOSE YOUR SCENARIO</span><h2 id="scenario-picker-title">What system do you want to work on?</h2><p>Pick a workload to start its General level. Your progress in each scenario is saved separately.</p><div className="scenario-choices">{learningScenarios.map((item) => <ScenarioOption key={item.id} item={item} selected={item.id === scenarioId} onSelect={chooseEntryScenario} />)}</div></section></div>}
    {introOpen && <section className={`mission-intro ${introRunning ? 'intro-live' : ''}`} aria-labelledby="mission-intro-title"><div className="intro-kicker">{learningScenario.title.toUpperCase()} / GENERAL</div><h2 id="mission-intro-title">{learningScenario.levels[0].title}</h2>{missionStage === 'observe' ? <><p>{learningScenario.description} Start with the default architecture and identify where the workload exceeds capacity.</p><div className="intro-flow"><span>CLIENT</span><b>→</b><span>APP SERVER</span><b>→</b><span className="critical-text">PRIMARY DB</span></div><button className="intro-primary" onClick={startIncident}>Observe the system</button><button className="intro-skip" onClick={() => { setIntroOpen(false); setMissionStage('redesign'); setWorkloadOpen(false) }}>Skip to redesign</button></> : <><p className="intro-success">Incident observed. The database load exceeds its configured capacity.</p><div className="diagnosis-check incident-diagnosis"><label htmlFor="incident-bottleneck-answer">Objective: identify the primary database as the bottleneck</label><select id="incident-bottleneck-answer" value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)}><option value="">Choose the bottleneck</option><option value="app">App server</option><option value="database">Primary database</option><option value="cache">Cache</option></select>{diagnosis && <p className={diagnosisCorrect ? 'diagnosis-correct' : 'diagnosis-incorrect'}>{diagnosisCorrect ? 'Correct. The primary database is the bottleneck.' : 'Not quite. Compare the database demand with its configured read and write capacity.'}</p>}</div><ul><li>Compare demand with the modeled capacity.</li><li>Identify which requests the bottleneck affects.</li><li>Choose an architecture change and inspect its trade-offs.</li></ul><button className="intro-primary" onClick={() => { setIntroOpen(false); setWorkloadOpen(false) }}>Start redesign</button></>}</section>}
    {completionPromptOpen && levelSuccess && <div className="completion-backdrop"><section className="mission-intro completion-prompt" role="dialog" aria-modal="true" aria-labelledby="completion-title"><div className="intro-kicker">{activeLevel.stage.toUpperCase()} LEVEL COMPLETE</div><h2 id="completion-title">{activeLevelNumber < learningScenario.levels.length ? `Continue to ${learningScenario.levels[activeLevelNumber].stage}?` : 'Campaign complete'}</h2><p>{activeLevelNumber < learningScenario.levels.length ? learningScenario.levels[activeLevelNumber].description : `You completed all four levels in ${learningScenario.title}.`}</p><div className="completion-actions"><button className="intro-primary" onClick={startNextLevel}>{activeLevelNumber < learningScenario.levels.length ? `Start ${learningScenario.levels[activeLevelNumber].stage}` : 'Return to campaign map'}</button><button className="intro-skip" onClick={() => setCompletionPromptOpen(false)}>Stay on this level</button></div></section></div>}
    <button className="workload-toggle" aria-expanded={workloadOpen} aria-label={workloadOpen ? 'Close workload and results' : 'Open workload and results'} onClick={() => { const next = !workloadOpen; setWorkloadOpen(next); if (!next && hasResult) setMissionStage('redesign') }}>{workloadOpen ? 'Close results' : 'Workload & results'}</button>
    <button className="objectives-toggle" aria-expanded={objectivesOpen} onClick={() => setObjectivesOpen(!objectivesOpen)}>{objectivesOpen ? 'Hide objectives' : 'Objectives'}</button>
    <header className="topbar"><div className="brand"><span className="brand-mark">◆</span><span>ARCHITECTURE RUN</span></div><div className="campaign-name">{learningScenario.title}</div><div className="top-actions"><span className="status-pill"><span className="dot" /> LEARNING MODE</span><button ref={mapOpenerRef} aria-label="Open campaign map" onClick={() => setMapOpen(true)}><Map size={18} /></button><button aria-label="Help"><CircleHelp size={18} /></button><button aria-label="Settings"><Settings size={18} /></button></div></header>
    {mapOpen && <div className="map-backdrop" role="presentation" onClick={() => setMapOpen(false)}><section ref={mapRef} className="campaign-map" role="dialog" aria-modal="true" aria-labelledby="campaign-map-title" onClick={(event) => event.stopPropagation()}><div className="map-heading"><div><span className="eyebrow">CHOOSE A SCENARIO</span><h2 id="campaign-map-title">Learn architecture by solving systems</h2></div><button className="close-map" aria-label="Close campaign map" onClick={() => setMapOpen(false)}><X size={18} /></button></div><div className="scenario-choices">{learningScenarios.map((item) => <ScenarioOption key={item.id} item={item} selected={item.id === scenarioId} onSelect={chooseScenario} />)}</div><p className="map-summary">{learningScenario.description} Complete each learning stage to unlock the next one in this scenario.</p><div className="level-list">{learningScenario.levels.map((level) => { const unlocked = level.number === 1 || loadLearningLevelCompletion(window.localStorage, scenarioId, level.number - 1); const completed = loadLearningLevelCompletion(window.localStorage, scenarioId, level.number); return unlocked ? <button className={`level-card ${level.number === activeLevelNumber ? 'current' : ''}`} key={level.id} onClick={() => { startLearningLevel(level.number); setMapOpen(false) }}><span className="level-number">{level.number}</span><span><strong>{level.stage} · {level.title}</strong><small>{level.description}</small></span><span className="level-state">{completed ? 'COMPLETED' : level.number === activeLevelNumber ? 'IN PROGRESS' : 'START'}</span></button> : <div className="level-card locked" key={level.id} aria-label={`${level.stage}: ${level.title}, locked`}><span className="level-number"><LockKeyhole size={15} /></span><span><strong>{level.stage} · {level.title}</strong><small>{level.description}</small></span><span className="level-state">LOCKED</span></div> })}</div></section></div>}
    <section className="mission-strip"><div><span className="eyebrow">{learningScenario.title.toUpperCase()} / LEVEL {activeLevel.number} OF {learningScenario.levels.length} / {activeLevel.stage.toUpperCase()}</span><h1>{activeLevel.title}</h1></div><div className="timer"><span>TIME LEFT</span><strong>{formattedTime}</strong></div><div className="progress-wrap"><span>PROGRESS</span><div className="progress" role="progressbar" aria-label="Mission progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><i style={{ width: `${progress}%` }} /></div><b>{progress}%</b></div></section>
    <div className="workspace">
      <ArchitecturePalette fixedBaseline={activeLevelNumber === 1} readOnlyParameters={activeLevelNumber === 1} />
      <MeshWorkloadFields scenario={scenario} onChange={changeScenario} readOnly={activeLevelNumber === 1} />
      {objectivesOpen && <aside className="task-panel">
        <div className="panel-heading"><span>{activeLevel.stage.toUpperCase()} LEVEL</span><span className="counter">{activeLevelNumber === 1 && levelCompleted ? 'COMPLETE' : `${objectiveItems.filter((item) => item.done).length} / ${objectiveItems.length}`}</span></div>
        {activeLevelNumber === 1 ? <>
          <section className="general-briefing" aria-label="Default workload"><strong>DEFAULT WORKLOAD</strong><div><span>Incoming traffic</span><b>{fmt(scenario.requestsPerSecond * (scenario.flashSaleMultiplier ?? 1))} req/s</b></div><div><span>Read / write mix</span><b>{percent(scenario.readRatio)} / {percent(1 - scenario.readRatio)}</b></div><div><span>Database capacity</span><b>{fmt(scenario.dbCapacity.readRps)} read · {fmt(scenario.dbCapacity.writeRps)} write req/s</b></div><small>These level values are fixed. Change the architecture and compare the outcome.</small></section>
          {objectiveItems.map((item, i) => <div className="objective-step" key={item.text}>
            <div className={`task ${item.done ? 'done' : i === activeObjective ? 'active' : ''}`}><span className="task-check">{item.done ? '✓' : i + 1}</span><span>{item.text}</span></div>
            {i === 1 && <div className="diagnosis-check objective-diagnosis">
              <label htmlFor="bottleneck-answer">Choose the bottleneck</label>
              <select id="bottleneck-answer" value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)}>
                <option value="">Select a tier</option>
                <option value="app">App server</option><option value="database">Primary database</option><option value="cache">Cache</option>
              </select>
              {!baselineObserved && <p className="diagnosis-instruction">Choose a tier now. Run the default simulation to check your answer.</p>}
              {baselineObserved && diagnosis && <p className={diagnosisCorrect ? 'diagnosis-correct' : 'diagnosis-incorrect'}>{diagnosisCorrect ? `Correct. The primary database is over capacity: ${fmt(result.before.nodes.reduce((sum, node) => sum + node.readRps, 0))} read and ${fmt(result.before.nodes.reduce((sum, node) => sum + node.writeRps, 0))} write requests/sec reach it.` : 'Not quite. Compare the workload reaching each tier with its configured capacity.'}</p>}
            </div>}
          </div>)}
          {levelCompleted && <p className="level-success">Level complete. You identified the bottleneck and tested a healthy architecture change.</p>}
        </> : <>
          <p className="level-success">{activeLevel.description}</p>
          <div className="general-briefing"><strong>WORKLOAD PROFILE</strong><div><span>Traffic</span><b>{fmt(scenario.requestsPerSecond * (scenario.flashSaleMultiplier ?? 1))} req/s</b></div><div><span>Shards</span><b>{scenario.shardCount} · {scenario.shardDistribution === 'even' ? 'even' : 'skewed'} routing</b></div><div><span>DB queue / timeout</span><b>{fmt(scenario.databaseQueueCapacity ?? 0)} jobs / {fmt(scenario.requestTimeoutMs ?? 3000)} ms</b></div><small>{activeLevelNumber === 2 ? 'Choose one strategy, run it, then compare the result with the baseline.' : activeLevelNumber === 3 ? 'Configure a healthy architecture with cost at or below 20 units.' : 'Configure a bounded queue, a 1,000 ms timeout, and even shard routing.'}</small></div>
          {activeLevelNumber === 2 && <div className="guided-choices" role="group" aria-label="Guided architecture strategies">
            <button className={guidedChoice === 'scale-up' ? 'selected' : ''} aria-pressed={guidedChoice === 'scale-up'} onClick={() => selectGuidedChoice('scale-up')}><strong>Scale up {guidedResults['scale-up'] && <small>TESTED</small>}</strong><span>Add read and write capacity to the primary.</span>{guidedResults['scale-up'] && <span>{fmt(guidedResults['scale-up']!.errorRps)} errors/s · {fmt(guidedResults['scale-up']!.latencyMs)} ms</span>}</button>
            <button className={guidedChoice === 'replica' ? 'selected' : ''} aria-pressed={guidedChoice === 'replica'} onClick={() => selectGuidedChoice('replica')}><strong>Read replica {guidedResults.replica && <small>TESTED</small>}</strong><span>Distribute read load, with lag trade-offs.</span>{guidedResults.replica && <span>{fmt(guidedResults.replica.errorRps)} errors/s · {fmt(guidedResults.replica.latencyMs)} ms</span>}</button>
            <button className={guidedChoice === 'sharding' ? 'selected' : ''} aria-pressed={guidedChoice === 'sharding'} onClick={() => selectGuidedChoice('sharding')}><strong>Sharding {guidedResults.sharding && <small>TESTED</small>}</strong><span>Split traffic across two even partitions.</span>{guidedResults.sharding && <span>{fmt(guidedResults.sharding.errorRps)} errors/s · {fmt(guidedResults.sharding.latencyMs)} ms</span>}</button>
          </div>}
          {activeLevelNumber === 2 && guidedTrialCount === 3 && <section className="guided-comparison" aria-label="Guided strategy comparison"><strong>COMPARE ALL THREE TRIALS</strong><table><thead><tr><th>Strategy</th><th>Served</th><th>Errors</th><th>Queue</th><th>Latency</th><th>Cost</th></tr></thead><tbody>{([{ key: 'scale-up', label: 'Scale up' }, { key: 'replica', label: 'Read replica' }, { key: 'sharding', label: 'Sharding' }] as const).map(({ key, label }) => { const trial = guidedResults[key]!; return <tr key={key}><th scope="row">{label}</th><td>{fmt(trial.servedRps)}</td><td>{fmt(trial.errorRps)}</td><td>{fmt(trial.queueRps)}</td><td>{fmt(trial.latencyMs)} ms</td><td>{fmt(trial.costUnits)}</td></tr> })}</tbody></table><button className="review-comparison" aria-pressed={guidedComparisonReviewed} onClick={() => setGuidedComparisonReviewed(true)}>{guidedComparisonReviewed ? 'Comparison reviewed' : 'I reviewed the comparison'}</button></section>}
          {objectiveItems.map((item, i) => <div className={`task ${item.done ? 'done' : i === activeObjective ? 'active' : ''}`} key={item.text}><span className="task-check">{item.done ? '✓' : i + 1}</span><span>{item.text}</span></div>)}
          {activeLevelNumber === 3 && <p className="level-budget">Cost budget: <strong>20 units</strong>. Your design must clear errors and queued work.</p>}
          {levelCompleted && <p className="level-success">Level complete. Your simulation met this level’s objective.</p>}
        </>}
        <button className="hint-button" onClick={() => setHintOpen((open) => !open)}><Gauge size={15} /> {hintOpen ? 'Hide hint' : 'Show hint'}</button>{hintOpen && <div className="hint"><Gauge size={17} /><span><strong>HINT</strong>{missionHint}</span></div>}
      </aside>}
      <section className="model-area" aria-label="System model"><div className="model-toolbar"><span className="eyebrow">SYSTEM MODEL / {phase.toUpperCase()} SNAPSHOT</span><div><button className="tool-active" aria-label="Select"><MousePointer2 size={16} /></button><button aria-label="Connect"><GitBranch size={16} /></button><button aria-label="Storage"><HardDrive size={16} /></button><button aria-label="Reset system model" onClick={reset}><RotateCcw size={16} /></button></div></div><div className={`scene-stage ${phase} ${running ? 'scene-live' : ''} ${hasResult ? 'scene-evaluated' : ''}`} aria-label="Interactive 3D architecture scene"><Suspense fallback={null}><ThreeMeshWorld /></Suspense><div className="scene-grid" aria-hidden="true" /><div className="flow flow-a" aria-hidden="true"><i /><i /><i /></div><div className="flow flow-b" aria-hidden="true"><i /><i /><i /></div><div className="flow flow-c" aria-hidden="true"><i /><i /><i /></div>{sceneNodes.map((sceneNode) => { const Icon = iconFor(sceneNode.id); const incomingRps = scenario.requestsPerSecond * (scenario.flashSaleMultiplier ?? 1); const shardNumber = Number(sceneNode.label.match(/SHARD (\d+)/)?.[1] ?? 0); const sceneLoad = sceneNode.label === 'CLIENT' || sceneNode.label === 'APP SERVER' ? incomingRps : sceneNode.label === 'DATABASE' ? snapshot.nodes.filter((item) => item.role === 'primary').reduce((sum, item) => sum + item.readRps + item.writeRps, 0) : sceneNode.label === 'REPLICA' ? snapshot.nodes.filter((item) => item.role === 'read-replica').reduce((sum, item) => sum + item.readRps, 0) : snapshot.nodes.filter((item) => item.shard === shardNumber).reduce((sum, item) => sum + item.readRps + item.writeRps, 0); return <button key={`${sceneNode.label}-${sceneNode.className}`} aria-label={`Select ${sceneNode.label}`} className={`scene-node ${sceneNode.className} ${sceneNode.status} ${selected.id === sceneNode.id ? 'selected' : ''}`} onClick={() => dispatch({ type: 'select-node', nodeId: sceneNode.id })}><span className="scene-node-top"><Icon size={18} /><span className="scene-ping" /></span><strong>{sceneNode.label}</strong><small>{sceneNode.kind} · {fmt(sceneLoad)} RPS</small><em>{sceneNode.status === 'healthy' ? 'ONLINE' : sceneNode.status === 'warning' ? 'HOT' : 'SATURATED'}</em></button> })}<span className="scene-label label-in" aria-hidden="true">REQUEST STREAM</span><span className="scene-label label-out" aria-hidden="true">DATA FLOW / LIVE</span><div className="scene-feedback" aria-live="polite">{running ? 'Packets routing through live architecture' : hasResult ? `Evaluated ${phase} state · inspect the trade-off response below` : 'Architecture ready · select a node or start the simulation'}</div><div className="camera-hint"><span>ORBIT VIEW</span><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd></div></div><div className="legend"><span><i className="healthy" />Healthy</span><span><i className="warning" />Attention</span><span><i className="critical" />Critical</span><span className="legend-note">Select a node to inspect</span></div>
        <section className="simulation-panel" aria-labelledby="scenario-title"><div className="section-heading"><div><span className="eyebrow">SCENARIO CONFIGURATION</span><h2 id="scenario-title">Tune the workload</h2></div><button className="text-button" onClick={resetActions}>Reset actions</button></div><div className="control-grid"><label>Requests / sec<input type="number" min="0" value={scenario.requestsPerSecond} onChange={(e) => update('requestsPerSecond', Number(e.target.value))} /></label><label>Read / write ratio <output>{percent(scenario.readRatio)} read</output><input type="range" min="0" max="1" step="0.05" value={scenario.readRatio} onChange={(e) => update('readRatio', Number(e.target.value))} /></label><label>Scale-up read capacity<input type="number" min="0" step="50" value={scenario.scaleUpCapacity.readRps} onChange={(e) => changeScenario((c) => ({ ...c, scaleUpCapacity: { ...c.scaleUpCapacity, readRps: Number(e.target.value) } }))} /></label><label>Scale-up write capacity<input type="number" min="0" step="25" value={scenario.scaleUpCapacity.writeRps} onChange={(e) => changeScenario((c) => ({ ...c, scaleUpCapacity: { ...c.scaleUpCapacity, writeRps: Number(e.target.value) } }))} /></label><label>Read replicas<input type="number" min="0" value={scenario.readReplicas} onChange={(e) => update('readReplicas', Number(e.target.value))} /></label><label>Shard partitions<input type="number" min="0" value={scenario.shardCount} onChange={(e) => changeScenario((c) => ({ ...c, shardCount: Number(e.target.value), shardDistribution: 'even' }))} /></label><label>Shard traffic<select value={scenario.shardDistribution === 'even' ? 'even' : 'hot-spot'} disabled={scenario.shardCount <= 1} onChange={(e) => setDistribution(e.target.value as 'even' | 'hot-spot')}><option value="even">Even distribution</option><option value="hot-spot">60% hot shard</option></select></label></div><div className="capacity-preview" aria-live="polite"><strong>LIVE CAPACITY PREVIEW</strong>{([{ label: 'READ', nodes: result.after.nodes, demand: result.after.nodes.reduce((sum, node) => sum + node.readRps, 0), capacity: result.after.nodes.reduce((sum, node) => sum + node.readCapacityRps, 0) }, { label: 'WRITE', nodes: result.after.nodes.filter((node) => node.role === 'primary'), demand: result.after.nodes.filter((node) => node.role === 'primary').reduce((sum, node) => sum + node.writeRps, 0), capacity: result.after.nodes.filter((node) => node.role === 'primary').reduce((sum, node) => sum + node.writeCapacityRps, 0) }]).map((item) => { const load = item.capacity > 0 ? item.demand / item.capacity * 100 : 100; return <div className="capacity-lane" key={item.label}><div><b>{item.label}</b><span>{fmt(item.demand)} RPS reaching database nodes</span><strong>Effective architecture capacity {fmt(item.capacity)} RPS</strong></div><div className="capacity-track"><i className={load >= 100 ? 'overloaded' : ''} style={{ width: `${Math.min(100, load)}%` }} /></div><small>{Math.round(load)}% of modeled node capacity used · {item.nodes.length} node(s)</small></div> })}</div><div className="prediction-panel"><label><input type="checkbox" aria-label="Enable prediction" checked={predictionEnabled} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPredictionEnabled((enabled) => !enabled) } }} onChange={(e) => setPredictionEnabled(e.target.checked)} /> Enable prediction</label>{predictionEnabled && <fieldset><legend>Prediction before run</legend>{predictionMetrics.map(({ key, label }) => <label key={key}>{label}<select required aria-label={`Prediction for ${label}`} value={predictions[key]} onChange={(e) => setPredictions((current) => ({ ...current, [key]: e.target.value as PredictionDirection }))}><option value="" disabled>Select direction</option><option value="better">Better</option><option value="same">Same</option><option value="worse">Worse</option></select></label>)}</fieldset>}</div></section>
        <section className="results" aria-labelledby="results-title" aria-live="polite"><div className="section-heading"><div><span className="eyebrow">{activeLevel.stage.toUpperCase()} LEVEL OUTCOME</span><h2 id="results-title">What changed?</h2></div>{hasResult && <span className="phase-badge">BEFORE → AFTER</span>}</div>{hasResult ? <><div className="metric-grid"><MetricCard label="Served requests" value={`${fmt(result.before.summary.servedRps)} → ${fmt(result.after.summary.servedRps)}`} detail={`${fmt(result.after.summary.errorRps)} failed requests/sec after`} /><MetricCard label="Queued requests" value={`${fmt(result.before.summary.queueRps)} → ${fmt(result.after.summary.queueRps)} RPS`} detail={`${fmt(snapshot.summary.queueDepth)} jobs pending`} /><MetricCard label="Latency" value={`${fmt(result.before.latencyMs)} → ${fmt(result.after.latencyMs)} ms`} detail={`${fmt(snapshot.queueWaitMs)} ms, simplified model estimate`} /><MetricCard label="Cost / complexity" value={`${fmt(result.after.costUnits)} / ${fmt(result.after.complexityScore)}`} detail="after, relative score" /></div>{(result.after.replicationLagMs > 0 || result.after.hotShardId) && <div className="tradeoff-signals">{result.after.replicationLagMs > 0 && <span>Replication lag: <strong>{result.after.replicationLagMs} ms</strong> · {percent(result.after.staleReadRate)} stale-read risk</span>}{result.after.hotShardId && <span className="critical">Hot shard: <strong>{result.after.hotShardId}</strong></span>}</div>}<div className="node-table-wrap"><table><caption>After: database node load and capacity</caption><thead><tr><th>Node</th><th>Load</th><th>Util.</th><th>Queue</th><th>Errors</th></tr></thead><tbody>{snapshot.nodes.map((node) => <tr key={node.id} className={selectedNodeId === node.id ? 'row-selected' : ''} onClick={() => setSelectedNodeId(node.id)}><td><strong>{node.id}</strong><small>{node.role} · shard {node.shard}</small></td><td>{fmt(node.readRps)} R / {fmt(node.writeRps)} W</td><td>{percent(node.utilization)}</td><td>{fmt(node.queueRps)}</td><td>{fmt(node.errorRps)}</td></tr>)}</tbody></table></div></> : <p className="empty-results">Run or step the simulation to compare the baseline with your architecture.</p>}</section>
        {hasResult && <WorkloadVisuals scenario={scenario} snapshot={snapshot} fmt={fmt} />}
        {hasResult && <section className="explanations"><div><span className="eyebrow">BEGINNER EXPLANATION</span><p>{result.quickExplanation}</p></div>{predictionEnabled && predictionsComplete && <div className="prediction-review" role="region" aria-labelledby="prediction-review-title"><span className="eyebrow">PREDICTION COMPARISON</span><h3 id="prediction-review-title">Prediction comparison</h3><p>Predicted versus actual direction:</p><ul>{predictionMetrics.map(({ key, label }) => <li key={key}><strong>{label}</strong>: forecast <span>{predictions[key]}</span>, outcome <span>{actualFor(key, result)}</span></li>)}</ul><p>Different architectures improve different measures. The useful choice depends on workload, constraints, and which trade-offs matter most; no architecture is universally correct.</p></div>}<div><span className="eyebrow">TECHNICAL EXPLANATION</span><p>{result.technicalExplanation}</p></div><div className="assumptions"><span className="eyebrow">ASSUMPTIONS & SIGNALS</span><ul>{result.assumptions.map((item) => <li key={item}>{item}</li>)}{result.events.filter((event) => event.severity !== 'info').map((event) => <li className={`signal ${event.severity}`} key={event.code}>{event.message}</li>)}</ul></div></section>}
      </section>
      <aside className="detail-panel"><div className="panel-heading"><span>COMPONENT DETAIL</span><ShieldCheck size={16} /></div><div className="detail-icon"><Server size={25} /></div><span className="eyebrow">{selected.kind.toUpperCase()}</span><h2>{selected.label}</h2><div className={`detail-status ${selected.status}`}>{selected.status.toUpperCase()}</div><p>{selected.detail}</p><div className="metric"><span>REQUESTS / SEC</span><strong>{fmt(selected.id === 'client' || selected.id === 'app-server' ? scenario.requestsPerSecond * (scenario.flashSaleMultiplier ?? 1) : snapshot.nodes.reduce((sum, item) => sum + item.readRps + item.writeRps, 0))}</strong><small>↗ 12% since start</small></div><button className="inspect" onClick={inspectSelectedComponent}>Inspect component <span>→</span></button>{inspectMessage && <p className="inspect-feedback" role="status">{inspectMessage}</p>}</aside>
    </div>
    <footer className="controls"><div className="control-label"><Activity size={18} /><span>SIMULATION CONTROLS</span></div><button className="play" onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.click() } }} onClick={() => { if (running) setRunning(false); else { setPhase('before'); setHasResult(false); setRunning(true) } }} aria-label={running ? 'Pause simulation' : 'Start simulation'}>{running ? <Pause size={18} /> : <Play size={18} />}</button><button className="step-button" onClick={() => { setRunning(false); setPhase('after'); setHasResult(true); setBaselineObserved(true) }} aria-label="Step simulation"><StepForward size={16} /> Step</button><button className="reset-button" onClick={reset} aria-label="Reset simulation"><RotateCcw size={18} /> Reset</button><span className="control-note">{running ? 'Simulation running' : hasResult ? 'Architecture evaluated' : 'Ready to simulate'}</span><div className="footer-key"><kbd>SPACE</kbd> Play / pause</div></footer>
  </main>
}
