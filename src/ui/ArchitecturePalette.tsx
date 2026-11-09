import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type ElementKind = 'client' | 'app-server' | 'database' | 'replica' | 'shard' | 'cache' | 'queue' | 'worker' | 'load-balancer'
type PlacedElement = { id: string; kind: ElementKind; label: string; capacity: number; readCapacity?: number; x?: number; z?: number }
type Relation = { source: string; target: string; type: string }
const palette: readonly { kind: ElementKind; label: string }[] = [
  { kind: 'client', label: 'Client device' }, { kind: 'load-balancer', label: 'Load balancer' },
  { kind: 'app-server', label: 'App server' }, { kind: 'cache', label: 'Cache' },
  { kind: 'database', label: 'Primary database' }, { kind: 'replica', label: 'Read replica' },
  { kind: 'queue', label: 'Queue' }, { kind: 'worker', label: 'Worker' }, { kind: 'shard', label: 'Shard partition' },
]
const dailyAwsEstimate: Record<ElementKind, number> = { client: 0, 'load-balancer': .54, 'app-server': .2496, cache: .2, database: .432, replica: .432, queue: 0, worker: .2496, shard: .432 }
const inspectorMetric = (kind: ElementKind) => ({
  client: 'Request rate (requests/sec)', 'load-balancer': 'Connections', 'app-server': 'Request capacity (requests/sec)', cache: 'Read capacity (requests/sec)', database: 'Write capacity (requests/sec)', replica: 'Read capacity (requests/sec)', queue: 'Backlog limit (jobs)', worker: 'Processing capacity (jobs/sec)', shard: 'Partition capacity (requests/sec)',
}[kind])

function DatabaseReadCapacityInspector({ element, onChange, fixed = false }: { element: PlacedElement | undefined; onChange: (value: number) => void; fixed?: boolean }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => { setHost(element?.kind === 'database' ? document.querySelector<HTMLElement>('.inspector') : null) }, [element?.id, element?.kind])
  if (!host || element?.kind !== 'database') return null
  return createPortal(<label>Read capacity<input type="number" min="0" aria-label="Database read capacity" value={element.readCapacity ?? 500} disabled={fixed} onChange={(event) => onChange(Number(event.target.value))} /></label>, host)
}

