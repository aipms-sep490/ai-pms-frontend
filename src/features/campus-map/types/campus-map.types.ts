export type RouteProfile = 'fastest' | 'accessible' | 'covered'

export type StepManeuver =
  | 'START'
  | 'STRAIGHT'
  | 'LEFT'
  | 'RIGHT'
  | 'ELEVATOR_UP'
  | 'ELEVATOR_DOWN'
  | 'STAIRS_UP'
  | 'STAIRS_DOWN'
  | 'SKYBRIDGE'
  | 'ARRIVE'

export interface CampusReferencePhotoDto {
  id: string
  url: string
  title: string
  source: string
  status: string
  note: string
}

export interface CampusSemesterOptionDto {
  id: number
  code: string
  name: string
  isActive: boolean
}

export interface CampusPeriodOptionDto {
  id: number
  semesterId: number
  code: string
  name: string
  periodType: string
  enableDefenseRoomScheduling: boolean
}

export interface CampusDepartmentOptionDto {
  id: number
  code: string
  name: string
}

export interface CampusOverviewDto {
  campusId: string
  code: string
  name: string
  address: string
  timezone: string
  todayHoChiMinh: string
  roomSchedulingEnabledInActivePeriod: boolean
  actorRoles: string[]
  actorFullName: string
  actorEmail: string | null
  actorDepartmentId: number | null
  semesters: CampusSemesterOptionDto[]
  periods: CampusPeriodOptionDto[]
  departments: CampusDepartmentOptionDto[]
  referencePhotos: CampusReferencePhotoDto[]
  dataDisclaimer: string
}

export interface CampusBuildingDto {
  id: string
  code: string
  name: string
  description: string
  designFloorCount: number
  position: [number, number, number]
  rotationY: number
  footprint: [number, number]
  height: number
  modelNodeId: string
  verificationStatus: string
  totalRooms: number
  activeRooms: number
  myAssignedRoomCount: number
  conflictRoomCount: number
  scheduledRoomCount: number
}

export interface CampusCorridorDto {
  id: string
  x: number
  z: number
  width: number
  depth: number
  label: string
}

export interface CampusLandmarkDto {
  id: string
  type: 'elevator' | 'stairs' | 'restroom' | 'atrium' | 'skybridge' | 'waiting_area' | string
  label: string
  x: number
  z: number
  width: number
  depth: number
}

export interface CampusFloorDto {
  id: string
  buildingId: string
  buildingCode: string
  floorNumber: number
  code: string
  name: string
  elevationM: number
  floorHeightM: number
  slabOffsetX: number
  slabOffsetZ: number
  slabW: number
  slabD: number
  hasAtrium: boolean
  isGreenTerrace: boolean
  facadeStyle: string
  modelNodeId: string
  verificationStatus: string
  corridors: CampusCorridorDto[]
  landmarks: CampusLandmarkDto[]
  roomCount: number
  myAssignedCount: number
  conflictCount: number
  scheduledCount: number
}

export interface CampusRoomStatusDto {
  operationalState: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE' | string
  scheduleState: 'FREE' | 'UPCOMING' | 'IN_USE_SCHEDULED' | 'COMPLETED' | string
  assignmentState: 'ASSIGNED_TO_ME' | 'ASSIGNED_TO_OTHER' | 'NONE' | string
  hasConflict: boolean
  conflictCount: number
  userRolesInRoom: string[]
  activeScheduleCount: number
}

export interface CampusRoomSummaryDto {
  id: string
  dbRoomId: number | null
  floorId: string
  buildingId: string
  buildingCode: string
  floorNumber: number
  code: string
  name: string
  roomType: string
  capacity: number
  operationalStatus: string
  roomClusterType: string | null
  position: [number, number, number]
  dimensions: [number, number, number]
  rotationY: number
  doorOffset: [number, number]
  modelNodeId: string
  modelAssetCode: string | null
  modelAssetUrl: string | null
  verificationStatus: string
  sourceReference: string
  imageCount: number
  version: number
  status: CampusRoomStatusDto
}

export interface CampusGroupMemberDto {
  userId: number
  fullName: string
  studentCode: string | null
  isLeader: boolean
}

export interface CampusEvaluatorMemberDto {
  userId: number
  fullName: string
  role: string
}

export interface CampusSessionCardDto {
  sessionKey: string
  sessionKind: 'DEFENSE' | 'GATE3' | string
  sessionId: number
  projectId: number
  projectCode: string
  projectTitle: string
  projectDescription: string | null
  teamCode: string | null
  teamName: string | null
  supervisorName: string | null
  committeeName: string | null
  gateCode: string
  gateLabel: string
  date: string
  startTime: string
  endTime: string
  startAtIso: string
  endAtIso: string
  status: string
  concurrencyToken: string
  isAssignedToCurrentUser: boolean
  currentUserRoles: string[]
  groupMembers: CampusGroupMemberDto[]
  evaluators: CampusEvaluatorMemberDto[]
}

export interface CampusEquipmentItemDto {
  id: number
  roomCode: string
  name: string
  category: string
  quantity: number
  status: 'WORKING' | 'MAINTENANCE' | 'BROKEN' | string
  notes: string
  lastCheckedAt: string | null
}

export interface CampusEquipmentReadinessDto {
  ready: boolean
  workingCount: number
  maintenanceCount: number
  brokenCount: number
  issues: string[]
}

