import { httpDelete, httpGet, httpPatch, httpPost, httpPut } from '../../../services/http/http-client'
import type {
  CampusAttendanceRosterDto,
  CampusBuildingDto,
  CampusConflictItemDto,
  CampusEquipmentItemDto,
  CampusFloorDto,
  CampusMyAssignmentsDto,
  CampusNavigationResponseDto,
  CampusOverviewDto,
  CampusRoomDetailDto,
  CampusRoomImageDto,
  CampusRoomSummaryDto,
  CampusSearchRoomHitDto,
} from '../types/campus-map.types'

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      qs.set(k, String(v))
    }
  })
  const str = qs.toString()
  return str ? `?${str}` : ''
}

export const campusMapApi = {
  getOverview: () => httpGet<CampusOverviewDto>('/campus-map/overview'),

  getBuildings: (params: { semesterId?: number | null; periodId?: number | null; date?: string | null }) =>
    httpGet<CampusBuildingDto[]>(`/campus-map/buildings${buildQuery(params)}`),

  getFloors: (buildingId: string, params: { semesterId?: number | null; periodId?: number | null; date?: string | null }) =>
    httpGet<CampusFloorDto[]>(`/campus-map/buildings/${encodeURIComponent(buildingId)}/floors${buildQuery(params)}`),

  getFloorRooms: (floorId: string, params: { semesterId?: number | null; periodId?: number | null; date?: string | null }) =>
    httpGet<CampusRoomSummaryDto[]>(`/campus-map/floors/${encodeURIComponent(floorId)}/rooms${buildQuery(params)}`),

  getRoomDetail: (roomIdOrCode: string, params: { semesterId?: number | null; periodId?: number | null; date?: string | null }) =>
    httpGet<CampusRoomDetailDto>(`/campus-map/rooms/${encodeURIComponent(roomIdOrCode)}${buildQuery(params)}`),

  searchRooms: (params: { q?: string; building?: string; semesterId?: number | null; periodId?: number | null; date?: string | null }) =>
    httpGet<CampusSearchRoomHitDto[]>(`/campus-map/rooms/search${buildQuery(params)}`),

  getMyAssignments: (params: { semesterId?: number | null; periodId?: number | null }) =>
    httpGet<CampusMyAssignmentsDto>(`/campus-map/my-assignments${buildQuery(params)}`),

  getConflicts: (params: { date?: string | null; periodId?: number | null }) =>
    httpGet<CampusConflictItemDto[]>(`/campus-map/conflicts${buildQuery(params)}`),

  resolveConflict: (payload: {
    sessionKind: string
    sessionId: number
    action: 'move_room' | 'cancel'
    targetDbRoomId?: number | null
    concurrencyToken?: string | null
    reason?: string | null
  }) => httpPost<{ message: string }>('/campus-map/conflicts/resolve', payload),

  getNavigation: (params: {
    startNodeId?: string
    startRoomId?: string
    startQr?: string
    startX?: number
    startZ?: number
    targetRoomId?: string
    routeProfile?: string
    algorithm?: string
  }) => httpGet<CampusNavigationResponseDto>(`/campus-map/navigation${buildQuery(params)}`),

  getSessionAttendance: (sessionKind: string, sessionId: number) =>
    httpGet<CampusAttendanceRosterDto>(`/campus-map/sessions/${encodeURIComponent(sessionKind)}/${sessionId}/attendance`),

  markSessionAttendance: (
    sessionKind: string,
    sessionId: number,
    entries: Array<{ userId: number; attendeeType: string; status: string; note?: string }>,
  ) => httpPut<CampusAttendanceRosterDto>(`/campus-map/sessions/${encodeURIComponent(sessionKind)}/${sessionId}/attendance`, { entries }),

  addRoomEquipment: (roomIdOrCode: string, payload: { name: string; category: string; quantity: number; status?: string; notes?: string }) =>
    httpPost<CampusEquipmentItemDto>(`/campus-map/rooms/${encodeURIComponent(roomIdOrCode)}/equipment`, payload),

  updateRoomEquipment: (
    roomIdOrCode: string,
    equipmentId: number,
    payload: { name?: string; category?: string; quantity?: number; status?: string; notes?: string },
  ) => httpPatch<CampusEquipmentItemDto>(`/campus-map/rooms/${encodeURIComponent(roomIdOrCode)}/equipment/${equipmentId}`, payload),

  deleteRoomEquipment: (roomIdOrCode: string, equipmentId: number) =>
    httpDelete<void>(`/campus-map/rooms/${encodeURIComponent(roomIdOrCode)}/equipment/${equipmentId}`),

  adminSaveRoomSpatial: (
    roomIdOrCode: string,
    payload: {
      roomType?: string
      posX?: number
      posZ?: number
      width?: number
      depth?: number
      doorX?: number
      doorZ?: number
      modelAssetCode?: string
      verificationStatus?: string
      sourceReference?: string
    },
  ) => httpPut<CampusRoomSummaryDto>(`/campus-map/admin/rooms/${encodeURIComponent(roomIdOrCode)}/spatial`, payload),

  adminAddRoomImage: (
    roomIdOrCode: string,
    payload: {
      url: string
      caption: string
      cameraAngle?: string
      sourceReference?: string
      verificationStatus?: string
      is360Equirectangular?: boolean
    },
  ) => httpPost<CampusRoomImageDto>(`/campus-map/admin/rooms/${encodeURIComponent(roomIdOrCode)}/images`, payload),

  adminDeleteRoomImage: (roomIdOrCode: string, imageId: number) =>
    httpDelete<void>(`/campus-map/admin/rooms/${encodeURIComponent(roomIdOrCode)}/images/${imageId}`),
}
