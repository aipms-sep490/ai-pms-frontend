import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { HttpError } from '../../services/http/http-client'
import { ExecutionAccessProvider } from '../execution/context/ExecutionAccessProvider'
import type { ExecutionAccess } from '../execution/context/ExecutionAccessContext'
import { ProgressReportDetailPage } from './ProgressReportDetailPage'
import type { ReportDetail } from './report-types'

const api = vi.hoisted(() => ({
  getProgressReports: vi.fn(),
  getProgressReport: vi.fn(),
  getProgressReportPrefill: vi.fn(),
  createProgressReport: vi.fn(),
  updateProgressReport: vi.fn(),
  submitProgressReport: vi.fn(),
  addProgressReportFeedback: vi.fn(),
  getReportingCycles: vi.fn(),
  getProgressReportEvidence: vi.fn(),
  bundleProgressReportEvidence: vi.fn(),
}))

vi.mock('../../services/api/progress-reports.api', () => api)
vi.mock('../ai/ai-api', () => ({ getReportAiSummary: vi.fn().mockResolvedValue(null) }))

const submittedReport: ReportDetail = {
  id: 21,
  projectId: 9,
  submittedBy: 2,
  submittedByName: 'Nguyễn Minh Anh',
  reportType: 'WEEKLY',
  periodStart: '2026-09-14',
  periodEnd: '2026-09-20',
  summary: 'Hoàn thành sprint 1',
  completedWork: 'Tích hợp API',
  inProgressWork: 'Kiểm thử',
  blockers: 'Không có',
  risks: 'Không có',
  nextActions: 'Chuẩn bị Chặng 1',
  plannedWork: null,
  issuesAndRisks: null,
  status: 'REVIEWED',
  submittedAt: '2026-09-20T09:00:00Z',
  isLate: false,
  createdAt: '2026-09-19T08:00:00Z',
  updatedAt: '2026-09-20T10:00:00Z',
  concurrencyToken: 'tok-21',
  progressReportPeriodId: 101,
  attachmentCount: 3,
  feedbacks: [
    {
      id: 1,
      projectId: 9,
      supervisorAssignmentId: 10,
      supervisorUserId: 50,
      supervisorName: 'TS. Vũ Đức Minh',
      supervisorRole: 'PRIMARY',
      majorId: 1,
      majorCode: 'SE',
      majorName: 'Kỹ thuật phần mềm',
      progressReportId: 21,
      feedbackText: 'Tiến độ tốt, bám sát yêu cầu Chặng 1.',
      createdAt: '2026-09-20T11:00:00Z',
      updatedAt: '2026-09-20T11:00:00Z',
    },
    {
      id: 2,
      projectId: 9,
      supervisorAssignmentId: 11,
      supervisorUserId: 51,
      supervisorName: 'ThS. Trần Hồng Nhung',
      supervisorRole: 'DISCIPLINE_MENTOR',
      majorId: 2,
      majorCode: 'MKT',
      majorName: 'Marketing',
      progressReportId: 21,
      feedbackText: 'Cần bổ sung phân tích khách hàng mục tiêu.',
      createdAt: '2026-09-20T12:00:00Z',
      updatedAt: '2026-09-20T12:00:00Z',
    },
    {
      id: 3,
      projectId: 9,
      supervisorAssignmentId: 12,
      supervisorUserId: 52,
      supervisorName: 'ThS. Lê Văn Cũ',
      progressReportId: 21,
      feedbackText: 'Nhận xét từ dữ liệu cũ không có trường vai trò.',
      createdAt: '2026-09-20T13:00:00Z',
      updatedAt: '2026-09-20T13:00:00Z',
    },
  ],
}

function makeAccess(canCreateAllowed: boolean): ExecutionAccess {
  return {
    project: { id: 9, title: 'Đồ án AI-PMS', status: 'ACTIVE' } as ExecutionAccess['project'],
    actor: 'student',
    canManageStructure: true,
    executionCapabilities: {
      status: 'ready',
      get: () => ({ state: canCreateAllowed ? 'allowed' : 'denied', allowed: canCreateAllowed, reasons: [] }),
    },
    currentUserId: 2,
    routeBase: '/project',
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  api.getProgressReport.mockResolvedValue(submittedReport)
})

