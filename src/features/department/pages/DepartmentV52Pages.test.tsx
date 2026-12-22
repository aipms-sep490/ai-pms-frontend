import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DepartmentAcademicSetupPage } from './DepartmentAcademicSetupPage'
import { DepartmentStageReviewsPage } from './DepartmentStageReviewsPage'
import { DepartmentCouncilProposalsPage } from './DepartmentCouncilProposalsPage'
import { DepartmentStudentsUnifiedPage } from './DepartmentStudentsUnifiedPage'

const portalsMocks = vi.hoisted(() => ({
  upsertExternalPortal: vi.fn(),
  updateDefenseEligibility: vi.fn(),
  completeProjectDefense: vi.fn(),
  batchCompletePeriodDefense: vi.fn(),
  assignOrphanStudent: vi.fn(),
  previewDepartmentStudentImport: vi.fn(),
  commitDepartmentStudentImport: vi.fn(),
  exportDepartmentInterdisciplinaryRoster: vi.fn(),
}))

const stageReviewMocks = vi.hoisted(() => ({
  listStageReviewSessions: vi.fn(),
  saveStageReviewSession: vi.fn(),
  publishStageReviewSession: vi.fn(),
  autoSlotStageReviews: vi.fn(),
}))

const councilMocks = vi.hoisted(() => ({
  listCouncilProposals: vi.fn(),
  createCouncilProposal: vi.fn(),
  updateCouncilProposal: vi.fn(),
  nominateCouncilMember: vi.fn(),
  removeCouncilMember: vi.fn(),
  assignCouncilProject: vi.fn(),
  removeCouncilProject: vi.fn(),
  autoSolveCouncilProposals: vi.fn(),
  exportCouncilProposalsExcel: vi.fn(),
}))

const getProjectsMock = vi.hoisted(() => vi.fn())
const listDepartmentStudentsMock = vi.hoisted(() => vi.fn())
const getPlannerRoomsMock = vi.hoisted(() => vi.fn())
const getStudentReviewTimelineMock = vi.hoisted(() => vi.fn())
const expandEachStudentRequirementsMock = vi.hoisted(() => vi.fn())
const withdrawProjectMemberMock = vi.hoisted(() => vi.fn())
const archiveProjectMock = vi.hoisted(() => vi.fn())
const getAssignmentsMock = vi.hoisted(() => vi.fn())
const httpGetMock = vi.hoisted(() => vi.fn())

