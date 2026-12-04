import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Box,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  GraduationCap,
  Navigation,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { campusMapApi } from '../api/campus-map.api'
import { useCampusMapStore } from '../store/useCampusMapStore'
import { getAipmsRoleLabel, getCampusRolePermissions, getCouncilRoleLabel } from '../utils/role-permissions'
import { resolveRoomVisualStyle } from '../utils/room-colors'
import { CampusAttendancePanel } from './CampusAttendancePanel'
import { CampusRoomImageGallery } from './CampusRoomImageGallery'

const EQUIPMENT_CATEGORY_VI: Record<string, string> = {
  DISPLAY: 'Trình chiếu',
  AUDIO: 'Âm thanh',
  COMPUTING: 'Máy tính',
  NETWORK: 'Mạng',
  HVAC: 'Điều hòa',
  FURNITURE: 'Nội thất',
  GENERAL: 'Chung',
}

const ROOM_TYPE_VI: Record<string, string> = {
  defense_room: 'Phòng Bảo vệ ĐATN',
  classroom: 'Phòng học',
  lecture_hall: 'Giảng đường',
  computer_lab: 'Phòng Lab Máy tính',
  exam_room: 'Phòng Thi & Thực hành',
  collaboration: 'Phòng Thảo luận / Hội thảo',
  meeting_room: 'Phòng Họp / Hội đồng',
  auditorium: 'Hội trường',
}

