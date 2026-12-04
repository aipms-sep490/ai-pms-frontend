import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CampusAttendancePanel } from '../components/CampusAttendancePanel'
import { CampusAdminSpatialPanel } from '../components/CampusAdminSpatialPanel'
import { CampusRoomDetailPanel } from '../components/CampusRoomDetailPanel'
import { CampusSidebar } from '../components/CampusSidebar'
import { CampusFloorPlan2D } from '../components/CampusFloorPlan2D'
import { useCampusMapStore } from '../store/useCampusMapStore'
import { campusMapApi } from '../api/campus-map.api'
import { getCouncilRoleLabel } from '../utils/role-permissions'
import type { CampusOverviewDto, CampusRoomDetailDto } from '../types/campus-map.types'

const baseOverview: CampusOverviewDto = {
  campusId: 'campus-fpt-dn',
  code: 'FPTU-DN',
  name: 'Đại học FPT — Phân hiệu Đà Nẵng',
  address: 'Khu đô thị công nghệ FPT Đà Nẵng',
  timezone: 'Asia/Ho_Chi_Minh',
  todayHoChiMinh: '2026-12-04',
  roomSchedulingEnabledInActivePeriod: true,
  actorRoles: ['DEPARTMENT_STAFF'],
  actorFullName: 'Cán bộ Bộ môn SE',
  actorEmail: 'staff@fpt.local',
  actorDepartmentId: 1,
  semesters: [{ id: 1, code: 'FA26', name: 'Fall 2026', isActive: true }],
  periods: [{ id: 4, semesterId: 1, code: 'FA26-CAP', name: 'Đợt FA26', periodType: 'EVALUATION', EnableDefenseRoomScheduling: true } as never],
  departments: [{ id: 1, code: 'SE', name: 'Kỹ thuật phần mềm' }],
  referencePhotos: [],
  dataDisclaimer: 'Demo',
}

const sampleDetail: CampusRoomDetailDto = {
  summary: {
    id: 'db-1',
    dbRoomId: 1,
    floorId: 'floor-alpha-03',
    buildingId: 'bldg-alpha',
    buildingCode: 'ALPHA',
    floorNumber: 3,
    code: 'AL-301',
    name: 'Phòng IT (AL-301)',
    roomType: 'exam_room',
    capacity: 25,
    operationalStatus: 'ACTIVE',
    roomClusterType: 'IT',
    position: [-10.8, 0, -5.2],
    dimensions: [5.4, 3.1, 5.8],
    rotationY: 0,
    doorOffset: [2.7, 0],
    modelNodeId: 'NODE_AL-301',
    modelAssetCode: 'GLB_DEFENSE_ROOM_V1',
    modelAssetUrl: '/assets/campus-3d/models/rooms/defense_room.glb',
    verificationStatus: 'verified',
    sourceReference: 'AI-PMS',
    imageCount: 0,
    version: 1,
    status: {
      operationalState: 'ACTIVE',
      scheduleState: 'UPCOMING',
      assignmentState: 'ASSIGNED_TO_ME',
      hasConflict: false,
      conflictCount: 0,
      userRolesInRoom: ['COUNCIL_MEMBER'],
      activeScheduleCount: 1,
    },
  },
  buildingName: 'Tòa nhà Alpha',
  floorName: 'Tầng 3',
  sessions: [
    {
      sessionKey: 'DEFENSE-10',
      sessionKind: 'DEFENSE',
      sessionId: 10,
      projectId: 99,
      projectCode: 'SEP490-G01',
      projectTitle: 'Hệ thống AI-PMS',
      projectDescription: 'Mô tả đồ án',
      teamCode: 'SE26-G01',
      teamName: 'Nhóm G01',
      supervisorName: 'TS. Nguyễn Hướng Dẫn',
      committeeName: 'Hội đồng SE-01',
      gateCode: 'DEFENSE',
      gateLabel: 'Bảo vệ Đồ án (Gate 4)',
      date: '2026-12-04',
      startTime: '09:00',
      endTime: '10:00',
      startAtIso: '2026-12-04T09:00:00+07:00',
      endAtIso: '2026-12-04T10:00:00+07:00',
      status: 'SCHEDULED',
      concurrencyToken: 'tok-1',
      isAssignedToCurrentUser: true,
      currentUserRoles: ['COUNCIL_MEMBER'],
      groupMembers: [{ userId: 101, fullName: 'Nguyễn Minh SV', studentCode: 'DE180001', isLeader: true }],
      evaluators: [
        { userId: 201, fullName: 'TS. Chủ Tọa', role: 'CHAIR' },
        { userId: 202, fullName: 'ThS. Thư Ký', role: 'SECRETARY' },
        { userId: 203, fullName: 'TS. Ủy Viên', role: 'MEMBER' },
      ],
    },
  ],
  equipment: [
    { id: 1, roomCode: 'AL-301', name: 'Switch Gigabit', category: 'NETWORK', quantity: 2, status: 'WORKING', notes: '', lastCheckedAt: null },
  ],
  equipmentReadiness: { ready: true, workingCount: 1, maintenanceCount: 0, brokenCount: 0, issues: [] },
  images: [],
  canManageSchedule: true,
  canReportEquipment: true,
  canManageEquipment: true,
  canEditSpatial: false,
}