export interface CampusRoomImageDto {
  id: number
  roomCode: string
  url: string
  caption: string
  cameraAngle: string
  sourceReference: string
  verificationStatus: string
  is360Equirectangular: boolean
  createdAt: string
}

export interface CampusRoomDetailDto {
  summary: CampusRoomSummaryDto
  buildingName: string
  floorName: string
  sessions: CampusSessionCardDto[]
  equipment: CampusEquipmentItemDto[]
  equipmentReadiness: CampusEquipmentReadinessDto
  images: CampusRoomImageDto[]
  canManageSchedule: boolean
  canReportEquipment: boolean
  canManageEquipment: boolean
  canEditSpatial: boolean
}

export interface CampusSearchRoomHitDto {
  id: string
  dbRoomId: number | null
  code: string
  name: string
  roomType: string
  capacity: number
  operationalStatus: string
  floorId: string
  floorNumber: number
  buildingId: string
  buildingCode: string
  buildingName: string
  has3DInterior: boolean
  status: CampusRoomStatusDto
}

export interface CampusMyAssignmentItemDto {
  sessionKey: string
  sessionKind: string
  sessionId: number
  roomId: string
  roomCode: string
  roomName: string
  buildingId: string
  buildingCode: string
  buildingName: string
  floorId: string
  floorNumber: number
  projectId: number
  projectCode: string
  projectTitle: string
  teamCode: string | null
  committeeName: string | null
  supervisorName: string | null
  gateLabel: string
  date: string
  startTime: string
  endTime: string
  status: string
  myRoles: string[]
  groupMembers: CampusGroupMemberDto[]
}

export interface CampusMyAssignmentsDto {
  userState: 'HAS_ASSIGNMENTS' | 'NO_GROUP' | 'NO_ASSIGNED_ROOM' | 'NO_ASSIGNMENTS' | string
  roomSchedulingEnabled: boolean
  teamCode: string | null
  teamName: string | null
  projectCode: string | null
  projectTitle: string | null
  supervisorName: string | null
  assignments: CampusMyAssignmentItemDto[]
  primaryAssignment: CampusMyAssignmentItemDto | null
}

export interface CampusConflictSessionRefDto {
  sessionKey: string
  sessionKind: string
  sessionId: number
  title: string
  projectCode: string
  startTime: string
  endTime: string
  concurrencyToken: string
}

export interface CampusSuggestedFreeRoomDto {
  id: string
  dbRoomId: number
  code: string
  name: string
  capacity: number
  buildingCode: string
  floorNumber: number
}

export interface CampusConflictItemDto {
  id: string
  roomId: string
  dbRoomId: number | null
  roomCode: string
  roomName: string
  buildingId: string
  buildingCode: string
  floorId: string
  floorNumber: number
  date: string
  sessionA: CampusConflictSessionRefDto
  sessionB: CampusConflictSessionRefDto
  suggestedFreeRooms: CampusSuggestedFreeRoomDto[]
}

export interface CampusNavStartPointDto {
  id: string
  code: string
  label: string
  nodeType: string
  buildingId: string | null
  floorId: string | null
  roomId: string | null
  roomCode: string | null
  qrCode: string | null
  position: [number, number, number]
  isAccessible: boolean
}

export interface CampusNavStepDto {
  stepNumber: number
  nodeId: string
  label: string
  nodeType: string
  buildingId: string | null
  floorId: string | null
  edgeTypeFromPrev: string | null
  maneuver: StepManeuver | string
  distanceFromPrevM: number
  instruction: string
  position: [number, number, number]
}

export interface CampusNavAlternativeDto {
  profile: RouteProfile
  label: string
  badge: string
  totalDistanceM: number
  estimatedMinutes: number
  estimatedSeconds: number
  usedElevator: boolean
  usedSkybridge: boolean
}

export interface CampusRouteResultDto {
  found: boolean
  algorithm: 'astar' | 'dijkstra' | string
  routeProfile: RouteProfile | string
  totalDistanceM: number
  estimatedMinutes: number
  estimatedSeconds: number
  floorTransitions: number
  usedElevator: boolean
  usedSkybridge: boolean
  startNodeLabel: string | null
  targetNodeLabel: string | null
  steps: CampusNavStepDto[]
  pathPoints: CampusNavStepDto[]
  alternatives: CampusNavAlternativeDto[]
  reason?: string | null
}

export interface CampusNavigationResponseDto {
  startPoints: CampusNavStartPointDto[]
  route: CampusRouteResultDto | null
}

export interface CampusAttendeeRowDto {
  userId: number
  fullName: string
  studentCode: string | null
  isLeader: boolean
  councilRole: string | null
  attendeeType: string
  status: 'PENDING' | 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED' | string
  checkedInAt: string | null
  note: string
}

export interface CampusAttendanceRosterDto {
  sessionKind: string
  sessionId: number
  roomCode: string
  canMarkAttendance: boolean
  summary: {
    totalStudents: number
    presentStudents: number
    lateStudents: number
    absentStudents: number
    totalCouncil: number
    presentCouncil: number
    quorumRequired: number
    quorumMet: boolean
  }
  councilAttendees: CampusAttendeeRowDto[]
  studentAttendees: CampusAttendeeRowDto[]
}

export interface LiveUserPosition {
  x: number
  y: number
  z: number
  floorId: string | null
  buildingId: string | null
  headingDeg: number | null
  accuracyM?: number
  source: 'gps' | 'qr' | 'room' | 'simulated' | 'ble'
  label: string
}
