import React from 'react'
import { Building2, Compass, Layers, MapPin } from 'lucide-react'
import type {
  CampusBuildingDto,
  CampusFloorDto,
  CampusRoomSummaryDto,
  CampusRouteResultDto,
} from '../types/campus-map.types'
import { resolveRoomVisualStyle } from '../utils/room-colors'

interface CampusFloorPlan2DProps {
  buildings: CampusBuildingDto[]
  selectedBuilding: CampusBuildingDto | null
  selectedFloor: CampusFloorDto | null
  rooms: CampusRoomSummaryDto[]
  selectedRoomId: string | null
  navigationRoute: CampusRouteResultDto | null
  onSelectBuilding: (buildingId: string) => void
  onSelectRoom: (roomId: string) => void
}

export const CampusFloorPlan2D: React.FC<CampusFloorPlan2DProps> = ({
  buildings,
  selectedBuilding,
  selectedFloor,
  rooms,
  selectedRoomId,
  navigationRoute,
  onSelectBuilding,
  onSelectRoom,
}) => {
  if (!selectedBuilding || !selectedFloor) {
    return (
      <div className="flex h-full w-full flex-col bg-slate-50 p-4" data-testid="campus-2d-overview">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-orange-500" />
            <div>
              <h3 className="text-xs font-extrabold text-slate-900">Sơ đồ tổng thể 2D — Đại học FPT Đà Nẵng</h3>
              <p className="text-xs text-slate-500">Chọn tòa nhà và chọn tầng để xem sơ đồ chi tiết từng phòng.</p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-inner flex items-center justify-center p-4">
          <svg
            viewBox="-65 -55 130 105"
            className="h-full w-full max-w-4xl"
            role="img"
            aria-label="Sơ đồ 2D Campus FPT Đà Nẵng"
          >
            <rect x="-60" y="-48" width="120" height="88" rx="4" fill="#dcfce7" stroke="#86efac" strokeWidth="0.6" />
            <rect x="-46" y="10" width="92" height="18" rx="2" fill="#fed7aa" stroke="#fb923c" strokeWidth="0.5" />
            <rect x="-62" y="39" width="124" height="9" fill="#4b5563" />
            <text x="0" y="45" textAnchor="middle" fill="#f8fafc" fontSize="2.8" fontWeight="700">
              TRỤC ĐƯỜNG KHU ĐÔ THỊ FPT ĐÀ NẴNG
            </text>
            <rect x="-20" y="29" width="34" height="3.2" rx="0.8" fill="#ffffff" stroke="#f36f21" strokeWidth="0.5" />
            <text x="-3" y="31.3" textAnchor="middle" fill="#f36f21" fontSize="2.3" fontWeight="900">
              FPT UNIVERSITY • DA NANG
            </text>

            <circle cx="2" cy="-32" r="9" fill="#bae6fd" stroke="#0284c7" strokeWidth="0.5" />
            <text x="2" y="-31.2" textAnchor="middle" fill="#0369a1" fontSize="2.3" fontWeight="700">
              Hồ sen
            </text>
            <rect x="22" y="-40" width="24" height="15" rx="1.5" fill="#bbf7d0" stroke="#15803d" strokeWidth="0.5" />
            <text x="34" y="-31.5" textAnchor="middle" fill="#166534" fontSize="2.3" fontWeight="700">
              Khu Thể thao
            </text>

            <rect x="-8.5" y="1.5" width="17" height="4.2" rx="0.8" fill="#f36f21" />
            <text x="0" y="4.3" textAnchor="middle" fill="#ffffff" fontSize="1.9" fontWeight="800">
              Cầu nối cam (T3)
            </text>

            {buildings.map((b) => {
              const [bx, , bz] = b.position
              const [fw, fd] = b.footprint
              const isSelected = selectedBuilding?.id === b.id
              return (
                <g
                  key={b.id}
                  className="cursor-pointer"
                  tabIndex={0}
                  role="button"
                  aria-label={`Chọn ${b.name}`}
                  onClick={() => onSelectBuilding(b.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onSelectBuilding(b.id)
                    }
                  }}
                >
                  <rect
                    x={bx - fw / 2}
                    y={bz - fd / 2}
                    width={fw}
                    height={fd}
                    rx="2"
                    fill={isSelected ? '#ffedd5' : '#ffffff'}
                    stroke={isSelected ? '#f36f21' : '#334155'}
                    strokeWidth={isSelected ? '1.3' : '0.8'}
                  />
                  <text x={bx} y={bz - 2} textAnchor="middle" fill="#111827" fontSize="3.4" fontWeight="800">
                    {b.code}
                  </text>
                  <text x={bx} y={bz + 2.2} textAnchor="middle" fill="#4b5563" fontSize="2.2" fontWeight="600">
                    {b.designFloorCount} tầng • {b.totalRooms} phòng
                  </text>
                  {b.myAssignedRoomCount > 0 && (
                    <text x={bx} y={bz + 6} textAnchor="middle" fill="#2563eb" fontSize="2.2" fontWeight="800">
                      ★ {b.myAssignedRoomCount} phòng của tôi
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>
      </div>
    )
  }

  const pad = 4
  const halfW = selectedFloor.slabW / 2 + pad
  const halfD = selectedFloor.slabD / 2 + pad
  const viewBox = `${-halfW} ${-halfD} ${halfW * 2} ${halfD * 2}`

  const rawRoutePts =
    navigationRoute && navigationRoute.found
      ? navigationRoute.pathPoints && navigationRoute.pathPoints.length >= 2
        ? navigationRoute.pathPoints
        : navigationRoute.steps
      : []

  const floorNavPoints = rawRoutePts
    .filter((s) => s.floorId === selectedFloor.id)
    .map((s) => ({
      x: s.position[0] - selectedBuilding.position[0] - selectedFloor.slabOffsetX,
      z: s.position[2] - selectedBuilding.position[2] - selectedFloor.slabOffsetZ,
    }))

  return (
    <div className="flex h-full w-full flex-col bg-slate-50 p-3 sm:p-4" data-testid="floor-plan-2d">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-sm">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-orange-500" />
          <div>
            <h3 className="text-xs font-extrabold text-slate-900">
              Sơ đồ 2D — {selectedBuilding.name} • {selectedFloor.name}
            </h3>
            <p className="text-xs text-slate-500">
              {rooms.length} phòng tương tác • Nhấn vào từng phòng để xem chi tiết & lịch AI-PMS
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-xs font-semibold text-orange-800">
          <Building2 className="h-3 w-3" /> {selectedFloor.code}
        </span>
      </div>

      <div className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-inner flex items-center justify-center">
        {rooms.length === 0 ? (
          <div className="text-center text-slate-500">
            <MapPin className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-xs font-semibold">Tầng này chưa có dữ liệu phòng nào.</p>
          </div>
        ) : (
          <svg
            viewBox={viewBox}
            className="h-full w-full max-w-4xl select-none"
            role="img"
            aria-label={`Sơ đồ mặt bằng 2D ${selectedFloor.name}`}
          >
            <rect
              x={-selectedFloor.slabW / 2}
              y={-selectedFloor.slabD / 2}
              width={selectedFloor.slabW}
              height={selectedFloor.slabD}
              rx="0.9"
              fill={selectedFloor.isGreenTerrace ? '#ecfdf5' : '#f8fafc'}
              stroke="#4b5563"
              strokeWidth="0.35"
            />

            {selectedFloor.corridors.map((c) => (
              <rect
                key={c.id}
                x={c.x - c.width / 2}
                y={c.z - c.depth / 2}
                width={c.width}
                height={c.depth}
                fill="#ffedd5"
                stroke="#fdba74"
                strokeWidth="0.12"
              />
            ))}

            {selectedFloor.landmarks.map((lm) => {
              const fill =
                lm.type === 'atrium'
                  ? '#e0f2fe'
                  : lm.type === 'elevator'
                    ? '#cbd5e1'
                    : lm.type === 'stairs'
                      ? '#e2e8f0'
                      : lm.type === 'restroom'
                        ? '#cffafe'
                        : lm.type === 'skybridge'
                          ? '#fed7aa'
                          : '#fef3c7'
              const stroke = lm.type === 'skybridge' ? '#f36f21' : '#64748b'
              return (
                <g key={lm.id}>
                  <rect
                    x={lm.x - lm.width / 2}
                    y={lm.z - lm.depth / 2}
                    width={lm.width}
                    height={lm.depth}
                    rx="0.4"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="0.2"
                    strokeDasharray={lm.type === 'atrium' ? '0.6 0.4' : undefined}
                  />
                  <text x={lm.x} y={lm.z + 0.22} textAnchor="middle" fill="#334155" fontSize="0.62" fontWeight="700">
                    {lm.type === 'stairs' ? 'Thang bộ' : lm.type === 'restroom' ? 'WC' : lm.label}
                  </text>
                </g>
              )
            })}

            {rooms.map((room) => {
              const visual = resolveRoomVisualStyle(room.status)
              const isSelected = selectedRoomId === room.id
              const [rx, , rz] = room.position
              const [rw, , rd] = room.dimensions
              const [dx, dz] = room.doorOffset

              return (
                <g
                  key={room.id}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Phòng ${room.code} — ${room.name}`}
                  onClick={() => onSelectRoom(room.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onSelectRoom(room.id)
                    }
                  }}
                >
                  <rect
                    x={rx - rw / 2}
                    y={rz - rd / 2}
                    width={rw}
                    height={rd}
                    rx="0.35"
                    fill={visual.fillHex}
                    fillOpacity={isSelected ? 0.34 : 0.18}
                    stroke={isSelected ? '#f36f21' : visual.borderHex}
                    strokeWidth={isSelected ? '0.45' : '0.22'}
                  />
                  <circle cx={rx + dx} cy={rz + dz} r="0.34" fill="#f36f21" stroke="#ffffff" strokeWidth="0.1" />
                  <text x={rx} y={rz - 0.35} textAnchor="middle" fill="#111827" fontSize="1.05" fontWeight="800">
                    {visual.shortIcon} {room.code}
                  </text>
                  <text x={rx} y={rz + 0.85} textAnchor="middle" fill="#4b5563" fontSize="0.68" fontWeight="600">
                    {room.capacity} chỗ{room.operationalStatus === 'MAINTENANCE' ? ' • Bảo trì' : ''}
                  </text>
                </g>
              )
            })}

            {floorNavPoints.length >= 2 && (
              <g>
                <polyline
                  points={floorNavPoints.map((p) => `${p.x},${p.z}`).join(' ')}
                  fill="none"
                  stroke="#38bdf8"
                  strokeOpacity="0.32"
                  strokeWidth="0.95"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={floorNavPoints.map((p) => `${p.x},${p.z}`).join(' ')}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="0.42"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="0.9 0.55"
                />
                <circle
                  cx={floorNavPoints[0].x}
                  cy={floorNavPoints[0].z}
                  r="0.44"
                  fill="#10b981"
                  stroke="#ffffff"
                  strokeWidth="0.16"
                />
                <circle
                  cx={floorNavPoints[floorNavPoints.length - 1].x}
                  cy={floorNavPoints[floorNavPoints.length - 1].z}
                  r="0.48"
                  fill="#f36f21"
                  stroke="#ffffff"
                  strokeWidth="0.16"
                />
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  )
}
