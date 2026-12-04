import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import type { CampusFloorDto, CampusRouteResultDto, LiveUserPosition } from '../../types/campus-map.types'

interface NavigationPathProps {
  route: CampusRouteResultDto | null
  explodedView: boolean
  selectedBuildingId: string | null
  selectedFloorId: string | null
  selectedRoomId: string | null
  floorsByBuilding: Record<string, CampusFloorDto[]>
  liveUserPosition: LiveUserPosition | null
  reducedMotion: boolean
}

interface HorizontalSegment {
  id: string
  floorId: string | null
  buildingId: string | null
  isSkybridge: boolean
  points: THREE.Vector3[]
}

interface VerticalSegment {
  id: string
  mode: 'ELEVATOR' | 'STAIRS'
  from: THREE.Vector3
  to: THREE.Vector3
}

function createChevronRibbonTexture(): THREE.CanvasTexture {
  const w = 256
  const h = 64
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, w, h)

    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0.0, 'rgba(56, 189, 248, 0.0)')
    grad.addColorStop(0.14, 'rgba(56, 189, 248, 0.45)')
    grad.addColorStop(0.24, '#0284c7')
    grad.addColorStop(0.5, '#0ea5e9')
    grad.addColorStop(0.76, '#0284c7')
    grad.addColorStop(0.86, 'rgba(56, 189, 248, 0.45)')
    grad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    ctx.fillStyle = 'rgba(224, 242, 254, 0.85)'
    ctx.fillRect(0, 12, w, 2)
    ctx.fillRect(0, h - 14, w, 2)

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (const cx of [52, 180]) {
      ctx.beginPath()
      ctx.moveTo(cx - 14, 19)
      ctx.lineTo(cx + 8, h / 2)
      ctx.lineTo(cx - 14, h - 19)
      ctx.stroke()
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.anisotropy = 8
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function filletPolyline(rawPoints: THREE.Vector3[], filletRadius = 0.45): THREE.Vector3[] {
  if (rawPoints.length <= 2) return rawPoints

  const pts: THREE.Vector3[] = [rawPoints[0].clone()]
  for (let i = 1; i < rawPoints.length; i++) {
    if (rawPoints[i].distanceTo(pts[pts.length - 1]) > 0.08) {
      pts.push(rawPoints[i].clone())
    }
  }
  if (pts.length <= 2) return pts

  const out: THREE.Vector3[] = [pts[0].clone()]
  const arcSteps = 4

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1]
    const curr = pts[i]
    const next = pts[i + 1]

    const vIn = curr.clone().sub(prev)
    const vOut = next.clone().sub(curr)
    const lenIn = vIn.length()
    const lenOut = vOut.length()
    if (lenIn < 0.1 || lenOut < 0.1) continue

    const dirIn = vIn.clone().divideScalar(lenIn)
    const dirOut = vOut.clone().divideScalar(lenOut)
    const dot = THREE.MathUtils.clamp(dirIn.dot(dirOut), -1, 1)

    if (dot > 0.985) {
      out.push(curr.clone())
      continue
    }

    const r = Math.min(filletRadius, lenIn * 0.42, lenOut * 0.42)
    const pStart = curr.clone().addScaledVector(dirIn, -r)
    const pEnd = curr.clone().addScaledVector(dirOut, r)

    for (let s = 0; s <= arcSteps; s++) {
      const t = s / arcSteps
      const omt = 1 - t
      const p = new THREE.Vector3(
        omt * omt * pStart.x + 2 * omt * t * curr.x + t * t * pEnd.x,
        omt * omt * pStart.y + 2 * omt * t * curr.y + t * t * pEnd.y,
        omt * omt * pStart.z + 2 * omt * t * curr.z + t * t * pEnd.z,
      )
      out.push(p)
    }
  }

  out.push(pts[pts.length - 1].clone())
  return out
}