vi.mock('../../../services/api/external-portals.api', () => portalsMocks)
vi.mock('../../../services/api/stage-reviews.api', () => stageReviewMocks)
vi.mock('../../../services/api/council-proposals.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api/council-proposals.api')>()
  return {
    ...actual,
    getOrCreateCouncilPlan: vi.fn().mockResolvedValue(null),
    listCouncilPlanCandidates: vi.fn().mockResolvedValue({
      page: 1,
      pageSize: 20,
      totalCount: 0,
      coverage: {
        mandatoryTotal: 0,
        mandatoryScheduled: 0,
        mandatoryUnscheduled: 0,
        earlyDraftTotal: 0,
        earlyDraftScheduled: 0,
        pendingTotal: 0,
        excludedTotal: 0,
        availableRoomCount: 0,
        availableLecturerCount: 0,
      },
      items: [],
    }),
    ...councilMocks,
  }
})
vi.mock('../../../services/api/projects.api', () => ({
  getProjects: getProjectsMock,
}))
vi.mock('../api/department-students-api', () => ({
  listDepartmentStudents: listDepartmentStudentsMock,
}))
vi.mock('../../defense/room-planner-api', () => ({
  getPlannerRooms: getPlannerRoomsMock,
}))
vi.mock('../../review-gates/api/review-gates-api', () => ({
  getStudentReviewTimeline: getStudentReviewTimelineMock,
}))
vi.mock('../../review-gates/api/project-checklists-api', () => ({
  expandEachStudentRequirements: expandEachStudentRequirementsMock,
  withdrawProjectMember: withdrawProjectMemberMock,
}))
vi.mock('../../projects/api/archive-project', () => ({
  archiveProject: archiveProjectMock,
}))
vi.mock('../../../services/api/supervisors.api', () => ({
  getAssignments: getAssignmentsMock,
}))
vi.mock('../../../services/http/http-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/http/http-client')>()
  return {
    ...actual,
    httpGet: httpGetMock,
  }
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('V5.2 Department Business Core Pages', () => {
  it('DepartmentAcademicSetupPage saves FLM external portal configuration', async () => {
    portalsMocks.upsertExternalPortal.mockResolvedValue({
      id: 1,
      organizationId: 1,
      academicSemesterId: 60004,
      portalType: 'FLM',
      url: 'https://flm.fpt.edu.vn/fa26',
      label: 'FLM FA26',
      updatedBy: 5,
      updatedAt: '2026-12-11T00:00:00Z',
      concurrencyToken: 'tok-1',
    })

    render(<MemoryRouter><DepartmentAcademicSetupPage /></MemoryRouter>)
    fireEvent.change(screen.getByPlaceholderText(/Nhập mã số học kỳ/i), { target: { value: '60004' } })
    fireEvent.change(screen.getByLabelText(/Đường dẫn HTTPS/i), { target: { value: 'https://flm.fpt.edu.vn/fa26' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình cổng' }))

    await waitFor(() => expect(portalsMocks.upsertExternalPortal).toHaveBeenCalledWith(expect.objectContaining({
      academicSemesterId: 60004,
      portalType: 'FLM',
      url: 'https://flm.fpt.edu.vn/fa26',
    })))
    expect(await screen.findByText(/Đã lưu cấu hình cổng FLM thành công/i)).toBeTruthy()
  })

  it('DepartmentStageReviewsPage uses 2-step Project -> Gate EntitySearchSelect, publishes with concurrencyToken, and wires expand-student-requirements (T23)', async () => {
    getProjectsMock.mockResolvedValue({
      items: [{ id: 110020, teamId: 20, teamName: 'SE20', code: 'CP-20', title: 'Hệ thống AI-PMS', status: 'ACTIVE', createdAt: '', submittedAt: null, majors: [], tags: [] }],
      page: 1,
      pageSize: 100,
      totalCount: 1,
      totalPages: 1,
    })
    getPlannerRoomsMock.mockResolvedValue([
      { id: 1, code: 'DE-302', building: 'Delta', floor: 3, capacity: 35, status: 'ACTIVE', concurrencyToken: 'r1' },
    ])
    getStudentReviewTimelineMock.mockResolvedValue({
      projectId: '110020',
      gates: [
        { gateInstanceId: '501', code: 'G1', title: 'Chặng 1 — Thiết kế', objective: '', status: 'IN_REVIEW', reviewEligibility: 'READY', isRequired: true, windowStart: null, windowEnd: null, blockingReasons: [], requirements: [] },
        { gateInstanceId: '503', code: 'G3', title: 'Chặng 3 — Hoàn thiện', objective: '', status: 'PLANNED', reviewEligibility: 'NOT_READY', isRequired: true, windowStart: null, windowEnd: null, blockingReasons: [], requirements: [] },
      ],
    })
    stageReviewMocks.listStageReviewSessions.mockResolvedValue([
      {
        id: 10,
        gateInstanceId: 501,
        projectId: 110020,
        gateCode: 'G1',
        sequence: 1,
        mode: 'ONLINE',
        scheduledStartAt: '2026-10-01T02:00:00Z',
        scheduledEndAt: '2026-10-01T02:30:00Z',
        meetingUrl: 'https://meet.google.com/abc',
        status: 'DRAFT',
        concurrencyToken: 'sr-tok-1',
      },
    ])
    stageReviewMocks.publishStageReviewSession.mockResolvedValue({ id: 10, status: 'PUBLISHED', concurrencyToken: 'sr-tok-2' })
    expandEachStudentRequirementsMock.mockResolvedValue({
      projectId: 110020,
      gateCode: 'G3',
      createdRequirementCount: 4,
      activeStudentCount: 4,
    })

    render(<MemoryRouter><DepartmentStageReviewsPage /></MemoryRouter>)

    // Step 1: Select Project via EntitySearchSelect
    const projectInput = screen.getByPlaceholderText(/Tìm đồ án theo mã, tên đề tài/i)
    fireEvent.focus(projectInput)
    fireEvent.click(await screen.findByText(/CP-20 — Hệ thống AI-PMS/i))

    expect(await screen.findByText(/Chặng 1 \(G1\)/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Công bố lịch' }))
    await waitFor(() => expect(stageReviewMocks.publishStageReviewSession).toHaveBeenCalledWith(10, 'sr-tok-1'))

    // Step 2: Select Gate G3 via EntitySearchSelect and trigger expand-student-requirements
    const gateInput = screen.getByPlaceholderText(/Chọn Chặng \(G1 \/ G2 \/ G3\)/i)
    fireEvent.focus(gateInput)
    fireEvent.click(await screen.findByText(/G3 — Chặng 3 — Hoàn thiện/i))

    fireEvent.click(screen.getByRole('button', { name: /Mở rộng hạng mục theo từng SV \(G3\)/i }))
    await waitFor(() => expect(expandEachStudentRequirementsMock).toHaveBeenCalledWith(110020, 'G3'))
    expect(await screen.findByText(/tạo mới 4 hạng mục/i)).toBeTruthy()
  })

  it('DepartmentCouncilProposalsPage displays Conflict Explainer, loads /rooms dropdown, flags COI D17 in lecturer picker, and archives project in Tab 2 (T23)', async () => {
    getProjectsMock.mockResolvedValue({
      items: [
        { id: 110020, teamId: 20, teamName: 'SE20', code: 'CP-20', title: 'Đồ án AI-PMS', status: 'COMPLETED', createdAt: '', submittedAt: null, majors: [], tags: [] },
      ],
      page: 1,
      pageSize: 100,
      totalCount: 1,
      totalPages: 1,
    })
    getPlannerRoomsMock.mockResolvedValue([
      { id: 1, code: 'AL-401', building: 'Alpha', floor: 4, capacity: 30, status: 'ACTIVE', concurrencyToken: 'r1' },
    ])
    getAssignmentsMock.mockResolvedValue({
      items: [{ id: 1, projectId: 110020, supervisorProfileId: 9, supervisorUserId: 77, supervisorName: 'TS. Trần Hùng', supervisorRequestId: 1, isPrimary: true, assignedAt: '' }],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    })
    httpGetMock.mockResolvedValue({
      items: [
        { id: 9, userId: 77, fullName: 'TS. Trần Hùng', departmentName: 'Khoa CNTT', expertise: [{ name: 'AI' }] },
        { id: 10, userId: 88, fullName: 'ThS. Lê Minh', departmentName: 'Khoa CNTT', expertise: [{ name: 'SE' }] },
      ],
      page: 1,
      pageSize: 20,
      totalCount: 2,
      totalPages: 1,
    })
    councilMocks.autoSolveCouncilProposals.mockResolvedValue({
      academicSemesterId: 60004,
      overallStatus: 'HAS_CONFLICTS',
      proposalsEvaluated: 2,
      projectsScheduled: 1,
      conflicts: [
        {
          constraintCode: 'H3',
          proposalId: 9,
          councilCode: 'HD-01',
          message: 'GVHD đang ngồi trong hội đồng chấm nhóm mình hướng dẫn.',
          suggestion: 'Đổi giảng viên sang hội đồng HD-02.',
        },
      ],
    })
    councilMocks.listCouncilProposals.mockResolvedValue([
      {
        id: 9,
        academicSemesterId: 60004,
        councilCode: 'HD-01',
        name: 'Hội đồng CNTT 01',
        defenseRound: 'MAIN',
        roomCode: 'AL-401',
        status: 'DRAFT',
        concurrencyToken: 'c-tok-1',
        members: [],
        projects: [{ id: 1, projectId: 110020, projectCode: 'CP-20', slotOrder: 1 }],
      },
    ])
    archiveProjectMock.mockResolvedValue({ id: 110020, code: 'CP-20', status: 'ARCHIVED' })

    render(<MemoryRouter><DepartmentCouncilProposalsPage /></MemoryRouter>)

    // Rooms dropdown populated from GET /rooms (present in both Create form and Edit modal)
    expect((await screen.findAllByText(/AL-401 · Alpha \(Sức chứa 30\)/i)).length).toBeGreaterThanOrEqual(1)

    fireEvent.change(screen.getByPlaceholderText(/Nhập mã số học kỳ/i), { target: { value: '60004' } })
    fireEvent.click(screen.getByRole('button', { name: 'Chạy Bộ giải chống trùng lịch' }))

    expect(await screen.findByText(/Đổi giảng viên sang hội đồng HD-02/i)).toBeTruthy()

    // Lecturer EntitySearchSelect shows inline red conflict badge for project supervisor (userId 77)
    const lecturerInput = await screen.findByPlaceholderText(/Tìm giảng viên theo tên hoặc bộ môn/i)
    fireEvent.focus(lecturerInput)
    expect(await screen.findByText(/Xung đột lợi ích/i)).toBeTruthy()

    // Tab 2: Archive project via EntitySearchSelect + archiveProject
    fireEvent.click(screen.getByRole('button', { name: /Hoàn tất Bảo vệ & Lưu trữ/i }))
    const archiveInput = screen.getByPlaceholderText(/Tìm đồ án đã Hoàn thành để đóng lưu trữ/i)
    fireEvent.focus(archiveInput)
    fireEvent.click(await screen.findByText(/CP-20 — Đồ án AI-PMS/i))
    fireEvent.click(screen.getByRole('button', { name: 'Đóng lưu trữ đồ án' }))

    await waitFor(() => expect(archiveProjectMock).toHaveBeenCalledWith(110020, null))
    expect(await screen.findByText(/Đã Đóng lưu trữ thành công/i)).toBeTruthy()
  })

  it('DepartmentStudentsUnifiedPage replaces raw integer IDs with EntitySearchSelect and wires withdraw-member (T23)', async () => {
    getProjectsMock.mockResolvedValue({
      items: [
        { id: 110020, teamId: 110028, teamName: 'Nhóm SE28', code: 'CP-28', title: 'AI-PMS', status: 'ACTIVE', createdAt: '', submittedAt: null, majors: [], tags: [] },
      ],
      page: 1,
      pageSize: 100,
      totalCount: 1,
      totalPages: 1,
    })
    listDepartmentStudentsMock.mockResolvedValue({
      items: [
        {
          userId: 130080,
          studentCode: 'SE180080',
          fullName: 'Nguyễn Văn An',
          email: 'an.nv@fpt.edu.vn',
          phone: null,
          status: 'ACTIVE',
          departmentId: 1,
          departmentName: 'CNTT',
          majorId: 3,
          majorCode: 'SE',
          majorName: 'Software Engineering',
          classCode: null,
          specializationId: null,
          specializationCode: null,
          specializationName: null,
          curriculumCode: null,
          academicProfileStatus: 'VERIFIED',
          qualificationStatus: 'ELIGIBLE',
          teamId: null,
          teamCode: null,
          isTeamLeader: false,
          projectId: null,
          projectCode: null,
          projectStatus: null,
          lastLoginAt: null,
        },
      ],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    })
    portalsMocks.assignOrphanStudent.mockResolvedValue({
      teamId: 110028,
      studentUserId: 130080,
      activeMemberCount: 5,
      assignedAt: '2026-12-11T00:00:00Z',
    })
    withdrawProjectMemberMock.mockResolvedValue({
      projectId: 110020,
      studentUserId: 130080,
      waivedGateRequirements: 2,
      waivedColdChecklistItems: 0,
      withdrawnAt: '2026-12-11T00:00:00Z',
      newLeaderUserId: null,
    })
    httpGetMock.mockResolvedValue({
      members: [{ userId: 130080, fullName: 'Nguyễn Văn An', studentCode: 'SE180080', email: 'an.nv@fpt.edu.vn', isLeader: false }],
    })

    const { container } = render(<MemoryRouter><DepartmentStudentsUnifiedPage /></MemoryRouter>)
    expect(container.textContent).not.toContain('POST /api/v1/')
    expect(container.textContent).not.toContain('403 SCOPE_ACCESS_DENIED')

    // Tab 2: Orphan assignment via EntitySearchSelect
    fireEvent.click(screen.getByRole('button', { name: 'Ghép SV lẻ sau hạn đăng ký' }))
    fireEvent.focus(screen.getByPlaceholderText(/Tìm theo tên nhóm hoặc mã đồ án/i))
    fireEvent.click(await screen.findByText(/Nhóm SE28 \(CP-28\)/i))

    fireEvent.focus(screen.getByPlaceholderText(/Tìm sinh viên theo họ tên, MSSV hoặc email/i))
    fireEvent.click(await screen.findByText('Nguyễn Văn An'))

    fireEvent.change(screen.getByPlaceholderText(/Nhập quyết định hoặc lý do ghép/i), { target: { value: 'Ghép bổ sung theo quyết định Khoa' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ghép sinh viên vào nhóm' }))

    await waitFor(() =>
      expect(portalsMocks.assignOrphanStudent).toHaveBeenCalledWith(110028, {
        studentUserId: 130080,
        reason: 'Ghép bổ sung theo quyết định Khoa',
      }),
    )
    expect(await screen.findByText(/tổng 5 thành viên/i)).toBeTruthy()

    // Tab 3: Withdraw member
    fireEvent.click(screen.getByRole('button', { name: 'Rút thành viên đồ án' }))
    fireEvent.focus(screen.getByPlaceholderText(/Tìm đồ án theo mã hoặc tên đề tài/i))
    fireEvent.click(await screen.findByText(/CP-28 — AI-PMS/i))

    fireEvent.focus(await screen.findByPlaceholderText(/Chọn thành viên trong đội hình nhóm/i))
    fireEvent.click(await screen.findByText('Nguyễn Văn An'))

    fireEvent.change(screen.getByPlaceholderText(/bảo lưu học kỳ/i), { target: { value: 'Quyết định bảo lưu QĐ-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận rút thành viên' }))

    await waitFor(() =>
      expect(withdrawProjectMemberMock).toHaveBeenCalledWith(110020, {
        studentUserId: 130080,
        reason: 'Quyết định bảo lưu QĐ-123',
      }),
    )
    expect(await screen.findByText(/miễn 2 hạng mục cá nhân/i)).toBeTruthy()
  })
})
