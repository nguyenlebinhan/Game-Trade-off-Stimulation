import { useEffect } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export function ThreeMeshWorld() {
  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('.scene-stage'); if (!stage || typeof WebGLRenderingContext === 'undefined') return
    const canvas = document.createElement('canvas'); canvas.className = 'three-layer'; canvas.setAttribute('aria-label', '3D mesh world'); stage.prepend(canvas)
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); renderer.shadowMap.enabled = false; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15 } catch { canvas.remove(); return }
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x080d13); scene.fog = new THREE.FogExp2(0x080d13, .018); const world = new THREE.Group(); scene.add(world); const relationGroup = new THREE.Group(); scene.add(relationGroup); const trafficGroup = new THREE.Group(); scene.add(trafficGroup); let incidentActive = false; let incidentStartedAt = 0
    // Resources in the reference are constrained to the active namespace/play area.
    // Camera orbit/pan remains unrestricted; only resource positions use these bounds.
    // The whole 40x40 world grid is draggable, matching the reference game.
    let playBounds = { minX: -19, maxX: 19, minZ: -19, maxZ: 19 }
    const clampToPlayArea = (value: THREE.Vector3) => { value.x = THREE.MathUtils.clamp(value.x, playBounds.minX, playBounds.maxX); value.z = THREE.MathUtils.clamp(value.z, playBounds.minZ, playBounds.maxZ); return value }
    const camera = new THREE.PerspectiveCamera(45, 1, .1, 500); camera.position.set(8, 7, 10); camera.lookAt(0, 0, 0)
    const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = .08; controls.enableRotate = true; controls.enableZoom = true; controls.enablePan = true; controls.rotateSpeed = .8; controls.zoomSpeed = 1.2; controls.panSpeed = .8; controls.minPolarAngle = .1; controls.maxPolarAngle = Math.PI / 2.1; controls.minDistance = 5; controls.maxDistance = 80; controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }; controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }; controls.target.set(0, 0, 0); controls.update()
    scene.add(new THREE.AmbientLight(0x8899bb, .8)); scene.add(new THREE.HemisphereLight(0x4095ff, 0x141e28, .6)); const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(14, 22, 14); scene.add(key); const rim = new THREE.DirectionalLight(0x00f2fe, .55); rim.position.set(-14, 10, -14); scene.add(rim); const grid = new THREE.GridHelper(40, 20, 0x00f2fe, 0x1e3a5a); (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = .22; scene.add(grid)
    const disposeChildren = (group: THREE.Group) => { group.children.forEach((child) => child.traverse((node) => { const resource = node as THREE.Mesh; resource.geometry?.dispose(); const nodeMaterial = (node as THREE.Mesh).material; if (Array.isArray(nodeMaterial)) nodeMaterial.forEach((item) => item.dispose()); else nodeMaterial?.dispose() })); group.clear() }
    const material = (color: number) => new THREE.MeshStandardMaterial({ color, metalness: .35, roughness: .48 })
    const labelTexture = new Map<string, THREE.CanvasTexture>()
    const label = (text: string) => { let texture = labelTexture.get(text); if (!texture) { const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 96; const context = canvas.getContext('2d')!; context.font = 'bold 32px Space Grotesk, Inter, sans-serif'; context.textAlign = 'center'; context.textBaseline = 'middle'; const width = Math.min(480, context.measureText(text).width + 36); context.fillStyle = 'rgba(9, 15, 24, 0.92)'; context.strokeStyle = 'rgba(0, 242, 254, 0.65)'; context.lineWidth = 3; context.beginPath(); context.roundRect((512 - width) / 2, 12, width, 72, 12); context.fill(); context.stroke(); context.fillStyle = '#00f2fe'; context.beginPath(); context.arc((512 - width) / 2 + 20, 48, 5, 0, Math.PI * 2); context.fill(); context.fillStyle = '#ffffff'; context.fillText(text, 256 + 10, 49, 420); texture = new THREE.CanvasTexture(canvas); texture.minFilter = THREE.LinearFilter; labelTexture.set(text, texture) } const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false })); sprite.scale.set(1.7, .32, 1); return sprite }
    const glowRing = (color: number, radius = .55) => { const ring = new THREE.Mesh(new THREE.RingGeometry(radius * .75, radius, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .35, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = .015; return ring }
    const roundedBox = (width: number, height: number, depth: number, radius = .08) => { const shape = new THREE.Shape(); const x = width / 2; const z = depth / 2; shape.moveTo(-x + radius, -z); shape.lineTo(x - radius, -z); shape.quadraticCurveTo(x, -z, x, -z + radius); shape.lineTo(x, z - radius); shape.quadraticCurveTo(x, z, x - radius, z); shape.lineTo(-x + radius, z); shape.quadraticCurveTo(-x, z, -x, z - radius); shape.lineTo(-x, -z + radius); shape.quadraticCurveTo(-x, -z, -x + radius, -z); const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: true, bevelThickness: .035, bevelSize: .035, bevelSegments: 2 }); geometry.rotateX(-Math.PI / 2); return geometry }
    const hardwarePanel = (group: THREE.Group, width: number, y: number, z: number, color: number, slots = 4) => { const panel = new THREE.Mesh(new THREE.BoxGeometry(width, .16, .035), new THREE.MeshStandardMaterial({ color: 0x18252d, metalness: .7, roughness: .3 })); panel.position.set(0, y, z); group.add(panel); for (let i = 0; i < slots; i++) { const slot = new THREE.Mesh(new THREE.BoxGeometry(.055, .055, .045), new THREE.MeshBasicMaterial({ color })); slot.position.set(-width / 2 + .16 + i * ((width - .32) / Math.max(1, slots - 1)), y, z + .025); group.add(slot) } }
    const createResourceVisual = (kind: string, color: number, name: string) => { const group = new THREE.Group(); const status = kind === 'database' ? 0xee7379 : kind === 'app-server' ? 0xe6bd6b : 0x45e28a; const add = (mesh: THREE.Object3D) => { mesh.castShadow = true; group.add(mesh) }
      if (kind === 'load-balancer') { const body = new THREE.Mesh(roundedBox(1.2, .38, .62, .08), new THREE.MeshStandardMaterial({ color: 0x236b9b, metalness: .7, roughness: .22, emissive: 0x062d4a, emissiveIntensity: .3 })); body.position.y = .2; add(body); for (let i = 0; i < 3; i++) { const port = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .04, 12), new THREE.MeshBasicMaterial({ color: 0x45e28a })); port.rotation.x = Math.PI / 2; port.position.set(-.3 + i * .3, .28, .34); group.add(port) } group.add(glowRing(0x35aef5, .7)); }
      else if (kind === 'cache') { const body = new THREE.Mesh(roundedBox(.75, .72, .6, .08), new THREE.MeshStandardMaterial({ color: 0x7b4fc2, metalness: .55, roughness: .25, emissive: 0x29104e, emissiveIntensity: .35 })); body.position.y = .36; add(body); for (let i = 0; i < 4; i++) { const chip = new THREE.Mesh(new THREE.BoxGeometry(.1, .06, .1), new THREE.MeshBasicMaterial({ color: 0xd2a8ff })); chip.position.set(-.22 + (i % 2) * .44, .75, -.12 + Math.floor(i / 2) * .24); group.add(chip) } group.add(glowRing(0xb88cff, .58)); }
      else if (kind === 'queue') { const body = new THREE.Mesh(new THREE.CylinderGeometry(.48, .48, .28, 6), new THREE.MeshStandardMaterial({ color: 0xd28a2c, metalness: .55, roughness: .25, emissive: 0x4b2605, emissiveIntensity: .3 })); body.position.y = .16; add(body); const arrow = new THREE.Mesh(new THREE.ConeGeometry(.12, .35, 6), new THREE.MeshBasicMaterial({ color: 0xffc266 })); arrow.rotation.z = -Math.PI / 2; arrow.position.set(.05, .34, .12); group.add(arrow); group.add(glowRing(0xffa657, .62)); }
      else if (kind === 'worker') { const body = new THREE.Mesh(roundedBox(.65, .7, .65, .09), new THREE.MeshStandardMaterial({ color: 0x287d67, metalness: .6, roughness: .25, emissive: 0x063b2e, emissiveIntensity: .35 })); body.position.y = .35; add(body); for (let i = 0; i < 3; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(.34, .045, .04), new THREE.MeshBasicMaterial({ color: 0x8de8d0 })); bar.position.set(0, .25 + i * .16, .34); group.add(bar) } group.add(glowRing(0x45e28a, .58)); }
      else if (kind === 'client') { const monitor = new THREE.Mesh(roundedBox(.9, .58, .12, .06), new THREE.MeshStandardMaterial({ color: 0x263c52, metalness: .72, roughness: .22, emissive: 0x071c32, emissiveIntensity: .3 })); monitor.position.set(0, .62, .08); add(monitor); const screen = new THREE.Mesh(roundedBox(.72, .38, .025, .035), new THREE.MeshStandardMaterial({ color: 0x8bdcff, emissive: 0x2196d8, emissiveIntensity: .75, metalness: .2, roughness: .12 })); screen.position.set(0, .64, .155); add(screen); const stand = new THREE.Mesh(roundedBox(.1, .28, .1, .025), new THREE.MeshStandardMaterial({ color: 0x455d70, metalness: .8, roughness: .25 })); stand.position.set(0, .28, .05); add(stand); const base = new THREE.Mesh(roundedBox(.56, .07, .25, .035), new THREE.MeshStandardMaterial({ color: 0x30495b, metalness: .72, roughness: .25 })); base.position.set(0, .08, .04); add(base); const keyboard = new THREE.Mesh(roundedBox(.62, .06, .27, .035), new THREE.MeshStandardMaterial({ color: 0x1c2b38, metalness: .45, roughness: .35 })); keyboard.position.set(0, .11, .35); add(keyboard); for (let key = 0; key < 5; key++) { const keycap = new THREE.Mesh(new THREE.BoxGeometry(.07, .018, .045), new THREE.MeshBasicMaterial({ color: key === 4 ? 0x45e28a : 0x8bdcff })); keycap.position.set(-.2 + key * .1, .15, .35); group.add(keycap) } const led = new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 8), new THREE.MeshBasicMaterial({ color: 0x45e28a })); led.position.set(.38, .82, .1); group.add(led); group.add(glowRing(0x35aef5, .72)); }
      else if (kind === 'replica') { for (let i = 0; i < 3; i++) { const plate = new THREE.Mesh(new THREE.BoxGeometry(.95, .12, .7), material(0x4b8dde)); plate.position.y = i * .14; add(plate) } }
      else if (kind === 'shard') { const shape = new THREE.Shape(); for (let i = 0; i < 6; i++) { const angle = i * Math.PI / 3; const x = .48 * Math.cos(angle); const y = .48 * Math.sin(angle); i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y) } shape.closePath(); const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .35, bevelEnabled: true, bevelSize: .04, bevelThickness: .03 }), material(0x8b63db)); mesh.rotation.x = -Math.PI / 2; add(mesh); }
      else { const isDatabase = kind === 'database'; const height = isDatabase ? 1.15 : .85; const width = isDatabase ? 1.55 : 1.35; const depth = isDatabase ? 1.05 : .9; const chassis = new THREE.Mesh(roundedBox(width, height, depth, .1), new THREE.MeshStandardMaterial({ color: isDatabase ? 0x183b3d : 0x18344a, metalness: .72, roughness: .28, emissive: isDatabase ? 0x062824 : 0x06223c, emissiveIntensity: .28 })); chassis.position.y = .04; add(chassis); const edge = new THREE.LineSegments(new THREE.EdgesGeometry(chassis.geometry), new THREE.LineBasicMaterial({ color: isDatabase ? 0x57e1b5 : 0x58a6ff, transparent: true, opacity: .85 })); edge.position.y = .04; group.add(edge); if (isDatabase) { for (let shelf = 0; shelf < 3; shelf++) { const drawer = new THREE.Mesh(roundedBox(1.18, .22, .06, .025), new THREE.MeshStandardMaterial({ color: 0x2a6662, metalness: .6, roughness: .3, emissive: 0x0a4a3e, emissiveIntensity: .35 })); drawer.position.set(0, .23 + shelf * .3, -.55); add(drawer); for (let disk = 0; disk < 4; disk++) { const diskLight = new THREE.Mesh(new THREE.CircleGeometry(.035, 10), new THREE.MeshBasicMaterial({ color: disk === 0 ? 0x45e28a : 0x4c9bb2 })); diskLight.position.set(-.42 + disk * .28, .23 + shelf * .3, -.59); group.add(diskLight) } } } else { hardwarePanel(group, 1.05, .22, -.48, 0x45e28a, 5); hardwarePanel(group, 1.05, .52, -.48, 0x35aef5, 5); for (let fan = 0; fan < 3; fan++) { const vent = new THREE.Mesh(new THREE.TorusGeometry(.1, .018, 6, 16), new THREE.MeshStandardMaterial({ color: 0x5d91b1, metalness: .5, roughness: .3 })); vent.position.set(-.34 + fan * .34, .4, -.5); vent.rotation.x = Math.PI / 2; group.add(vent) } } const indicator = new THREE.Mesh(new THREE.SphereGeometry(.1, 12, 8), new THREE.MeshBasicMaterial({ color: status })); indicator.position.set(isDatabase ? -.62 : -.52, height + .02, -.38); group.add(indicator) }
      group.add(glowRing(status, kind === 'database' ? .85 : .65)); const title = label(name); title.position.y = kind === 'replica' ? .85 : .8; group.add(title); return group }
    const pickable = new globalThis.Map<string, THREE.Group>()
    type PlacedItem = { id: string; kind: string; capacity?: number; x?: number; z?: number }
    let latestInstances: PlacedItem[] = []
    let activeRelations: { source: string; target: string; type: string }[] = []
    const defaultCapacity = (kind: string) => {
      switch (kind) {
        case 'client': return 650;
        case 'load-balancer': return 1200;
        case 'app-server': return 500;
        case 'cache': return 400;
        case 'database': return 680;
        case 'replica': return 400;
        case 'queue': return 500;
        case 'worker': return 300;
        case 'shard': return 350;
        default: return 250;
      }
    }
    const trafficGeometry = [new THREE.SphereGeometry(.05, 8, 6), new THREE.SphereGeometry(.065, 8, 6)]
    const trafficMaterials = new Map<number, THREE.MeshBasicMaterial>()
    const trafficMaterial = (color: number) => { let value = trafficMaterials.get(color); if (!value) { value = new THREE.MeshBasicMaterial({ color }); trafficMaterials.set(color, value) } return value }
    const incidentTrafficMaterial = new THREE.MeshBasicMaterial({ color: 0xf87171 })
    const rebuildTraffic = () => {
      trafficGroup.clear()
      if (activeRelations.length === 0) return
      const itemMap = new Map<string, PlacedItem>()
      latestInstances.forEach(item => itemMap.set(item.id, item))
      const outMap = new Map<string, typeof activeRelations>()
      const inMap = new Map<string, typeof activeRelations>()
      activeRelations.forEach(rel => {
        if (!outMap.has(rel.source)) outMap.set(rel.source, [])
        outMap.get(rel.source)!.push(rel)
        if (!inMap.has(rel.target)) inMap.set(rel.target, [])
        inMap.get(rel.target)!.push(rel)
      })
      const edgeFlows = new Map<string, number>()
      const nodeInflow = new Map<string, number>()
      latestInstances.forEach(item => {
        if (item.kind === 'client' || (inMap.get(item.id)?.length ?? 0) === 0) {
          nodeInflow.set(item.id, item.capacity ?? defaultCapacity(item.kind))
        }
      })
      const queue: string[] = []
      nodeInflow.forEach((_, id) => queue.push(id))
      const visitedEdges = new Set<string>()
      while (queue.length > 0) {
        const currentId = queue.shift()!
        const currentNode = itemMap.get(currentId)
        const kind = currentNode?.kind ?? 'client'
        const totalCurrentFlow = nodeInflow.get(currentId) ?? defaultCapacity(kind)
        const outgoing = outMap.get(currentId) ?? []
        if (outgoing.length === 0) continue
        if (kind === 'load-balancer') {
          const flowPerBranch = totalCurrentFlow / outgoing.length
          outgoing.forEach((rel) => {
            const edgeKey = `${rel.source}->${rel.target}`
            edgeFlows.set(edgeKey, flowPerBranch)
            nodeInflow.set(rel.target, (nodeInflow.get(rel.target) ?? 0) + flowPerBranch)
            if (!visitedEdges.has(edgeKey)) { visitedEdges.add(edgeKey); queue.push(rel.target) }
          })
        } else if (kind === 'app-server') {
          const hasCache = outgoing.some(r => itemMap.get(r.target)?.kind === 'cache')
          const hasDb = outgoing.some(r => itemMap.get(r.target)?.kind === 'database')
          const shardBranches = outgoing.filter(r => itemMap.get(r.target)?.kind === 'shard')
          if (hasCache && hasDb) {
            outgoing.forEach(rel => {
              const tKind = itemMap.get(rel.target)?.kind
              const branchFlow = tKind === 'cache' ? totalCurrentFlow * 0.75 : totalCurrentFlow * 0.25
              const edgeKey = `${rel.source}->${rel.target}`
              edgeFlows.set(edgeKey, branchFlow)
              nodeInflow.set(rel.target, (nodeInflow.get(rel.target) ?? 0) + branchFlow)
              if (!visitedEdges.has(edgeKey)) { visitedEdges.add(edgeKey); queue.push(rel.target) }
            })
          } else if (shardBranches.length > 0) {
            const flowPerShard = totalCurrentFlow / shardBranches.length
            outgoing.forEach(rel => {
              const edgeKey = `${rel.source}->${rel.target}`
              edgeFlows.set(edgeKey, flowPerShard)
              nodeInflow.set(rel.target, (nodeInflow.get(rel.target) ?? 0) + flowPerShard)
              if (!visitedEdges.has(edgeKey)) { visitedEdges.add(edgeKey); queue.push(rel.target) }
            })
          } else {
            const flowPerBranch = totalCurrentFlow / outgoing.length
            outgoing.forEach(rel => {
              const edgeKey = `${rel.source}->${rel.target}`
              edgeFlows.set(edgeKey, flowPerBranch)
              nodeInflow.set(rel.target, (nodeInflow.get(rel.target) ?? 0) + flowPerBranch)
              if (!visitedEdges.has(edgeKey)) { visitedEdges.add(edgeKey); queue.push(rel.target) }
            })
          }
        } else if (kind === 'queue') {
          const workers = outgoing.filter(r => itemMap.get(r.target)?.kind === 'worker')
          const flowPerWorker = workers.length > 0 ? totalCurrentFlow / workers.length : totalCurrentFlow / outgoing.length
          outgoing.forEach(rel => {
            const edgeKey = `${rel.source}->${rel.target}`
            edgeFlows.set(edgeKey, flowPerWorker)
            nodeInflow.set(rel.target, (nodeInflow.get(rel.target) ?? 0) + flowPerWorker)
            if (!visitedEdges.has(edgeKey)) { visitedEdges.add(edgeKey); queue.push(rel.target) }
          })
        } else {
          const flowPerBranch = totalCurrentFlow / outgoing.length
          outgoing.forEach(rel => {
            const edgeKey = `${rel.source}->${rel.target}`
            edgeFlows.set(edgeKey, flowPerBranch)
            nodeInflow.set(rel.target, (nodeInflow.get(rel.target) ?? 0) + flowPerBranch)
            if (!visitedEdges.has(edgeKey)) { visitedEdges.add(edgeKey); queue.push(rel.target) }
          })
        }
      }
      activeRelations.forEach((rel, relationIndex) => {
        const a = pickable.get(rel.source)?.position
        const b = pickable.get(rel.target)?.position
        if (!a || !b) return
        const sourceKind = itemMap.get(rel.source)?.kind ?? 'app-server'
        const targetKind = itemMap.get(rel.target)?.kind ?? 'database'
        const edgeKey = `${rel.source}->${rel.target}`
        const flow = edgeFlows.get(edgeKey) ?? defaultCapacity(sourceKind)
        const baseSpeed = Math.max(0.06, Math.min(3.2, Math.pow(Math.max(1, flow) / 600, 0.72) * 1.45))
        const particleCount = Math.max(2, Math.min(18, Math.round(2 + Math.log10(Math.max(1, flow)) * 4.2)))
        const siblings = outMap.get(rel.source) ?? []
        const branchIndex = siblings.findIndex(s => s.target === rel.target)
        const totalBranches = siblings.length
        let packetColor = 0x57e1b5
        if (sourceKind === 'client' || rel.source.includes('client')) packetColor = 0x00f2fe
        else if (targetKind === 'app-server') packetColor = 0x38bdf8
        else if (targetKind === 'cache') packetColor = 0xc084fc
        else if (targetKind === 'database') packetColor = 0x57e1b5
        else if (targetKind === 'queue' || sourceKind === 'queue') packetColor = 0xfbbf24
        else if (targetKind === 'worker') packetColor = 0x34d399
        else if (targetKind === 'shard') packetColor = 0xd946ef
        else if (targetKind === 'replica') packetColor = 0x60a5fa
        for (let i = 0; i < particleCount; i++) {
          const baseMaterial = trafficMaterial(packetColor)
          const particle = new THREE.Mesh(trafficGeometry[flow >= 500 ? 1 : 0], baseMaterial)
          particle.userData = { relationIndex, particleIndex: i, totalParticles: particleCount, speed: baseSpeed, branchIndex: Math.max(0, branchIndex), totalBranches, packetColor, baseMaterial }
          trafficGroup.add(particle)
        }
      })
    }
    const sync = (event: Event) => {
      disposeChildren(world); pickable.clear();
      const items = (event as CustomEvent<PlacedItem[]>).detail ?? [];
      latestInstances = items;
      const positions = items.map((item, index) => ({ x: item.x ?? (-1.4 + (index % 3) * 1.4), z: item.z ?? (-.8 + Math.floor(index / 3) * .8) }));
      for (let i = 0; i < positions.length; i += 1) {
        for (let j = 0; j < i; j += 1) {
          if (Math.hypot(positions[i].x - positions[j].x, positions[i].z - positions[j].z) < 1.8) {
            positions[i].x += 1.9; positions[i].z += .35;
          }
        }
      }
      playBounds = { minX: -19, maxX: 19, minZ: -19, maxZ: 19 };
      items.forEach((item, index) => {
        const color = item.kind === 'database' ? 0x2d8a73 : item.kind === 'app-server' ? 0x347fc4 : item.kind === 'replica' ? 0x4b8dde : item.kind === 'shard' ? 0x8b63db : 0x34758a;
        const group = createResourceVisual(item.kind, color, item.kind);
        const position = clampToPlayArea(new THREE.Vector3(positions[index].x, 0, positions[index].z));
        group.position.copy(position);
        group.userData.instanceId = item.id;
        world.add(group);
        pickable.set(item.id, group);
      });
      rebuildTraffic();
    }
    const startIncidentVisual = () => { incidentActive = true; incidentStartedAt = performance.now(); world.traverse((node) => { if (!(node instanceof THREE.Group)) return; if (node.userData.instanceId === 'database-1') node.traverse((child) => { if (child instanceof THREE.Mesh && child.material && 'emissive' in child.material) { const material = child.material as THREE.MeshStandardMaterial; material.emissive.set(0x8b1e2d); material.emissiveIntensity = .65 } }) }) }
    const incidentEvent = () => { startIncidentVisual() }
    const syncRelations = (event: Event) => {
      disposeChildren(relationGroup);
      activeRelations = (event as CustomEvent<{ source: string; target: string; type: string }[]>).detail ?? [];
      activeRelations.forEach((item) => {
        const a = pickable.get(item.source)?.position;
        const b = pickable.get(item.target)?.position;
        if (!a || !b) return;
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a.clone(), b.clone()]), new THREE.LineBasicMaterial({ color: 0x00f2fe, transparent: true, opacity: .85 }));
        line.userData.type = item.type;
        line.userData.relation = item;
        relationGroup.add(line);
      });
      rebuildTraffic();
    }
    const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2(); let down = { x: 0, y: 0 }; let meshGesture = false; let connectMode = false; let connectSource: string | null = null; let connectingDrag = false
    let hoveredLine: THREE.Line | null = null; let hoveredRelation: { source: string; target: string; type: string } | null = null
    const previewGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])
    const previewLine = new THREE.Line(previewGeometry, new THREE.LineBasicMaterial({ color: 0x00f2fe, transparent: true, opacity: .9 }))
    previewLine.visible = false; scene.add(previewLine)
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); const dragPoint = new THREE.Vector3(); const dragOffset = new THREE.Vector3(); let dragged: THREE.Group | null = null
    const pointOnWorld = (event: PointerEvent) => { const rect = canvas.getBoundingClientRect(); pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1); raycaster.setFromCamera(pointer, camera); return raycaster.ray.intersectPlane(dragPlane, dragPoint) ? dragPoint.clone() : null }
    const spawnPosition = (event: Event) => { const detail = (event as CustomEvent<{ position: { x: number; z: number } | null }>).detail; const center = new THREE.Vector2(0, 0); raycaster.setFromCamera(center, camera); const point = raycaster.ray.intersectPlane(dragPlane, new THREE.Vector3()); if (point) { const visible = clampToPlayArea(point); detail.position = { x: Math.round(visible.x * 10) / 10, z: Math.round(visible.z * 10) / 10 } } }
    const redrawRelations = () => { relationGroup.children.forEach((child) => { const line = child as THREE.Line; const relation = line.userData.relation as { source: string; target: string } | undefined; if (!relation) return; const a = pickable.get(relation.source)?.position; const b = pickable.get(relation.target)?.position; if (a && b) { line.geometry.setFromPoints([a.clone(), b.clone()]); line.geometry.computeBoundingSphere() } }) }
    const instanceGroup = (object: THREE.Object3D | undefined) => { let current = object; while (current && current !== world) { if (current.userData.instanceId) return current as THREE.Group; current = current.parent ?? undefined } return undefined }
    const pointerDown = (event: PointerEvent) => {
      down = { x: event.clientX, y: event.clientY };
      const rect = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(world.children, true)[0];
      const group = instanceGroup(hit?.object);
      const id = group?.userData.instanceId as string | undefined;

      if (hoveredRelation && event.button === 0 && !id) {
        const toDisconnect = hoveredRelation;
        if (hoveredLine) {
          ((hoveredLine as THREE.Line).material as THREE.LineBasicMaterial).color.set(0x00f2fe);
          hoveredLine = null;
        }
        hoveredRelation = null;
        window.dispatchEvent(new CustomEvent('architecture:disconnect', { detail: { source: toDisconnect.source, target: toDisconnect.target } }));
        return;
      }

      if (connectMode && event.button === 0) {
        if (id) {
          if (!connectSource) {
            connectSource = id;
            window.dispatchEvent(new CustomEvent('architecture:select', { detail: id }));
          }
          connectingDrag = true;
          controls.enabled = false;
          canvas.setPointerCapture(event.pointerId);
          const startPos = (connectSource ? pickable.get(connectSource)?.position : undefined) ?? group?.position;
          if (startPos) {
            previewLine.visible = true;
            previewGeometry.setFromPoints([startPos.clone().setY(.25), startPos.clone().setY(.25)]);
          }
          return;
        }
      }

      meshGesture = Boolean(id) && event.button === 0;
      if (id && group && event.button === 0) {
        dragged = group;
        const point = pointOnWorld(event);
        if (point) dragOffset.copy(group.position).sub(point);
        controls.enabled = false;
        canvas.setPointerCapture(event.pointerId);
        window.dispatchEvent(new CustomEvent('architecture:select', { detail: id }));
      }
    }
    const pointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);

      if (connectingDrag && connectSource) {
        const point = pointOnWorld(event);
        const sourcePos = pickable.get(connectSource)?.position;
        if (point && sourcePos) {
          previewLine.visible = true;
          previewGeometry.setFromPoints([sourcePos.clone().setY(.25), point.clone().setY(.25)]);
        }
        const hoverHit = raycaster.intersectObjects(world.children, true)[0];
        const hoverGroup = instanceGroup(hoverHit?.object);
        const hoverId = hoverGroup?.userData.instanceId;
        canvas.style.cursor = hoverId && hoverId !== connectSource ? 'copy' : 'crosshair';
        return;
      }

      if (!meshGesture && !dragged) {
        raycaster.params.Line = { threshold: 0.5 };
        const lineHits = raycaster.intersectObjects(relationGroup.children, true);
        const hitLine = lineHits[0]?.object as THREE.Line | undefined;
        if (hitLine && hitLine.userData?.relation) {
          if (hoveredLine !== hitLine) {
            if (hoveredLine) ((hoveredLine as THREE.Line).material as THREE.LineBasicMaterial).color.set(0x00f2fe);
            hoveredLine = hitLine;
            hoveredRelation = hitLine.userData.relation;
            ((hoveredLine as THREE.Line).material as THREE.LineBasicMaterial).color.set(0xf87171);
          }
          canvas.style.cursor = 'pointer';
        } else {
          if (hoveredLine) {
            ((hoveredLine as THREE.Line).material as THREE.LineBasicMaterial).color.set(0x00f2fe);
            hoveredLine = null;
            hoveredRelation = null;
            if (!connectMode) canvas.style.cursor = 'default';
          }
        }
      }

      if (!meshGesture || !dragged) return;
      const point = pointOnWorld(event);
      if (!point) return;
      clampToPlayArea(point.add(dragOffset));
      dragged.position.x = point.x;
      dragged.position.z = point.z;
      redrawRelations();
    }
    const pointerUp = (event: PointerEvent) => {
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      const rect = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(world.children, true)[0];
      const targetGroup = instanceGroup(hit?.object);
      const targetId = targetGroup?.userData.instanceId as string | undefined;

      if (connectingDrag && connectSource) {
        previewLine.visible = false;
        connectingDrag = false;
        controls.enabled = true;
        if (targetId && targetId !== connectSource) {
          window.dispatchEvent(new CustomEvent('architecture:connect', { detail: { source: connectSource, target: targetId } }));
          connectMode = false;
          connectSource = null;
          canvas.style.cursor = 'default';
        }
        return;
      }

      if (dragged) {
        if (targetId && targetId !== dragged.userData.instanceId) {
          window.dispatchEvent(new CustomEvent('architecture:connect', { detail: { source: dragged.userData.instanceId, target: targetId } }));
        }
        window.dispatchEvent(new CustomEvent('architecture:instance-move', { detail: { id: dragged.userData.instanceId, x: Math.round(dragged.position.x * 10) / 10, z: Math.round(dragged.position.z * 10) / 10 } }));
      }
      controls.enabled = true;
      meshGesture = false;
      dragged = null;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.key === 'Delete' || event.key === 'Backspace') && hoveredRelation) {
        event.preventDefault();
        const toDisconnect = hoveredRelation;
        if (hoveredLine) {
          ((hoveredLine as THREE.Line).material as THREE.LineBasicMaterial).color.set(0x00f2fe);
          hoveredLine = null;
        }
        hoveredRelation = null;
        window.dispatchEvent(new CustomEvent('architecture:disconnect', { detail: { source: toDisconnect.source, target: toDisconnect.target } }));
      }
    }
    const enterConnectMode = (event?: Event) => {
      const detail = (event as CustomEvent<{ source?: string }> | undefined)?.detail;
      connectMode = true;
      connectSource = detail?.source ?? null;
      canvas.style.cursor = 'crosshair';
    }
    const connectAt = (event: Event) => { const { source, x, y } = (event as CustomEvent<{ source: string; x: number; y: number }>).detail; const rect = canvas.getBoundingClientRect(); if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return; pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1); raycaster.setFromCamera(pointer, camera); const hit = raycaster.intersectObjects(world.children, true)[0]; const target = instanceGroup(hit?.object)?.userData.instanceId as string | undefined; if (target && target !== source) window.dispatchEvent(new CustomEvent('architecture:connect', { detail: { source, target } })) }
    const restoreSnapshot = (event: Event) => {
      const { instances, relations } = (event as CustomEvent<{ instances: PlacedItem[]; relations: { source: string; target: string; type: string }[] }>).detail
      sync(new CustomEvent('architecture:instances', { detail: instances }))
      syncRelations(new CustomEvent('architecture:relations', { detail: relations }))
    }
    const focusInstance = (event: Event) => {
      const { id } = (event as CustomEvent<{ id: string }>).detail
      const target = pickable.get(id)
      if (!target) return
      const offset = camera.position.clone().sub(controls.target)
      controls.target.copy(target.position)
      camera.position.copy(target.position).add(offset)
      controls.update()
    }
    const resize = () => { const rect = stage.getBoundingClientRect(); renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false); camera.aspect = rect.width / Math.max(1, rect.height); camera.updateProjectionMatrix() }; resize()
    window.addEventListener('architecture:instances', sync); window.addEventListener('architecture:relations', syncRelations); window.addEventListener('architecture:incident-start', incidentEvent); window.addEventListener('architecture:connect-mode', enterConnectMode); window.addEventListener('architecture:connect-at', connectAt); window.addEventListener('architecture:spawn-position', spawnPosition); window.addEventListener('architecture:focus-instance', focusInstance); canvas.addEventListener('pointerdown', pointerDown, true); canvas.addEventListener('pointermove', pointerMove); canvas.addEventListener('pointerup', pointerUp); canvas.addEventListener('pointercancel', pointerUp); window.addEventListener('keydown', onKeyDown); window.addEventListener('resize', resize)
    window.addEventListener('architecture:state-snapshot', restoreSnapshot)
    window.dispatchEvent(new Event('architecture:request-state'))
    const particleFrom = new THREE.Vector3(); const particleTo = new THREE.Vector3()
    let frame = 0; let renderingActive = !document.hidden; const animate = () => {
      if (!renderingActive) return
      frame = requestAnimationFrame(animate);
      controls.update();
      const elapsed = (performance.now() - incidentStartedAt) / 1000;
      trafficGroup.children.forEach((child) => {
        const { relationIndex, particleIndex, totalParticles, speed, branchIndex, totalBranches, baseMaterial } = child.userData as {
          relationIndex: number; particleIndex: number; totalParticles: number; speed: number; branchIndex: number; totalBranches: number; baseMaterial: THREE.MeshBasicMaterial;
        };
        const relation = activeRelations[relationIndex];
        if (!relation) return;
        const from = pickable.get(relation.source)?.position;
        const to = pickable.get(relation.target)?.position;
        if (!from || !to) return;

        const currentSpeed = incidentActive ? (speed * 2.2) : speed;
        const branchOffset = totalBranches > 1 ? (branchIndex / totalBranches) : 0;
        const phase = ((elapsed * currentSpeed + (particleIndex / totalParticles) + branchOffset) % 1);
        particleFrom.set(from.x, .24, from.z); particleTo.set(to.x, .24, to.z)
        child.position.lerpVectors(particleFrom, particleTo, phase)
        const isOverloaded = incidentActive && relation.target.includes('database');
        const particle = child as THREE.Mesh
        const nextMaterial = isOverloaded ? incidentTrafficMaterial : baseMaterial
        if (particle.material !== nextMaterial) particle.material = nextMaterial
        child.scale.setScalar(isOverloaded && particleIndex % 2 === 0 ? 1.6 : 1);
      });
      renderer.render(scene, camera);
    }; const onVisibilityChange = () => { renderingActive = !document.hidden; if (renderingActive) animate(); else cancelAnimationFrame(frame) }; document.addEventListener('visibilitychange', onVisibilityChange); if (renderingActive) animate()
    return () => { document.removeEventListener('visibilitychange', onVisibilityChange); cancelAnimationFrame(frame); controls.dispose(); disposeChildren(world); disposeChildren(relationGroup); trafficGeometry.forEach((geometry) => geometry.dispose()); trafficMaterials.forEach((value) => value.dispose()); incidentTrafficMaterial.dispose(); previewGeometry.dispose(); (previewLine.material as THREE.Material).dispose(); labelTexture.forEach((texture) => texture.dispose()); renderer.dispose(); canvas.remove(); window.removeEventListener('architecture:instances', sync); window.removeEventListener('architecture:relations', syncRelations); window.removeEventListener('architecture:incident-start', incidentEvent); window.removeEventListener('architecture:connect-mode', enterConnectMode); window.removeEventListener('architecture:connect-at', connectAt); window.removeEventListener('architecture:spawn-position', spawnPosition); window.removeEventListener('architecture:focus-instance', focusInstance); window.removeEventListener('architecture:state-snapshot', restoreSnapshot); canvas.removeEventListener('pointerdown', pointerDown, true); canvas.removeEventListener('pointermove', pointerMove); canvas.removeEventListener('pointerup', pointerUp); canvas.removeEventListener('pointercancel', pointerUp); window.removeEventListener('keydown', onKeyDown); window.removeEventListener('resize', resize) }
  }, [])
  return null
}