afterEach(() => {
  cleanup()
})

describe('T01 & T03 Progress Report Evidence fallback, Retry, Effect stability & Feedback Role Badges', () => {
  it('shows fallback attachmentCount skeleton while /evidence loads, displays Retry on 408 timeout, and renders distinct PRIMARY vs Mentor feedback badges', async () => {
    let rejectEvidence!: (reason: unknown) => void
    api.getProgressReportEvidence
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectEvidence = reject }))
      .mockResolvedValueOnce({
        reportId: 21,
        projectId: 9,
        periodStart: '2026-09-14',
        periodEnd: '2026-09-20',
        candidates: [],
        attachedFiles: [
          {
            id: 701,
            parentType: 'REPORT',
            parentId: 21,
            fileName: 'MinhChung_Tuan1.zip',
            contentType: 'application/zip',
            sizeBytes: 2048,
            uploadedBy: 2,
            createdAt: '2026-09-20T08:30:00Z',
          },
        ],
        meetingMinutes: [],
      })

    const router = createMemoryRouter(
      [
        {
          element: (
            <ExecutionAccessProvider value={makeAccess(true)}>
              <Outlet />
            </ExecutionAccessProvider>
          ),
          children: [{ path: '/project/reports/:reportId', element: <ProgressReportDetailPage /> }],
        },
      ],
      { initialEntries: ['/project/reports/21'] },
    )

    render(<RouterProvider router={router} />)

    // While /evidence is pending: shows fallback count (3 tệp đính kèm) instead of 0 tệp
    expect(await screen.findByText('3 tệp đính kèm')).toBeTruthy()
    expect(screen.getByText(/Đang tải danh sách minh chứng của báo cáo \(3 tệp đính kèm\)/)).toBeTruthy()

    // Distinct T03 feedback badges
    expect(screen.getByText('GVHD Chính')).toBeTruthy()
    expect(screen.getByText('Cố vấn Marketing')).toBeTruthy()
    expect(screen.getByText('Phản hồi giảng viên')).toBeTruthy()

    // Wait until /evidence request is in flight before rejecting it
    await waitFor(() => expect(api.getProgressReportEvidence).toHaveBeenCalledTimes(1))

    // Trigger 408 timeout -> shows clear Vietnamese error + Retry button and recovers
    rejectEvidence(new HttpError('Yêu cầu vượt quá thời gian chờ phản hồi từ máy chủ. Vui lòng thử lại.', 408, { code: 'REQUEST_TIMEOUT' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('vượt quá thời gian chờ')
    const retryBtn = screen.getByRole('button', { name: 'Thử tải lại' })
    fireEvent.click(retryBtn)

    expect(await screen.findByText('MinhChung_Tuan1.zip')).toBeTruthy()
    expect(api.getProgressReportEvidence).toHaveBeenCalledTimes(2)
  })

  it('does not abort or refetch getProgressReport when canCreate changes in detail mode (create=false)', async () => {
    api.getProgressReportEvidence.mockResolvedValue({
      reportId: 21,
      projectId: 9,
      periodStart: '2026-09-14',
      periodEnd: '2026-09-20',
      candidates: [],
      attachedFiles: [],
      meetingMinutes: [],
    })

    const router = createMemoryRouter(
      [{ path: '/project/reports/:reportId', element: <ProgressReportDetailPage /> }],
      { initialEntries: ['/project/reports/21'] },
    )

    const { rerender } = render(
      <ExecutionAccessProvider value={makeAccess(false)}>
        <RouterProvider router={router} />
      </ExecutionAccessProvider>,
    )

    expect(await screen.findByText('Hoàn thành sprint 1')).toBeTruthy()
    expect(api.getProgressReport).toHaveBeenCalledTimes(1)

    rerender(
      <ExecutionAccessProvider value={makeAccess(true)}>
        <RouterProvider router={router} />
      </ExecutionAccessProvider>,
    )

    await waitFor(() => expect(api.getProgressReport).toHaveBeenCalledTimes(1))
  })
})
