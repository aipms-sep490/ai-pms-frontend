import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { StudentDashboardSummary } from './StudentDashboardSummary'
import type { StudentDashboard } from '../api/dashboard-api'

const mockDashboardApi = vi.hoisted(() => ({
  getStudentDashboard: vi.fn(),
}))
const mockReviewGatesApi = vi.hoisted(() => ({
  getStudentReviewTimeline: vi.fn(),
}))
const mockTasksApi = vi.hoisted(() => ({
  getTaskBoardSummary: vi.fn(),
  getTask: vi.fn(),
}))
const mockMeetingsApi = vi.hoisted(() => ({
  getMeetings: vi.fn(),
}))
const mockProjectHubApi = vi.hoisted(() => ({
  getInternalHeatmap: vi.fn(),
}))
const mockFilesApi = vi.hoisted(() => ({
  getProjectFiles: vi.fn(),
  downloadProjectFile: vi.fn(),
  saveProjectFile: vi.fn(),
  fetchFileViaPreviewToken: vi.fn(),
  getFileSafePreview: vi.fn(),
}))
const mockCapabilities = vi.hoisted(() => ({
  useProjectExecutionCapabilities: vi.fn(),
}))

vi.mock('../api/dashboard-api', () => mockDashboardApi)
vi.mock('../../review-gates/api/review-gates-api', () => mockReviewGatesApi)
vi.mock('../../../services/api/tasks.api', () => mockTasksApi)
vi.mock('../../../services/api/meetings.api', () => mockMeetingsApi)
vi.mock('../../projects/api/project-hub-api', () => mockProjectHubApi)
vi.mock('../../files/project-files-api', () => mockFilesApi)
vi.mock('../../execution/hooks/useProjectExecutionCapabilities', () => mockCapabilities)
vi.mock('../../../components/ui/DocumentPreviewModal', () => ({
  getFileCategory: () => 'pdf',
  DocumentPreviewModal: () => null,
}))

