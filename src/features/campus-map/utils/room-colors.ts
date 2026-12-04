import type { CampusRoomStatusDto } from '../types/campus-map.types'

export interface RoomVisualStyle {
  key: 'CONFLICT' | 'UNAVAILABLE' | 'MY_ASSIGNED' | 'IN_USE' | 'UPCOMING' | 'AVAILABLE'
  fillHex: string
  emissiveHex: string
  borderHex: string
  badgeClass: string
  shortIcon: string
  labelVi: string
}

export const CAMPUS_ROOM_LEGEND: RoomVisualStyle[] = [
  {
    key: 'AVAILABLE',
    fillHex: '#10b981',
    emissiveHex: '#059669',
    borderHex: '#047857',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    shortIcon: '✓',
    labelVi: 'Trống / Khả dụng',
  },
  {
    key: 'MY_ASSIGNED',
    fillHex: '#2563eb',
    emissiveHex: '#1e4fd6',
    borderHex: '#1d3ea8',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
    shortIcon: '★',
    labelVi: 'Phòng của tôi',
  },
  {
    key: 'IN_USE',
    fillHex: '#ef4444',
    emissiveHex: '#dc2626',
    borderHex: '#b91c1c',
    badgeClass: 'bg-red-100 text-red-800 border-red-300',
    shortIcon: '●',
    labelVi: 'Đang diễn ra lịch chấm',
  },
  {
    key: 'UPCOMING',
    fillHex: '#f97316',
    emissiveHex: '#ea580c',
    borderHex: '#c4440e',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
    shortIcon: '◷',
    labelVi: 'Sắp diễn ra lịch bảo vệ',
  },
  {
    key: 'CONFLICT',
    fillHex: '#eab308',
    emissiveHex: '#ca8a04',
    borderHex: '#a16207',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-400',
    shortIcon: '⚠',
    labelVi: 'Xung đột lịch phòng',
  },
  {
    key: 'UNAVAILABLE',
    fillHex: '#64748b',
    emissiveHex: '#4b5563',
    borderHex: '#334155',
    badgeClass: 'bg-slate-200 text-slate-700 border-slate-300',
    shortIcon: '⊘',
    labelVi: 'Bảo trì / Ngừng dùng',
  },
]

export function resolveRoomVisualStyle(status?: CampusRoomStatusDto | null): RoomVisualStyle {
  if (!status) return CAMPUS_ROOM_LEGEND[0]
  if (status.hasConflict) return CAMPUS_ROOM_LEGEND[4]
  if (status.operationalState === 'MAINTENANCE' || status.operationalState === 'INACTIVE') {
    return CAMPUS_ROOM_LEGEND[5]
  }
  if (status.assignmentState === 'ASSIGNED_TO_ME') return CAMPUS_ROOM_LEGEND[1]
  if (status.scheduleState === 'IN_USE_SCHEDULED') return CAMPUS_ROOM_LEGEND[2]
  if (status.scheduleState === 'UPCOMING') return CAMPUS_ROOM_LEGEND[3]
  return CAMPUS_ROOM_LEGEND[0]
}
