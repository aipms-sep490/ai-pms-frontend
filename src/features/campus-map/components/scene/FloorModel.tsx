import React, { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import type { CampusFloorDto, CampusRoomSummaryDto } from '../../types/campus-map.types'
import {
  getCurtainGlassTexture,
  getPenroseFacadeTexture,
  getVerticalLouverTexture,
} from '../../utils/textures'
import { RoomMesh } from './RoomMesh'

interface FloorModelProps {
  campusId: string
  buildingCode: string
  floor: CampusFloorDto
  rooms: CampusRoomSummaryDto[]
  isBuildingSelected: boolean
  isFloorSelected: boolean
  selectedFloorNumber: number | null
  explodedView: boolean
  interiorMode: boolean
  hideUpperFloors: boolean
  transparentUpperFloors: boolean
  selectedRoomId: string | null
  hoveredRoomId: string | null
  dimmed: boolean
  reducedMotion: boolean
  canViewConflicts: boolean
  onSelectFloor: (floorId: string) => void
  onSelectRoom: (roomId: string) => void
  onHoverRoom: (roomId: string | null) => void
}

export const FloorModel: React.FC<FloorModelProps> = React.memo(
  ({
    campusId,
    buildingCode,
    floor,
    rooms,
    isBuildingSelected,
    isFloorSelected,
    selectedFloorNumber,
    explodedView,
    interiorMode,
    hideUpperFloors,
    transparentUpperFloors,
    selectedRoomId,
    hoveredRoomId,
    dimmed,
    reducedMotion,
    canViewConflicts,
    onSelectFloor,
    onSelectRoom,
    onHoverRoom,
  }) => {
    const groupRef = useRef<THREE.Group>(null)
    const penroseTex = useMemo(() => getPenroseFacadeTexture(), [])
    const louverTex = useMemo(() => getVerticalLouverTexture(), [])
    const glassTex = useMemo(() => getCurtainGlassTexture(), [])

    const isAboveSelected = selectedFloorNumber !== null && floor.floorNumber > selectedFloorNumber
    const isBelowSelected = selectedFloorNumber !== null && floor.floorNumber < selectedFloorNumber

    const targetY = useMemo(() => {
      const base = floor.elevationM
      if (explodedView && isBuildingSelected) {
        return base + (floor.floorNumber - 1) * 3.8
      }
      if (isAboveSelected && transparentUpperFloors && !hideUpperFloors) {
        return base + 2.8
      }
      return base
    }, [
      floor.elevationM,
      floor.floorNumber,
      explodedView,
      isBuildingSelected,
      isAboveSelected,
      transparentUpperFloors,
      hideUpperFloors,
    ])

    useFrame((_, delta) => {
      if (!groupRef.current) return
      if (reducedMotion) {
        groupRef.current.position.y = targetY
      } else {
        const speed = Math.min(1, delta * 7.5)
        groupRef.current.position.y = THREE.MathUtils.lerp(groupRef.current.position.y, targetY, speed)
      }
    })

    if (isAboveSelected && hideUpperFloors) {
      return null
    }

    const showCutawayInterior =
      isFloorSelected || (isBuildingSelected && interiorMode && explodedView && rooms.length > 0)
    const ghostUpper = isAboveSelected && transparentUpperFloors
    const shellOpacity = ghostUpper ? 0.16 : dimmed ? 0.55 : isBelowSelected ? 0.82 : 1
    const isTransparent = shellOpacity < 0.99

    const w = floor.slabW
    const d = floor.slabD
    const h = floor.floorHeightM
    const isAlpha = buildingCode === 'ALPHA'

    const userData = {
      campusId,
      buildingId: floor.buildingId,
      floorId: floor.id,
      objectType: 'FLOOR',
      modelNodeId: floor.modelNodeId,
    }

    const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
      if (!isBuildingSelected) return
      e.stopPropagation()
      onSelectFloor(floor.id)
    }

    const facadeTex =
      floor.facadeStyle === 'glass_lobby'
        ? glassTex
        : floor.facadeStyle === 'louvers'
          ? louverTex
          : penroseTex

    return (
      <group
        ref={groupRef}
        position={[floor.slabOffsetX, floor.elevationM, floor.slabOffsetZ]}
        userData={userData}
      >
        {floor.hasAtrium ? (
          <group onClick={handleFloorClick}>
            <mesh position={[0, 0.16, -(d / 2 + 4.7) / 2]} receiveShadow castShadow>
              <boxGeometry args={[w, 0.32, (d - 9.4) / 2]} />
              <meshStandardMaterial
                color={isFloorSelected ? '#f8fafc' : '#e2e8f0'}
                transparent={isTransparent}
                opacity={shellOpacity}
                roughness={0.65}
              />
            </mesh>
            <mesh position={[0, 0.16, (d / 2 + 4.7) / 2]} receiveShadow castShadow>
              <boxGeometry args={[w, 0.32, (d - 9.4) / 2]} />
              <meshStandardMaterial
                color={isFloorSelected ? '#f8fafc' : '#e2e8f0'}
                transparent={isTransparent}
                opacity={shellOpacity}
                roughness={0.65}
              />
            </mesh>
            <mesh position={[-(w / 2 + 4.7) / 2, 0.16, 0]} receiveShadow castShadow>
              <boxGeometry args={[(w - 9.4) / 2, 0.32, 9.4]} />
              <meshStandardMaterial
                color={isFloorSelected ? '#f8fafc' : '#e2e8f0'}
                transparent={isTransparent}
                opacity={shellOpacity}
                roughness={0.65}
              />
            </mesh>
            <mesh position={[(w / 2 + 4.7) / 2, 0.16, 0]} receiveShadow castShadow>
              <boxGeometry args={[(w - 9.4) / 2, 0.32, 9.4]} />
              <meshStandardMaterial
                color={isFloorSelected ? '#f8fafc' : '#e2e8f0'}
                transparent={isTransparent}
                opacity={shellOpacity}
                roughness={0.65}
              />
            </mesh>
            <mesh
              position={[0, 0.2, 0]}
              rotation={[0, (floor.floorNumber % 2 === 0 ? 1 : -1) * 0.58, 0]}
              castShadow
            >
              <boxGeometry args={[10.2, 0.24, 1.35]} />
              <meshStandardMaterial color="#f8fafc" transparent={isTransparent} opacity={shellOpacity} roughness={0.5} />
            </mesh>
          </group>
        ) : (
          <mesh position={[0, 0.16, 0]} receiveShadow castShadow onClick={handleFloorClick}>
            <boxGeometry args={[w, 0.32, d]} />
            <meshStandardMaterial
              color={isFloorSelected ? '#f8fafc' : '#e2e8f0'}
              transparent={isTransparent}
              opacity={shellOpacity}
              roughness={0.65}
            />
          </mesh>
        )}

        {isAlpha && floor.floorNumber > 1 && !showCutawayInterior && (
          <mesh position={[0, -0.02, 0]}>
            <boxGeometry args={[w - 0.4, 0.08, d - 0.4]} />
            <meshStandardMaterial color="#8b5a2b" transparent={isTransparent} opacity={shellOpacity} roughness={0.75} />
          </mesh>
        )}

        {!showCutawayInterior && (
          <group onClick={handleFloorClick}>
            {isAlpha ? (
              floor.isGreenTerrace ? (
                <group>
                  <mesh position={[0, h * 0.48, 0]} castShadow receiveShadow>
                    <boxGeometry args={[w - 5.2, h - 0.35, d - 5.2]} />
                    <meshStandardMaterial
                      map={glassTex}
                      transparent
                      opacity={ghostUpper ? 0.14 : 0.84}
                      roughness={0.2}
                      metalness={0.45}
                    />
                  </mesh>
                  <mesh position={[0, 0.55, d / 2 - 1.1]} castShadow>
                    <boxGeometry args={[w - 1, 0.75, 1.8]} />
                    <meshStandardMaterial color="#2f7d32" transparent={isTransparent} opacity={shellOpacity} roughness={0.9} />
                  </mesh>
                  <mesh position={[0, 0.55, -d / 2 + 1.1]} castShadow>
                    <boxGeometry args={[w - 1, 0.75, 1.8]} />
                    <meshStandardMaterial color="#2f7d32" transparent={isTransparent} opacity={shellOpacity} roughness={0.9} />
                  </mesh>
                  <mesh position={[-w / 2 + 1.1, 0.55, 0]} castShadow>
                    <boxGeometry args={[1.8, 0.75, d - 3.6]} />
                    <meshStandardMaterial color="#388e3c" transparent={isTransparent} opacity={shellOpacity} roughness={0.9} />
                  </mesh>
                  <mesh position={[w / 2 - 1.1, 0.55, 0]} castShadow>
                    <boxGeometry args={[1.8, 0.75, d - 3.6]} />
                    <meshStandardMaterial color="#388e3c" transparent={isTransparent} opacity={shellOpacity} roughness={0.9} />
                  </mesh>
                  {!ghostUpper &&
                    [
                      [-w / 2 + 2.2, d / 2 - 2.2],
                      [w / 2 - 2.2, d / 2 - 2.2],
                      [-w / 2 + 2.2, -d / 2 + 2.2],
                      [w / 2 - 2.2, -d / 2 + 2.2],
                    ].map(([tx, tz], i) => (
                      <group key={i} position={[tx, 1.4, tz]}>
                        <mesh castShadow>
                          <cylinderGeometry args={[0.14, 0.2, 1.2, 6]} />
                          <meshStandardMaterial color="#5d4037" />
                        </mesh>
                        <mesh position={[0, 1.1, 0]} castShadow>
                          <dodecahedronGeometry args={[1.35, 0]} />
                          <meshStandardMaterial color="#43a047" roughness={0.85} />
                        </mesh>
                      </group>
                    ))}
                  <mesh position={[0, 0.9, d / 2 - 0.15]}>
                    <boxGeometry args={[w, 1.1, 0.1]} />
                    <meshStandardMaterial color="#bae6fd" transparent opacity={ghostUpper ? 0.08 : 0.32} roughness={0.1} />
                  </mesh>
                </group>
              ) : (
                <group>
                  <mesh position={[0, h - 0.16, 0]} castShadow receiveShadow>
                    <boxGeometry args={[w + 0.18, 0.34, d + 0.18]} />
                    <meshStandardMaterial
                      color={isFloorSelected ? '#fff7ed' : '#ffffff'}
                      transparent={isTransparent}
                      opacity={shellOpacity}
                      roughness={0.45}
                    />
                  </mesh>
                  <mesh position={[0, h * 0.5, d / 2 - 0.08]} castShadow receiveShadow>
                    <boxGeometry args={[w - 0.1, h - 0.36, 0.22]} />
                    <meshStandardMaterial
                      map={facadeTex}
                      color={floor.facadeStyle === 'glass_lobby' ? '#bae6fd' : '#ffffff'}
                      transparent={isTransparent || floor.facadeStyle === 'glass_lobby'}
                      opacity={floor.facadeStyle === 'glass_lobby' ? Math.min(shellOpacity, 0.85) : shellOpacity}
                      roughness={floor.facadeStyle === 'glass_lobby' ? 0.18 : 0.55}
                      metalness={floor.facadeStyle === 'glass_lobby' ? 0.45 : 0.08}
                    />
                  </mesh>
                  <mesh position={[0, h * 0.5, -d / 2 + 0.08]} castShadow receiveShadow>
                    <boxGeometry args={[w - 0.1, h - 0.36, 0.22]} />
                    <meshStandardMaterial
                      map={facadeTex}
                      color="#ffffff"
                      transparent={isTransparent}
                      opacity={shellOpacity}
                      roughness={0.55}
                    />
                  </mesh>
                  <mesh position={[-w / 2 + 0.08, h * 0.5, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.22, h - 0.36, d - 0.1]} />
                    <meshStandardMaterial
                      map={floor.floorNumber % 2 === 0 ? penroseTex : louverTex}
                      color="#f8fafc"
                      transparent={isTransparent}
                      opacity={shellOpacity}
                      roughness={0.52}
                    />
                  </mesh>
                  <mesh position={[w / 2 - 0.08, h * 0.5, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.22, h - 0.36, d - 0.1]} />
                    <meshStandardMaterial
                      map={floor.floorNumber >= 12 ? penroseTex : floor.floorNumber % 2 === 1 ? penroseTex : louverTex}
                      color="#ffffff"
                      transparent={isTransparent}
                      opacity={shellOpacity}
                      roughness={0.52}
                    />
                  </mesh>
                  {[
                    [-w / 2 + 0.7, d / 2 - 0.3],
                    [w / 2 - 0.7, d / 2 - 0.3],
                    [-w / 2 + 0.7, -d / 2 + 0.3],
                    [w / 2 - 0.7, -d / 2 + 0.3],
                  ].map(([cx, cz], idx) => (
                    <mesh key={idx} position={[cx, h * 0.5, cz]} castShadow>
                      <boxGeometry args={[1.5, h - 0.2, 0.7]} />
                      <meshStandardMaterial color="#ffffff" transparent={isTransparent} opacity={shellOpacity} roughness={0.45} />
                    </mesh>
                  ))}
                </group>
              )
            ) : (
              <group>
                <mesh position={[0, h * 0.5, 0]} castShadow receiveShadow>
                  <boxGeometry args={[w - 1.4, h - 0.25, d - 1.4]} />
                  <meshStandardMaterial
                    map={glassTex}
                    color="#e2e8f0"
                    transparent={isTransparent}
                    opacity={shellOpacity}
                    roughness={0.4}
                  />
                </mesh>
                <mesh position={[0, h - 0.14, 0]} castShadow>
                  <boxGeometry args={[w + 0.2, 0.28, d + 0.2]} />
                  <meshStandardMaterial color="#f8fafc" transparent={isTransparent} opacity={shellOpacity} roughness={0.5} />
                </mesh>
                {[-11, -5.5, 0, 5.5, 11].map((bx, idx) => {
                  const hasPlanter = (idx + floor.floorNumber) % 2 === 0
                  return (
                    <group key={idx} position={[bx, 0, d / 2 - 0.35]}>
                      <mesh position={[0, hasPlanter ? 0.55 : h * 0.5, 0]} castShadow>
                        <boxGeometry args={[4.4, hasPlanter ? 0.95 : h - 0.35, 0.65]} />
                        <meshStandardMaterial
                          map={hasPlanter ? undefined : louverTex}
                          color="#ffffff"
                          transparent={isTransparent}
                          opacity={shellOpacity}
                          roughness={0.5}
                        />
                      </mesh>
                      {hasPlanter && !ghostUpper && (
                        <mesh position={[0, 1.15, 0.22]} castShadow>
                          <boxGeometry args={[4.1, 0.85, 0.85]} />
                          <meshStandardMaterial color={idx === 2 ? '#2e7d32' : '#388e3c'} roughness={0.9} />
                        </mesh>
                      )}
                    </group>
                  )
                })}
              </group>
            )}
          </group>
        )}

        {showCutawayInterior && (
          <group position={[0, 0.28, 0]}>
            <mesh position={[0, 0.25, d / 2 - 0.1]}>
              <boxGeometry args={[w, 0.5, 0.2]} />
              <meshStandardMaterial color="#cbd5e1" />
            </mesh>
            <mesh position={[0, 0.25, -d / 2 + 0.1]}>
              <boxGeometry args={[w, 0.5, 0.2]} />
              <meshStandardMaterial color="#cbd5e1" />
            </mesh>

            {floor.corridors.map((cor) => (
              <mesh key={cor.id} position={[cor.x, 0.04, cor.z]} receiveShadow>
                <boxGeometry args={[cor.width, 0.06, cor.depth]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.8} />
              </mesh>
            ))}

            {floor.landmarks.map((lm) => {
              if (lm.type === 'atrium') return null
              const lmColor =
                lm.type === 'elevator'
                  ? '#64748b'
                  : lm.type === 'stairs'
                    ? '#94a3b8'
                    : lm.type === 'restroom'
                      ? '#38bdf8'
                      : lm.type === 'skybridge'
                        ? '#f36f21'
                        : '#fde68a'
              return (
                <group key={lm.id} position={[lm.x, 0.5, lm.z]}>
                  <mesh castShadow receiveShadow>
                    <boxGeometry args={[lm.width, 0.9, lm.depth]} />
                    <meshStandardMaterial color={lmColor} roughness={0.5} />
                  </mesh>
                  <Html position={[0, 0.9, 0]} center distanceFactor={36} zIndexRange={[8, 0]} style={{ pointerEvents: 'none' }}>
                    <span className="rounded bg-slate-800/85 px-1.5 py-0.5 text-xs font-semibold text-white whitespace-nowrap shadow">
                      {lm.label}
                    </span>
                  </Html>
                </group>
              )
            })}

            {rooms.map((room) => (
              <RoomMesh
                key={room.id}
                campusId={campusId}
                room={room}
                isSelected={selectedRoomId === room.id}
                isHovered={hoveredRoomId === room.id}
                showLabel={isFloorSelected}
                canViewConflicts={canViewConflicts}
                onSelect={onSelectRoom}
                onHover={onHoverRoom}
              />
            ))}
          </group>
        )}

        {isBuildingSelected && explodedView && (
          <Html
            position={[w / 2 + 2.4, h * 0.45, 0]}
            center
            distanceFactor={55}
            zIndexRange={[10, 0]}
            style={{ pointerEvents: 'auto' }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onSelectFloor(floor.id)
              }}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold shadow-md border transition cursor-pointer whitespace-nowrap ${
                isFloorSelected
                  ? 'bg-orange-500 text-white border-orange-300 scale-110'
                  : floor.myAssignedCount > 0
                    ? 'bg-blue-600 text-white border-blue-300'
                    : 'bg-white/95 text-slate-700 border-slate-300 hover:border-orange-400'
              }`}
            >
              <span>Tầng {floor.floorNumber}</span>
              {floor.myAssignedCount > 0 && (
                <span className="rounded-full bg-white/25 px-1.5 text-xs">★ {floor.myAssignedCount}</span>
              )}
              {canViewConflicts && floor.conflictCount > 0 && (
                <span className="rounded-full bg-amber-400 text-slate-900 px-1 text-xs">⚠</span>
              )}
            </button>
          </Html>
        )}
      </group>
    )
  },
)

FloorModel.displayName = 'FloorModel'
