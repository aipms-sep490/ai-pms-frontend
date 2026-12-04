import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  Calendar,
  ChevronRight,
  Clock,
  Compass,
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  Navigation,
  SlidersHorizontal,
  Star,
  Users,
} from 'lucide-react'
import { useCampusMapStore } from '../store/useCampusMapStore'
import { getAipmsRoleLabel, getCampusRolePermissions } from '../utils/role-permissions'
import { resolveRoomVisualStyle } from '../utils/room-colors'

export const CampusSidebar: React.FC = () => {
  const overview = useCampusMapStore((s) => s.overview)
  const perms = getCampusRolePermissions(overview?.actorRoles)

  const [activeTab, setActiveTab] = useState<'explore' | 'my_rooms' | 'conflicts'>(
    perms.hasPersonalRooms ? 'my_rooms' : 'explore',
  )
  const [statusFilter, setStatusFilter] = useState<string>('ALL')

  useEffect(() => {
    if (perms.hasPersonalRooms) {
      setActiveTab('my_rooms')
    } else {
      setActiveTab('explore')
    }
  }, [perms.hasPersonalRooms])

  const buildings = useCampusMapStore((s) => s.buildings)
  const floorsByBuilding = useCampusMapStore((s) => s.floorsByBuilding)
  const roomsByFloor = useCampusMapStore((s) => s.roomsByFloor)
  const myAssignments = useCampusMapStore((s) => s.myAssignments)
  const conflicts = useCampusMapStore((s) => s.conflicts)
  const periodId = useCampusMapStore((s) => s.periodId)
  const selectedBuildingId = useCampusMapStore((s) => s.selectedBuildingId)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)

  const selectBuilding = useCampusMapStore((s) => s.selectBuilding)
  const selectFloor = useCampusMapStore((s) => s.selectFloor)
  const selectRoom = useCampusMapStore((s) => s.selectRoom)
  const focusRoomHierarchy = useCampusMapStore((s) => s.focusRoomHierarchy)
  const focusMyAssignedRoom = useCampusMapStore((s) => s.focusMyAssignedRoom)
  const navigateToMyRoom = useCampusMapStore((s) => s.navigateToMyRoom)
  const setNavigationOpen = useCampusMapStore((s) => s.setNavigationOpen)
  const setResolvingConflict = useCampusMapStore((s) => s.setResolvingConflict)

  const selectedBuilding = buildings.find((b) => b.id === selectedBuildingId) ?? null
  const floors = selectedBuildingId ? floorsByBuilding[selectedBuildingId] ?? [] : []
  const rawRooms = selectedFloorId ? roomsByFloor[selectedFloorId] ?? [] : []

  const filteredRooms = rawRooms.filter((r) => {
    if (statusFilter === 'ALL') return true
    if (statusFilter === 'MY_ASSIGNED') return r.status?.assignmentState === 'ASSIGNED_TO_ME'
    if (statusFilter === 'AVAILABLE') return r.status?.scheduleState === 'FREE' && r.operationalStatus === 'ACTIVE'
    if (statusFilter === 'IN_USE')
      return r.status?.scheduleState === 'IN_USE_SCHEDULED' || r.status?.scheduleState === 'UPCOMING'
    if (statusFilter === 'CONFLICT') return Boolean(r.status?.hasConflict)
    return true
  })

  const filterChips = perms.canManageConflicts
    ? [
        { id: 'ALL', label: 'Tất cả' },
        { id: 'AVAILABLE', label: '✓ Trống' },
        { id: 'IN_USE', label: '● Có lịch' },
        { id: 'CONFLICT', label: '⚠ Xung đột' },
      ]
    : perms.hasPersonalRooms
      ? [
          { id: 'ALL', label: 'Tất cả' },
          { id: 'MY_ASSIGNED', label: '★ Của tôi' },
          { id: 'AVAILABLE', label: '✓ Trống' },
          { id: 'IN_USE', label: '● Có lịch' },
        ]
      : [
          { id: 'ALL', label: 'Tất cả' },
          { id: 'AVAILABLE', label: '✓ Trống' },
        ]

  return (
    <div className="flex h-full flex-col bg-white">
      {(perms.hasPersonalRooms || perms.canManageConflicts) && (
        <div
          className={`grid border-b border-slate-200 bg-slate-50/70 p-1.5 gap-1 ${
            perms.hasPersonalRooms && perms.canManageConflicts ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('explore')}
            className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
              activeTab === 'explore' ? 'bg-white text-orange-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Khám phá
          </button>

          {perms.hasPersonalRooms && (
            <button
              type="button"
              onClick={() => setActiveTab('my_rooms')}
              className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
                activeTab === 'my_rooms' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Star className="h-3.5 w-3.5" />
              Lịch của tôi
            </button>
          )}

          {perms.canManageConflicts && (
            <button
              type="button"
              onClick={() => setActiveTab('conflicts')}
              className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer ${
                activeTab === 'conflicts'
                  ? 'bg-amber-100 text-amber-950 shadow-sm'
                  : conflicts.length > 0
                    ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              Xung đột ({conflicts.length})
            </button>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* TAB: Lịch phòng cá nhân (Sinh viên & Giảng viên) */}
        {activeTab === 'my_rooms' && perms.hasPersonalRooms && (
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold text-slate-900">
              {perms.isStudent ? 'Phòng bảo vệ / thẩm định của tôi' : 'Phòng được phân công chấm / hướng dẫn'}
            </div>

            {myAssignments?.primaryAssignment && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void focusMyAssignedRoom()
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-2 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 cursor-pointer"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  Trỏ đến phòng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigateToMyRoom()
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-orange-500 px-2 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-600 cursor-pointer"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Chỉ đường đi
                </button>
              </div>
            )}

            {myAssignments?.teamCode && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-blue-900">
                  <Users className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                  <span className="truncate">
                    {myAssignments.teamCode} {myAssignments.teamName ? `— ${myAssignments.teamName}` : ''}
                  </span>
                </div>
                {myAssignments.projectTitle && (
                  <p className="mt-0.5 text-xs text-blue-800 leading-snug">
                    <strong>{myAssignments.projectCode}:</strong> {myAssignments.projectTitle}
                  </p>
                )}
                {myAssignments.supervisorName && (
                  <p className="mt-0.5 text-xs text-blue-700">GVHD: {myAssignments.supervisorName}</p>
                )}
              </div>
            )}

            {/* Empty / Unassigned Room State — Non-blocking Optional Mode! */}
            {!myAssignments || myAssignments.assignments.length === 0 ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-slate-700 space-y-2">
                <div className="font-extrabold text-sky-950">
                  {myAssignments?.userState === 'NO_GROUP'
                    ? 'Bạn chưa thuộc nhóm đồ án nào'
                    : 'Chưa có phòng được xếp lịch cho bạn'}
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  {!myAssignments?.roomSchedulingEnabled
                    ? 'Đợt đồ án hiện tại không bắt buộc xếp phòng (chế độ tùy chọn). Bạn vẫn có thể sử dụng toàn bộ bản đồ 3D để khám phá các tòa nhà và chỉ đường tới bất kỳ phòng nào.'
                    : 'Khi Bộ môn xếp phòng trên Room Planner, phòng bảo vệ của bạn sẽ tự động hiển thị ngay tại đây.'}
                </p>
                <div className="flex gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('explore')}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    Khám phá 3D
                  </button>
                  <button
                    type="button"
                    onClick={() => setNavigationOpen(true)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-50 cursor-pointer"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Thử chỉ đường
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {myAssignments.assignments.map((item) => {
                  const isSel = selectedRoomId === item.roomId
                  return (
                    <button
                      key={item.sessionKey}
                      type="button"
                      onClick={() => {
                        void focusRoomHierarchy(item.buildingId, item.floorId, item.roomId)
                      }}
                      className={`w-full rounded-xl border p-2.5 text-left transition cursor-pointer space-y-1.5 ${
                        isSel
                          ? 'border-orange-500 bg-orange-50 ring-1 ring-orange-400 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-1.5 py-0.5 text-xs font-extrabold text-white">
                          ★ {item.roomCode}
                        </span>
                        <span className="rounded bg-orange-100 px-1.5 py-0.5 text-xs font-bold text-orange-800">
                          {item.gateLabel}
                        </span>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 leading-snug line-clamp-2">
                        {item.projectCode} — {item.projectTitle}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-0.5">
                          <Calendar className="h-3 w-3 text-slate-400" /> {item.date}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-bold text-slate-800">
                          <Clock className="h-3 w-3 text-orange-500" /> {item.startTime}–{item.endTime}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500">
                        <span>
                          {item.buildingName} • Tầng {item.floorNumber}
                        </span>
                        <div className="flex gap-1">
                          {item.myRoles.map((r) => (
                            <span
                              key={r}
                              className={`rounded border px-1 py-0.2 text-xs font-bold ${getAipmsRoleLabel(r).className}`}
                            >
                              {getAipmsRoleLabel(r).short}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB: Xung đột lịch phòng (Cán bộ Bộ môn) */}
        {activeTab === 'conflicts' && perms.canManageConflicts && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-2.5 text-xs text-indigo-900 space-y-1.5">
              <div className="font-extrabold">Xử lý xung đột lịch phòng AI-PMS</div>
              <p className="text-xs text-indigo-700">
                Chọn <strong>Xử lý xung đột</strong> để chuyển nhanh sang phòng trống hoặc mở Room Planner đầy đủ.
              </p>
              <Link
                to={periodId ? `/academic/project-periods/${periodId}/room-planner` : '/academic/governance'}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <ExternalLink className="h-3 w-3" />
                Mở Room Planner đầy đủ
              </Link>
            </div>

            {conflicts.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center text-xs font-semibold text-emerald-800">
                ✓ Không có xung đột lịch phòng nào trong ngày được chọn.
              </div>
            ) : (
              conflicts.map((c) => (
                <div key={c.id} className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-amber-950">
                      ⚠ {c.roomCode} (Tòa {c.buildingCode} T{c.floorNumber})
                    </span>
                    <span className="text-xs font-mono text-amber-800">{c.date}</span>
                  </div>
                  <div className="space-y-1 text-xs text-amber-950">
                    <div className="rounded bg-white/80 px-2 py-1 border border-amber-200/70">
                      <strong>Lịch A ({c.sessionA.startTime}–{c.sessionA.endTime}):</strong> {c.sessionA.title}
                    </div>
                    <div className="rounded bg-white/80 px-2 py-1 border border-amber-200/70">
                      <strong>Lịch B ({c.sessionB.startTime}–{c.sessionB.endTime}):</strong> {c.sessionB.title}
                    </div>
                  </div>
                  <div className="flex gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        void focusRoomHierarchy(c.buildingId, c.floorId, c.roomId)
                      }}
                      className="flex-1 rounded-lg border border-amber-300 bg-white py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                    >
                      Xem phòng
                    </button>
                    <button
                      type="button"
                      onClick={() => setResolvingConflict(c)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-orange-500 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-orange-600 cursor-pointer"
                    >
                      <ArrowRightLeft className="h-3 w-3" />
                      Xử lý xung đột
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB: Khám phá Tòa nhà -> Tầng -> Phòng */}
        {activeTab === 'explore' && (
          <>
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <SlidersHorizontal className="h-3.5 w-3.5 text-orange-500" />
                Lọc nhanh phòng trên tầng
              </div>
              <div className="flex flex-wrap gap-1">
                {filterChips.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`rounded-md px-2 py-0.5 text-xs font-bold transition cursor-pointer ${
                      statusFilter === opt.id
                        ? 'bg-orange-500 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:border-orange-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Tòa nhà ({buildings.length})
                </h3>
                {selectedBuildingId && (
                  <button
                    type="button"
                    onClick={() => {
                      void selectBuilding(null)
                    }}
                    className="text-xs font-bold text-orange-600 hover:underline cursor-pointer"
                  >
                    Xem toàn trường
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {buildings.map((b) => {
                  const isSel = selectedBuildingId === b.id
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        void selectBuilding(b.id)
                      }}
                      className={`flex w-full items-center justify-between rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        isSel
                          ? 'border-orange-500 bg-orange-50/70 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-orange-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900">{b.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span>{b.designFloorCount} tầng</span>
                          <span>• {b.totalRooms} phòng</span>
                          {perms.hasPersonalRooms && b.myAssignedRoomCount > 0 && (
                            <span className="rounded bg-blue-100 px-1 font-bold text-blue-700">
                              ★ {b.myAssignedRoomCount}
                            </span>
                          )}
                          {perms.canManageConflicts && b.conflictRoomCount > 0 && (
                            <span className="rounded bg-amber-100 px-1 font-bold text-amber-800">
                              ⚠ {b.conflictRoomCount}
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className={`h-4 w-4 shrink-0 ${isSel ? 'text-orange-500' : 'text-slate-400'}`} />
                    </button>
                  )
                })}
              </div>
            </div>

            {selectedBuilding && (
              <div>
                <h3 className="mb-1.5 flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  <Layers className="h-3.5 w-3.5 text-orange-500" />
                  Tầng — Tòa {selectedBuilding.code} ({floors.length})
                </h3>
                <div className="grid grid-cols-3 gap-1.5">
                  {[...floors].reverse().map((f) => {
                    const isSel = selectedFloorId === f.id
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          void selectFloor(f.id)
                        }}
                        className={`relative flex flex-col items-center justify-center rounded-lg border py-1.5 px-1 text-center transition cursor-pointer ${
                          isSel
                            ? 'border-orange-500 bg-orange-500 text-white shadow-sm'
                            : perms.hasPersonalRooms && f.myAssignedCount > 0
                              ? 'border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300'
                        }`}
                      >
                        <span className="text-xs font-extrabold">T{f.floorNumber}</span>
                        <span className={`text-xs ${isSel ? 'text-orange-100' : 'text-slate-500'}`}>
                          {f.roomCount} phòng
                        </span>
                        {perms.hasPersonalRooms && f.myAssignedCount > 0 && (
                          <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white shadow">
                            ★
                          </span>
                        )}
                        {perms.canManageConflicts && f.conflictCount > 0 && (
                          <span className="absolute -top-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-xs font-black text-slate-900 shadow">
                            !
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {selectedFloorId && (
              <div>
                <h3 className="mb-1.5 flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  <MapPin className="h-3.5 w-3.5 text-orange-500" />
                  Phòng trên tầng ({filteredRooms.length})
                </h3>
                {filteredRooms.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 p-2.5 text-center text-xs text-slate-500">
                    Không có phòng nào khớp bộ lọc.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {filteredRooms.map((r) => {
                      const visual = resolveRoomVisualStyle(r.status)
                      const isSel = selectedRoomId === r.id
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            void selectRoom(r.id)
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl border p-2 text-left transition cursor-pointer ${
                            isSel
                              ? 'border-orange-500 bg-orange-50 ring-1 ring-orange-400'
                              : 'border-slate-200 bg-white hover:border-orange-300'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-xs font-extrabold text-white"
                                style={{ backgroundColor: visual.fillHex }}
                              >
                                {visual.shortIcon}
                              </span>
                              <span className="text-xs font-extrabold text-slate-900">{r.code}</span>
                            </div>
                            <p className="truncate text-xs text-slate-600 mt-0.5">{r.name}</p>
                          </div>
                          <div className="shrink-0 text-right text-xs font-bold text-slate-600">
                            {r.capacity} chỗ
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