beforeEach(() => {
  mockMeetingsApi.getMeetings.mockResolvedValue({ items: [], page: 1, pageSize: 10, totalCount: 0, totalPages: 0 })
  mockProjectHubApi.getInternalHeatmap.mockResolvedValue({ projectId: 10, weeks: 4, generatedAtUtc: '2026-11-14T00:00:00Z', members: [], silentMemberIds: [] })
  mockFilesApi.getProjectFiles.mockResolvedValue({ items: [], page: 1, pageSize: 3, totalCount: 0, totalPages: 0 })
  mockCapabilities.useProjectExecutionCapabilities.mockReturnValue({
    status: 'ready',
    get: () => ({ state: 'allowed', allowed: true, reasons: [] }),
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const baseDashboard: StudentDashboard = {
  asOfUtc: '2026-11-14T00:00:00Z',
  actions: [],
  project: {
    id: 10,
    title: 'AI Research Platform',
    code: 'PROJ-10',
    status: 'ACTIVE',
    teamId: 1,
    semesterId: 3,
    pendingProgressReviews: 0,
    analysis: null,
    departmentId: 1,
    departmentName: 'Kỹ thuật phần mềm',
    majors: [{ id: 1, code: 'SE', name: 'Software Engineering' }],
    supervisor: { userId: 5, name: 'TS. Tran Van B' },
  },
  unreadNotifications: 0,
  assignedOpenTasks: 2,
  assignedOverdueTasks: 0,
  taskDeadlines: [
    { id: 1, title: 'Hoàn thiện tài liệu kiến trúc', status: 'IN_PROGRESS', dueAtUtc: '2026-11-20T00:00:00Z', isOverdue: false },
  ],
  milestoneDeadlines: [],
  contributionDataStatus: 'CURRENT',
}

describe('StudentDashboardSummary (V5.2)', () => {
  it('renders live project progress, task deadlines, and stage summary without decommissioned V4 weekly assessments', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue(baseDashboard)
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue({
      projectId: '10',
      currentGate: 'Chặng 2',
      gates: [],
    })

    render(
      <MemoryRouter>
        <StudentDashboardSummary />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Hoàn thiện tài liệu kiến trúc')).toBeTruthy()
    expect(screen.queryByText(/Đánh giá & Nhận xét tuần từ GVHD/)).toBeNull()
    expect(screen.queryByRole('link', { name: /Xem chi tiết các tuần/ })).toBeNull()
  })

  it('keeps dashboard usable when review timeline is unavailable', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue(baseDashboard)
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue(null)

    render(
      <MemoryRouter>
        <StudentDashboardSummary />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Hoàn thiện tài liệu kiến trúc')).toBeTruthy()
    expect(screen.getByText(/PROJ-10/)).toBeTruthy()
  })

  it('localizes INSUFFICIENT_DATA without leaking raw enum (T06)', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue({
      ...baseDashboard,
      contributionDataStatus: 'INSUFFICIENT_DATA',
    })
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue({
      projectId: '10',
      currentGateCode: 'G1',
      taskProgress: 100,
      gates: [],
    })

    render(
      <MemoryRouter>
        <StudentDashboardSummary />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Chưa đủ dữ liệu tổng hợp/)).toBeTruthy()
    expect(screen.queryByText(/INSUFFICIENT_DATA/)).toBeNull()
  })

  it('reconciles task progress % using timeline.taskProgress (non-CANCELLED) over stale analysis.progressPercentage (T06)', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue({
      ...baseDashboard,
      project: {
        ...baseDashboard.project!,
        analysis: {
          dataStatus: 'READY',
          riskLevel: 'LOW',
          trendStatus: 'STABLE',
          progressSummary: { progressPercentage: 50, overdueTasks: 0, blockedTasks: 0 },
        },
      },
    })
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue({
      projectId: '10',
      currentGateCode: 'G1',
      taskProgress: 100,
      academicProgress: 0,
      gates: [],
    })

    render(
      <MemoryRouter>
        <StudentDashboardSummary />
      </MemoryRouter>,
    )

    expect(await screen.findByText('100%')).toBeTruthy()
    expect(screen.queryByText('50%')).toBeNull()
  })

  it('falls back to active non-CANCELLED task board ratio when timeline.taskProgress is absent (T06)', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue({
      ...baseDashboard,
      project: {
        ...baseDashboard.project!,
        analysis: {
          dataStatus: 'READY',
          riskLevel: 'LOW',
          trendStatus: 'STABLE',
          progressSummary: { progressPercentage: 50, overdueTasks: 0, blockedTasks: 0 },
        },
      },
    })
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue(null)
    mockTasksApi.getTaskBoardSummary.mockResolvedValue([
      { status: 'DONE', count: 1 },
      { status: 'CANCELLED', count: 1 },
    ])

    render(
      <MemoryRouter>
        <StudentDashboardSummary />
      </MemoryRouter>,
    )

    expect(await screen.findByText('100%')).toBeTruthy()
    expect(screen.queryByText('50%')).toBeNull()
  })

  it('localizes READY contributionDataStatus to Vietnamese without leaking raw enum', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue({
      ...baseDashboard,
      contributionDataStatus: 'READY',
    })
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue({
      projectId: '10',
      currentGateCode: 'G2',
      taskProgress: 68,
      gates: [],
    })

    render(
      <MemoryRouter>
        <StudentDashboardSummary />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Đủ dữ liệu tổng hợp/)).toBeTruthy()
    expect(screen.queryByText(/\bREADY\b/)).toBeNull()
  })

  it('keeps EduNext alert out of priority queue (absorbed into Hero footer) and parses bracketed task codes cleanly', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue({
      ...baseDashboard,
      asOfUtc: '2026-12-17T07:41:00Z',
      taskDeadlines: [
        { id: 68178, title: '[GB-M3-28] Rà soát tài liệu đặc tả SRS', status: 'IN_PROGRESS', dueAtUtc: '2026-11-20T00:00:00Z', isOverdue: true },
      ],
      milestoneDeadlines: [
        { id: 50, title: 'Chốt nguyên mẫu sản phẩm Mốc 2', status: 'OPEN', dueDate: '2026-12-28', isOverdue: false },
      ],
    })
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue(null)

    render(
      <MemoryRouter>
        <StudentDashboardSummary needsEdunextReceipt />
      </MemoryRouter>,
    )

    // Bracketed code renders as ONE clean mono pill without doubled TASK-68178 prefix
    expect(await screen.findByText('GB-M3-28')).toBeTruthy()
    expect(screen.getByText('Rà soát tài liệu đặc tả SRS')).toBeTruthy()
    expect(screen.queryByText('TASK-68178')).toBeNull()
    expect(screen.queryByText(/\[GB-M3-28\]/)).toBeNull()

    // Yellow EduNext alert banner is no longer duplicated inside Việc cần xử lý ưu tiên
    expect(screen.queryByText('Ghi nhận mã biên nhận nộp bài trên cổng EduNext')).toBeNull()
    expect(screen.queryByText('14:41')).toBeNull()

    // Real milestones automatically feed TodayScheduleReadinessCard when no upcoming meetings exist
    expect(await screen.findByText('Mốc sắp tới')).toBeTruthy()
    expect(screen.getByText('Chốt nguyên mẫu sản phẩm Mốc 2')).toBeTruthy()
  })

  it('allows expanding truncated overdue milestones so counted deadlines are never unreachable', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue({
      ...baseDashboard,
      taskDeadlines: [],
      milestoneDeadlines: [
        { id: 1, title: 'Mốc quá hạn 1', status: 'OPEN', dueDate: '2026-10-01', isOverdue: true },
        { id: 2, title: 'Mốc quá hạn 2', status: 'OPEN', dueDate: '2026-10-02', isOverdue: true },
        { id: 3, title: 'Mốc quá hạn 3', status: 'OPEN', dueDate: '2026-10-03', isOverdue: true },
        { id: 4, title: 'Mốc quá hạn 4', status: 'OPEN', dueDate: '2026-10-04', isOverdue: true },
      ],
    })
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue(null)

    render(
      <MemoryRouter>
        <StudentDashboardSummary />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Mốc quá hạn 1')).toBeTruthy()
    expect(screen.queryByText('Mốc quá hạn 4')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Xem thêm 1 mục còn lại/ }))
    expect(screen.getByText('Mốc quá hạn 4')).toBeTruthy()
  })

  it('places RecentProjectFilesStrip inside the left workbench column directly beneath Việc cần xử lý ưu tiên', async () => {
    mockDashboardApi.getStudentDashboard.mockResolvedValue(baseDashboard)
    mockReviewGatesApi.getStudentReviewTimeline.mockResolvedValue(null)
    mockFilesApi.getProjectFiles.mockResolvedValue({
      page: 1,
      pageSize: 3,
      totalCount: 1,
      totalPages: 1,
      items: [
        {
          id: 1,
          parentType: 'REPORT',
          parentId: 1,
          fileName: 'GreenBite_SRS_Final_v3.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1_048_576,
          uploadedBy: 1,
          createdAt: '2026-12-16T00:00:00Z',
          scanStatus: 'READY',
        },
      ],
    })

    const { container } = render(
      <MemoryRouter>
        <StudentDashboardSummary />
      </MemoryRouter>,
    )

    await screen.findByText('GreenBite_SRS_Final_v3.pdf')
    const leftCol = container.querySelector('.sh-workbench-6040 > .sh-workbench-left')
    const rightCol = container.querySelector('.sh-workbench-6040 > .sh-workbench-right')
    expect(leftCol).not.toBeNull()
    expect(rightCol).not.toBeNull()
    expect(leftCol?.querySelector('.sh-priority-card')).not.toBeNull()
    expect(leftCol?.querySelector('#priority-queue-heading')).not.toBeNull()
    expect(leftCol?.querySelector('#recent-files-heading')).not.toBeNull()
    expect(leftCol?.querySelector('.sh-files-stack')).not.toBeNull()
    expect(rightCol?.querySelector('.sh-contribution-card')).not.toBeNull()
    // Priority refresh button uses uniform bordered IconActionButton styling
    const refreshBtn = screen.getByRole('button', { name: 'Tải lại' })
    expect(refreshBtn.className).toContain('ui-icon-action--bordered')
  })
})
