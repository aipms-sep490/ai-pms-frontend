import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { OverviewPage, resolveJourney15WeekStepIndex } from './OverviewPage'

const journey = vi.hoisted(() => ({ useStudentJourney: vi.fn() }))
const navigate = vi.hoisted(() => vi.fn())
const aiApi = vi.hoisted(() => ({ getProjectProgressAnalysis: vi.fn() }))
const handoverApi = vi.hoisted(() => ({ getFinalHandoverLockStatus: vi.fn() }))
const reviewGatesApi = vi.hoisted(() => ({ getStudentReviewTimeline: vi.fn() }))
const dashboardApi = vi.hoisted(() => ({ getStudentDashboard: vi.fn() }))
const meetingsApi = vi.hoisted(() => ({ getMeetings: vi.fn() }))
const projectHubApi = vi.hoisted(() => ({ getInternalHeatmap: vi.fn() }))
const filesApi = vi.hoisted(() => ({
  getProjectFiles: vi.fn(),
  downloadProjectFile: vi.fn(),
  saveProjectFile: vi.fn(),
  fetchFileViaPreviewToken: vi.fn(),
  getFileSafePreview: vi.fn(),
}))
const tasksApi = vi.hoisted(() => ({
  getTaskBoardSummary: vi.fn(),
  getTask: vi.fn(),
}))
const broadcastsApi = vi.hoisted(() => ({
  getProjectBroadcasts: vi.fn(),
  acknowledgeProjectBroadcast: vi.fn(),
  respondProjectBroadcast: vi.fn(),
}))
const executionCapabilities = vi.hoisted(() => ({
  useProjectExecutionCapabilities: vi.fn(),
}))

vi.mock('../context', () => journey)
vi.mock('../../features/ai/ai-api', () => aiApi)
vi.mock('../../features/final-submission/final-submission-api', () => handoverApi)
vi.mock('../../features/review-gates/api/review-gates-api', () => reviewGatesApi)
vi.mock('../../features/dashboard/api/dashboard-api', () => dashboardApi)
vi.mock('../../services/api/meetings.api', () => meetingsApi)
vi.mock('../../features/projects/api/project-hub-api', () => projectHubApi)
vi.mock('../../features/files/project-files-api', () => filesApi)
vi.mock('../../services/api/tasks.api', () => tasksApi)
vi.mock('../../services/api/supervisor-broadcasts.api', () => broadcastsApi)
vi.mock('../../features/execution/hooks/useProjectExecutionCapabilities', () => executionCapabilities)
vi.mock('../../components/ui/DocumentPreviewModal', () => ({
  getFileCategory: () => 'pdf',
  DocumentPreviewModal: () => null,
}))
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigate,
}))

const baseJourney = {
  error: null,
  isLoading: false,
  project: null,
  team: null,
  assignments: [],
  semester: { id: 3, name: 'Fall 2026' },
  period: null,
  profile: { id: 1, fullName: 'Nguyễn Minh Quân' },
  workflowContext: null,
  projectActions: null,
  refreshAll: vi.fn(),
}