function buildFlatRibbonGeometry(points: THREE.Vector3[], width: number): THREE.BufferGeometry | null {
  const smooth = filletPolyline(points, 0.45)
  if (smooth.length < 2) return null

  const halfW = width / 2
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  let distSoFar = 0
  const up = new THREE.Vector3(0, 1, 0)

  for (let i = 0; i < smooth.length; i++) {
    const curr = smooth[i]
    if (i > 0) {
      distSoFar += curr.distanceTo(smooth[i - 1])
    }

    const prev = i > 0 ? smooth[i - 1] : curr
    const next = i < smooth.length - 1 ? smooth[i + 1] : curr
    const tangent = next.clone().sub(prev)
    tangent.y = 0
    if (tangent.lengthSq() < 1e-6) {
      tangent.set(1, 0, 0)
    } else {
      tangent.normalize()
    }

    const side = new THREE.Vector3().crossVectors(up, tangent).normalize()
    const left = curr.clone().addScaledVector(side, halfW)
    const right = curr.clone().addScaledVector(side, -halfW)

    positions.push(left.x, left.y, left.z, right.x, right.y, right.z)
    const u = distSoFar / 1.45
    uvs.push(u, 0, u, 1)

    if (i > 0) {
      const base = (i - 1) * 2
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

const VerticalShaftBeam: React.FC<{ seg: VerticalSegment; dimmed: boolean; reducedMotion: boolean }> = ({
  seg,
  dimmed,
  reducedMotion,
}) => {
  const ringRef = useRef<THREE.Mesh>(null)
  const height = Math.max(0.5, Math.abs(seg.to.y - seg.from.y))
  const midY = (seg.from.y + seg.to.y) / 2
  const goingUp = seg.to.y >= seg.from.y
  const color = seg.mode === 'ELEVATOR' ? '#0ea5e9' : '#10b981'

  useFrame(({ clock }) => {
    if (!ringRef.current || reducedMotion) return
    const phase = (clock.getElapsedTime() * 0.65) % 1
    const t = goingUp ? phase : 1 - phase
    ringRef.current.position.y = THREE.MathUtils.lerp(seg.from.y, seg.to.y, t)
  })

  return (
    <group>
      <mesh position={[seg.from.x, midY, seg.from.z]}>
        <cylinderGeometry args={[0.11, 0.11, height, 12]} />
        <meshBasicMaterial color={color} transparent opacity={dimmed ? 0.16 : 0.45} depthWrite={false} />
      </mesh>
      <mesh ref={ringRef} position={[seg.from.x, midY, seg.from.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.22, 0.36, 20]} />
        <meshBasicMaterial
          color={color}
          side={THREE.DoubleSide}
          transparent
          opacity={dimmed ? 0.2 : 0.9}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

export const NavigationPath: React.FC<NavigationPathProps> = ({
  route,
  explodedView,
  selectedBuildingId,
  selectedFloorId,
  selectedRoomId,
  floorsByBuilding,
  liveUserPosition,
  reducedMotion,
}) => {
  const pulseHaloRef = useRef<THREE.Mesh>(null)

  const floorNumLookup = useMemo(() => {
    const map = new Map<string, number>()
    Object.values(floorsByBuilding).forEach((list) => {
      list.forEach((f) => map.set(f.id, f.floorNumber))
    })
    return map
  }, [floorsByBuilding])

  const chevronTex = useMemo(() => createChevronRibbonTexture(), [])
  useEffect(() => {
    return () => {
      chevronTex.dispose()
    }
  }, [chevronTex])

  const { horizontalSegments, verticalSegments, startPt, endPt } = useMemo(() => {
    const rawList = route?.found
      ? route.pathPoints && route.pathPoints.length >= 2
        ? route.pathPoints
        : route.steps
      : []

    if (rawList.length < 2) {
      return {
        horizontalSegments: [] as HorizontalSegment[],
        verticalSegments: [] as VerticalSegment[],
        startPt: null as THREE.Vector3 | null,
        endPt: null as THREE.Vector3 | null,
      }
    }

    const resolvePt = (s: (typeof rawList)[number]): THREE.Vector3 => {
      let y = s.position[1]
      if (explodedView && s.buildingId && s.buildingId === selectedBuildingId && s.floorId) {
        const fNum = floorNumLookup.get(s.floorId) ?? 1
        y += (fNum - 1) * 3.8
      }
      return new THREE.Vector3(s.position[0], y + 0.18, s.position[2])
    }

    const hSegs: HorizontalSegment[] = []
    const vSegs: VerticalSegment[] = []

    let curH: HorizontalSegment | null = null
    let activeVert: VerticalSegment | null = null

    for (let i = 0; i < rawList.length; i++) {
      const node = rawList[i]
      const pt = resolvePt(node)

      if (i === 0) {
        curH = {
          id: 'h-0',
          floorId: node.floorId,
          buildingId: node.buildingId,
          isSkybridge: node.nodeType === 'SKYBRIDGE',
          points: [pt],
        }
        continue
      }

      const prevNode = rawList[i - 1]
      const prevPt = resolvePt(prevNode)
      const edgeType = node.edgeTypeFromPrev

      if (edgeType === 'ELEVATOR' || edgeType === 'STAIRS') {
        if (curH && curH.points.length >= 2) {
          hSegs.push(curH)
        }
        curH = null

        if (activeVert && activeVert.mode === edgeType) {
          activeVert.to = pt
        } else {
          if (activeVert) vSegs.push(activeVert)
          activeVert = {
            id: `v-${i}`,
            mode: edgeType,
            from: prevPt,
            to: pt,
          }
        }
      } else {
        if (activeVert) {
          vSegs.push(activeVert)
          activeVert = null
        }

        const isSky = edgeType === 'SKYBRIDGE'
        if (!curH || curH.floorId !== node.floorId || curH.isSkybridge !== isSky) {
          if (curH && curH.points.length >= 2) {
            hSegs.push(curH)
          }
          curH = {
            id: `h-${i}`,
            floorId: node.floorId,
            buildingId: node.buildingId,
            isSkybridge: isSky,
            points: [prevPt, pt],
          }
        } else {
          curH.points.push(pt)
        }
      }
    }

    if (curH && curH.points.length >= 2) hSegs.push(curH)
    if (activeVert) vSegs.push(activeVert)

    return {
      horizontalSegments: hSegs,
      verticalSegments: vSegs,
      startPt: resolvePt(rawList[0]),
      endPt: resolvePt(rawList[rawList.length - 1]),
    }
  }, [route, explodedView, selectedBuildingId, floorNumLookup])

  const builtRibbons = useMemo(() => {
    return horizontalSegments
      .map((seg) => {
        const coreGeom = buildFlatRibbonGeometry(seg.points, 0.44)
        const glowGeom = buildFlatRibbonGeometry(seg.points, 0.78)
        if (!coreGeom || !glowGeom) return null
        return { seg, coreGeom, glowGeom }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
  }, [horizontalSegments])

  useEffect(() => {
    return () => {
      builtRibbons.forEach((b) => {
        b.coreGeom.dispose()
        b.glowGeom.dispose()
      })
    }
  }, [builtRibbons])

  useFrame(({ clock }, delta) => {
    if (!reducedMotion) {
      chevronTex.offset.x -= delta * 1.45
      if (pulseHaloRef.current) {
        const pulse = 1 + Math.sin(clock.getElapsedTime() * 3.0) * 0.22
        pulseHaloRef.current.scale.set(pulse, pulse, 1)
      }
    }
  })

  const liveDotPos = useMemo(() => {
    if (!liveUserPosition) return null
    let y = liveUserPosition.y
    if (
      explodedView &&
      liveUserPosition.buildingId &&
      liveUserPosition.buildingId === selectedBuildingId &&
      liveUserPosition.floorId
    ) {
      const fNum = floorNumLookup.get(liveUserPosition.floorId) ?? 1
      y += (fNum - 1) * 3.8
    }
    return new THREE.Vector3(liveUserPosition.x, y + 0.18, liveUserPosition.z)
  }, [liveUserPosition, explodedView, selectedBuildingId, floorNumLookup])

  const hasRoute = Boolean(route && route.found && (builtRibbons.length > 0 || verticalSegments.length > 0))
  if (!hasRoute && !liveDotPos) return null

  return (
    <group>
      {builtRibbons.map(({ seg, coreGeom, glowGeom }) => {
        const isOnActiveFloor = !selectedFloorId || seg.floorId === selectedFloorId || seg.isSkybridge
        const coreOpacity = isOnActiveFloor ? 0.96 : 0.24
        const glowOpacity = isOnActiveFloor ? 0.28 : 0.07

        return (
          <group key={seg.id}>
            <mesh geometry={glowGeom} position={[0, -0.02, 0]}>
              <meshBasicMaterial
                color="#38bdf8"
                transparent
                opacity={glowOpacity}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
            <mesh geometry={coreGeom}>
              <meshBasicMaterial
                map={chevronTex}
                transparent
                opacity={coreOpacity}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>
        )
      })}

      {verticalSegments.map((v) => (
        <VerticalShaftBeam
          key={v.id}
          seg={v}
          dimmed={Boolean(selectedFloorId && !explodedView)}
          reducedMotion={reducedMotion}
        />
      ))}

      {hasRoute && startPt && !liveDotPos && (
        <group position={[startPt.x, startPt.y + 0.04, startPt.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.42, 24]} />
            <meshBasicMaterial color="#ffffff" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.3, 24]} />
            <meshBasicMaterial color="#10b981" side={THREE.DoubleSide} />
          </mesh>
          <Html position={[0, 1.35, 0]} center distanceFactor={42} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <span className="rounded-full bg-emerald-600/95 px-2 py-0.5 text-xs font-bold text-white shadow whitespace-nowrap">
              Xuất phát
            </span>
          </Html>
        </group>
      )}

      {hasRoute && endPt && (
        <group position={[endPt.x, endPt.y + 0.04, endPt.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.44, 24]} />
            <meshBasicMaterial color="#ffffff" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.3, 24]} />
            <meshBasicMaterial color="#f36f21" side={THREE.DoubleSide} />
          </mesh>
          {!selectedRoomId && route && (
            <Html position={[0, 1.6, 0]} center distanceFactor={42} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
              <span className="rounded-full bg-orange-600/95 px-2.5 py-0.5 text-xs font-bold text-white shadow whitespace-nowrap">
                Đích đến ({route.totalDistanceM}m)
              </span>
            </Html>
          )}
        </group>
      )}

      {liveDotPos && liveUserPosition && (
        <group position={[liveDotPos.x, liveDotPos.y, liveDotPos.z]}>
          <mesh ref={pulseHaloRef} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[1.15, 28]} />
            <meshBasicMaterial color="#3b82f6" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
          {liveUserPosition.headingDeg !== null && (
            <mesh
              position={[0, 0.01, 0]}
              rotation={[-Math.PI / 2, 0, -THREE.MathUtils.degToRad(liveUserPosition.headingDeg)]}
            >
              <circleGeometry args={[1.85, 16, Math.PI / 2 - 0.42, 0.84]} />
              <meshBasicMaterial color="#2563eb" transparent opacity={0.26} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          )}
          <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.5, 24]} />
            <meshBasicMaterial color="#ffffff" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.36, 24]} />
            <meshBasicMaterial color="#2563eb" side={THREE.DoubleSide} />
          </mesh>
          <Html position={[0, 1.5, 0]} center distanceFactor={40} zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
            <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-extrabold text-white shadow-md ring-2 ring-white whitespace-nowrap">
              ● Vị trí của bạn
            </span>
          </Html>
        </group>
      )}
    </group>
  )
}
