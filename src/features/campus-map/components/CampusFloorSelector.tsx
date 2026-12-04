import React from 'react'
import { Eye, EyeOff, Layers } from 'lucide-react'
import { useCampusMapStore } from '../store/useCampusMapStore'
import { getCampusRolePermissions } from '../utils/role-permissions'

export const CampusFloorSelector: React.FC = () => {
  const overview = useCampusMapStore((s) => s.overview)
  const perms = getCampusRolePermissions(overview?.actorRoles)
  const selectedBuildingId = useCampusMapStore((s) => s.selectedBuildingId)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  const buildings = useCampusMapStore((s) => s.buildings)
  const floorsByBuilding = useCampusMapStore((s) => s.floorsByBuilding)
  const explodedView = useCampusMapStore((s) => s.explodedView)
  const hideUpperFloors = useCampusMapStore((s) => s.hideUpperFloors)
  const transparentUpperFloors = useCampusMapStore((s) => s.transparentUpperFloors)

  const selectFloor = useCampusMapStore((s) => s.selectFloor)
  const setExplodedView = useCampusMapStore((s) => s.setExplodedView)
  const setHideUpperFloors = useCampusMapStore((s) => s.setHideUpperFloors)
  const setTransparentUpperFloors = useCampusMapStore((s) => s.setTransparentUpperFloors)

  if (!selectedBuildingId) return null
  const building = buildings.find((b) => b.id === selectedBuildingId)
  const floors = floorsByBuilding[selectedBuildingId] ?? []
  if (!building || floors.length === 0) return null

  return (
    <div
      className="absolute right-3 top-3 z-20 flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/90 bg-white/95 p-2 shadow-xl backdrop-blur"
      aria-label="Bộ chọn tầng nhanh"
    >
      <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">{building.code}</div>

      <button
        type="button"
        onClick={() => setExplodedView(!explodedView)}
        title="Bật/tắt chế độ tách tầng (phím E)"
        className={`flex h-7 w-9 items-center justify-center rounded-lg border text-xs font-bold transition cursor-pointer ${
          explodedView
            ? 'border-orange-500 bg-orange-500 text-white shadow'
            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-orange-300'
        }`}
      >
        <Layers className="h-3.5 w-3.5" />
      </button>

      {selectedFloorId && (
        <button
          type="button"
          onClick={() => {
            if (!hideUpperFloors && transparentUpperFloors) {
              setHideUpperFloors(true)
            } else {
              setHideUpperFloors(false)
              setTransparentUpperFloors(true)
            }
          }}
          title={hideUpperFloors ? 'Hiện tầng trên (Trong suốt)' : 'Ẩn hoàn toàn các tầng phía trên'}
          className={`flex h-7 w-9 items-center justify-center rounded-lg border text-xs font-bold transition cursor-pointer ${
            hideUpperFloors
              ? 'border-slate-800 bg-slate-800 text-white'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-orange-300'
          }`}
        >
          {hideUpperFloors ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      )}

      <div className="my-0.5 h-px w-7 bg-slate-200" />

      <div className="flex max-h-60 flex-col gap-1 overflow-y-auto px-0.5">
        <button
          type="button"
          onClick={() => {
            void selectFloor(null)
          }}
          className={`rounded-lg px-2 py-1 text-xs font-extrabold transition cursor-pointer ${
            !selectedFloorId ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Tất cả
        </button>
        {[...floors].reverse().map((f) => {
          const active = selectedFloorId === f.id
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                void selectFloor(f.id)
              }}
              title={f.name}
              className={`relative rounded-lg px-2 py-1 text-xs font-extrabold transition cursor-pointer ${
                active
                  ? 'bg-orange-500 text-white shadow'
                  : f.myAssignedCount > 0
                    ? 'bg-blue-100 text-blue-800 hover:bg-blue-200'
                    : 'bg-slate-100 text-slate-700 hover:bg-orange-100'
              }`}
            >
              {f.floorNumber}
              {f.myAssignedCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-blue-600 ring-1 ring-white" />
              )}
              {perms.canManageConflicts && f.conflictCount > 0 && (
                <span className="absolute -left-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400 ring-1 ring-white" />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
