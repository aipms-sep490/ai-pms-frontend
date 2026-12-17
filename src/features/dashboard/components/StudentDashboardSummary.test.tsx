import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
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
}))

vi.mock('../api/dashboard-api', () => mockDashboardApi)
vi.mock('../../review-gates/api/review-gates-api', () => mockReviewGatesApi)
vi.mock('../../../services/api/tasks.api', () => mockTasksApi)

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
})
