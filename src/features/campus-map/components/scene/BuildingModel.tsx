import React, { useMemo } from 'react'
import { Html, Text } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import type { CampusBuildingDto, CampusFloorDto, CampusRoomSummaryDto } from '../../types/campus-map.types'
import { FloorModel } from './FloorModel'

interface BuildingModelProps {
  campusId: string
  building: CampusBuildingDto
  floors: CampusFloorDto[]
  roomsByFloor: Record<string, CampusRoomSummaryDto[]>
  isSelected: boolean
  isHovered: boolean
  anyBuildingHoveredOrSelected: boolean
  selectedFloorId: string | null
  selectedRoomId: string | null
  hoveredRoomId: string | null
  explodedView: boolean
  interiorMode: boolean
  hideUpperFloors: boolean
  transparentUpperFloors: boolean
  reducedMotion: boolean
  canViewConflicts: boolean
  onSelectBuilding: (buildingId: string) => void
  onHoverBuilding: (buildingId: string | null) => void
  onSelectFloor: (floorId: string) => void
  onSelectRoom: (roomId: string) => void
  onHoverRoom: (roomId: string | null) => void
}

export const BuildingModel: React.FC<BuildingModelProps> = React.memo(
  ({
    campusId,
    building,
    floors,
    roomsByFloor,
    isSelected,
    isHovered,
    anyBuildingHoveredOrSelected,
    selectedFloorId,
    selectedRoomId,
    hoveredRoomId,
    explodedView,
    interiorMode,
    hideUpperFloors,
    transparentUpperFloors,
    reducedMotion,
    canViewConflicts,
    onSelectBuilding,
    onHoverBuilding,
    onSelectFloor,
    onSelectRoom,
    onHoverRoom,
  }) => {
    const isAlpha = building.code === 'ALPHA'
    const dimmed = anyBuildingHoveredOrSelected && !isSelected && !isHovered

    const selectedFloorNumber = useMemo(() => {
      if (!isSelected || !selectedFloorId) return null
      return floors.find((f) => f.id === selectedFloorId)?.floorNumber ?? null
    }, [isSelected, selectedFloorId, floors])

    const userData = useMemo(
      () => ({
        campusId,
        buildingId: building.id,
        objectType: 'BUILDING',
        modelNodeId: building.modelNodeId,
      }),
      [campusId, building.id, building.modelNodeId],
    )

    const handleOver = (e: ThreeEvent<PointerEvent>) => {
      if (isSelected && selectedFloorId) return
      e.stopPropagation()
      onHoverBuilding(building.id)
      document.body.style.cursor = 'pointer'
    }

    const handleOut = (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      onHoverBuilding(null)
      document.body.style.cursor = 'auto'
    }

    const handleClick = (e: ThreeEvent<MouseEvent>) => {
      if (isSelected) return
      e.stopPropagation()
      onSelectBuilding(building.id)
    }

    const handleDoubleClick = (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      onSelectBuilding(building.id)
    }

    const totalStackHeight = useMemo(() => {
      if (floors.length === 0) return building.height
      const topFloor = floors[floors.length - 1]
      const extra = explodedView && isSelected ? (topFloor.floorNumber - 1) * 3.8 : 0
      return topFloor.elevationM + topFloor.floorHeightM + extra
    }, [floors, building.height, explodedView, isSelected])

    return (
      <group
        position={building.position}
        rotation={[0, building.rotationY, 0]}
        userData={userData}
        onPointerOver={handleOver}
        onPointerOut={handleOut}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
      >
        <mesh position={[0, 0.14, 0]} receiveShadow>
          <boxGeometry args={[building.footprint[0] + 3.2, 0.28, building.footprint[1] + 3.2]} />
          <meshStandardMaterial
            color={isSelected ? '#f36f21' : isHovered ? '#fb923c' : '#cbd5e1'}
            emissive={isSelected || isHovered ? '#ea580c' : '#000000'}
            emissiveIntensity={isSelected ? 0.35 : isHovered ? 0.2 : 0}
            roughness={0.7}
          />
        </mesh>

        {isAlpha && !explodedView && !selectedFloorId && (
          <group>
            <mesh position={[0, building.height * 0.49, 0]} castShadow receiveShadow>
              <boxGeometry args={[24.2, building.height - 0.8, 23.2]} />
              <meshStandardMaterial
                color="#64748b"
                roughness={0.78}
                transparent={dimmed}
                opacity={dimmed ? 0.52 : 1}
              />
            </mesh>
            <mesh position={[0.8, totalStackHeight + 0.65, -1.0]} castShadow>
              <boxGeometry args={[10.4, 1.1, 10.4]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.4} metalness={0.2} />
            </mesh>
            <mesh position={[0.8, totalStackHeight + 1.25, -1.0]}>
              <boxGeometry args={[8.8, 0.18, 8.8]} />
              <meshStandardMaterial color="#7dd3fc" roughness={0.12} metalness={0.6} transparent opacity={0.75} />
            </mesh>
            <Text
              position={[1.8, 5.5, 14.95]}
              fontSize={1.35}
              color="#f36f21"
              anchorX="center"
              anchorY="middle"
              fontWeight={800}
            >
              ALPHA • FPTU
            </Text>
          </group>
        )}

        {!isAlpha && !explodedView && !selectedFloorId && (
          <group position={[0, totalStackHeight, 0]}>
            <mesh position={[0, 0.22, 0]} receiveShadow castShadow>
              <boxGeometry args={[building.footprint[0] + 0.3, 0.44, building.footprint[1] + 0.3]} />
              <meshStandardMaterial color="#d97757" roughness={0.8} transparent={dimmed} opacity={dimmed ? 0.55 : 1} />
            </mesh>
            <mesh position={[0, 1.05, 0]} castShadow>
              <boxGeometry args={[12.5, 1.2, 9.5]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.45} transparent={dimmed} opacity={dimmed ? 0.55 : 1} />
            </mesh>
            <mesh position={[0, 1.72, 0]}>
              <boxGeometry args={[11.2, 0.16, 8.2]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.35} />
            </mesh>
          </group>
        )}

        {floors.map((floor) => (
          <FloorModel
            key={floor.id}
            campusId={campusId}
            buildingCode={building.code}
            floor={floor}
            rooms={roomsByFloor[floor.id] ?? []}
            isBuildingSelected={isSelected}
            isFloorSelected={selectedFloorId === floor.id}
            selectedFloorNumber={selectedFloorNumber}
            explodedView={explodedView}
            interiorMode={interiorMode}
            hideUpperFloors={hideUpperFloors}
            transparentUpperFloors={transparentUpperFloors}
            selectedRoomId={selectedRoomId}
            hoveredRoomId={hoveredRoomId}
            dimmed={dimmed}
            reducedMotion={reducedMotion}
            canViewConflicts={canViewConflicts}
            onSelectFloor={onSelectFloor}
            onSelectRoom={onSelectRoom}
            onHoverRoom={onHoverRoom}
          />
        ))}

        {!selectedFloorId && (
          <Html
            position={[0, totalStackHeight + (isAlpha ? 4.2 : 3.6), 0]}
            center
            distanceFactor={85}
            zIndexRange={[10, 0]}
            style={{ pointerEvents: 'auto' }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onSelectBuilding(building.id)
              }}
              className={`group flex flex-col items-center rounded-xl px-3 py-1.5 shadow-lg border transition-all cursor-pointer whitespace-nowrap ${
                isSelected
                  ? 'bg-slate-900 text-white border-orange-400 scale-105'
                  : isHovered
                    ? 'bg-orange-500 text-white border-orange-200 scale-105'
                    : 'bg-white/95 text-slate-900 border-slate-200 hover:border-orange-400'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold tracking-tight">{building.name}</span>
                {building.myAssignedRoomCount > 0 && (
                  <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-xs font-bold text-white">
                    ★ {building.myAssignedRoomCount} phòng của tôi
                  </span>
                )}
              </div>
              <div
                className={`text-xs font-medium ${
                  isSelected || isHovered ? 'text-orange-100' : 'text-slate-500'
                }`}
              >
                {building.designFloorCount} tầng • {building.totalRooms} phòng
                {canViewConflicts && building.conflictRoomCount > 0 && (
                  <span className="ml-1 text-amber-400 font-bold">• ⚠ {building.conflictRoomCount} xung đột</span>
                )}
              </div>
            </button>
          </Html>
        )}
      </group>
    )
  },
)

BuildingModel.displayName = 'BuildingModel'
