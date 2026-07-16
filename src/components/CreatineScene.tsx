import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber'
import {
  Component,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import * as THREE from 'three'

type CreatineSceneProps = {
  currentSaturationPercent: number
  previewSaturationPercent: number
  baselinePercent: number
  pulseKey: number
  pulseDoseG: number
  reducedMotion: boolean
}

const SITE_COUNT = 160
const MAX_INTAKE_BEADS = 100

const COLORS = {
  baseline: new THREE.Color('#8fffd2'),
  settled: new THREE.Color('#ff572f'),
  preview: new THREE.Color('#ffe36e'),
  empty: new THREE.Color('#71978c'),
  outline: new THREE.Color('#08100e'),
} as const

type Site = {
  position: [number, number, number]
}

type BeadPath = {
  start: THREE.Vector3
  control: THREE.Vector3
  end: THREE.Vector3
  delay: number
}

type PulseAnimation = {
  startedAt: number
  paths: BeadPath[]
  activatedSiteStart: number
  activatedSiteEnd: number
}

type PointerCaptureTarget = {
  hasPointerCapture: (pointerId: number) => boolean
  setPointerCapture: (pointerId: number) => void
  releasePointerCapture: (pointerId: number) => void
}

type MuscleFiber = {
  baseY: number
  baseZ: number
  radius: number
  phase: number
  bendY: number
  bendZ: number
  startX: number
  endX: number
  color: THREE.Color
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0
  return THREE.MathUtils.clamp(value, 0, 100)
}

function countForPercent(percent: number) {
  return Math.round((clampPercent(percent) / 100) * SITE_COUNT)
}

function mulberry32(seed: number) {
  return () => {
    let value = (seed += 0x6d2b79f5)
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Sites are placed inside deterministic fiber paths and then shuffled. Every
 * prefix stays dispersed instead of filling the specimen like a progress bar.
 */
function createSites(): Site[] {
  const random = mulberry32(0x26_07_15)
  const fibers = createMuscleFibers()
  const spatialSites: Site[] = []

  for (let index = 0; index < SITE_COUNT; index += 1) {
    const fiber = fibers[index % fibers.length]
    const longitudinalSlot = Math.floor(index / fibers.length)
    const slotCount = Math.ceil(SITE_COUNT / fibers.length)
    const u = THREE.MathUtils.clamp(
      0.055 +
        ((longitudinalSlot + 0.18 + random() * 0.64) / slotCount) * 0.89,
      0.05,
      0.95,
    )
    const center = fiberCenterAt(fiber, u)
    const angle = random() * Math.PI * 2
    const withinFiberRadius = Math.sqrt(random()) * fiberRadiusAt(fiber, u) * 0.34
    spatialSites.push({
      position: [
        center.x,
        center.y + Math.cos(angle) * withinFiberRadius,
        center.z + Math.sin(angle) * withinFiberRadius,
      ],
    })
  }

  for (let index = spatialSites.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[spatialSites[index], spatialSites[swapIndex]] = [
      spatialSites[swapIndex],
      spatialSites[index],
    ]
  }

  return spatialSites
}

function fascicleProfile(u: number) {
  const centered = u * 2 - 1
  const belly = 1 - centered * centered
  const taper = 0.84 + belly * 0.16
  const longitudinalTexture =
    1 + Math.sin(u * Math.PI * 3.2 + 0.45) * 0.035 + Math.sin(u * Math.PI * 7.4) * 0.016
  const verticalLobe =
    1 + Math.sin(u * Math.PI * 1.35 + 0.3) * 0.045 + Math.sin(u * Math.PI * 4.7) * 0.018
  const depthLobe =
    1 + Math.cos(u * Math.PI * 1.6 - 0.5) * 0.038 + Math.sin(u * Math.PI * 5.1) * 0.014
  const broadArc = Math.sin(u * Math.PI)
  const offCenterBulge = Math.exp(-(((u - 0.63) / 0.24) ** 2))

  return {
    x: -2.55 + u * 5.1 + Math.sin(u * Math.PI * 2.2) * 0.035,
    centerY:
      broadArc * 0.105 +
      Math.sin(u * Math.PI * 2.15 + 0.35) * 0.052 +
      Math.sin(u * Math.PI * 5.1) * 0.011,
    centerZ:
      broadArc * (u - 0.34) * -0.075 +
      Math.sin(u * Math.PI * 2.8 - 0.4) * 0.034 +
      Math.sin(u * Math.PI * 4.4 + 0.8) * 0.009,
    radiusY:
      0.91 * taper * longitudinalTexture * verticalLobe * (1 + offCenterBulge * 0.075),
    radiusZ:
      0.72 * taper * (2 - longitudinalTexture) * depthLobe * (1 + offCenterBulge * 0.045),
    twist: Math.sin(u * Math.PI * 1.7) * 0.07,
  }
}

function fascicleSurfacePoint(u: number, angle: number, frayedEnd = false) {
  const profile = fascicleProfile(u)
  const warpedAngle = angle + profile.twist
  const surfaceTexture =
    1 +
    Math.sin(angle * 3 + u * 5.4) * 0.034 +
    Math.sin(angle * 7 - u * 8.1) * 0.017 +
    Math.sin(angle * 2 - u * 11.3) * 0.012
  const endFray = frayedEnd && (u === 0 || u === 1)
    ? Math.sin(angle * 5.2 + u * 2.3) * 0.072
    : 0

  return new THREE.Vector3(
    profile.x + endFray,
    profile.centerY + Math.cos(warpedAngle) * profile.radiusY * surfaceTexture,
    profile.centerZ + Math.sin(warpedAngle) * profile.radiusZ * surfaceTexture,
  )
}

function createCutawaySheathGeometry() {
  const axialSegments = 30
  const radialSegments = 34
  const angleStart = 0.68
  const angleSpan = Math.PI * 2 - angleStart * 2
  const positions: number[] = []
  const indices: number[] = []

  for (let axial = 0; axial <= axialSegments; axial += 1) {
    const u = axial / axialSegments
    for (let radial = 0; radial <= radialSegments; radial += 1) {
      const v = radial / radialSegments
      const angle = angleStart + v * angleSpan
      const point = fascicleSurfacePoint(u, angle, true)
      positions.push(point.x, point.y, point.z)
    }
  }

  const row = radialSegments + 1
  for (let axial = 0; axial < axialSegments; axial += 1) {
    for (let radial = 0; radial < radialSegments; radial += 1) {
      const a = axial * row + radial
      const b = a + row
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function createCutRimsGeometry() {
  const segments = 38
  const angleStart = 0.68
  const angleSpan = Math.PI * 2 - angleStart * 2
  const positions: number[] = []
  const indices: number[] = []

  for (const side of [-1, 1] as const) {
    const u = side === -1 ? 0 : 1
    const profile = fascicleProfile(u)
    const vertexOffset = positions.length / 3
    for (let segment = 0; segment <= segments; segment += 1) {
      const t = segment / segments
      const angle = angleStart + t * angleSpan
      const outer = fascicleSurfacePoint(u, angle, true)
      positions.push(outer.x, outer.y, outer.z)
      positions.push(
        outer.x - side * 0.025,
        profile.centerY + (outer.y - profile.centerY) * 0.9,
        profile.centerZ + (outer.z - profile.centerZ) * 0.88,
      )
    }
    for (let segment = 0; segment < segments; segment += 1) {
      const a = vertexOffset + segment * 2
      indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const MUSCLE_FIBER_COLORS = [
  '#bb6668',
  '#c97470',
  '#d98678',
  '#ad5d63',
  '#df9582',
] as const

function createMuscleFibers(): MuscleFiber[] {
  const random = mulberry32(0x4d_75_73_63)
  const centers: Array<{ y: number; z: number }> = []
  const fiberCount = 48
  const candidatesPerFiber = 72

  for (let index = 0; index < fiberCount; index += 1) {
    let best = { y: 0, z: 0, score: -Infinity }

    for (let candidate = 0; candidate < candidatesPerFiber; candidate += 1) {
      const angle = random() * Math.PI * 2
      const radial = Math.sqrt(random()) * 0.96
      const y =
        Math.cos(angle) * 0.76 * radial +
        (random() - 0.5) * 0.018
      const z =
        Math.sin(angle) * 0.59 * radial +
        (random() - 0.5) * 0.015
      let nearestDistance = 1

      if (centers.length > 0) {
        nearestDistance = centers.reduce(
          (nearest, center) =>
            Math.min(nearest, Math.hypot(y - center.y, z - center.z)),
          Infinity,
        )
      }

      const edgeNoise = (random() - 0.5) * 0.012
      const score = nearestDistance + edgeNoise
      if (score > best.score) best = { y, z, score }
    }

    centers.push({ y: best.y, z: best.z })
  }

  return centers.map((center, index) => {
    const nearestDistance = centers.reduce(
      (nearest, other, otherIndex) =>
        otherIndex === index
          ? nearest
          : Math.min(nearest, Math.hypot(center.y - other.y, center.z - other.z)),
      Infinity,
    )
    const radius = THREE.MathUtils.clamp(
      nearestDistance * (0.42 + random() * 0.055),
      0.062,
      0.086,
    )
    const exposedByCutaway = center.y > 0.17 && Math.abs(center.z) < 0.38

    return {
      baseY: center.y,
      baseZ: center.z,
      radius,
      phase: random() * Math.PI * 2,
      bendY: 0.008 + random() * 0.018,
      bendZ: 0.007 + random() * 0.016,
      startX:
        -2.4 +
        random() * 0.13 +
        (exposedByCutaway ? 0.055 + random() * 0.09 : 0),
      endX:
        2.4 -
        random() * 0.13 -
        (exposedByCutaway ? 0.055 + random() * 0.095 : 0),
      color: new THREE.Color(
        MUSCLE_FIBER_COLORS[
          Math.floor(random() * MUSCLE_FIBER_COLORS.length)
        ],
      ),
    }
  })
}

function fiberCenterAt(fiber: MuscleFiber, u: number, target = new THREE.Vector3()) {
  const x = THREE.MathUtils.lerp(fiber.startX, fiber.endX, u)
  const profileU = THREE.MathUtils.clamp((x + 2.55) / 5.1, 0, 1)
  const profile = fascicleProfile(profileU)
  const bendEnvelope = Math.sin(u * Math.PI)
  const y =
    profile.centerY +
    fiber.baseY * (profile.radiusY / 0.91) +
    Math.sin(u * Math.PI * 2.1 + fiber.phase) * fiber.bendY * bendEnvelope
  const z =
    profile.centerZ +
    fiber.baseZ * (profile.radiusZ / 0.72) +
    Math.sin(u * Math.PI * 2.7 + fiber.phase * 0.73) *
      fiber.bendZ *
      bendEnvelope

  return target.set(x, y, z)
}

function fiberRadiusAt(fiber: MuscleFiber, u: number) {
  return fiber.radius * (
    1 +
    Math.sin(u * Math.PI * 3.1 + fiber.phase) * 0.035 +
    Math.sin(u * Math.PI * 7.3 + fiber.phase * 0.6) * 0.015
  )
}

function createMuscleFiberGeometry(fibers: readonly MuscleFiber[]) {
  const longitudinalSegments = 20
  const radialSegments = 8
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const center = new THREE.Vector3()
  const shadedColor = new THREE.Color()

  fibers.forEach((fiber) => {
    const fiberStart = positions.length / 3

    for (let longitudinal = 0; longitudinal <= longitudinalSegments; longitudinal += 1) {
      const u = longitudinal / longitudinalSegments
      fiberCenterAt(fiber, u, center)
      const radius = fiberRadiusAt(fiber, u)
      const ellipticity = 1 + Math.sin(fiber.phase) * 0.045

      for (let radial = 0; radial <= radialSegments; radial += 1) {
        const angle = (radial / radialSegments) * Math.PI * 2
        positions.push(
          center.x,
          center.y + Math.cos(angle) * radius * ellipticity,
          center.z + Math.sin(angle) * radius / ellipticity,
        )
        shadedColor.copy(fiber.color).multiplyScalar(
          0.9 + Math.max(0, Math.cos(angle - 0.55)) * 0.13,
        )
        colors.push(shadedColor.r, shadedColor.g, shadedColor.b)
      }
    }

    const row = radialSegments + 1
    for (let longitudinal = 0; longitudinal < longitudinalSegments; longitudinal += 1) {
      for (let radial = 0; radial < radialSegments; radial += 1) {
        const a = fiberStart + longitudinal * row + radial
        const b = a + row
        indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }

    const startCenterIndex = positions.length / 3
    fiberCenterAt(fiber, 0, center)
    positions.push(center.x, center.y, center.z)
    shadedColor.copy(fiber.color).multiplyScalar(0.64)
    colors.push(shadedColor.r, shadedColor.g, shadedColor.b)
    for (let radial = 0; radial < radialSegments; radial += 1) {
      indices.push(
        startCenterIndex,
        fiberStart + radial + 1,
        fiberStart + radial,
      )
    }

    const endCenterIndex = positions.length / 3
    fiberCenterAt(fiber, 1, center)
    positions.push(center.x, center.y, center.z)
    colors.push(shadedColor.r, shadedColor.g, shadedColor.b)
    const endRow = fiberStart + longitudinalSegments * row
    for (let radial = 0; radial < radialSegments; radial += 1) {
      indices.push(endCenterIndex, endRow + radial, endRow + radial + 1)
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

function MuscleFiberBundle({
  fibers,
  opacity,
}: {
  fibers: readonly MuscleFiber[]
  opacity: number
}) {
  const geometry = useMemo(() => createMuscleFiberGeometry(fibers), [fibers])

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        vertexColors
        roughness={0.76}
        metalness={0}
        transparent
        opacity={opacity}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

function FiberStriations({ fibers }: { fibers: readonly MuscleFiber[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const exposedFibers = useMemo(
    () => fibers.filter((fiber) => fiber.baseY > 0.015 && Math.abs(fiber.baseZ) < 0.54),
    [fibers],
  )
  const bandsPerFiber = 7
  const count = exposedFibers.length * bandsPerFiber

  useLayoutEffect(() => {
    if (!mesh.current) return
    const matrix = new THREE.Matrix4()
    const quaternion = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    const center = new THREE.Vector3()
    const before = new THREE.Vector3()
    const after = new THREE.Vector3()
    const tangent = new THREE.Vector3()
    const torusNormal = new THREE.Vector3(0, 0, 1)
    let instance = 0

    exposedFibers.forEach((fiber) => {
      for (let band = 0; band < bandsPerFiber; band += 1) {
        const phaseOffset = (fiber.phase / (Math.PI * 2) - 0.5) * 0.105
        const evenU = 0.1 + (band / (bandsPerFiber - 1)) * 0.8
        const u = THREE.MathUtils.clamp(
          evenU +
            phaseOffset +
            Math.sin(fiber.phase * 1.7 + band * 2.13) * 0.024 +
            Math.cos(fiber.phase + band * 0.83) * 0.009,
          0.065,
          0.935,
        )
        fiberCenterAt(fiber, u, center)
        fiberCenterAt(fiber, Math.max(0, u - 0.012), before)
        fiberCenterAt(fiber, Math.min(1, u + 0.012), after)
        tangent.subVectors(after, before).normalize()
        quaternion.setFromUnitVectors(torusNormal, tangent)
        const radius = fiberRadiusAt(fiber, u) * 1.015
        scale.setScalar(radius)
        matrix.compose(center, quaternion, scale)
        mesh.current!.setMatrixAt(instance, matrix)
        instance += 1
      }
    })

    mesh.current.instanceMatrix.needsUpdate = true
  }, [exposedFibers])

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      <torusGeometry args={[1, 0.022, 3, 10]} />
      <meshBasicMaterial
        color="#76373f"
        transparent
        opacity={0.15}
        depthWrite={false}
      />
    </instancedMesh>
  )
}

function fiberSurfacePoint(
  fiber: MuscleFiber,
  u: number,
  angle: number,
  target = new THREE.Vector3(),
) {
  fiberCenterAt(fiber, u, target)
  const radius = fiberRadiusAt(fiber, u)
  const ellipticity = 1 + Math.sin(fiber.phase) * 0.045
  target.y += Math.cos(angle) * radius * ellipticity
  target.z += Math.sin(angle) * radius / ellipticity
  return target
}

function createEndomysiumSeamGeometry(fibers: readonly MuscleFiber[]) {
  const positions: number[] = []
  const longitudinalSegments = 14
  const radialSegments = 8

  fibers.forEach((fiber) => {
    for (let seam = 0; seam < 2; seam += 1) {
      const angle = fiber.phase * 0.35 + seam * Math.PI
      for (let segment = 0; segment < longitudinalSegments; segment += 1) {
        const first = fiberSurfacePoint(
          fiber,
          segment / longitudinalSegments,
          angle,
        )
        const second = fiberSurfacePoint(
          fiber,
          (segment + 1) / longitudinalSegments,
          angle,
        )
        positions.push(first.x, first.y, first.z, second.x, second.y, second.z)
      }
    }

    for (const u of [0, 1]) {
      for (let radial = 0; radial < radialSegments; radial += 1) {
        const first = fiberSurfacePoint(
          fiber,
          u,
          (radial / radialSegments) * Math.PI * 2,
        )
        const second = fiberSurfacePoint(
          fiber,
          u,
          ((radial + 1) / radialSegments) * Math.PI * 2,
        )
        positions.push(first.x, first.y, first.z, second.x, second.y, second.z)
      }
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeBoundingSphere()
  return geometry
}

function EndomysiumDetail({ fibers }: { fibers: readonly MuscleFiber[] }) {
  const geometry = useMemo(
    () => createEndomysiumSeamGeometry(fibers),
    [fibers],
  )

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial
        color="#f0b3a6"
        transparent
        opacity={0.24}
        depthWrite={false}
      />
    </lineSegments>
  )
}

function findCapillaryGapAnchors(fibers: readonly MuscleFiber[]) {
  const candidates: Array<{ y: number; z: number; score: number }> = []

  for (let first = 0; first < fibers.length; first += 1) {
    for (let second = first + 1; second < fibers.length; second += 1) {
      const a = fibers[first]
      const b = fibers[second]
      const distance = Math.hypot(a.baseY - b.baseY, a.baseZ - b.baseZ)
      if (distance > 0.25) continue
      const y = (a.baseY + b.baseY) * 0.5
      const z = (a.baseZ + b.baseZ) * 0.5
      const targetGap = a.radius + b.radius + 0.018
      candidates.push({
        y,
        z,
        score: Math.abs(distance - targetGap),
      })
    }
  }

  candidates.sort((a, b) => a.score - b.score)
  const anchors: Array<{ y: number; z: number; phase: number }> = []
  for (const candidate of candidates) {
    if (
      anchors.every(
        (anchor) => Math.hypot(anchor.y - candidate.y, anchor.z - candidate.z) > 0.24,
      )
    ) {
      anchors.push({
        y: candidate.y,
        z: candidate.z,
        phase: 0.7 + anchors.length * 1.9,
      })
    }
    if (anchors.length === 3) break
  }

  return anchors.length === 3
    ? anchors
    : [
        { y: 0.27, z: 0.13, phase: 0.7 },
        { y: -0.24, z: -0.16, phase: 2.6 },
        { y: 0.01, z: 0.31, phase: 4.5 },
      ]
}

function capillaryPoint(
  anchor: { y: number; z: number; phase: number },
  u: number,
  target = new THREE.Vector3(),
) {
  const profileU = 0.055 + u * 0.89
  const profile = fascicleProfile(profileU)
  return target.set(
    profile.x,
    profile.centerY +
      anchor.y * (profile.radiusY / 0.91) +
      Math.sin(u * Math.PI * 2.2 + anchor.phase) * 0.012,
    profile.centerZ +
      anchor.z * (profile.radiusZ / 0.72) +
      Math.sin(u * Math.PI * 2.8 + anchor.phase * 0.7) * 0.01,
  )
}

function createCapillaryGeometry(fibers: readonly MuscleFiber[]) {
  const positions: number[] = []
  const anchors = findCapillaryGapAnchors(fibers)
  const segments = 30

  anchors.forEach((anchor) => {
    for (let segment = 0; segment < segments; segment += 1) {
      const first = capillaryPoint(anchor, segment / segments)
      const second = capillaryPoint(anchor, (segment + 1) / segments)
      positions.push(first.x, first.y, first.z, second.x, second.y, second.z)
    }
  })

  const connections = [
    { from: 0, to: 1, u: 0.38 },
    { from: 1, to: 2, u: 0.67 },
  ]
  connections.forEach(({ from, to, u }) => {
    const start = capillaryPoint(anchors[from], u)
    const end = capillaryPoint(anchors[to], u)
    const connectionSegments = 8

    for (let segment = 0; segment < connectionSegments; segment += 1) {
      const writePoint = (t: number) =>
        new THREE.Vector3(
          THREE.MathUtils.lerp(start.x, end.x, t) + Math.sin(t * Math.PI) * 0.026,
          THREE.MathUtils.lerp(start.y, end.y, t) +
            Math.sin(t * Math.PI) * 0.014,
          THREE.MathUtils.lerp(start.z, end.z, t) -
            Math.sin(t * Math.PI) * 0.011,
        )
      const first = writePoint(segment / connectionSegments)
      const second = writePoint((segment + 1) / connectionSegments)
      positions.push(first.x, first.y, first.z, second.x, second.y, second.z)
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeBoundingSphere()
  return geometry
}

function CapillaryPaths({ fibers }: { fibers: readonly MuscleFiber[] }) {
  const geometry = useMemo(() => createCapillaryGeometry(fibers), [fibers])

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial
        color="#8e3d49"
        transparent
        opacity={0.4}
        depthWrite={false}
      />
    </lineSegments>
  )
}

function offsetSurfacePoint(u: number, angle: number, amount: number) {
  const profile = fascicleProfile(u)
  const point = fascicleSurfacePoint(u, angle)
  point.y = profile.centerY + (point.y - profile.centerY) * amount
  point.z = profile.centerZ + (point.z - profile.centerZ) * amount
  return point
}

function createPerimysiumDetailGeometry() {
  const angleStart = 0.68
  const angleSpan = Math.PI * 2 - angleStart * 2
  const positions: number[] = []
  const random = mulberry32(0x70_65_72_69)
  const strandCount = 28

  for (let strand = 0; strand < strandCount; strand += 1) {
    const direction = strand % 2 === 0 ? 1 : -1
    const startU = 0.02 + random() * 0.78
    const uSpan = 0.13 + random() * 0.24
    const endU = Math.min(0.98, startU + uSpan)
    const baseAngle =
      angleStart + 0.16 + random() * (angleSpan - 0.32)
    const angleTravel = direction * (0.24 + random() * 0.42)
    const phase = random() * Math.PI * 2
    const segments = 6 + Math.floor(random() * 5)

    for (let segment = 0; segment < segments; segment += 1) {
      if (random() < 0.16) continue
      const t1 = segment / segments
      const t2 = (segment + 1) / segments
      const u1 = THREE.MathUtils.lerp(startU, endU, t1)
      const u2 = THREE.MathUtils.lerp(startU, endU, t2)
      const crimp1 = Math.sin(t1 * Math.PI * 5.5 + phase) * 0.025
      const crimp2 = Math.sin(t2 * Math.PI * 5.5 + phase) * 0.025
      const angle1 = THREE.MathUtils.clamp(
        baseAngle + angleTravel * t1 + crimp1,
        angleStart + 0.035,
        angleStart + angleSpan - 0.035,
      )
      const angle2 = THREE.MathUtils.clamp(
        baseAngle + angleTravel * t2 + crimp2,
        angleStart + 0.035,
        angleStart + angleSpan - 0.035,
      )
      const first = offsetSurfacePoint(u1, angle1, 1.013)
      const second = offsetSurfacePoint(u2, angle2, 1.013)
      positions.push(first.x, first.y, first.z, second.x, second.y, second.z)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeBoundingSphere()
  return geometry
}

function createCutBoundaryGeometry() {
  const positions: number[] = []
  const axialSegments = 28

  for (const angle of [0.68, Math.PI * 2 - 0.68]) {
    for (let segment = 0; segment < axialSegments; segment += 1) {
      const u1 = segment / axialSegments
      const u2 = (segment + 1) / axialSegments
      const first = offsetSurfacePoint(u1, angle, 1.018)
      const second = offsetSurfacePoint(u2, angle, 1.018)
      positions.push(first.x, first.y, first.z, second.x, second.y, second.z)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeBoundingSphere()
  return geometry
}

function PerimysiumDetail() {
  const tissueGeometry = useMemo(createPerimysiumDetailGeometry, [])
  const boundaryGeometry = useMemo(createCutBoundaryGeometry, [])

  useEffect(
    () => () => {
      tissueGeometry.dispose()
      boundaryGeometry.dispose()
    },
    [boundaryGeometry, tissueGeometry],
  )

  return (
    <>
      <lineSegments geometry={tissueGeometry}>
        <lineBasicMaterial
          color="#f2b7a8"
          transparent
          opacity={0.2}
          depthWrite={false}
        />
      </lineSegments>
      <lineSegments geometry={boundaryGeometry}>
        <lineBasicMaterial
          color="#ffd1c2"
          transparent
          opacity={0.56}
          depthWrite={false}
        />
      </lineSegments>
    </>
  )
}

const instanceMatrixScratch = new THREE.Matrix4()

function writeInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  site: Site,
  scaleValue: number,
  color: THREE.Color,
) {
  const scale = Math.max(0.0001, scaleValue)
  instanceMatrixScratch.makeScale(scale, scale, scale)
  instanceMatrixScratch.setPosition(...site.position)
  mesh.setMatrixAt(index, instanceMatrixScratch)
  mesh.setColorAt(index, color)
}

function makeBeadPaths(pulseKey: number, doseG: number): BeadPath[] {
  // The logger is validated to 50 g. At 0.5 g resolution this is exactly two
  // equal-size beads per gram, with no implication that they are retained.
  const count = THREE.MathUtils.clamp(Math.round(doseG * 2), 0, MAX_INTAKE_BEADS)
  const random = mulberry32(0x91b7 + pulseKey * 313 + Math.round(doseG * 10))
  return Array.from({ length: count }, (_, index) => {
    const lane = index - (count - 1) / 2
    const start = new THREE.Vector3(
      3.15 + random() * 1.05,
      1.05 + lane * 0.045 + (random() - 0.5) * 0.42,
      (random() - 0.5) * 1.45,
    )
    const end = new THREE.Vector3(
      2.57,
      (random() - 0.5) * 0.18,
      (random() - 0.5) * 0.14,
    )
    return {
      start,
      control: new THREE.Vector3(
        2.92 + random() * 0.28,
        (start.y + end.y) * 0.52 + 0.38,
        (start.z + end.z) * 0.5,
      ),
      end,
      delay: count <= 1 ? 0 : (index / (count - 1)) * 0.42,
    }
  })
}

function quadraticPoint(path: BeadPath, progress: number, target: THREE.Vector3) {
  const inverse = 1 - progress
  target.set(
    inverse * inverse * path.start.x +
      2 * inverse * progress * path.control.x +
      progress * progress * path.end.x,
    inverse * inverse * path.start.y +
      2 * inverse * progress * path.control.y +
      progress * progress * path.end.y,
    inverse * inverse * path.start.z +
      2 * inverse * progress * path.control.z +
      progress * progress * path.end.z,
  )
}

type DoseContentsProps = CreatineSceneProps & {
  feedbackHalo: React.RefObject<THREE.Mesh | null>
}

function DoseContents({
  currentSaturationPercent,
  previewSaturationPercent,
  baselinePercent,
  pulseKey,
  pulseDoseG,
  reducedMotion,
  feedbackHalo,
}: DoseContentsProps) {
  const sites = useMemo(createSites, [])
  const instanceColorBuffers = useMemo(() => ({
    solid: new Float32Array(SITE_COUNT * 3).fill(1),
    outline: new Float32Array(SITE_COUNT * 3).fill(1),
    glow: new Float32Array(SITE_COUNT * 3).fill(1),
    previewRing: new Float32Array(SITE_COUNT * 3).fill(1),
    wire: new Float32Array(SITE_COUNT * 3).fill(1),
  }), [])
  const solid = useRef<THREE.InstancedMesh>(null)
  const outline = useRef<THREE.InstancedMesh>(null)
  const glow = useRef<THREE.InstancedMesh>(null)
  const previewRing = useRef<THREE.InstancedMesh>(null)
  const wire = useRef<THREE.InstancedMesh>(null)
  const beads = useRef<THREE.InstancedMesh>(null)
  const entryGlow = useRef<THREE.Mesh>(null)
  const perfusionRings = useRef<Array<THREE.Mesh | null>>([])
  const animation = useRef<PulseAnimation | null>(null)
  const lastPulseKey = useRef(pulseKey)
  const previousCurrentCount = useRef(
    Math.max(countForPercent(baselinePercent), countForPercent(currentSaturationPercent)),
  )
  const instanceColorMaterialsReady = useRef(false)
  const { invalidate, size } = useThree()
  const siteCoreScale = size.width <= 680
    ? THREE.MathUtils.clamp(0.043 * (390 / Math.max(size.width, 1)), 0.033, 0.052)
    : 0.0325
  const baselineCoreScale = siteCoreScale
  const settledCoreScale = siteCoreScale * 1.28
  const previewCoreScale = siteCoreScale * 1.44

  useLayoutEffect(() => {
    if (!beads.current) return
    beads.current.count = 0
    beads.current.instanceMatrix.needsUpdate = true
  }, [])

  const syncSites = useCallback(() => {
    if (
      !solid.current ||
      !outline.current ||
      !glow.current ||
      !previewRing.current ||
      !wire.current
    ) return

    const baselineCount = countForPercent(baselinePercent)
    const currentCount = Math.max(
      baselineCount,
      countForPercent(currentSaturationPercent),
    )
    const previewCount = Math.max(
      currentCount,
      countForPercent(previewSaturationPercent),
    )

    for (let index = 0; index < SITE_COUNT; index += 1) {
      let solidScale = 0
      let outlineScale = 0
      let glowScale = 0
      let previewRingScale = 0
      let wireScale = 0
      let solidColor = COLORS.settled
      let outlineMultiplier = 1.18
      let glowMultiplier = 1.55

      if (index < baselineCount) {
        solidScale = baselineCoreScale
        solidColor = COLORS.baseline
      } else if (index < currentCount) {
        solidScale = settledCoreScale
        solidColor = COLORS.settled
        outlineMultiplier = 1.24
        glowMultiplier = 1.9
      } else if (index < previewCount) {
        solidScale = previewCoreScale
        solidColor = COLORS.preview
        outlineMultiplier = 1.26
        glowMultiplier = 2.05
        previewRingScale = solidScale * 1.72
      } else {
        wireScale = siteCoreScale * 0.82
      }

      if (solidScale > 0) {
        outlineScale = solidScale * outlineMultiplier
        glowScale = solidScale * glowMultiplier
      }

      writeInstance(solid.current, index, sites[index], solidScale, solidColor)
      writeInstance(outline.current, index, sites[index], outlineScale, COLORS.outline)
      writeInstance(glow.current, index, sites[index], glowScale, solidColor)
      writeInstance(
        previewRing.current,
        index,
        sites[index],
        previewRingScale,
        COLORS.preview,
      )
      writeInstance(wire.current, index, sites[index], wireScale, COLORS.empty)
    }

    solid.current.instanceMatrix.needsUpdate = true
    outline.current.instanceMatrix.needsUpdate = true
    glow.current.instanceMatrix.needsUpdate = true
    previewRing.current.instanceMatrix.needsUpdate = true
    wire.current.instanceMatrix.needsUpdate = true
    if (solid.current.instanceColor) solid.current.instanceColor.needsUpdate = true
    if (outline.current.instanceColor) outline.current.instanceColor.needsUpdate = true
    if (glow.current.instanceColor) glow.current.instanceColor.needsUpdate = true
    if (previewRing.current.instanceColor) previewRing.current.instanceColor.needsUpdate = true
    if (wire.current.instanceColor) wire.current.instanceColor.needsUpdate = true

    if (!instanceColorMaterialsReady.current) {
      ;[
        solid.current,
        outline.current,
        glow.current,
        previewRing.current,
        wire.current,
      ].forEach((mesh) => {
        const material = mesh.material as THREE.Material
        material.needsUpdate = true
      })
      instanceColorMaterialsReady.current = true
    }
    invalidate()
  }, [
    baselinePercent,
    currentSaturationPercent,
    baselineCoreScale,
    invalidate,
    previewSaturationPercent,
    previewCoreScale,
    settledCoreScale,
    siteCoreScale,
    sites,
  ])

  useLayoutEffect(() => {
    syncSites()
  }, [syncSites])

  useLayoutEffect(() => {
    const keyChanged = lastPulseKey.current !== pulseKey
    lastPulseKey.current = pulseKey
    const nextCurrentCount = Math.max(
      countForPercent(baselinePercent),
      countForPercent(currentSaturationPercent),
    )
    const activationStart = Math.min(previousCurrentCount.current, nextCurrentCount)
    previousCurrentCount.current = nextCurrentCount

    const clearFeedback = () => {
      animation.current = null
      if (beads.current) {
        beads.current.count = 0
        beads.current.instanceMatrix.needsUpdate = true
      }
      if (entryGlow.current) {
        ;(entryGlow.current.material as THREE.MeshBasicMaterial).opacity = 0
        entryGlow.current.visible = false
      }
      perfusionRings.current.forEach((ring) => {
        if (!ring) return
        ;(ring.material as THREE.MeshBasicMaterial).opacity = 0
        ring.visible = false
      })
      if (feedbackHalo.current) {
        ;(feedbackHalo.current.material as THREE.MeshBasicMaterial).opacity = 0
        feedbackHalo.current.visible = false
      }
      syncSites()
    }

    if (reducedMotion) {
      clearFeedback()
      invalidate()
      return
    }

    if (!keyChanged) {
      if (animation.current) clearFeedback()
      return
    }

    if (!Number.isFinite(pulseDoseG) || pulseDoseG <= 0) {
      clearFeedback()
      invalidate()
      return
    }

    clearFeedback()
    animation.current = {
      startedAt: performance.now(),
      paths: makeBeadPaths(pulseKey, pulseDoseG),
      activatedSiteStart: activationStart,
      activatedSiteEnd: nextCurrentCount,
    }
    if (entryGlow.current) entryGlow.current.visible = true
    perfusionRings.current.forEach((ring) => {
      if (ring) ring.visible = true
    })
    if (feedbackHalo.current) feedbackHalo.current.visible = true
    invalidate()
  }, [
    baselinePercent,
    currentSaturationPercent,
    feedbackHalo,
    invalidate,
    pulseDoseG,
    pulseKey,
    reducedMotion,
    syncSites,
  ])

  useFrame(() => {
    const active = animation.current
    if (!active) return

    const elapsed = performance.now() - active.startedAt
    const beadProgress = THREE.MathUtils.clamp(elapsed / 1050, 0, 1)
    const waveProgress = THREE.MathUtils.clamp((elapsed - 540) / 920, 0, 1)

    if (beads.current) {
      const visible = elapsed < 1120
      beads.current.count = visible ? active.paths.length : 0

      if (visible) {
        const matrix = new THREE.Matrix4()
        const point = new THREE.Vector3()
        const scale = new THREE.Vector3().setScalar(0.068)
        const quaternion = new THREE.Quaternion()

        active.paths.forEach((path, index) => {
          const delayed = THREE.MathUtils.clamp(
            (beadProgress - path.delay) / Math.max(0.001, 1 - path.delay),
            0,
            1,
          )
          const eased = 1 - (1 - delayed) ** 3
          quadraticPoint(path, eased, point)
          matrix.compose(point, quaternion, scale)
          beads.current!.setMatrixAt(index, matrix)
        })
      }
      beads.current.instanceMatrix.needsUpdate = true
    }

    if (entryGlow.current) {
      const material = entryGlow.current.material as THREE.MeshBasicMaterial
      const pulse = elapsed < 1180 ? Math.sin(beadProgress * Math.PI) : 0
      entryGlow.current.scale.setScalar(0.72 + pulse * 0.72)
      material.opacity = pulse * 0.44
    }

    perfusionRings.current.forEach((ring, index) => {
      if (!ring) return
      const local = THREE.MathUtils.clamp(
        waveProgress * 1.34 - index * 0.14,
        0,
        1,
      )
      ring.position.x = 2.34 - local * 4.68
      const waveScale = 0.78 + Math.sin(local * Math.PI) * 0.32
      ring.scale.set(waveScale * 0.92, waveScale * 1.08, waveScale)
      ;(ring.material as THREE.MeshBasicMaterial).opacity =
        Math.sin(local * Math.PI) * 0.52
    })

    if (feedbackHalo.current) {
      const material = feedbackHalo.current.material as THREE.MeshBasicMaterial
      const pulse = Math.sin(waveProgress * Math.PI)
      feedbackHalo.current.scale.setScalar(1 + pulse * 0.055)
      material.opacity = pulse * 0.24
    }

    if (
      solid.current &&
      outline.current &&
      glow.current &&
      active.activatedSiteEnd > active.activatedSiteStart
    ) {
      const activationProgress = THREE.MathUtils.clamp((elapsed - 670) / 560, 0, 1)
      const easedActivation = 1 - (1 - activationProgress) ** 3
      const bloom = Math.sin(activationProgress * Math.PI)
      const coreScale = settledCoreScale * (0.28 + easedActivation * 0.72 + bloom * 0.36)

      for (
        let index = active.activatedSiteStart;
        index < active.activatedSiteEnd;
        index += 1
      ) {
        writeInstance(solid.current, index, sites[index], coreScale, COLORS.settled)
        writeInstance(
          outline.current,
          index,
          sites[index],
          coreScale * 1.24,
          COLORS.outline,
        )
        writeInstance(
          glow.current,
          index,
          sites[index],
          settledCoreScale * (1.82 + bloom * 1.2),
          COLORS.settled,
        )
      }
      solid.current.instanceMatrix.needsUpdate = true
      outline.current.instanceMatrix.needsUpdate = true
      glow.current.instanceMatrix.needsUpdate = true
    }

    if (elapsed >= 1650) {
      animation.current = null
      syncSites()
      if (beads.current) {
        beads.current.count = 0
        beads.current.instanceMatrix.needsUpdate = true
      }
      if (entryGlow.current) {
        ;(entryGlow.current.material as THREE.MeshBasicMaterial).opacity = 0
        entryGlow.current.visible = false
      }
      perfusionRings.current.forEach((ring) => {
        if (!ring) return
        ;(ring.material as THREE.MeshBasicMaterial).opacity = 0
        ring.visible = false
      })
      if (feedbackHalo.current) {
        ;(feedbackHalo.current.material as THREE.MeshBasicMaterial).opacity = 0
        feedbackHalo.current.visible = false
      }
    }
  })

  return (
    <>
      <instancedMesh
        ref={glow}
        args={[undefined, undefined, SITE_COUNT]}
        frustumCulled={false}
        renderOrder={7}
      >
        <instancedBufferAttribute attach="instanceColor" args={[instanceColorBuffers.glow, 3]} />
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial
          transparent
          opacity={0.15}
          depthTest={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={outline}
        args={[undefined, undefined, SITE_COUNT]}
        frustumCulled={false}
        renderOrder={8}
      >
        <instancedBufferAttribute attach="instanceColor" args={[instanceColorBuffers.outline, 3]} />
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial
          transparent
          opacity={0.78}
          depthTest
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={wire}
        args={[undefined, undefined, SITE_COUNT]}
        frustumCulled={false}
        renderOrder={9}
      >
        <instancedBufferAttribute attach="instanceColor" args={[instanceColorBuffers.wire, 3]} />
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial
          wireframe
          transparent
          opacity={0.72}
          depthTest
          depthWrite
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={previewRing}
        args={[undefined, undefined, SITE_COUNT]}
        frustumCulled={false}
        renderOrder={10}
      >
        <instancedBufferAttribute
          attach="instanceColor"
          args={[instanceColorBuffers.previewRing, 3]}
        />
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial
          wireframe
          transparent
          opacity={0.92}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={solid}
        args={[undefined, undefined, SITE_COUNT]}
        frustumCulled={false}
        renderOrder={11}
      >
        <instancedBufferAttribute attach="instanceColor" args={[instanceColorBuffers.solid, 3]} />
        <sphereGeometry args={[1, 12, 12]} />
        <meshBasicMaterial
          transparent
          opacity={1}
          depthTest
          depthWrite
          toneMapped={false}
        />
      </instancedMesh>

      <instancedMesh
        ref={beads}
        args={[undefined, undefined, MAX_INTAKE_BEADS]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial color="#ffd166" toneMapped={false} />
      </instancedMesh>
      <mesh ref={entryGlow} position={[2.57, 0, 0]} visible={false}>
        <sphereGeometry args={[0.22, 16, 16]} />
        <meshBasicMaterial
          color="#ffd166"
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      {Array.from({ length: 4 }, (_, index) => (
        <mesh
          key={index}
          ref={(node) => { perfusionRings.current[index] = node }}
          rotation={[0, Math.PI / 2, 0]}
          visible={false}
        >
          <torusGeometry args={[0.76, 0.025, 8, 48]} />
          <meshBasicMaterial
            color="#ff9b68"
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      ))}
    </>
  )
}

function ResponsiveCamera() {
  const { camera, invalidate, size } = useThree()

  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || size.height <= 0) return
    const verticalFov = THREE.MathUtils.degToRad(camera.fov)
    const aspect = size.width / size.height
    const desiredWidth = size.width <= 430 ? 6.25 : 6.05
    const fitDistance =
      desiredWidth / (2 * Math.tan(verticalFov / 2) * Math.max(aspect, 0.1))
    camera.position.set(0, 0.08, Math.max(6.8, fitDistance))
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, invalidate, size.height, size.width])

  return null
}

function Specimen(props: CreatineSceneProps) {
  const group = useRef<THREE.Group>(null)
  const shell = useRef<THREE.Mesh>(null)
  const interactionOutline = useRef<THREE.Mesh>(null)
  const feedbackHalo = useRef<THREE.Mesh>(null)
  const targetRotation = useRef(new THREE.Euler(0.08, -0.16, -0.08))
  const interaction = useRef({
    hovered: false,
    dragging: false,
    pointerId: -1,
    captureTarget: null as PointerCaptureTarget | null,
    lastX: 0,
    lastY: 0,
  })
  const muscleFibers = useMemo(createMuscleFibers, [])
  const sheathGeometry = useMemo(createCutawaySheathGeometry, [])
  const rimGeometry = useMemo(createCutRimsGeometry, [])
  const { events, gl, invalidate, size } = useThree()

  useEffect(
    () => () => {
      sheathGeometry.dispose()
      rimGeometry.dispose()
    },
    [rimGeometry, sheathGeometry],
  )

  const setCursor = useCallback((cursor: 'auto' | 'grab' | 'grabbing') => {
    gl.domElement.style.cursor = cursor
  }, [gl])

  const finishDrag = useCallback((pointerId?: number, refreshHover = false) => {
    if (pointerId !== undefined && interaction.current.pointerId !== pointerId) return
    const activePointerId = interaction.current.pointerId
    const captureTarget = interaction.current.captureTarget
    interaction.current.dragging = false
    interaction.current.pointerId = -1
    interaction.current.captureTarget = null
    setCursor(interaction.current.hovered ? 'grab' : 'auto')
    if (activePointerId >= 0) {
      try {
        if (captureTarget?.hasPointerCapture(activePointerId)) {
          captureTarget.releasePointerCapture(activePointerId)
        } else if (gl.domElement.hasPointerCapture(activePointerId)) {
          gl.domElement.releasePointerCapture(activePointerId)
        }
      } catch {
        // Pointer capture can already be gone after a browser-level cancel.
      }
    }
    if (refreshHover) events.update?.()
    invalidate()
  }, [events, gl, invalidate, setCursor])

  useEffect(() => {
    const handlePointerEnd = (event: PointerEvent) => {
      if (interaction.current.pointerId !== event.pointerId) return
      interaction.current.hovered = false
      finishDrag(event.pointerId)
    }
    const handleWindowBlur = () => {
      interaction.current.hovered = false
      finishDrag()
    }
    window.addEventListener('pointerup', handlePointerEnd)
    window.addEventListener('pointercancel', handlePointerEnd)
    window.addEventListener('blur', handleWindowBlur)
    gl.domElement.addEventListener('lostpointercapture', handlePointerEnd)
    return () => {
      window.removeEventListener('pointerup', handlePointerEnd)
      window.removeEventListener('pointercancel', handlePointerEnd)
      window.removeEventListener('blur', handleWindowBlur)
      gl.domElement.removeEventListener('lostpointercapture', handlePointerEnd)
      gl.domElement.style.cursor = ''
    }
  }, [finishDrag, gl])

  function handlePointerOver(event: ThreeEvent<PointerEvent>) {
    event.stopPropagation()
    interaction.current.hovered = true
    setCursor(interaction.current.dragging ? 'grabbing' : 'grab')
    invalidate()
  }

  function handlePointerOut(event: ThreeEvent<PointerEvent>) {
    event.stopPropagation()
    interaction.current.hovered = false
    if (interaction.current.dragging) return
    setCursor('auto')
    invalidate()
  }

  function handlePointerDown(event: ThreeEvent<PointerEvent>) {
    event.stopPropagation()
    const nativeEvent = event.nativeEvent
    if (
      !nativeEvent.isPrimary ||
      nativeEvent.button !== 0 ||
      (interaction.current.dragging &&
        interaction.current.pointerId !== nativeEvent.pointerId)
    ) {
      return
    }
    const captureTarget = event.target as unknown as PointerCaptureTarget
    interaction.current.dragging = true
    interaction.current.hovered = true
    interaction.current.pointerId = nativeEvent.pointerId
    interaction.current.captureTarget = captureTarget
    interaction.current.lastX = nativeEvent.clientX
    interaction.current.lastY = nativeEvent.clientY
    setCursor('grabbing')
    try {
      // R3F tracks captured 3D targets separately from the browser canvas.
      // Using its event target keeps move events flowing after the ray leaves
      // the specimen's invisible hit box.
      captureTarget.setPointerCapture(nativeEvent.pointerId)
    } catch {
      try {
        gl.domElement.setPointerCapture(nativeEvent.pointerId)
      } catch {
        // Window-level pointer handlers still terminate dragging in embedded browsers.
      }
    }
    invalidate()
  }

  function handlePointerMove(event: ThreeEvent<PointerEvent>) {
    if (!interaction.current.dragging) return
    const nativeEvent = event.nativeEvent
    if (nativeEvent.pointerId !== interaction.current.pointerId) return
    event.stopPropagation()
    const deltaX = nativeEvent.clientX - interaction.current.lastX
    const deltaY = nativeEvent.clientY - interaction.current.lastY
    interaction.current.lastX = nativeEvent.clientX
    interaction.current.lastY = nativeEvent.clientY
    targetRotation.current.y += deltaX * 0.008
    targetRotation.current.x = THREE.MathUtils.clamp(
      targetRotation.current.x + deltaY * 0.006,
      -0.78,
      0.78,
    )
    invalidate()
  }

  useFrame((state, delta) => {
    if (!group.current) return
    const { dragging, hovered } = interaction.current
    const idleX = !dragging && !props.reducedMotion
      ? Math.cos(state.clock.elapsedTime * 0.35) * 0.018
      : 0
    const idleY = !dragging && !props.reducedMotion
      ? Math.sin(state.clock.elapsedTime * 0.28) * 0.045
      : 0
    const targetScale = dragging ? 1.045 : hovered ? 1.02 : 1
    const shellMaterial = shell.current?.material as THREE.MeshStandardMaterial | undefined
    const outlineMaterial = interactionOutline.current?.material as THREE.MeshBasicMaterial | undefined
    const targetShellOpacity = dragging ? 0.18 : hovered ? 0.14 : 0.1
    const targetOutlineOpacity = dragging ? 0.42 : hovered ? 0.18 : 0

    if (props.reducedMotion) {
      group.current.rotation.copy(targetRotation.current)
      group.current.scale.setScalar(targetScale)
      if (shellMaterial) shellMaterial.opacity = targetShellOpacity
      if (outlineMaterial) outlineMaterial.opacity = targetOutlineOpacity
      return
    }

    const damping = dragging ? 19 : 7
    group.current.rotation.x = THREE.MathUtils.damp(
      group.current.rotation.x,
      targetRotation.current.x + idleX,
      damping,
      delta,
    )
    group.current.rotation.y = THREE.MathUtils.damp(
      group.current.rotation.y,
      targetRotation.current.y + idleY,
      damping,
      delta,
    )
    group.current.rotation.z = THREE.MathUtils.damp(
      group.current.rotation.z,
      targetRotation.current.z,
      damping,
      delta,
    )
    const scale = THREE.MathUtils.damp(group.current.scale.x, targetScale, 12, delta)
    group.current.scale.setScalar(scale)
    if (shellMaterial) {
      shellMaterial.opacity = THREE.MathUtils.damp(
        shellMaterial.opacity,
        targetShellOpacity,
        12,
        delta,
      )
    }
    if (outlineMaterial) {
      outlineMaterial.opacity = THREE.MathUtils.damp(
        outlineMaterial.opacity,
        targetOutlineOpacity,
        15,
        delta,
      )
    }
  })

  return (
    <group
      ref={group}
      position={[0, size.width <= 680 ? -0.48 : -0.12, 0]}
      rotation={[0.08, -0.16, -0.08]}
    >
      <MuscleFiberBundle
        fibers={muscleFibers}
        opacity={size.width <= 680 ? 0.5 : 0.58}
      />
      <FiberStriations fibers={muscleFibers} />
      <EndomysiumDetail fibers={muscleFibers} />
      <CapillaryPaths fibers={muscleFibers} />
      <DoseContents {...props} feedbackHalo={feedbackHalo} />

      <mesh ref={shell} geometry={sheathGeometry}>
        <meshStandardMaterial
          color="#ce827b"
          roughness={0.82}
          transparent
          opacity={0.12}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <PerimysiumDetail />
      <mesh geometry={rimGeometry}>
        <meshStandardMaterial
          color="#e9a092"
          roughness={0.78}
          transparent
          opacity={0.65}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh
        ref={feedbackHalo}
        geometry={sheathGeometry}
        scale={1.01}
        visible={false}
      >
        <meshBasicMaterial
          color="#ffb35b"
          wireframe
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={interactionOutline} geometry={sheathGeometry} scale={1.035}>
        <meshBasicMaterial
          color="#ffd166"
          wireframe
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>

      <mesh
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => {
          event.stopPropagation()
          finishDrag(event.nativeEvent.pointerId, true)
        }}
      >
        <boxGeometry args={[5.65, 2.15, 1.9]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  )
}

function SceneFallback({
  currentSaturationPercent,
  previewSaturationPercent,
  baselinePercent,
  pulseKey,
  reducedMotion,
}: CreatineSceneProps) {
  const baseline = clampPercent(baselinePercent)
  const current = Math.max(baseline, clampPercent(currentSaturationPercent))
  const preview = Math.max(current, clampPercent(previewSaturationPercent))
  const baselineCount = countForPercent(baseline)
  const currentCount = countForPercent(current)
  const previewCount = countForPercent(preview)
  const sites = useMemo(createSites, [])
  const fascicle = useRef<HTMLDivElement>(null)
  const lastPulseKey = useRef(pulseKey)
  const activeAnimation = useRef<Animation | null>(null)

  useEffect(() => {
    const keyChanged = lastPulseKey.current !== pulseKey
    lastPulseKey.current = pulseKey
    activeAnimation.current?.cancel()
    activeAnimation.current = null
    if (!keyChanged || reducedMotion || !fascicle.current) return

    const animation = fascicle.current.animate(
      [
        { filter: 'brightness(1)', transform: 'scale(1)' },
        { filter: 'brightness(1.2)', transform: 'scale(1.018)' },
        { filter: 'brightness(1)', transform: 'scale(1)' },
      ],
      { duration: 720, easing: 'ease-out' },
    )
    activeAnimation.current = animation
    animation.onfinish = () => {
      if (activeAnimation.current === animation) activeAnimation.current = null
    }

    return () => {
      animation.cancel()
      if (activeAnimation.current === animation) activeAnimation.current = null
    }
  }, [pulseKey, reducedMotion])

  return (
    <div className="scene-fallback" aria-hidden="true">
      <div ref={fascicle} className="fallback-fascicle">
        <div className="fallback-striations" />
        <div className="fallback-sites">
          {sites.map((site, index) => {
            const state = index < baselineCount
              ? 'baseline'
              : index < currentCount
                ? 'logged'
                : index < previewCount
                  ? 'preview'
                  : 'empty'
            const [x, y] = site.position
            return (
              <i
                className={`fallback-site is-${state}`}
                key={index}
                style={{
                  left: `${THREE.MathUtils.clamp(((x + 2.65) / 5.3) * 100, 2, 98)}%`,
                  top: `${THREE.MathUtils.clamp(50 - (y / 1.42) * 100, 6, 94)}%`,
                }}
              />
            )
          })}
        </div>
        <div className="fallback-cutaway" />
      </div>
    </div>
  )
}

function canUseWebGL() {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

class SceneErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function CreatineScene(props: CreatineSceneProps) {
  const [webglAvailable] = useState(canUseWebGL)
  const fallback = <SceneFallback {...props} />

  if (!webglAvailable) return fallback

  return (
    <SceneErrorBoundary fallback={fallback}>
      <Canvas
        aria-hidden="true"
        dpr={[1, 1.5]}
        frameloop={props.reducedMotion ? 'demand' : 'always'}
        camera={{ position: [0, 0.08, 6.8], fov: 34, near: 0.1, far: 30 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        style={{ touchAction: 'pan-y' }}
      >
        <ambientLight intensity={1.25} color="#f5ddd6" />
        <directionalLight position={[-4, 4, 6]} intensity={3.1} color="#fff1dd" />
        <pointLight position={[3, -1, 3]} intensity={3.2} color="#ff7957" />
        <pointLight position={[-3, 1.5, 2]} intensity={1.6} color="#8ee5c8" />
        <ResponsiveCamera />
        <Specimen {...props} />
      </Canvas>
    </SceneErrorBoundary>
  )
}
