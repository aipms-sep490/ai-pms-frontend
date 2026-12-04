import React, { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Edges } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import type { CampusRoomSummaryDto } from '../../types/campus-map.types'
import { resolveRoomVisualStyle } from '../../utils/room-colors'
import { RoomLabel } from './RoomLabel'

interface RoomMeshProps {
  campusId: string
  room: CampusRoomSummaryDto
  isSelected: boolean
  isHovered: boolean
  showLabel: boolean
  canViewConflicts: boolean
  onSelect: (roomId: string) => void
  onHover: (roomId: string | null) => void
}

export const RoomMesh: React.FC<RoomMeshProps> = React.memo(
  ({ campusId, room, isSelected, isHovered, showLabel, canViewConflicts, onSelect, onHover }) => {
    const showConflict = canViewConflicts && Boolean(room.status?.hasConflict)
    const effectiveStatus = room.status ? { ...room.status, hasConflict: showConflict } : undefined
    const visual = resolveRoomVisualStyle(effectiveStatus)
    const [w, h, d] = room.dimensions
    const [px, py, pz] = room.position
    const [doorX, doorZ] = room.doorOffset

    const wallH = Math.min(h * 0.58, 1.85)
    const wallT = 0.14

    const userData = useMemo(
      () => ({
        campusId,
        buildingId: room.buildingId,
        floorId: room.floorId,
        roomId: room.id,
        objectType: 'ROOM',
        modelNodeId: room.modelNodeId,
      }),
      [campusId, room.buildingId, room.floorId, room.id, room.modelNodeId],
    )

    const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      onHover(room.id)
      document.body.style.cursor = 'pointer'
    }

    const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      onHover(null)
      document.body.style.cursor = 'auto'
    }

    const handleClick = (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      onSelect(room.id)
    }

    const fillColor = useMemo(() => new THREE.Color(visual.fillHex), [visual.fillHex])
    const emissiveColor = useMemo(() => new THREE.Color(visual.emissiveHex), [visual.emissiveHex])
    const pointerRef = useRef<THREE.Group>(null)

    useFrame(({ clock }) => {
      if (!pointerRef.current) return
      pointerRef.current.position.y = wallH + 1.25 + Math.sin(clock.getElapsedTime() * 3.2) * 0.25
      pointerRef.current.rotation.y = clock.getElapsedTime() * 1.4
    })

    const emissiveIntensity = isSelected
      ? 0.55
      : isHovered
        ? 0.35
        : room.status?.assignmentState === 'ASSIGNED_TO_ME'
          ? 0.3
          : 0.06

    return (
      <group
        position={[px, py, pz]}
        rotation={[0, room.rotationY || 0, 0]}
        userData={userData}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <mesh position={[0, 0.09, 0]} receiveShadow castShadow userData={userData}>
          <boxGeometry args={[w - 0.12, 0.14, d - 0.12]} />
          <meshStandardMaterial
            color={fillColor}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
            roughness={0.55}
            metalness={0.08}
            transparent
            opacity={isSelected || isHovered ? 0.94 : 0.78}
          />
          <Edges
            scale={1.005}
            threshold={15}
            color={isSelected ? '#f97316' : isHovered ? '#ffffff' : visual.borderHex}
          />
        </mesh>

        {/* Dollhouse cutaway perimeter walls */}
        <mesh position={[0, wallH / 2 + 0.08, -d / 2 + wallT / 2]} castShadow receiveShadow userData={userData}>
          <boxGeometry args={[w, wallH, wallT]} />
          <meshStandardMaterial color={isSelected ? '#fff7ed' : '#eef2f6'} roughness={0.7} />
        </mesh>
        <mesh position={[0, wallH / 2 + 0.08, d / 2 - wallT / 2]} castShadow receiveShadow userData={userData}>
          <boxGeometry args={[w, wallH, wallT]} />
          <meshStandardMaterial color={isSelected ? '#fff7ed' : '#eef2f6'} roughness={0.7} />
        </mesh>
        <mesh position={[-w / 2 + wallT / 2, wallH / 2 + 0.08, 0]} castShadow receiveShadow userData={userData}>
          <boxGeometry args={[wallT, wallH, d - wallT * 2]} />
          <meshStandardMaterial color={isSelected ? '#fff7ed' : '#e2e8f0'} roughness={0.7} />
        </mesh>
        <mesh position={[w / 2 - wallT / 2, wallH / 2 + 0.08, 0]} castShadow receiveShadow userData={userData}>
          <boxGeometry args={[wallT, wallH, d - wallT * 2]} />
          <meshStandardMaterial color={isSelected ? '#fff7ed' : '#e2e8f0'} roughness={0.7} />
        </mesh>

        {room.roomType === 'defense_room' ? (
          <group position={[0, 0.35, 0]}>
            <mesh position={[0, 0, -d * 0.2]} castShadow>
              <boxGeometry args={[w * 0.56, 0.36, 0.7]} />
              <meshStandardMaterial color="#78350f" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0, d * 0.18]} castShadow>
              <boxGeometry args={[w * 0.25, 0.45, 0.5]} />
              <meshStandardMaterial color="#f36f21" roughness={0.5} />
            </mesh>
          </group>
        ) : (
          <group position={[0, 0.28, 0]}>
            {[-0.22, 0.18].map((rz, idx) => (
              <mesh key={idx} position={[0, 0, d * rz]} castShadow>
                <boxGeometry args={[w * 0.58, 0.28, 0.55]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.65} />
              </mesh>
            ))}
          </group>
        )}

        <mesh position={[doorX, 0.24, doorZ]}>
          <boxGeometry
            args={[
              Math.abs(doorX) > Math.abs(doorZ) ? 0.34 : 1.05,
              0.32,
              Math.abs(doorZ) > Math.abs(doorX) ? 0.34 : 1.05,
            ]}
          />
          <meshStandardMaterial color="#f36f21" emissive="#ea580c" emissiveIntensity={0.2} roughness={0.4} />
        </mesh>

        {(isSelected || room.status?.assignmentState === 'ASSIGNED_TO_ME' || showConflict) && (
          <group>
            {isSelected && (
              <mesh position={[0, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[Math.min(w, d) * 0.34, Math.min(w, d) * 0.44, 28]} />
                <meshBasicMaterial color="#f36f21" side={THREE.DoubleSide} transparent opacity={0.85} />
              </mesh>
            )}
            <group ref={pointerRef} position={[0, wallH + 1.25, 0]}>
              <mesh rotation={[Math.PI, 0, 0]}>
                <coneGeometry args={[isSelected ? 0.52 : 0.36, isSelected ? 1.05 : 0.72, 12]} />
                <meshStandardMaterial
                  color={showConflict ? '#eab308' : isSelected ? '#f36f21' : '#2563eb'}
                  emissive={showConflict ? '#ca8a04' : isSelected ? '#ea580c' : '#1e4fd6'}
                  emissiveIntensity={0.85}
                />
              </mesh>
            </group>
          </group>
        )}

        {showLabel && (
          <RoomLabel
            room={room}
            isSelected={isSelected}
            isHovered={isHovered}
            canViewConflicts={canViewConflicts}
            position={[0, wallH + 2.15, 0]}
            onSelect={() => onSelect(room.id)}
          />
        )}
      </group>
    )
  },
)

RoomMesh.displayName = 'RoomMesh'
