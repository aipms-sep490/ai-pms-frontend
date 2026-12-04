import React from 'react'
import { Info } from 'lucide-react'
import { useCampusMapStore } from '../store/useCampusMapStore'
import { getCampusRolePermissions } from '../utils/role-permissions'
import { CAMPUS_ROOM_LEGEND } from '../utils/room-colors'

export const CampusRoomLegend: React.FC = () => {
  const overview = useCampusMapStore((s) => s.overview)
  const perms = getCampusRolePermissions(overview?.actorRoles)
  const visibleLegend = CAMPUS_ROOM_LEGEND.filter((item) => {
    if (item.key === 'CONFLICT' && !perms.canManageConflicts) return false
    if (item.key === 'MY_ASSIGNED' && !perms.hasPersonalRooms) return false
    return true
  })

  return (
    <div
      className="rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur"
      aria-label="Chú giải trạng thái phòng"
    >
      <div className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-800">
        Chú giải màu & biểu tượng phòng
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {visibleLegend.map((item) => (
          <div key={item.key} className="flex items-center gap-1.5 text-xs text-slate-700">
            <span
              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-xs font-extrabold text-white border"
              style={{ backgroundColor: item.fillHex, borderColor: item.borderHex }}
              aria-hidden="true"
            >
              {item.shortIcon}
            </span>
            <span className="truncate font-medium">{item.labelVi}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 flex items-start gap-1 border-t border-slate-100 pt-1.5 text-xs text-slate-500 leading-snug">
        <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
        <span>
          Trạng thái lịch đồng bộ trực tiếp từ hệ thống <strong>AI-PMS</strong> (Gate 3 & Gate 4).
        </span>
      </p>
    </div>
  )
}
