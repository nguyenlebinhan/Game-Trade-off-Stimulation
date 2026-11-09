import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ScenarioConfiguration } from '../game/simulation-engine'

type MeshParameter = { id: string; kind: string; label: string; capacity: number; readCapacity?: number }

export function MeshWorkloadFields({ scenario, onChange, readOnly = false }: { scenario: ScenarioConfiguration; onChange: (change: (current: ScenarioConfiguration) => ScenarioConfiguration) => void; readOnly?: boolean }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [meshes, setMeshes] = useState<MeshParameter[]>([])

  useEffect(() => {
    setHost(document.querySelector<HTMLElement>('.simulation-panel'))
    const onInstances = (event: Event) => setMeshes((event as CustomEvent<MeshParameter[]>).detail ?? [])
    const onSnapshot = (event: Event) => setMeshes((event as CustomEvent<{ instances: MeshParameter[] }>).detail.instances ?? [])
    window.addEventListener('architecture:instances', onInstances)
    window.addEventListener('architecture:state-snapshot', onSnapshot)
    window.dispatchEvent(new Event('architecture:request-state'))
    return () => {
      window.removeEventListener('architecture:instances', onInstances)
      window.removeEventListener('architecture:state-snapshot', onSnapshot)
    }
  }, [])

  if (!host) return null
  const hasCache = meshes.some((mesh) => mesh.kind === 'cache')
  const hasQueueAndWorker = meshes.some((mesh) => mesh.kind === 'queue') && meshes.some((mesh) => mesh.kind === 'worker')
  return createPortal(<section className="mesh-workload-fields" aria-label="Mesh parameters"><div className="mesh-workload-heading"><strong>MESH PARAMETERS</strong><span>{readOnly ? 'View only in General' : 'Synced with Inspector'}</span></div>{meshes.length === 0 ? <p>Add a mesh to configure its parameters here.</p> : <div className="mesh-workload-grid">{meshes.map((mesh) => mesh.kind === 'database' ? <div className="mesh-workload-db" key={mesh.id}><strong>{mesh.label} · DATABASE CAPACITY</strong><label>Read capacity<input type="number" min="0" value={mesh.readCapacity ?? 500} aria-label="Workload database read capacity" disabled={readOnly} onChange={(event) => window.dispatchEvent(new CustomEvent('architecture:mesh-capacity', { detail: { id: mesh.id, field: 'readCapacity', value: Number(event.target.value) } }))} />RPS</label><label>Write capacity<input type="number" min="0" value={mesh.capacity} aria-label="Workload database write capacity" disabled={readOnly} onChange={(event) => window.dispatchEvent(new CustomEvent('architecture:mesh-capacity', { detail: { id: mesh.id, value: Number(event.target.value) } }))} />RPS</label></div> : <label key={mesh.id}><span>{mesh.label} <small>{mesh.kind}</small></span><input type="number" min="0" value={mesh.capacity} aria-label={`${mesh.label} capacity`} disabled={readOnly} onChange={(event) => window.dispatchEvent(new CustomEvent('architecture:mesh-capacity', { detail: { id: mesh.id, value: Number(event.target.value) } }))} /><small>{mesh.kind === 'client' ? 'requests/sec' : mesh.kind === 'queue' ? 'backlog limit (jobs)' : mesh.kind === 'worker' ? 'jobs/sec' : 'capacity (requests/sec)'}</small></label>)}</div>}
    <div className="workload-policy-controls"><label>Simulation window (seconds)<input type="number" min="1" max="3600" value={scenario.simulationWindowSeconds ?? 60} onChange={(event) => onChange((current) => ({ ...current, simulationWindowSeconds: Number(event.target.value) }))} /><small>Constant arrival rate is applied for this duration.</small></label><label>Database pending request buffer (jobs)<input type="number" min="0" value={scenario.databaseQueueCapacity ?? 0} onChange={(event) => onChange((current) => ({ ...current, databaseQueueCapacity: Number(event.target.value) }))} /><small>0 means fail fast when database capacity is exceeded.</small></label><label>Request timeout (ms)<input type="number" min="1" value={scenario.requestTimeoutMs ?? 3000} onChange={(event) => onChange((current) => ({ ...current, requestTimeoutMs: Number(event.target.value) }))} /><small>Requests waiting longer than this are counted as timed out.</small></label>{hasCache && <label>Cache hit ratio <output>{Math.round((scenario.cacheHitRatio ?? .42) * 100)}%</output><input type="range" min="0" max="1" step="0.05" value={scenario.cacheHitRatio ?? .42} onChange={(event) => onChange((current) => ({ ...current, cacheHitRatio: Number(event.target.value) }))} /><small>Hits are also limited by cache RPS capacity.</small></label>}{hasQueueAndWorker && <label>Writes sent to async queue <output>{Math.round((scenario.asyncWriteRatio ?? 0) * 100)}%</output><input type="range" min="0" max="1" step="0.05" value={scenario.asyncWriteRatio ?? 0} onChange={(event) => onChange((current) => ({ ...current, asyncWriteRatio: Number(event.target.value) }))} /><small>Async jobs add backlog and still write to the database when workers process them.</small></label>}</div>
  </section>, host)
}