export const CampusRoomDetailPanel: React.FC = () => {
  const [addingEquip, setAddingEquip] = useState(false)
  const [eqName, setEqName] = useState('')
  const [eqCategory, setEqCategory] = useState('DISPLAY')
  const [eqQty, setEqQty] = useState(1)
  const [eqNotes, setEqNotes] = useState('')

  const [reportingEquipId, setReportingEquipId] = useState<number | null>(null)
  const [reportStatus, setReportStatus] = useState<'MAINTENANCE' | 'BROKEN'>('MAINTENANCE')
  const [reportNote, setReportNote] = useState('')
  const [eqBusy, setEqBusy] = useState(false)

  const overview = useCampusMapStore((s) => s.overview)
  const detail = useCampusMapStore((s) => s.selectedRoomDetail)
  const buildings = useCampusMapStore((s) => s.buildings)
  const conflicts = useCampusMapStore((s) => s.conflicts)
  const periodId = useCampusMapStore((s) => s.periodId)
  const selectedBuildingId = useCampusMapStore((s) => s.selectedBuildingId)

  const selectRoom = useCampusMapStore((s) => s.selectRoom)
  const selectFloor = useCampusMapStore((s) => s.selectFloor)
  const selectBuilding = useCampusMapStore((s) => s.selectBuilding)
  const openInteriorViewer = useCampusMapStore((s) => s.openInteriorViewer)
  const computeNavigationToRoom = useCampusMapStore((s) => s.computeNavigationToRoom)
  const setResolvingConflict = useCampusMapStore((s) => s.setResolvingConflict)
  const setAdminMode = useCampusMapStore((s) => s.setAdminMode)
  const setReferenceGalleryOpen = useCampusMapStore((s) => s.setReferenceGalleryOpen)
  const setMobileSheetOpen = useCampusMapStore((s) => s.setMobileSheetOpen)
  const refreshScopeData = useCampusMapStore((s) => s.refreshScopeData)
  const showToast = useCampusMapStore((s) => s.showToast)

  const perms = getCampusRolePermissions(overview?.actorRoles)

  if (!detail) {
    const bldg = buildings.find((b) => b.id === selectedBuildingId)
    if (bldg) {
      return (
        <div className="flex h-full flex-col overflow-y-auto bg-white p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-block rounded-full bg-orange-100 border border-orange-200 px-2.5 py-0.5 text-xs font-bold text-orange-800">
                Khuôn viên Đại học FPT Đà Nẵng
              </span>
              <h2 className="mt-1.5 text-sm font-extrabold text-slate-900">{bldg.name}</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                void selectBuilding(null)
              }}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              aria-label="Quay lại toàn cảnh trường"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{bldg.description}</p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Quy mô</div>
              <div className="text-base font-extrabold text-slate-900">{bldg.designFloorCount} tầng</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Tổng số phòng</div>
              <div className="text-base font-extrabold text-slate-900">{bldg.totalRooms} phòng</div>
            </div>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Chọn từng tầng ở thanh bên trái hoặc bấm nút <strong>Tách tầng</strong> phía dưới bản đồ để xem sơ đồ chi
            tiết phòng bảo vệ và lịch sử dụng từ AI-PMS.
          </p>
          <button
            type="button"
            onClick={() => setReferenceGalleryOpen(true)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-700 hover:border-orange-300 hover:text-orange-600 cursor-pointer"
          >
            Xem hình ảnh kiến trúc thực tế
          </button>
        </div>
      )
    }

    return (
      <div className="flex h-full flex-col overflow-y-auto bg-white p-4 space-y-3.5">
        <div>
          <span className="inline-block rounded-full bg-orange-100 border border-orange-200 px-2.5 py-0.5 text-xs font-bold text-orange-800">
            Đại học FPT — Phân hiệu Đà Nẵng
          </span>
          <h2 className="mt-2 text-sm font-extrabold text-slate-900">Bản đồ Campus 3D • AI-PMS</h2>
          <p className="mt-0.5 text-xs text-slate-500">{overview?.address}</p>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Chọn trực tiếp <strong>Tòa nhà Alpha</strong> hoặc <strong>Tòa nhà Gamma</strong> trên bản đồ 3D để khám phá
          từng tầng, xem lịch bảo vệ ĐATN / thẩm định R3 kế thừa trực tiếp từ AI-PMS, điểm danh hội đồng và nhận chỉ
          đường tới tận cửa phòng.
        </p>

        <div className="rounded-xl border border-orange-200/80 bg-orange-50/60 p-3 space-y-1.5 text-xs text-slate-700">
          <div className="font-extrabold text-orange-900">Chế độ tích hợp an toàn (Tùy chọn)</div>
          <p className="text-xs leading-relaxed text-slate-600">
            {overview?.roomSchedulingEnabledInActivePeriod
              ? 'Đợt đồ án hiện tại đang bật xếp phòng. Nhấn "Phòng của tôi" để tự động định vị phòng được phân công.'
              : 'Xếp phòng là tùy chọn trong hệ thống AI-PMS. Khi Bộ môn chưa xếp phòng, sinh viên & giảng viên vẫn có thể khám phá sơ đồ 3D và thử chỉ đường tự do.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReferenceGalleryOpen(true)}
          className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
        >
          Thư viện ảnh khuôn viên trường
        </button>
      </div>
    )
  }

  const room = detail.summary
  const visual = resolveRoomVisualStyle(room.status)
  const readiness = detail.equipmentReadiness

  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!eqName.trim()) return
    setEqBusy(true)
    try {
      await campusMapApi.addRoomEquipment(room.code, {
        name: eqName.trim(),
        category: eqCategory,
        quantity: Number(eqQty),
        status: 'WORKING',
        notes: eqNotes.trim(),
      })
      setEqName('')
      setEqQty(1)
      setEqNotes('')
      setAddingEquip(false)
      await refreshScopeData()
      showToast('success', `Đã thêm thiết bị mới vào phòng ${room.code}.`)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể thêm thiết bị.')
    } finally {
      setEqBusy(false)
    }
  }

  const handleSubmitEquipReport = async (equipmentId: number) => {
    setEqBusy(true)
    try {
      await campusMapApi.updateRoomEquipment(room.code, equipmentId, {
        status: reportStatus,
        notes: reportNote.trim() || 'Cần kiểm tra kỹ thuật trước giờ bảo vệ',
      })
      setReportingEquipId(null)
      setReportNote('')
      await refreshScopeData()
      showToast('info', `Đã ghi nhận báo lỗi thiết bị tại phòng ${room.code}.`)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể báo lỗi thiết bị.')
    } finally {
      setEqBusy(false)
    }
  }

  const handleMarkEquipWorking = async (equipmentId: number) => {
    setEqBusy(true)
    try {
      await campusMapApi.updateRoomEquipment(room.code, equipmentId, {
        status: 'WORKING',
        notes: 'Đã kiểm tra & khắc phục hoạt động ổn định',
      })
      await refreshScopeData()
      showToast('success', `Đã cập nhật thiết bị phòng ${room.code} về trạng thái tốt.`)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể cập nhật thiết bị.')
    } finally {
      setEqBusy(false)
    }
  }

  const handleDeleteEquip = async (equipmentId: number) => {
    setEqBusy(true)
    try {
      await campusMapApi.deleteRoomEquipment(room.code, equipmentId)
      await refreshScopeData()
      showToast('info', 'Đã xóa thiết bị khỏi danh mục phòng.')
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể xóa thiết bị.')
    } finally {
      setEqBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Header */}
      <div className="border-b border-slate-200 px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-extrabold text-white shadow-sm"
                style={{ backgroundColor: visual.fillHex }}
              >
                {visual.shortIcon} {room.code}
              </span>
              <span
                className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-xs font-bold ${
                  readiness.ready
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-rose-300 bg-rose-50 text-rose-700'
                }`}
              >
                {readiness.ready ? (
                  <>
                    <ShieldCheck className="h-3 w-3" /> Sẵn sàng thiết bị
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3" /> {readiness.brokenCount + readiness.maintenanceCount} lỗi thiết
                    bị
                  </>
                )}
              </span>
            </div>
            <h2 className="mt-1.5 text-sm font-extrabold text-slate-900 leading-snug">{room.name}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {detail.buildingName} • Tầng {room.floorNumber} • {room.capacity} chỗ •{' '}
              {ROOM_TYPE_VI[room.roomType] ?? room.roomType}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              void selectRoom(null)
              setMobileSheetOpen(false)
            }}
            aria-label="Đóng chi tiết phòng"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            <span className={`rounded border px-1.5 py-0.5 font-bold ${visual.badgeClass}`}>{visual.labelVi}</span>
            {room.status.userRolesInRoom.map((r) => {
              const m = getAipmsRoleLabel(r)
              return (
                <span key={r} className={`rounded border px-1.5 py-0.5 font-bold ${m.className}`}>
                  {m.label}
                </span>
              )
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              void selectFloor(room.floorId)
            }}
            className="inline-flex items-center gap-0.5 font-bold text-slate-500 hover:text-orange-600 cursor-pointer"
          >
            <ArrowLeft className="h-3 w-3" /> Tầng {room.floorNumber}
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {room.status.hasConflict && perms.canManageConflicts && (
          <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
            <div className="flex items-center gap-1.5 font-extrabold">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              Phòng {room.code} đang bị trùng lịch ({room.status.conflictCount} xung đột)
            </div>
            <button
              type="button"
              onClick={() => {
                const found = conflicts.find((c) => c.roomId === room.id || c.roomCode === room.code)
                if (found) setResolvingConflict(found)
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-orange-500 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-orange-600 cursor-pointer"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Xử lý xung đột ngay
            </button>
          </div>
        )}

        {/* Primary 3D Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              void computeNavigationToRoom(room.id)
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-3 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-orange-600 transition cursor-pointer"
          >
            <Navigation className="h-3.5 w-3.5" />
            Chỉ đường đến đây
          </button>

          <button
            type="button"
            onClick={() => openInteriorViewer(room.id)}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-slate-800 transition cursor-pointer"
          >
            <Box className="h-3.5 w-3.5" />
            {room.modelAssetUrl ? 'Xem nội thất 3D' : 'Xem sơ đồ 2D'}
          </button>
        </div>

        {/* Role-Scoped Management Shortcuts */}
        {(detail.canManageSchedule || detail.canEditSpatial) && (
          <div className="flex flex-wrap gap-2">
            {detail.canManageSchedule && (
              <Link
                to={periodId ? `/academic/project-periods/${periodId}/room-planner` : '/academic/governance'}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Xếp lịch trên Room Planner
              </Link>
            )}
            {detail.canEditSpatial && (
              <button
                type="button"
                onClick={() => setAdminMode(true)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-200 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
                Hiệu chỉnh 3D
              </button>
            )}
          </div>
        )}

        {/* AI-PMS Defense & Gate 3 Sessions */}
        <div>
          <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Lịch Bảo vệ & Thẩm định AI-PMS ({detail.sessions.length})
          </h3>

          {detail.sessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-center text-xs text-slate-500">
              Hiện chưa có lịch bảo vệ hoặc thẩm định trực tiếp nào tại phòng {room.code} trong ngày đã chọn.
            </div>
          ) : (
            <div className="space-y-2.5">
              {detail.sessions.map((s) => (
                <div
                  key={s.sessionKey}
                  className="rounded-xl border border-orange-200 bg-orange-50/45 p-3 text-xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-orange-500 px-1.5 py-0.5 text-xs font-extrabold text-white">
                      <GraduationCap className="h-3 w-3" />
                      {s.gateLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                      <Clock className="h-3.5 w-3.5 text-orange-500" />
                      {s.startTime} – {s.endTime}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                      <Calendar className="h-3 w-3" /> {s.date}
                    </span>
                  </div>

                  <div>
                    <p className="font-extrabold text-slate-900">
                      {s.projectCode} — {s.projectTitle}
                    </p>
                    {s.projectDescription && (
                      <p className="mt-1 rounded-lg bg-white/85 p-2 text-xs text-slate-600 leading-relaxed border border-orange-100 line-clamp-3">
                        {s.projectDescription}
                      </p>
                    )}
                  </div>

                  {(s.teamCode || s.groupMembers.length > 0) && (
                    <div className="rounded-lg border border-blue-200/80 bg-blue-50/60 p-2.5 space-y-1">
                      <div className="flex items-center justify-between text-xs font-extrabold text-blue-950">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-blue-600" />
                          {s.teamCode ?? 'Nhóm ĐATN'} {s.teamName ? `— ${s.teamName}` : ''}
                        </span>
                        <span className="text-xs font-bold text-blue-700">{s.groupMembers.length} SV</span>
                      </div>
                      {s.groupMembers.length > 0 && (
                        <ul className="space-y-0.5 text-xs text-slate-800">
                          {s.groupMembers.map((m) => (
                            <li key={m.userId} className="flex items-center justify-between gap-1">
                              <span>
                                • <strong>{m.fullName}</strong>{' '}
                                {m.studentCode && <span className="font-mono text-slate-500">({m.studentCode})</span>}
                              </span>
                              {m.isLeader && (
                                <span className="shrink-0 whitespace-nowrap rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-xs font-bold text-amber-900">
                                  Trưởng nhóm
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {s.supervisorName && (
                        <div className="border-t border-blue-200/60 pt-1 text-xs text-teal-900">
                          <strong>GV Hướng dẫn:</strong> {s.supervisorName}
                        </div>
                      )}
                    </div>
                  )}

                  {(s.committeeName || s.evaluators.length > 0) && (
                    <div className="rounded-lg border border-purple-200 bg-purple-50/70 p-2.5 space-y-1">
                      <div className="flex items-center gap-1 text-xs font-extrabold text-purple-950">
                        <UserCheck className="h-3.5 w-3.5 text-purple-600" />
                        {s.committeeName ?? 'Hội đồng / Giảng viên chấm'}
                      </div>
                      {s.evaluators.length > 0 && (
                        <ul className="space-y-0.5 text-xs text-purple-950">
                          {s.evaluators.map((ev) => (
                            <li key={`${ev.userId}-${ev.role}`} className="flex items-center justify-between gap-1">
                              <span>• {ev.fullName}</span>
                              <span className="rounded bg-white border border-purple-200 px-1.5 py-0.5 text-xs font-bold text-purple-800">
                                {getCouncilRoleLabel(ev.role)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Inline Council Room Attendance (skip for masked peer/admin sessions with projectId=0) */}
                  {s.projectId > 0 && <CampusAttendancePanel sessionKind={s.sessionKind} sessionId={s.sessionId} />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Equipment Management */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              <Wrench className="h-3 w-3 shrink-0" /> Thiết bị trong phòng ({detail.equipment.length})
            </h3>
            {detail.canManageEquipment && (
              <button
                type="button"
                onClick={() => setAddingEquip(!addingEquip)}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-0.5 rounded-lg bg-slate-900 px-2 py-1 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Thêm thiết bị
              </button>
            )}
          </div>

          {addingEquip && detail.canManageEquipment && (
            <form
              onSubmit={(e) => {
                void handleAddEquipment(e)
              }}
              className="mb-2 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 text-xs"
            >
              <input
                required
                value={eqName}
                onChange={(e) => setEqName(e.target.value)}
                placeholder="Tên thiết bị (VD: Bộ chuyển đổi HDMI 4K)"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={eqCategory}
                  onChange={(e) => setEqCategory(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1"
                >
                  {Object.entries(EQUIPMENT_CATEGORY_VI).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={eqQty}
                  onChange={(e) => setEqQty(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1"
                />
              </div>
              <input
                value={eqNotes}
                onChange={(e) => setEqNotes(e.target.value)}
                placeholder="Ghi chú tình trạng..."
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddingEquip(false)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-600 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={eqBusy}
                  className="rounded-lg bg-orange-500 px-3 py-1 font-bold text-white hover:bg-orange-600 cursor-pointer"
                >
                  Lưu thiết bị
                </button>
              </div>
            </form>
          )}

          {detail.equipment.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-center text-xs text-slate-500">
              Chưa khai báo danh mục thiết bị riêng cho phòng {room.code}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50">
              {detail.equipment.map((eq) => {
                const isIssue = eq.status !== 'WORKING'
                return (
                  <div key={eq.id} className="p-2.5 text-xs space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-bold text-slate-800">{eq.name}</span>
                          <span className="font-mono text-xs font-extrabold text-slate-600">×{eq.quantity}</span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          <span className="rounded bg-slate-200/80 px-1.5 py-0.2 text-xs font-semibold text-slate-600">
                            {EQUIPMENT_CATEGORY_VI[eq.category] ?? 'Chung'}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.2 text-xs font-bold ${
                              eq.status === 'WORKING'
                                ? 'bg-emerald-100 text-emerald-800'
                                : eq.status === 'MAINTENANCE'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {eq.status === 'WORKING'
                              ? 'Hoạt động tốt'
                              : eq.status === 'MAINTENANCE'
                                ? 'Cần bảo trì'
                                : 'Đang hỏng'}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {detail.canManageEquipment && isIssue && (
                          <button
                            type="button"
                            disabled={eqBusy}
                            onClick={() => {
                              void handleMarkEquipWorking(eq.id)
                            }}
                            className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="h-2.5 w-2.5" /> Đã sửa
                          </button>
                        )}
                        {detail.canReportEquipment && !isIssue && (
                          <button
                            type="button"
                            onClick={() => {
                              setReportingEquipId(eq.id)
                              setReportStatus('MAINTENANCE')
                              setReportNote('')
                            }}
                            className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            Báo lỗi
                          </button>
                        )}
                        {detail.canManageEquipment && (
                          <button
                            type="button"
                            disabled={eqBusy}
                            onClick={() => {
                              void handleDeleteEquip(eq.id)
                            }}
                            aria-label={`Xóa thiết bị ${eq.name}`}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {eq.notes && (
                      <p className="text-xs text-amber-900 bg-amber-50 rounded px-2 py-1 border border-amber-200/70">
                        {eq.notes}
                      </p>
                    )}

                    {reportingEquipId === eq.id && (
                      <div className="mt-1.5 space-y-1.5 rounded-lg border border-amber-300 bg-white p-2">
                        <div className="flex gap-1.5">
                          <select
                            value={reportStatus}
                            onChange={(e) => setReportStatus(e.target.value as 'MAINTENANCE' | 'BROKEN')}
                            className="rounded border border-slate-200 px-1.5 py-1 text-xs font-semibold"
                          >
                            <option value="MAINTENANCE">Cần bảo trì</option>
                            <option value="BROKEN">Hỏng hoàn toàn</option>
                          </select>
                          <input
                            value={reportNote}
                            onChange={(e) => setReportNote(e.target.value)}
                            placeholder="Mô tả lỗi thiết bị..."
                            className="flex-1 rounded border border-slate-200 px-2 py-1 text-xs"
                          />
                        </div>
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setReportingEquipId(null)}
                            className="rounded border border-slate-200 px-2 py-0.5 text-xs cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={eqBusy}
                            onClick={() => {
                              void handleSubmitEquipReport(eq.id)
                            }}
                            className="rounded bg-amber-600 px-2 py-0.5 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
                          >
                            Gửi báo lỗi
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Room Images */}
        <div>
          <h3 className="mb-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Hình ảnh phòng ({detail.images.length})
          </h3>
          <CampusRoomImageGallery
            roomCode={room.code}
            images={detail.images}
            onOpenCampusReferences={() => setReferenceGalleryOpen(true)}
          />
        </div>
      </div>
    </div>
  )
}
