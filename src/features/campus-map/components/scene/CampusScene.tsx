import React, { Suspense, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { Sky } from '@react-three/drei'
import { useCampusMapStore } from '../../store/useCampusMapStore'
import { getCampusRolePermissions } from '../../utils/role-permissions'
import { disposeProceduralTextures } from '../../utils/textures'
import { CampusModel } from './CampusModel'
import { BuildingModel } from './BuildingModel'
import { NavigationPath } from './NavigationPath'
import { CameraController } from './CameraController'

interface CampusSceneProps {
  paused?: boolean
}

export const CampusScene: React.FC<CampusSceneProps> = ({ paused = false }) => {
  const [contextLost, setContextLost] = useState(false)

  const overview = useCampusMapStore((s) => s.overview)
  const canViewConflicts = getCampusRolePermissions(overview?.actorRoles).canManageConflicts
  const buildings = useCampusMapStore((s) => s.buildings)
  const floorsByBuilding = useCampusMapStore((s) => s.floorsByBuilding)
  const roomsByFloor = useCampusMapStore((s) => s.roomsByFloor)
  const selectedBuildingId = useCampusMapStore((s) => s.selectedBuildingId)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)
  const hoveredBuildingId = useCampusMapStore((s) => s.hoveredBuildingId)
  const hoveredRoomId = useCampusMapStore((s) => s.hoveredRoomId)
  const explodedView = useCampusMapStore((s) => s.explodedView)
  const buildingInteriorMode = useCampusMapStore((s) => s.buildingInteriorMode)
  const hideUpperFloors = useCampusMapStore((s) => s.hideUpperFloors)
  const transparentUpperFloors = useCampusMapStore((s) => s.transparentUpperFloors)
  const navigationRoute = useCampusMapStore((s) => s.navigationRoute)
  const liveUserPosition = useCampusMapStore((s) => s.liveUserPosition)
  const reducedMotion = useCampusMapStore((s) => s.reducedMotion)
  const lowPowerMode = useCampusMapStore((s) => s.lowPowerMode)

  const selectBuilding = useCampusMapStore((s) => s.selectBuilding)
  const setHoveredBuilding = useCampusMapStore((s) => s.setHoveredBuilding)
  const selectFloor = useCampusMapStore((s) => s.selectFloor)
  const selectRoom = useCampusMapStore((s) => s.selectRoom)
  const setHoveredRoom = useCampusMapStore((s) => s.setHoveredRoom)
  const setViewMode = useCampusMapStore((s) => s.setViewMode)

  useEffect(() => {
    return () => {
      disposeProceduralTextures()
    }
  }, [])

  if (contextLost) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-100 p-6 text-center">
        <div className="max-w-md rounded-2xl border border-amber-300 bg-white p-6 shadow-lg">
          <h3 className="text-base font-bold text-slate-900">Ngữ cảnh đồ họa 3D (WebGL) tạm bị gián đoạn</h3>
          <p className="mt-2 text-xs text-slate-600">
            Trình duyệt hoặc GPU vừa reset WebGL context. Bạn có thể khôi phục khung 3D hoặc chuyển sang chế độ sơ đồ 2D
            SVG nhẹ.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => setContextLost(false)}
              className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600 cursor-pointer"
            >
              Khôi phục 3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Chuyển sang Sơ đồ 2D
            </button>
          </div>
        </div>
      </div>
    )
  }

  const anyBuildingFocused = Boolean(selectedBuildingId || hoveredBuildingId)
  const campusId = overview?.campusId ?? 'campus-fpt-dn'

  return (
    <div className="relative isolate z-0 h-full w-full overflow-hidden" data-testid="campus-3d-canvas">
      <Canvas
        frameloop={paused ? 'never' : 'always'}
        shadows={!lowPowerMode}
        dpr={lowPowerMode ? [0.75, 1] : [1, 1.75]}
        camera={{ position: [8, 62, 118], fov: 44, near: 0.5, far: 550 }}
        gl={{
          antialias: !lowPowerMode,
          powerPreference: lowPowerMode ? 'low-power' : 'high-performance',
          preserveDrawingBuffer: false,
        }}
        onCreated={({ gl }) => {
          const dom = gl.domElement
          dom.addEventListener('webglcontextlost', (e) => {
            e.preventDefault()
            setContextLost(true)
          })
          dom.addEventListener('webglcontextrestored', () => {
            setContextLost(false)
          })
        }}
      >
        <color attach="background" args={['#dbeafe']} />
        <fog attach="fog" args={['#e0f2fe', 135, 320]} />

        {!lowPowerMode && <Sky distance={450000} sunPosition={[85, 65, 55]} inclination={0.48} azimuth={0.25} />}

        <ambientLight intensity={0.62} />
        <hemisphereLight args={['#bae6fd', '#cbd5e1', 0.55]} />
        <directionalLight
          position={[62, 85, 52]}
          intensity={1.35}
          castShadow={!lowPowerMode}
          shadow-mapSize={lowPowerMode ? [512, 512] : [2048, 2048]}
          shadow-camera-left={-85}
          shadow-camera-right={85}
          shadow-camera-top={85}
          shadow-camera-bottom={-85}
          shadow-camera-near={10}
          shadow-camera-far={240}
          shadow-bias={-0.0005}
        />
        <directionalLight position={[-55, 42, -35]} intensity={0.35} color="#fff7ed" />

        <Suspense fallback={null}>
          <CampusModel
            dimContext={Boolean(selectedBuildingId)}
            onBackgroundClick={() => {
              if (!selectedFloorId && selectedBuildingId) {
                void selectBuilding(null)
              }
            }}
          />

          {buildings.map((bldg) => (
            <BuildingModel
              key={bldg.id}
              campusId={campusId}
              building={bldg}
              floors={floorsByBuilding[bldg.id] ?? []}
              roomsByFloor={roomsByFloor}
              isSelected={selectedBuildingId === bldg.id}
              isHovered={hoveredBuildingId === bldg.id}
              anyBuildingHoveredOrSelected={anyBuildingFocused}
              selectedFloorId={selectedFloorId}
              selectedRoomId={selectedRoomId}
              hoveredRoomId={hoveredRoomId}
              explodedView={explodedView}
              interiorMode={buildingInteriorMode}
              hideUpperFloors={hideUpperFloors}
              transparentUpperFloors={transparentUpperFloors}
              reducedMotion={reducedMotion}
              canViewConflicts={canViewConflicts}
              onSelectBuilding={(id) => {
                void selectBuilding(id)
              }}
              onHoverBuilding={setHoveredBuilding}
              onSelectFloor={(fid) => {
                void selectFloor(fid)
              }}
              onSelectRoom={(rid) => {
                void selectRoom(rid)
              }}
              onHoverRoom={setHoveredRoom}
            />
          ))}

          <NavigationPath
            route={navigationRoute}
            explodedView={explodedView}
            selectedBuildingId={selectedBuildingId}
            selectedFloorId={selectedFloorId}
            selectedRoomId={selectedRoomId}
            floorsByBuilding={floorsByBuilding}
            liveUserPosition={liveUserPosition}
            reducedMotion={reducedMotion}
          />
        </Suspense>

        <CameraController />
      </Canvas>
    </div>
  )
}