beforeEach(() => {
  dashboardApi.getStudentDashboard.mockResolvedValue({
    asOfUtc: '2026-12-17T07:41:00Z',
    actions: [],
    project: null,
    unreadNotifications: 0,
    assignedOpenTasks: 0,
    assignedOverdueTasks: 0,
    taskDeadlines: [],
    milestoneDeadlines: [],
    contributionDataStatus: 'CURRENT',
  })
  meetingsApi.getMeetings.mockResolvedValue({ items: [], page: 1, pageSize: 10, totalCount: 0, totalPages: 0 })
  projectHubApi.getInternalHeatmap.mockResolvedValue({ projectId: 9, weeks: 4, generatedAtUtc: '2026-12-17T00:00:00Z', members: [], silentMemberIds: [] })
  filesApi.getProjectFiles.mockResolvedValue({ items: [], page: 1, pageSize: 3, totalCount: 0, totalPages: 0 })
  tasksApi.getTaskBoardSummary.mockResolvedValue([])
  broadcastsApi.getProjectBroadcasts.mockResolvedValue([])
  executionCapabilities.useProjectExecutionCapabilities.mockReturnValue({
    status: 'ready',
    get: () => ({ state: 'allowed', allowed: true, reasons: [] }),
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('OverviewPage (V5 Light-Mode Studio Fusion Home)', () => {
  it('routes directly to the next pre-ACTIVE action and hides execution-only shortcuts before activation', async () => {
    journey.useStudentJourney.mockReturnValue({ ...baseJourney, journeyState: 'REVISION_REQUIRED' })
    render(<MemoryRouter><OverviewPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Chỉnh sửa & Nộp lại ngay/ }))
    expect(navigate).toHaveBeenCalledWith('/project/edit')
    // Pre-activation hides /project/reports & /project/contributions execution cards
    await screen.findByLabelText('Hướng dẫn giai đoạn chuẩn bị đồ án')
    expect(screen.queryByText('Lịch hôm nay & Điều kiện bảo vệ')).toBeNull()
    expect(screen.queryByText('Đóng góp 4 tuần gần nhất')).toBeNull()
  })

  it('renders unified sunlit Command Hero, semester-scoped dashboard, honest gate KPI label, and quiet AI footer for ACTIVE project', async () => {
    aiApi.getProjectProgressAnalysis.mockResolvedValue({
      projectId: 9,
      riskLevel: 'MEDIUM',
      recommendations: ['Bổ sung kiểm thử tích hợp trước Chặng 3'],
      factors: [],
    })
    handoverApi.getFinalHandoverLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'ACTIVE',
      lockWorkflowStatus: 'OPEN',
    })
    reviewGatesApi.getStudentReviewTimeline.mockResolvedValue({
      projectId: '9',
      currentGateCode: 'G1',
      taskProgress: 84,
      academicProgress: 67,
      isDefenseReady: false,
      capabilities: { canSubmitPackage: true, canSubmitRevision: false, blockingReasons: [] },
      gates: [
        {
          gateInstanceId: '1',
          code: 'G1',
          title: 'Chặng 1',
          objective: '',
          status: 'IN_REVIEW',
          reviewEligibility: 'READY',
          isRequired: true,
          windowStart: null,
          windowEnd: null,
          blockingReasons: [],
          requirements: [
            { id: 'r1', code: 'REQ-1', title: 'SRS', type: 'FILE', scope: 'COMMON', isMandatory: true, verificationStatus: 'ACCEPTED' },
            { id: 'r2', code: 'REQ-2', title: 'SDS', type: 'FILE', scope: 'COMMON', isMandatory: true, verificationStatus: 'PENDING' },
          ],
        },
        { gateInstanceId: '2', code: 'G2', title: 'Chặng 2', objective: '', status: 'LOCKED', reviewEligibility: 'NOT_READY', isRequired: true, windowStart: null, windowEnd: null, blockingReasons: [], requirements: [] },
        { gateInstanceId: '3', code: 'G3', title: 'Chặng 3', objective: '', status: 'LOCKED', reviewEligibility: 'NOT_READY', isRequired: true, windowStart: null, windowEnd: null, blockingReasons: [], requirements: [] },
      ],
    })
    dashboardApi.getStudentDashboard.mockResolvedValue({
      asOfUtc: '2026-12-17T07:41:00Z',
      actions: [],
      project: {
        id: 9,
        title: 'AI-PMS',
        code: 'PRJ-9',
        status: 'ACTIVE',
        teamId: 1,
        semesterId: 3,
        pendingProgressReviews: 0,
        analysis: null,
        departmentId: 1,
        departmentName: 'Kỹ thuật phần mềm',
        majors: [
          { id: 1, code: 'SE', name: 'Kỹ thuật phần mềm' },
          { id: 2, code: 'MKT', name: 'Digital Marketing' },
        ],
        supervisor: { userId: 3, name: 'TS. Mai Anh' },
      },
      unreadNotifications: 0,
      assignedOpenTasks: 2,
      assignedOverdueTasks: 0,
      taskDeadlines: [],
      milestoneDeadlines: [],
      contributionDataStatus: 'CURRENT',
    })
    journey.useStudentJourney.mockReturnValue({
      ...baseJourney,
      journeyState: 'ACTIVE',
      project: {
        id: 9,
        title: 'AI-PMS',
        code: 'PRJ-9',
        status: 'ACTIVE',
        description: 'Nền tảng quản lý đồ án liên ngành tích hợp AI',
        majors: [
          { id: 1, majorId: 1, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' },
          { id: 2, majorId: 2, majorCode: 'MKT', majorName: 'Digital Marketing' },
        ],
      },
      team: { name: 'SE-9', code: 'SE9', members: [{ userId: 1, fullName: 'Nguyễn Minh Quân', isLeader: true }] },
      assignments: [{ id: 3, projectId: 9, isPrimary: true, supervisorName: 'TS. Mai Anh' }],
    })
    render(
      <MemoryRouter initialEntries={['/project/home']}>
        <Routes>
          <Route path="/project/home" element={<OverviewPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(dashboardApi.getStudentDashboard).toHaveBeenCalledWith(3)
    expect(screen.getByText('Hành trình đồ án 15 tuần')).toBeTruthy()
    expect(screen.getByText('Đánh giá chéo')).toBeTruthy()
    expect(screen.queryByText(/Mốc 4/)).toBeNull()
    // V6 Hero shows compact major tag instead of crowded multi-pill header dump
    const majorTag = screen.getByText('CNTT · Marketing')
    expect(majorTag.getAttribute('title')).toContain('Kỹ thuật phần mềm & Digital Marketing')
    expect(majorTag.getAttribute('title')).toContain('GVHD: TS. Mai Anh')
    expect(screen.queryByText('PRJ-9')).toBeNull()
    expect(await screen.findByText('Bổ sung kiểm thử tích hợp trước Chặng 3')).toBeTruthy()
    expect(screen.getByText('1/2')).toBeTruthy()
    // G1 is IN_REVIEW (not PASSED), so label must say "Tiến độ (G1)", NOT "Đạt Chặng G1"!
    expect(screen.getByText('Tiến độ (G1)')).toBeTruthy()
    expect(screen.queryByText('Đạt Chặng G1')).toBeNull()
    // T06: ACTIVE project at G1 must show "Đang ở: Chặng 1–2", NOT "Đang ở: Chặng 3"
    expect(screen.getByText('Đang ở: Chặng 1–2')).toBeTruthy()
    expect(screen.queryByText('Đang ở: Chặng 3')).toBeNull()
    // Orphan unlabeled 14:41 timestamp must be gone
    expect(screen.queryByText('14:41')).toBeNull()

    // Clicking coordinated refresh re-fetches external review timeline alongside dashboard
    const initialTimelineCalls = reviewGatesApi.getStudentReviewTimeline.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(reviewGatesApi.getStudentReviewTimeline.mock.calls.length).toBeGreaterThan(initialTimelineCalls)
  })

  it('gives team leader the EduNext update CTA and pins mandatory row when FINAL_SUBMISSION lacks receipt', async () => {
    aiApi.getProjectProgressAnalysis.mockRejectedValue(new Error('skip'))
    reviewGatesApi.getStudentReviewTimeline.mockRejectedValue(new Error('skip'))
    handoverApi.getFinalHandoverLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
      edunextReceipt: null,
    })
    dashboardApi.getStudentDashboard.mockResolvedValue({
      asOfUtc: '2026-12-17T07:41:00Z',
      actions: [],
      project: {
        id: 9,
        title: 'AI-PMS',
        code: 'PRJ-9',
        status: 'FINAL_SUBMISSION',
        teamId: 1,
        semesterId: 3,
        pendingProgressReviews: 0,
        analysis: null,
        departmentId: 1,
        departmentName: 'Kỹ thuật phần mềm',
        majors: [],
        supervisor: null,
      },
      unreadNotifications: 0,
      assignedOpenTasks: 0,
      assignedOverdueTasks: 0,
      taskDeadlines: [],
      milestoneDeadlines: [],
      contributionDataStatus: 'CURRENT',
    })
    journey.useStudentJourney.mockReturnValue({
      ...baseJourney,
      journeyState: 'FINAL_SUBMISSION',
      project: { id: 9, title: 'AI-PMS', code: 'PRJ-9', status: 'FINAL_SUBMISSION', majors: [] },
      team: { name: 'SE-9', code: 'SE9', members: [{ userId: 1, fullName: 'Nguyễn Minh Quân', isLeader: true }] },
      assignments: [],
    })
    render(<MemoryRouter><OverviewPage /></MemoryRouter>)

    // Single primary CTA becomes "Cập nhật biên nhận EduNext" inside the integrated Hero Footer Action Strip
    const heroStrip = await screen.findByRole('region', { name: 'Bước chốt điều kiện bảo vệ' })
    const primaryCta = screen.getByRole('button', { name: /Cập nhật biên nhận EduNext/ })
    expect(heroStrip.contains(primaryCta)).toBe(true)
    fireEvent.click(primaryCta)
    expect(navigate).toHaveBeenCalledWith('/project/final-handover')

    // Prompt lives inside Hero Footer Action Strip (NOT duplicated inside Việc cần xử lý ưu tiên)
    expect(heroStrip.textContent).toContain('Chưa cập nhật biên nhận EduNext:')
    expect(heroStrip.textContent).toContain('Ghi nhận mã biên nhận nộp bài trên cổng EduNext')
    expect(screen.queryByText(/Nhắc nộp bài chính thức trên cổng EduNext/i)).toBeNull()
    expect(screen.getByText('Đang ở: Nộp cuối')).toBeTruthy()
  })

  it('shows view/coordination EduNext guidance instead of leader-only update CTA for non-leader members', async () => {
    aiApi.getProjectProgressAnalysis.mockRejectedValue(new Error('skip'))
    reviewGatesApi.getStudentReviewTimeline.mockRejectedValue(new Error('skip'))
    handoverApi.getFinalHandoverLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
      edunextReceipt: null,
    })
    dashboardApi.getStudentDashboard.mockResolvedValue({
      asOfUtc: '2026-12-17T07:41:00Z',
      actions: [],
      project: {
        id: 9,
        title: 'AI-PMS',
        code: 'PRJ-9',
        status: 'FINAL_SUBMISSION',
        teamId: 1,
        semesterId: 3,
        pendingProgressReviews: 0,
        analysis: null,
        departmentId: 1,
        departmentName: 'Kỹ thuật phần mềm',
        majors: [],
        supervisor: null,
      },
      unreadNotifications: 0,
      assignedOpenTasks: 0,
      assignedOverdueTasks: 0,
      taskDeadlines: [],
      milestoneDeadlines: [],
      contributionDataStatus: 'CURRENT',
    })
    journey.useStudentJourney.mockReturnValue({
      ...baseJourney,
      journeyState: 'FINAL_SUBMISSION',
      project: { id: 9, title: 'AI-PMS', code: 'PRJ-9', status: 'FINAL_SUBMISSION', majors: [] },
      team: {
        name: 'SE-9',
        code: 'SE9',
        members: [
          { userId: 1, fullName: 'Nguyễn Minh Quân', isLeader: false },
          { userId: 2, fullName: 'Trưởng nhóm', isLeader: true },
        ],
      },
      assignments: [],
    })
    render(<MemoryRouter><OverviewPage /></MemoryRouter>)

    expect(await screen.findByRole('button', { name: /Xem trạng thái bàn giao/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Cập nhật biên nhận EduNext/ })).toBeNull()
    const heroStrip = screen.getByRole('region', { name: 'Bước chốt điều kiện bảo vệ' })
    expect(heroStrip.textContent).toContain('Nhắc Trưởng nhóm cập nhật mã biên nhận EduNext')
  })

  it('splits 125+ char staging project titles into crisp 1-line H1 with full tooltip and keeps execution hero free of verbose subtitle clutter', async () => {
    const longTitle = 'GreenBite: Nền tảng thương mại điện tử kết nối nông sản sạch bền vững và tối ưu hóa chuỗi cung ứng xanh dành cho khu vực đô thị thông minh'
    aiApi.getProjectProgressAnalysis.mockRejectedValue(new Error('skip'))
    reviewGatesApi.getStudentReviewTimeline.mockRejectedValue(new Error('skip'))
    handoverApi.getFinalHandoverLockStatus.mockRejectedValue(new Error('skip'))
    dashboardApi.getStudentDashboard.mockResolvedValue({
      asOfUtc: '2026-12-17T07:41:00Z',
      actions: [],
      project: {
        id: 9,
        title: longTitle,
        code: 'PRJ-LONG',
        status: 'ACTIVE',
        teamId: 1,
        semesterId: 3,
        pendingProgressReviews: 0,
        analysis: null,
        departmentId: 1,
        departmentName: 'Kỹ thuật phần mềm',
        majors: [{ id: 1, code: 'SE', name: 'Kỹ thuật phần mềm' }],
        supervisor: null,
      },
      unreadNotifications: 0,
      assignedOpenTasks: 0,
      assignedOverdueTasks: 0,
      taskDeadlines: [],
      milestoneDeadlines: [],
      contributionDataStatus: 'CURRENT',
    })
    journey.useStudentJourney.mockReturnValue({
      ...baseJourney,
      journeyState: 'ACTIVE',
      project: {
        id: 9,
        title: longTitle,
        code: 'PRJ-LONG',
        status: 'ACTIVE',
        majors: [{ id: 1, majorId: 1, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' }],
      },
      team: { name: 'GreenBite', code: 'GB', members: [{ userId: 1, fullName: 'Nguyễn Minh Quân', isLeader: true }] },
      assignments: [],
    })

    render(<MemoryRouter><OverviewPage /></MemoryRouter>)

    const heading = await screen.findByRole('heading', { level: 1, name: 'GreenBite' })
    expect(heading.getAttribute('title')).toBe(longTitle)
    // V9 decluttered execution hero hides long truncated run-on subtitle while keeping full title on H1 tooltip
    expect(screen.queryByText(/Nền tảng thương mại điện tử kết nối nông sản sạch/)).toBeNull()
    expect(screen.getByText('CNTT')).toBeTruthy()
    expect(screen.queryByText('PRJ-LONG')).toBeNull()
  })

  it('computes 15-week stepper step index accurately across G1, G2, G3, Box Voting, Final Submission, and Completed (T06)', () => {
    expect(resolveJourney15WeekStepIndex({ journeyState: 'DRAFT', projectStatus: 'DRAFT' })).toBe(0)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'ACTIVE',
      projectStatus: 'ACTIVE',
      timeline: { currentGateCode: 'G1', gates: [] } as never,
    })).toBe(1)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'ACTIVE',
      projectStatus: 'ACTIVE',
      timeline: { currentGateCode: 'G2', gates: [] } as never,
    })).toBe(1)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'ACTIVE',
      projectStatus: 'ACTIVE',
      timeline: { currentGateCode: 'G3', gates: [{ code: 'G1', status: 'PASSED' }, { code: 'G2', status: 'PASSED' }, { code: 'G3', status: 'IN_REVIEW' }] } as never,
    })).toBe(2)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'ACTIVE',
      projectStatus: 'ACTIVE',
      timeline: { currentGateCode: 'G3', gates: [{ code: 'G1', status: 'PASSED' }, { code: 'G2', status: 'PASSED' }, { code: 'G3', status: 'PASSED' }] } as never,
      handoverStatus: { lockWorkflowStatus: 'OPEN', boxVotingStatus: 'OPEN' } as never,
    })).toBe(3)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'FINAL_SUBMISSION',
      projectStatus: 'FINAL_SUBMISSION',
      handoverStatus: { lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK', boxVotingStatus: 'CLOSED' } as never,
    })).toBe(4)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'COMPLETED',
      projectStatus: 'COMPLETED',
    })).toBe(5)
  })
})