describe('Campus Map UI Components & Core AI-PMS Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useCampusMapStore.setState({
      overview: baseOverview,
      buildings: [],
      floorsByBuilding: {},
      roomsByFloor: {},
      myAssignments: null,
      conflicts: [],
      periodId: 4,
      selectedBuildingId: 'bldg-alpha',
      selectedFloorId: 'floor-alpha-03',
      selectedRoomId: 'db-1',
      selectedRoomDetail: sampleDetail,
      adminMode: false,
    })
  })

  it('localizes council roles cleanly into Vietnamese', () => {
    expect(getCouncilRoleLabel('CHAIR')).toBe('Chủ tọa')
    expect(getCouncilRoleLabel('SECRETARY')).toBe('Thư ký')
    expect(getCouncilRoleLabel('MEMBER')).toBe('Ủy viên')
    expect(getCouncilRoleLabel('REVIEWER')).toBe('Phản biện')
  })

  it('renders RoomDetailPanel with localized council roles, room type, network category, and Room Planner link', async () => {
    vi.spyOn(campusMapApi, 'getSessionAttendance').mockResolvedValue({
      sessionKind: 'DEFENSE',
      sessionId: 10,
      roomCode: 'AL-301',
      canMarkAttendance: true,
      summary: {
        totalStudents: 1,
        presentStudents: 0,
        lateStudents: 0,
        absentStudents: 1,
        totalCouncil: 3,
        presentCouncil: 1,
        quorumRequired: 2,
        quorumMet: false,
      },
      councilAttendees: [
        { userId: 201, fullName: 'TS. Chủ Tọa', studentCode: null, isLeader: false, councilRole: 'CHAIR', attendeeType: 'COUNCIL_MEMBER', status: 'PRESENT', checkedInAt: '09:05', note: '' },
      ],
      studentAttendees: [
        { userId: 101, fullName: 'Nguyễn Minh SV', studentCode: 'DE180001', isLeader: true, councilRole: null, attendeeType: 'STUDENT', status: 'ABSENT', checkedInAt: '08:55', note: 'Vắng bảo vệ (AI-PMS): Báo ốm có giấy' },
      ],
    })

    render(
      <MemoryRouter>
        <CampusRoomDetailPanel />
      </MemoryRouter>,
    )

    expect(screen.getByText(/Phòng Thi & Thực hành/)).toBeDefined()
    expect(screen.getByText('Chủ tọa')).toBeDefined()
    expect(screen.getByText('Thư ký')).toBeDefined()
    expect(screen.getByText('Ủy viên')).toBeDefined()
    expect(screen.getByRole('link', { name: /Xếp lịch trên Room Planner/ })).toBeDefined()

    // Attendance check-in time ("09:05") and synced core AI-PMS absence note render properly
    await waitFor(() => {
      expect(screen.getByText(/• 09:05/)).toBeDefined()
      expect(screen.getByText(/Vắng bảo vệ \(AI-PMS\): Báo ốm có giấy/)).toBeDefined()
    })
  })

  it('skips fetching attendance when session card is masked (projectId = 0)', () => {
    const spy = vi.spyOn(campusMapApi, 'getSessionAttendance')
    useCampusMapStore.setState({
      selectedRoomDetail: {
        ...sampleDetail,
        sessions: [{ ...sampleDetail.sessions[0], projectId: 0, projectCode: 'ĐÃ ĐẶT LỊCH', groupMembers: [], evaluators: [] }],
      },
    })

    render(
      <MemoryRouter>
        <CampusRoomDetailPanel />
      </MemoryRouter>,
    )

    expect(spy).not.toHaveBeenCalled()
  })

  it('renders canonical _V1 GLB asset options in CampusAdminSpatialPanel', () => {
    useCampusMapStore.setState({
      overview: { ...baseOverview, actorRoles: ['ADMIN'] },
      adminMode: true,
    })

    render(<CampusAdminSpatialPanel />)

    expect(screen.getByRole('option', { name: /GLB_DEFENSE_ROOM_V1/ })).toBeDefined()
    expect(screen.getByRole('option', { name: /GLB_CLASSROOM_V1/ })).toBeDefined()
    expect(screen.getByRole('option', { name: /GLB_COMPUTER_LAB_V1/ })).toBeDefined()
    expect(screen.getByRole('option', { name: /GLB_EXAM_ROOM_V1/ })).toBeDefined()
    expect(screen.getByRole('option', { name: /GLB_COLLABORATION_V1/ })).toBeDefined()
  })

  it('renders 3-column tab bar without row-wrap for dual-role LECTURER + DEPARTMENT_STAFF in CampusSidebar', () => {
    useCampusMapStore.setState({
      overview: { ...baseOverview, actorRoles: ['LECTURER', 'DEPARTMENT_STAFF'] },
    })

    const { container } = render(
      <MemoryRouter>
        <CampusSidebar />
      </MemoryRouter>,
    )

    const tabGrid = container.querySelector('.grid-cols-3')
    expect(tabGrid).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Khám phá' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Lịch của tôi' })).toBeDefined()
    expect(screen.getByRole('button', { name: /Xung đột/ })).toBeDefined()
  })

  it('renders 2D SVG floor plan cleanly when WebGL is unavailable or 2D mode is chosen', () => {
    render(
      <CampusFloorPlan2D
        buildings={[]}
        selectedBuilding={null}
        selectedFloor={null}
        rooms={[]}
        selectedRoomId={null}
        navigationRoute={null}
        onSelectBuilding={() => {}}
        onSelectRoom={() => {}}
      />,
    )

    expect(screen.getByTestId('campus-2d-overview')).toBeDefined()
    expect(screen.getByRole('img', { name: /Sơ đồ 2D Campus FPT Đà Nẵng/ })).toBeDefined()
  })

  it('renders attendance check-in panel standalone for HH:mm format', async () => {
    vi.spyOn(campusMapApi, 'getSessionAttendance').mockResolvedValue({
      sessionKind: 'GATE3',
      sessionId: 22,
      roomCode: 'AL-302',
      canMarkAttendance: false,
      summary: {
        totalStudents: 1,
        presentStudents: 1,
        lateStudents: 0,
        absentStudents: 0,
        totalCouncil: 2,
        presentCouncil: 2,
        quorumRequired: 2,
        quorumMet: true,
      },
      councilAttendees: [],
      studentAttendees: [
        { userId: 101, fullName: 'Trần Văn B', studentCode: 'DE180002', isLeader: false, councilRole: null, attendeeType: 'STUDENT', status: 'PRESENT', checkedInAt: '14:20', note: '' },
      ],
    })

    render(<CampusAttendancePanel sessionKind="GATE3" sessionId={22} />)
    await waitFor(() => {
      expect(screen.getByText(/Đủ Hội đồng/)).toBeDefined()
    })
  })
})