export function ArchitecturePalette({ fixedBaseline = false, readOnlyParameters = false }: { fixedBaseline?: boolean; readOnlyParameters?: boolean }) {
  const sequence = useRef(0)
  const placedRef = useRef<PlacedElement[]>([])
  const [placed, setPlaced] = useState<PlacedElement[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [relations, setRelations] = useState<Relation[]>([])
  const selectedElement = placed.find((element) => element.id === selected)
  const baselineElementSelected = fixedBaseline && ['client-1', 'app-server-1', 'database-1'].includes(selectedElement?.id ?? '')
  const dailyCost = placed.reduce((sum, item) => sum + dailyAwsEstimate[item.kind], 0)
  const costTip = placed.some((item) => item.kind === 'replica') ? 'Read replicas cost about as much as a small database instance; add them only when read load needs them.' : placed.filter((item) => item.kind === 'app-server').length > 1 ? 'Scale extra app servers down outside traffic peaks.' : 'Right-size instances and stop non-production resources while idle.'
  const spawnPosition = () => {
    const request = { position: null as { x: number; z: number } | null }
    window.dispatchEvent(new CustomEvent('architecture:spawn-position', { detail: request }))
    const anchor = request.position ?? { x: 0, z: 0 }
    const candidates = [
      anchor,
      { x: anchor.x + 1.9, z: anchor.z }, { x: anchor.x - 1.9, z: anchor.z },
      { x: anchor.x, z: anchor.z + 1.9 }, { x: anchor.x, z: anchor.z - 1.9 },
      { x: anchor.x + 1.9, z: anchor.z + 1.9 }, { x: anchor.x - 1.9, z: anchor.z + 1.9 },
      { x: anchor.x + 1.9, z: anchor.z - 1.9 }, { x: anchor.x - 1.9, z: anchor.z - 1.9 },
    ]
    return candidates.find((candidate) => placedRef.current.every((item) => Math.hypot((item.x ?? 0) - candidate.x, (item.z ?? 0) - candidate.z) > 1.8)) ?? { x: anchor.x + 2.4, z: anchor.z + 2.4 }
  }
  const publish = (next: PlacedElement[], nextRelations = relations) => {
    placedRef.current = next
    setPlaced(next); setRelations(nextRelations)
    window.dispatchEvent(new CustomEvent('architecture:instances', { detail: next }))
    window.dispatchEvent(new CustomEvent('architecture:relations', { detail: nextRelations }))
  }
  const add = (kind: ElementKind, position?: { x: number; z: number }) => {
    const config = palette.find((item) => item.kind === kind)!
    const id = `${kind}-${++sequence.current}`
    setSelected(id)
    publish([...placedRef.current, { id, kind, label: config.label, capacity: kind === 'app-server' ? 500 : kind === 'database' ? 680 : kind === 'worker' ? 300 : 250, ...spawnPosition(), ...position }])
  }
  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('.scene-stage'); if (!stage) return
    const over = (event: DragEvent) => event.preventDefault()
    const drop = (event: DragEvent) => { event.preventDefault(); const kind = event.dataTransfer?.getData('application/x-architecture-kind') as ElementKind; if (!kind) return; const rect = stage.getBoundingClientRect(); add(kind, { x: ((event.clientX - rect.left) / rect.width - .5) * 7, z: ((event.clientY - rect.top) / rect.height - .5) * 4 }) }
    const picked = (event: Event) => setSelected((event as CustomEvent<string>).detail)
    const inspectInstance = (event: Event) => { const detail = (event as CustomEvent<{ id: string; handled: boolean }>).detail; detail.handled = placedRef.current.some((item) => item.id === detail.id); if (detail.handled) setSelected(detail.id) }
    const syncedInstances = (event: Event) => { const items = (event as CustomEvent<PlacedElement[]>).detail ?? []; placedRef.current = items; setPlaced(items); if (items.length) sequence.current = Math.max(sequence.current, ...items.map((item) => Number(item.id.split('-').at(-1)) || 0)) }
    const moved = (event: Event) => {
      const { id, x, z } = (event as CustomEvent<{ id: string; x: number; z: number }>).detail
      const next = placedRef.current.map((item) => item.id === id ? { ...item, x, z } : item)
      if (next.some((item, index) => item !== placedRef.current[index])) publish(next)
    }
    const syncedRelations = (event: Event) => setRelations((event as CustomEvent<Relation[]>).detail ?? [])
    const updateClientRate = (event: Event) => {
      const { value } = (event as CustomEvent<{ value: number }>).detail
      const client = placedRef.current.find((item) => item.kind === 'client')
      if (!client || !Number.isFinite(value)) return
      publish(placedRef.current.map((item) => item.id === client.id ? { ...item, capacity: value } : item))
    }
    const updateMeshCapacity = (event: Event) => {
      const { id, value, field } = (event as CustomEvent<{ id: string; value: number; field?: 'capacity' | 'readCapacity' }>).detail
      if (!Number.isFinite(value) || !placedRef.current.some((item) => item.id === id)) return
      publish(placedRef.current.map((item) => item.id === id ? { ...item, [field ?? 'capacity']: value } : item))
    }
    const syncScenarioTopology = (event: Event) => {
      const { readReplicas, shardCount } = (event as CustomEvent<{ readReplicas: number; shardCount: number }>).detail
      let next = [...placedRef.current]
      let nextRelations = [...relations]
      for (const [kind, desired] of [['replica', readReplicas], ['shard', shardCount]] as const) {
        const current = next.filter((item) => item.kind === kind)
        if (current.length > desired) {
          const removed = current.slice(desired).map((item) => item.id)
          next = next.filter((item) => !removed.includes(item.id))
          nextRelations = nextRelations.filter((relation) => !removed.includes(relation.source) && !removed.includes(relation.target))
        } else {
          for (let index = current.length; index < desired; index++) {
            const id = `${kind}-${index + 1}`
            if (next.some((item) => item.id === id)) continue
            const x = kind === 'replica' ? 1.4 + (index + 1) * 1.8 : -1.4 + (index + 1) * 1.8
            const z = kind === 'replica' ? .8 - (index + 1) * 1.1 : .8 + (index + 1) * 1.1
            next.push({ id, kind, label: kind === 'replica' ? 'Read replica' : 'Shard partition', capacity: kind === 'replica' ? 400 : 350, x, z })
            const source = next.find((item) => item.kind === 'app-server')
            if (source) nextRelations.push({ source: source.id, target: id, type: `${source.kind}-to-${kind}` })
          }
        }
      }
      publish(next, nextRelations)
    }
    const connected = (event: Event) => { const { source, target } = (event as CustomEvent<{ source: string; target: string }>).detail; const from = placed.find((item) => item.id === source); const to = placed.find((item) => item.id === target); if (!from || !to || source === target || relations.some((item) => item.source === source && item.target === target)) return; const hasPredecessor = relations.some((item) => item.target === source); const nextRelations = relations.filter((item) => !(item.target === target && relations.some((link) => link.source === item.source && link.target === source))); publish(placed, [...nextRelations, { source, target, type: `${from.kind}-to-${to.kind}` }]) }
    const disconnected = (event: Event) => { const { source, target } = (event as CustomEvent<{ source: string; target: string }>).detail; publish(placed, relations.filter((item) => !(item.source === source && item.target === target))) }
    const reset = () => { publish([], []); setSelected(null) }
    const shareCurrentModel = () => {
      window.dispatchEvent(new CustomEvent('architecture:state-snapshot', { detail: { instances: placedRef.current, relations } }))
    }
    stage.addEventListener('dragover', over); stage.addEventListener('drop', drop); window.addEventListener('architecture:instances', syncedInstances); window.addEventListener('architecture:instance-move', moved); window.addEventListener('architecture:relations', syncedRelations); window.addEventListener('architecture:select', picked); window.addEventListener('architecture:inspect-instance', inspectInstance); window.addEventListener('architecture:connect', connected); window.addEventListener('architecture:disconnect', disconnected); window.addEventListener('architecture:reset', reset); window.addEventListener('architecture:client-request-rate', updateClientRate); window.addEventListener('architecture:mesh-capacity', updateMeshCapacity); window.addEventListener('architecture:scenario-topology', syncScenarioTopology)
    window.addEventListener('architecture:request-state', shareCurrentModel)
    return () => { stage.removeEventListener('dragover', over); stage.removeEventListener('drop', drop); window.removeEventListener('architecture:instances', syncedInstances); window.removeEventListener('architecture:instance-move', moved); window.removeEventListener('architecture:relations', syncedRelations); window.removeEventListener('architecture:select', picked); window.removeEventListener('architecture:inspect-instance', inspectInstance); window.removeEventListener('architecture:connect', connected); window.removeEventListener('architecture:disconnect', disconnected); window.removeEventListener('architecture:reset', reset); window.removeEventListener('architecture:request-state', shareCurrentModel); window.removeEventListener('architecture:client-request-rate', updateClientRate); window.removeEventListener('architecture:mesh-capacity', updateMeshCapacity); window.removeEventListener('architecture:scenario-topology', syncScenarioTopology) }
  })
  const remove = () => { if (!selected) return; publish(placed.filter((element) => element.id !== selected), relations.filter((relation) => relation.source !== selected && relation.target !== selected)); setSelected(null) }
  return <section className="architecture-palette" aria-label="Architecture palette">
    <div className="palette-heading"><span>BUILD LOADOUT</span><small>{placed.length} placed</small></div>
    <p className="palette-help">Drag a role into the ground, or use Add. Select a body, then connect it to a target.</p>
    <div className="palette-list">{palette.map((item) => <button key={item.kind} draggable onDragStart={(event) => event.dataTransfer.setData('application/x-architecture-kind', item.kind)} onClick={() => add(item.kind)} aria-label={`Add ${item.label}`}><span className={`palette-glyph ${item.kind}`} /><span>{item.label}</span><small>{placed.filter((element) => element.kind === item.kind).length}</small></button>)}</div>
    <DatabaseReadCapacityInspector element={selectedElement} onChange={(value) => publish(placedRef.current.map((item) => item.id === selected ? { ...item, readCapacity: value } : item))} fixed={readOnlyParameters || Boolean(baselineElementSelected)} />
    <section className="aws-cost-estimate" aria-label="Estimated AWS daily cost"><strong>ESTIMATED AWS COST / DAY</strong><b>${dailyCost.toFixed(2)} USD</b><small>us-east-1 · On-Demand · small baseline instances</small><p>{costTip}</p><small>Excludes storage, data transfer, taxes, ALB usage units and SQS request volume.</small></section>
    {selectedElement && <div className="inspector" role="region" aria-label="Placed element inspector"><div><span>INSPECTOR</span><button onPointerUp={(event) => { if (event.pointerType === 'touch') { event.preventDefault(); remove() } }} onClick={remove} aria-label={`Remove ${selectedElement.label}`} disabled={Boolean(baselineElementSelected)}>Remove</button></div><strong>{selectedElement.label}</strong><label>{inspectorMetric(selectedElement.kind)}<input aria-label={inspectorMetric(selectedElement.kind)} type="number" value={selectedElement.capacity ?? (selectedElement.kind === 'app-server' ? 500 : 0)} disabled={readOnlyParameters || Boolean(baselineElementSelected)} onChange={(event) => publish(placed.map((element) => element.id === selected ? { ...element, capacity: Number(event.target.value) } : element))} /></label><button className="connector-handle" aria-label={`Drag connector from ${selectedElement.label}`} onClick={() => { window.dispatchEvent(new CustomEvent('architecture:connect-mode', { detail: { source: selected } })) }} onPointerDown={(event) => { window.dispatchEvent(new CustomEvent('architecture:connect-mode', { detail: { source: selected } })); event.currentTarget.setPointerCapture(event.pointerId) }} onPointerUp={(event) => { window.dispatchEvent(new CustomEvent('architecture:connect-at', { detail: { source: selected, x: event.clientX, y: event.clientY } })) }}>Drag connector to another mesh</button><div className="connection-list"><span>CONNECT TO</span>{placed.filter((element) => element.id !== selected).map((element) => <button key={element.id} onClick={() => { const relation = { source: selected!, target: element.id, type: `${selectedElement.kind}-to-${element.kind}` }; if (!relations.some((item) => item.source === relation.source && item.target === relation.target)) publish(placed, [...relations, relation]) }} aria-label={`Connect to ${element.label}`}>{element.label}</button>)}</div></div>}
    {relations.length > 0 && <><div className="relation-status" aria-live="polite">{relations.length} relationship edge{relations.length === 1 ? '' : 's'} active</div><div className="active-connections" aria-label="Active connections">{relations.map((relation) => { const source = placed.find((item) => item.id === relation.source)?.label ?? relation.source; const target = placed.find((item) => item.id === relation.target)?.label ?? relation.target; return <div className="active-connection" key={`${relation.source}-${relation.target}`}><span>{source} → {target}</span><button onClick={() => publish(placed, relations.filter((item) => item !== relation))} aria-label={`Remove connection ${source} to ${target}`}>×</button></div> })}</div></>}
    <button className="palette-reset" onClick={() => window.dispatchEvent(new Event('architecture:connect-mode'))}>Connect two models</button>
    <button className="palette-reset" onClick={() => { publish([], []); setSelected(null) }}>Reset placed elements</button>
  </section>
}
