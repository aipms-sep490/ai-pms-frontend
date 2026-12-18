import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { ExecutionAccessProvider } from '../execution/context/ExecutionAccessProvider'
import type { ExecutionAccess } from '../execution/context/ExecutionAccessContext'
import { HttpError } from '../../services/http/http-client'
import { ProgressReportDetailPage } from './ProgressReportDetailPage'
import { ProgressReportsPage } from './ProgressReportsPage'
import type { ReportDetail } from './report-types'
import type { ReportingCycle } from '../../services/api/progress-reports.api'
import { reportError, reportFieldErrors, reportNeedsAuthoritativeRefresh } from './report-errors'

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
const ai = vi.hoisted(() => ({ getReportAiSummary: vi.fn() }))
vi.mock('../../services/api/progress-reports.api', () => api)
vi.mock('../ai/ai-api', () => ai)

const sampleCycle: ReportingCycle = {
  id: 101,
  projectId: 9,
  projectPeriodId: 1,
  reportType: 'WEEKLY',
  periodStart: '2026-09-14',
  periodEnd: '2026-09-20',
  deadline: '2099-09-25T23:59:59Z',
  latePolicy: 'BLOCK',
  createdBy: 1,
  createdAt: '2026-09-10T00:00:00Z',
  updatedAt: '2026-09-10T00:00:00Z',
  concurrencyToken: 'cycle-token',
}

const draft: ReportDetail = {
  id: 17,
  projectId: 9,
  submittedBy: 2,
  submittedByName: 'Nguyễn Minh Anh',
  reportType: 'WEEKLY',
  periodStart: '2026-09-14',
  periodEnd: '2026-09-20',
  summary: 'Hoàn thành chức năng đăng ký',
  completedWork: 'Tích hợp API đề tài',
  inProgressWork: 'Kiểm thử giao diện',
  blockers: 'Không có',
  risks: 'Không có',
  nextActions: 'Kiểm tra phản hồi',
  plannedWork: 'Kiểm thử với giảng viên',
  issuesAndRisks: 'Không có',
  status: 'DRAFT',
  submittedAt: null,
  isLate: null,
  createdAt: '2026-09-20T08:00:00Z',
  updatedAt: '2026-09-20T08:00:00Z',
  concurrencyToken: 'report-token',
  feedbacks: [],
  progressReportPeriodId: 101,
}

const capabilities = (allowed: boolean) => ({
  status: 'ready' as const,
  get: () => ({ state: allowed ? ('allowed' as const) : ('denied' as const), allowed, reasons: [] }),
})

function mount({
  actor = 'student',
  leader = true,
  path = '/project/reports/17',
  createAllowed = actor === 'student',
}: { actor?: 'student' | 'supervisor'; leader?: boolean; path?: string; createAllowed?: boolean } = {}) {
  const access: ExecutionAccess = {
    project: { id: 9, title: 'Quản lý đồ án', status: 'ACTIVE' } as ExecutionAccess['project'],
    actor,
    canManageStructure: leader,
    executionCapabilities: actor === 'student' ? capabilities(createAllowed) : undefined,
    currentUserId: actor === 'student' ? 2 : 5,
    routeBase: '/project',
  }
  const router = createMemoryRouter(
    [
      {
        element: (
          <ExecutionAccessProvider value={access}>
            <Outlet />
          </ExecutionAccessProvider>
        ),
        children: [
          { path: '/project/reports', element: <ProgressReportsPage /> },
          { path: '/project/reports/new', element: <ProgressReportDetailPage create /> },
          { path: '/project/reports/:reportId', element: <ProgressReportDetailPage /> },
        ],
      },
    ],
    { initialEntries: [path] }
  )
  return { ...render(<RouterProvider router={router} />), router }
}

const input = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name, { exact: false }), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.resetAllMocks()
  api.getProgressReport.mockResolvedValue(draft)
  api.getProgressReportPrefill.mockResolvedValue({
    progressReportPeriodId: null, reportType: 'WEEKLY', periodStart: '2026-09-14', periodEnd: '2026-09-20',
    suggested: { summary: null, completedWork: null, inProgressWork: null, blockers: null, risks: null, nextActions: null },
    evidence: [], insufficientData: true,
  })
  api.getProgressReports.mockResolvedValue({ items: [draft], page: 1, pageSize: 10, totalCount: 1, totalPages: 1 })
  api.getReportingCycles.mockResolvedValue({ items: [sampleCycle], page: 1, pageSize: 50, totalCount: 1, totalPages: 1 })
  api.getProgressReportEvidence.mockResolvedValue({
    reportId: 17,
    projectId: 9,
    periodStart: '2026-09-14',
    periodEnd: '2026-09-20',
    candidates: [],
    attachedFiles: [],
  })
  ai.getReportAiSummary.mockResolvedValue({
    projectId: 9,
    reportId: 17,
    reportType: 'WEEKLY',
    periodStart: '2026-09-14',
    periodEnd: '2026-09-20',
    summary: { completed: '', inProgress: '', blockers: '', risks: '', nextActions: '' },
    contextScope: 'PROJECT',
    evidence: [],
    limitationNote: null,
    generatedAt: '2026-09-20T08:00:00Z',
  })
})
afterEach(cleanup)

describe('Progress reports workflow', () => {
  it('stages optional prefill without marking form dirty until user clicks Áp dụng gợi ý, and localizes risk strings', async () => {
    api.getProgressReportPrefill.mockResolvedValue({
      progressReportPeriodId: null, reportType: 'WEEKLY', periodStart: '2026-09-14', periodEnd: '2026-09-20',
      suggested: { summary: 'Tiến độ từ dự án', completedWork: 'Đã xong task', inProgressWork: null, blockers: null, risks: '- CRITICAL: Thiếu dữ liệu test', nextActions: null },
      evidence: [{ type: 'TASK', id: 1, title: '[INT] Tích hợp tracking MKT', status: 'DONE' }], insufficientData: false,
    })
    mount({ path: '/project/reports/new' })
    const summary = await screen.findByLabelText(/Tóm tắt tiến độ/) as HTMLTextAreaElement
    // Wait for prefill banner to appear; form must remain clean (0/5 mục, empty summary) before explicit apply!
    const applyBtn = await screen.findByRole('button', { name: 'Áp dụng gợi ý' })
    expect(summary.value).toBe('')
    expect(screen.getByText('0/5 mục (0%)')).toBeTruthy()
    expect(screen.getByText('INT')).toBeTruthy()

    fireEvent.click(applyBtn)
    await waitFor(() => expect(summary.value).toBe('Tiến độ từ dự án'))
    expect(api.getProgressReportPrefill).toHaveBeenCalledWith(9, undefined, expect.any(AbortSignal))
    expect(summary.className).toContain('report-suggested-field')
    expect((screen.getByLabelText(/Rủi ro tiềm ẩn/) as HTMLTextAreaElement).value).toBe('- Khẩn cấp: Thiếu dữ liệu test')
    expect((screen.getByLabelText(/Vướng mắc/) as HTMLTextAreaElement).value).toBe('')
    expect(screen.getByRole('note').textContent).toContain('hãy kiểm tra và sửa')
    cleanup()
    mount()
    await screen.findByLabelText(/Tóm tắt tiến độ/)
    expect(api.getProgressReportPrefill).toHaveBeenCalledTimes(1)
  })

  it('keeps manual input when a selected cycle fetches fresh suggestions', async () => {
    api.getProgressReportPrefill.mockResolvedValueOnce({
      progressReportPeriodId: null, reportType: 'WEEKLY', periodStart: '2026-09-14', periodEnd: '2026-09-20',
      suggested: { summary: 'Gợi ý cũ', completedWork: null, inProgressWork: null, blockers: null, risks: null, nextActions: null }, evidence: [], insufficientData: false,
    }).mockResolvedValueOnce({
      progressReportPeriodId: 101, reportType: 'WEEKLY', periodStart: '2026-09-14', periodEnd: '2026-09-20',
      suggested: { summary: 'Gợi ý kỳ', completedWork: 'Xong API', inProgressWork: null, blockers: null, risks: null, nextActions: null }, evidence: [], insufficientData: false,
    })
    mount({ path: '/project/reports/new' })
    const summary = await screen.findByLabelText(/Tóm tắt tiến độ/) as HTMLTextAreaElement
    fireEvent.click(await screen.findByRole('button', { name: 'Áp dụng gợi ý' }))
    await waitFor(() => expect(summary.value).toBe('Gợi ý cũ'))
    input('Tóm tắt tiến độ', 'Tôi đã sửa')
    expect(summary.className).not.toContain('report-suggested-field')
    fireEvent.change(screen.getByLabelText(/Chọn kỳ báo cáo/), { target: { value: '101' } })
    await waitFor(() => expect(api.getProgressReportPrefill).toHaveBeenLastCalledWith(9, 101, expect.any(AbortSignal)))
    fireEvent.click(await screen.findByRole('button', { name: /Áp dụng gợi ý|Cập nhật gợi ý kỳ mới/ }))
    await waitFor(() => expect((screen.getByLabelText(/Công việc đã hoàn thành/) as HTMLTextAreaElement).value).toBe('Xong API'))
    expect(summary.value).toBe('Tôi đã sửa')
    click('Bỏ gợi ý, nhập lại từ đầu')
    expect(summary.value).toBe('Tôi đã sửa')
    expect((screen.getByLabelText(/Công việc đã hoàn thành/) as HTMLTextAreaElement).value).toBe('')
  })

  it('keeps the new report usable when prefill fails', async () => {
    api.getProgressReportPrefill.mockRejectedValue(new HttpError('Unavailable', 500))
    mount({ path: '/project/reports/new' })
    const summary = await screen.findByLabelText(/Tóm tắt tiến độ/) as HTMLTextAreaElement
    await waitFor(() => expect(api.getProgressReportPrefill).toHaveBeenCalledTimes(1))
    expect(summary.value).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
    input('Tóm tắt tiến độ', 'Tự nhập báo cáo')
    expect(summary.value).toBe('Tự nhập báo cáo')
  })

  it('receives successive AI drafts on the create route without saving a report', async () => {
    api.getProgressReports.mockResolvedValue({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    api.getProgressReportPrefill.mockImplementation(async (_projectId: number, periodId?: number) => ({
      progressReportPeriodId: 101, reportType: 'WEEKLY', periodStart: sampleCycle.periodStart, periodEnd: sampleCycle.periodEnd,
      suggested: { summary: periodId ? 'Server suggestion' : null, completedWork: periodId ? 'Server task' : null, inProgressWork: null, blockers: null, risks: null, nextActions: null },
      evidence: [], insufficientData: false,
    }))
    const { router } = mount({ path: '/project/reports/new' })
    await screen.findByRole('combobox')
    const assistantDraft = {
      kind: 'WEEKLY_REPORT', projectId: 9, title: 'Weekly report', description: 'First AI summary',
      report: { periodStart: sampleCycle.periodStart, periodEnd: sampleCycle.periodEnd, completedWork: 'API completed' },
    }
    await act(async () => { await router.navigate('/project/reports/new', { state: { assistantDraft } }) })
    expect(await screen.findByDisplayValue('First AI summary')).toBeTruthy()
    expect(screen.getByDisplayValue('API completed')).toBeTruthy()
    await waitFor(() => expect(api.getProgressReportPrefill).toHaveBeenCalledWith(9, 101, expect.any(AbortSignal)))
    expect(screen.queryByDisplayValue('Server suggestion')).toBeNull()
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('101')
    await act(async () => { await router.navigate('/project/reports/new', { state: { assistantDraft: { ...assistantDraft, description: 'Revised AI summary' } } }) })
    expect(await screen.findByDisplayValue('Revised AI summary')).toBeTruthy()
    expect(api.createProgressReport).not.toHaveBeenCalled()
    expect(api.submitProgressReport).not.toHaveBeenCalled()
  })

  it('opens a report through its row without a duplicate view action', async () => {
    mount({ path: '/project/reports' })
    const row = await screen.findByRole('link', { name: /Hoàn thành chức năng đăng ký/ })
    expect(row.getAttribute('href')).toBe('/project/reports/17')
    expect(screen.queryByText('Xem báo cáo')).toBeNull()
    fireEvent.click(row)
    expect(await screen.findByRole('heading', { name: 'Chi tiết báo cáo' })).toBeTruthy()
  })

  it('keeps the unsaved edit guard when using Back from a direct report link', async () => {
    mount()
    await screen.findByLabelText(/Tóm tắt tiến độ/)
    input('Tóm tắt tiến độ', 'Nội dung chưa lưu')
    fireEvent.click(screen.getByRole('link', { name: 'Danh sách báo cáo' }))
    expect(await screen.findByText('Bạn có nội dung chưa lưu. Rời trang sẽ bỏ những thay đổi này.')).toBeTruthy()
    click('Ở lại soạn tiếp')
    expect((screen.getByLabelText(/Tóm tắt tiến độ/) as HTMLTextAreaElement).value).toBe('Nội dung chưa lưu')
    fireEvent.click(screen.getByRole('link', { name: 'Danh sách báo cáo' }))
    click('Bỏ thay đổi và rời trang')
    expect(await screen.findByRole('heading', { name: 'Lịch sử báo cáo' })).toBeTruthy()
    expect(api.updateProgressReport).not.toHaveBeenCalled()
  })

  it('protects unsaved edits when navigating away and allows an explicit discard', async () => {
    mount()
    await screen.findByLabelText(/Tóm tắt tiến độ/)
    input('Tóm tắt tiến độ', 'Nội dung chưa lưu')
    fireEvent.click(screen.getByRole('link', { name: 'Danh sách báo cáo' }))
    await screen.findByText(/Bạn có nội dung chưa lưu/)
    click('Ở lại soạn tiếp')
    expect((screen.getByLabelText(/Tóm tắt tiến độ/) as HTMLTextAreaElement).value).toBe('Nội dung chưa lưu')
    fireEvent.click(screen.getByRole('link', { name: 'Danh sách báo cáo' }))
    click('Bỏ thay đổi và rời trang')
    await screen.findByRole('heading', { name: 'Lịch sử báo cáo' })
    expect(api.updateProgressReport).not.toHaveBeenCalled()
  })

  it('creates a trimmed draft with cycle selection then opens its persisted detail', async () => {
    api.createProgressReport.mockResolvedValue(draft)
    api.getProgressReports.mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports/new' })

    const cycleSelect = await screen.findByLabelText(/Chọn kỳ báo cáo/)
    fireEvent.change(cycleSelect, { target: { value: '101' } })

    input('Tóm tắt tiến độ', '  Hoàn thành chức năng đăng ký  ')
    click('Lưu bản nháp')

    await screen.findByText('Người tạo: Nguyễn Minh Anh')
    expect(api.createProgressReport).toHaveBeenCalledWith(9, {
      reportType: 'WEEKLY',
      periodStart: '2026-09-14',
      periodEnd: '2026-09-20',
      progressReportPeriodId: 101,
      summary: draft.summary,
      completedWork: null,
      inProgressWork: null,
      blockers: null,
      risks: null,
      nextActions: null,
      plannedWork: null,
    })
  })

  it('lets a member create a report when the backend action allows it', async () => {
    api.createProgressReport.mockResolvedValue(draft)
    api.getProgressReports.mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    mount({ leader: false, path: '/project/reports/new', createAllowed: true })

    const cycleSelect = await screen.findByLabelText(/Chọn kỳ báo cáo/)
    fireEvent.change(cycleSelect, { target: { value: '101' } })

    input('Tóm tắt tiến độ', 'Tiến độ của tôi')
    click('Lưu bản nháp')

    await screen.findByText('Người tạo: Nguyễn Minh Anh')
    expect(api.createProgressReport).toHaveBeenCalledTimes(1)
  })

  it('hides and blocks report creation when capability is unavailable or denied', async () => {
    mount({ path: '/project/reports', createAllowed: false })
    await screen.findByText(draft.summary)
    expect(screen.queryByRole('link', { name: /Tạo báo cáo/ })).toBeNull()
    cleanup()
    mount({ path: '/project/reports/new', createAllowed: false })
    expect(await screen.findByText(/Bạn chưa thể tạo báo cáo/)).toBeTruthy()
    expect(api.getReportingCycles).not.toHaveBeenCalled()
    expect(api.createProgressReport).not.toHaveBeenCalled()
  })

  it('validates blank summary and cycle selection before submitting', async () => {
    api.getProgressReports.mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports/new' })

    await screen.findByLabelText(/Chọn kỳ báo cáo/)
    input('Tóm tắt tiến độ', 'Tiến độ hợp lệ')
    fireEvent.submit(screen.getByRole('button', { name: 'Lưu bản nháp' }).closest('form')!)
    expect(screen.getByText('Vui lòng chọn kỳ báo cáo trước khi lưu.')).toBeTruthy()

    const cycleSelect = screen.getByLabelText(/Chọn kỳ báo cáo/)
    fireEvent.change(cycleSelect, { target: { value: '101' } })
    input('Tóm tắt tiến độ', '   ')
    fireEvent.submit(screen.getByRole('button', { name: 'Lưu bản nháp' }).closest('form')!)
    expect(screen.getByText('Vui lòng nhập tóm tắt tiến độ.')).toBeTruthy()
    expect(api.createProgressReport).not.toHaveBeenCalled()
  })

  it('allows members to edit drafts but never to submit', async () => {
    api.updateProgressReport.mockResolvedValue({ ...draft, summary: 'Đã cập nhật' })
    mount({ leader: false })
    await screen.findByLabelText(/Tóm tắt tiến độ/)
    expect(screen.queryByRole('button', { name: 'Nộp cho GVHD' })).toBeNull()
    input('Tóm tắt tiến độ', 'Đã cập nhật')
    click('Lưu thay đổi')
    await screen.findByText(/Đã lưu thay đổi/)
    expect(api.updateProgressReport).toHaveBeenCalledWith(17, {
      summary: 'Đã cập nhật',
      completedWork: draft.completedWork,
      inProgressWork: draft.inProgressWork,
      blockers: draft.blockers,
      risks: draft.risks,
      nextActions: draft.nextActions,
      plannedWork: draft.plannedWork,
      issuesAndRisks: draft.issuesAndRisks,
      progressReportPeriodId: 101,
      concurrencyToken: 'report-token',
    })
  })

  it('blocks submit for a blank summary and unsaved changes', async () => {
    api.getProgressReport.mockResolvedValue({ ...draft, summary: ' ' })
    mount()
    const submit = (await screen.findByRole('button', { name: 'Nộp cho GVHD' })) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    input('Tóm tắt tiến độ', 'Đã hoàn thành')
    expect(submit.disabled).toBe(true)
    expect(screen.getByText('Lưu thay đổi trước khi nộp.')).toBeTruthy()
    expect(api.submitProgressReport).not.toHaveBeenCalled()
  })

  it('requires confirmation, submits once and locks the report', async () => {
    let resolve!: (value: ReportDetail) => void
    api.submitProgressReport.mockReturnValue(new Promise((done) => { resolve = done }))
    mount()
    await screen.findByRole('button', { name: 'Nộp cho GVHD' })
    click('Nộp cho GVHD')
    expect(api.submitProgressReport).not.toHaveBeenCalled()
    click('Xác nhận nộp')
    fireEvent.click(screen.getByRole('button', { name: 'Đang nộp…' }))
    expect(api.submitProgressReport).toHaveBeenCalledTimes(1)
    await act(async () => resolve({ ...draft, status: 'SUBMITTED', submittedAt: '2026-09-21T08:00:00Z' }))
    expect(await screen.findByText('Đã nộp')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('preserves unsaved content when saving fails', async () => {
    api.updateProgressReport.mockRejectedValue(new HttpError('conflict', 409))
    mount()
    await screen.findByLabelText(/Tóm tắt tiến độ/)
    input('Tóm tắt tiến độ', 'Nội dung cần giữ lại')
    click('Lưu thay đổi')
    await screen.findByRole('alert')
    expect((screen.getByLabelText(/Tóm tắt tiến độ/) as HTMLTextAreaElement).value).toBe('Nội dung cần giữ lại')
    expect(screen.getByText('Lưu thay đổi trước khi nộp.')).toBeTruthy()
  })

  it('refreshes a report locked by another session and switches the editor to read-only', async () => {
    api.getProgressReport
      .mockResolvedValueOnce(draft)
      .mockResolvedValueOnce({ ...draft, status: 'SUBMITTED', submittedAt: '2026-09-21T08:00:00Z' })
    api.updateProgressReport.mockRejectedValueOnce(new HttpError('private', 409, { code: 'REPORT_NOT_EDITABLE' }))
    mount({ leader: false })
    await screen.findByLabelText(/Tóm tắt tiến độ/)
    input('Tóm tắt tiến độ', 'Nội dung từ phiên cũ')
    click('Lưu thay đổi')
    expect(await screen.findByText('Đã nộp')).toBeTruthy()
    expect(api.getProgressReport).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(api.updateProgressReport).toHaveBeenCalledOnce()
  })

  it('refreshes every report 409 independently of the display action', () => {
    expect(reportNeedsAuthoritativeRefresh(new HttpError('private', 409, { code: 'REPORT_NOT_EDITABLE' }))).toBe(true)
    expect(reportNeedsAuthoritativeRefresh(new HttpError('private', 409, { code: 'STALE_CONCURRENCY_TOKEN' }))).toBe(true)
    expect(reportNeedsAuthoritativeRefresh(new HttpError('private', 409, { code: 'UNKNOWN' }))).toBe(true)
  })

  it('does not reveal a report from another project', async () => {
    api.getProgressReport.mockResolvedValue({ ...draft, projectId: 999 })
    mount()
    await screen.findByText('Báo cáo không thuộc đồ án đang mở.')
    expect(screen.queryByText(draft.summary)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nộp cho GVHD' })).toBeNull()
  })

  it('rejects an invalid detail ID without calling the API', async () => {
    mount({ path: '/project/reports/invalid' })
    await screen.findByText('Đường dẫn báo cáo không hợp lệ.')
    expect(api.getProgressReport).not.toHaveBeenCalled()
  })

  it('lets supervisors read drafts but not edit or comment', async () => {
    mount({ actor: 'supervisor' })
    await screen.findByText(draft.summary)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nộp cho GVHD' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Gửi phản hồi' })).toBeNull()
  })

  it('posts supervisor feedback and reloads authoritative REVIEWED detail', async () => {
    const feedback = { id: 44, supervisorName: 'ThS. Trần Mai', feedbackText: 'Bổ sung kiểm thử phân quyền.', createdAt: '2026-09-21T08:30:00Z' }
    api.getProgressReport.mockResolvedValueOnce({ ...draft, status: 'SUBMITTED' }).mockResolvedValue({ ...draft, status: 'REVIEWED', feedbacks: [feedback] })
    api.addProgressReportFeedback.mockResolvedValue(feedback)
    mount({ actor: 'supervisor' })
    await screen.findByLabelText('Phản hồi mới')
    input('Phản hồi mới', `  ${feedback.feedbackText}  `)
    click('Gửi phản hồi')
    await screen.findByText('Đã nhận xét')
    expect(screen.getByText(feedback.feedbackText)).toBeTruthy()
    expect(api.addProgressReportFeedback).toHaveBeenCalledWith(17, feedback.feedbackText, 'report-token')
    expect((screen.getByLabelText('Phản hồi mới') as HTMLTextAreaElement).value).toBe('')
  })

  it('retains feedback on forbidden POST without fabricating success', async () => {
    api.getProgressReport.mockResolvedValue({ ...draft, status: 'SUBMITTED' })
    api.addProgressReportFeedback.mockRejectedValue(new HttpError('forbidden', 403))
    mount({ actor: 'supervisor' })
    await screen.findByLabelText('Phản hồi mới')
    input('Phản hồi mới', 'Cần thêm kiểm thử')
    click('Gửi phản hồi')
    expect((await screen.findByRole('alert')).textContent).toContain('không có quyền')
    expect((screen.getByLabelText('Phản hồi mới') as HTMLTextAreaElement).value).toBe('Cần thêm kiểm thử')
    expect(screen.queryByText('Đã nhận xét')).toBeNull()
  })

  it('refreshes authoritative detail and retains feedback on a concurrency conflict', async () => {
    api.getProgressReport.mockResolvedValue({ ...draft, status: 'SUBMITTED' })
    api.addProgressReportFeedback.mockRejectedValue(new HttpError('conflict', 409, { code: 'STALE_CONCURRENCY_TOKEN' }))
    mount({ actor: 'supervisor' })
    await screen.findByLabelText('Phản hồi mới')
    input('Phản hồi mới', 'Giữ lại phản hồi này')
    click('Gửi phản hồi')
    expect((await screen.findByRole('alert')).textContent).toContain('Báo cáo đã thay đổi')
    await waitFor(() => expect(api.getProgressReport.mock.calls.length).toBeGreaterThanOrEqual(2))
    expect((screen.getByLabelText('Phản hồi mới') as HTMLTextAreaElement).value).toBe('Giữ lại phản hồi này')
    expect(api.addProgressReportFeedback).toHaveBeenCalledTimes(1)
  })

  it('does not re-post feedback when the refresh after success fails', async () => {
    api.getProgressReport.mockResolvedValueOnce({ ...draft, status: 'SUBMITTED' }).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue({ ...draft, status: 'REVIEWED' })
    api.addProgressReportFeedback.mockResolvedValue({ id: 44 })
    mount({ actor: 'supervisor' })
    await screen.findByLabelText('Phản hồi mới')
    input('Phản hồi mới', 'Đã xem')
    click('Gửi phản hồi')
    await screen.findByRole('alert')
    expect(screen.getByText('Đã gửi phản hồi cho nhóm.')).toBeTruthy()
    click('Tải lại')
    await screen.findByText('Đã nhận xét')
    expect(api.addProgressReportFeedback).toHaveBeenCalledTimes(1)
  })

  it('shows reviewed feedback read-only for students after a reload', async () => {
    api.getProgressReport.mockResolvedValue({
      ...draft,
      status: 'REVIEWED',
      feedbacks: [{ id: 1, supervisorName: 'ThS. Mai', createdAt: '2026-09-21', feedbackText: 'Hoàn thiện tài liệu kiểm thử.' }],
    })
    mount()
    await screen.findByText('Hoàn thiện tài liệu kiểm thử.')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Gửi phản hồi' })).toBeNull()
  })

  it('shows supervisor feedback as a newest-first history with actor and time', async () => {
    api.getProgressReport.mockResolvedValue({ ...draft, status: 'REVIEWED', feedbacks: [
      { id: 1, supervisorName: 'ThS. Mai', createdAt: '2026-09-20T08:00:00Z', feedbackText: 'Rà soát lần đầu.' },
      { id: 2, supervisorName: 'ThS. An', createdAt: '2026-09-21T08:00:00Z', feedbackText: 'Đã đối chiếu lần hai.' },
    ] })
    mount()
    await screen.findByText('Đã đối chiếu lần hai.')
    const history = screen.getByRole('list', { name: 'Lịch sử phản hồi' })
    expect(history.querySelectorAll('li')[0].textContent).toContain('ThS. An')
    expect(history.querySelector('time')?.getAttribute('dateTime')).toBe('2026-09-21T08:00:00Z')
  })

  it('disables cycles that already have an existing progress report', async () => {
    const cycle2: ReportingCycle = {
      ...sampleCycle,
      id: 102,
      periodStart: '2026-09-21',
      periodEnd: '2026-09-27',
      deadline: '2026-09-28T23:59:59Z',
    }
    api.getReportingCycles.mockResolvedValueOnce({ items: [sampleCycle, cycle2], page: 1, pageSize: 50, totalCount: 2, totalPages: 1 })
    api.getProgressReports.mockResolvedValueOnce({ items: [draft], page: 1, pageSize: 50, totalCount: 1, totalPages: 1 })
    mount({ path: '/project/reports/new' })

    const cycleSelect = (await screen.findByLabelText(/Chọn kỳ báo cáo/)) as HTMLSelectElement
    const option1 = cycleSelect.querySelector('option[value="101"]') as HTMLOptionElement
    const option2 = cycleSelect.querySelector('option[value="102"]') as HTMLOptionElement

    expect(option1.disabled).toBe(true)
    expect(option1.textContent).toContain('Đã có báo cáo')
    expect(option2.disabled).toBe(false)
  })

  it('loads every cycle and report page before offering a cycle for a new draft', async () => {
    const laterCycle: ReportingCycle = {
      ...sampleCycle,
      id: 102,
      periodStart: '2026-09-21',
      periodEnd: '2026-09-27',
    }
    api.getReportingCycles
      .mockResolvedValueOnce({ items: [sampleCycle], page: 1, pageSize: 20, totalCount: 2, totalPages: 2 })
      .mockResolvedValueOnce({ items: [laterCycle], page: 2, pageSize: 20, totalCount: 2, totalPages: 2 })
    api.getProgressReports
      .mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 1, totalPages: 2 })
      .mockResolvedValueOnce({ items: [{ ...draft, progressReportPeriodId: 102 }], page: 2, pageSize: 50, totalCount: 1, totalPages: 2 })
    mount({ path: '/project/reports/new' })

    const cycleSelect = await screen.findByLabelText(/Chọn kỳ báo cáo/) as HTMLSelectElement
    expect(api.getReportingCycles).toHaveBeenCalledWith(9, expect.any(AbortSignal), 2)
    expect(api.getProgressReports).toHaveBeenCalledWith(9, { page: 2, pageSize: 50 }, expect.any(AbortSignal))
    expect((cycleSelect.querySelector('option[value="102"]') as HTMLOptionElement).disabled).toBe(true)
  })

  it('shows empty state when project has 0 reporting cycles', async () => {
    api.getReportingCycles.mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports/new' })

    expect(await screen.findByText('Chưa có kỳ báo cáo')).toBeTruthy()
    expect(screen.getByText(/Đồ án chưa có kỳ báo cáo/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Lưu bản nháp' })).toBeNull()
  })

  it('warns when selected cycle deadline has passed with BLOCK vs FLAG policy', async () => {
    const overdueBlockCycle: ReportingCycle = {
      ...sampleCycle,
      id: 103,
      deadline: '2020-01-01T00:00:00Z',
      latePolicy: 'BLOCK',
    }
    api.getReportingCycles.mockResolvedValueOnce({ items: [overdueBlockCycle], page: 1, pageSize: 50, totalCount: 1, totalPages: 1 })
    api.getProgressReports.mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports/new' })

    const cycleSelect = await screen.findByLabelText(/Chọn kỳ báo cáo/)
    fireEvent.change(cycleSelect, { target: { value: '103' } })
    expect(await screen.findByText(/áp dụng chính sách chặn nộp muộn/)).toBeTruthy()

    cleanup()
    const overdueFlagCycle: ReportingCycle = {
      ...sampleCycle,
      id: 104,
      deadline: '2020-01-01T00:00:00Z',
      latePolicy: 'FLAG',
    }
    api.getReportingCycles.mockResolvedValueOnce({ items: [overdueFlagCycle], page: 1, pageSize: 50, totalCount: 1, totalPages: 1 })
    api.getProgressReports.mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports/new' })

    const cycleSelectFlag = await screen.findByLabelText(/Chọn kỳ báo cáo/)
    fireEvent.change(cycleSelectFlag, { target: { value: '104' } })
    expect(await screen.findByText(/Báo cáo nộp sau hạn sẽ được ghi nhận là nộp muộn/)).toBeTruthy()
  })

  it('requires core canonical sections before submission while allowing optional blockers/risks (TK-W2-01)', async () => {
    const missingCoreDraft: ReportDetail = {
      ...draft,
      issuesAndRisks: null,
      inProgressWork: '',
      blockers: '',
      risks: '',
      nextActions: 'Viết test',
    }
    api.getProgressReport.mockResolvedValueOnce(missingCoreDraft)
    mount()

    const submit = (await screen.findByRole('button', { name: 'Nộp cho GVHD' })) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    expect(screen.getByText(/Còn thiếu: Công việc đang thực hiện/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeTruthy()
    expect(api.submitProgressReport).not.toHaveBeenCalled()

    // With 4 core fields filled and blockers/risks empty, submission is enabled
    cleanup()
    api.getProgressReport.mockResolvedValueOnce({
      ...draft,
      issuesAndRisks: null,
      inProgressWork: 'Đang dựng giao diện',
      blockers: '',
      risks: '',
      nextActions: 'Viết test',
    })
    mount()
    const submitEnabled = (await screen.findByRole('button', { name: 'Nộp cho GVHD' })) as HTMLButtonElement
    expect(submitEnabled.disabled).toBe(false)
  })

  it('does not submit a complete legacy draft without its reporting cycle', async () => {
    api.getProgressReport.mockResolvedValue({ ...draft, progressReportPeriodId: null })
    mount()
    const submit = await screen.findByRole('button', { name: 'Nộp cho GVHD' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    expect(screen.getByText(/Bản nháp chưa gắn kỳ báo cáo/)).toBeTruthy()
    expect(api.submitProgressReport).not.toHaveBeenCalled()
  })

  it('links an existing draft only to a cycle matching its frozen type and dates', async () => {
    api.getProgressReport.mockResolvedValue({ ...draft, progressReportPeriodId: null })
    api.getReportingCycles.mockResolvedValue({ items: [sampleCycle, { ...sampleCycle, id: 102, periodStart: '2026-10-01' }], page: 1, pageSize: 50, totalCount: 2, totalPages: 1 })
    mount()
    const picker = await screen.findByLabelText(/Chọn kỳ báo cáo/)
    expect(picker.querySelector('option[value="102"]')).toBeNull()
    fireEvent.change(picker, { target: { value: '101' } })
    click('Lưu thay đổi')
    await screen.findByText(/Đã lưu thay đổi/)
    expect(api.updateProgressReport).toHaveBeenCalledWith(17, expect.objectContaining({ progressReportPeriodId: 101, issuesAndRisks: draft.issuesAndRisks, summary: draft.summary }))
    expect(api.createProgressReport).not.toHaveBeenCalled()
    expect(api.submitProgressReport).not.toHaveBeenCalled()
  })

  it('keeps a cycle-less draft readable when the cycle lookup fails', async () => {
    api.getProgressReport.mockResolvedValue({ ...draft, progressReportPeriodId: null })
    api.getReportingCycles.mockRejectedValueOnce(new HttpError('unavailable', 500))
    mount()
    const summary = await screen.findByLabelText(/Tóm tắt tiến độ/) as HTMLTextAreaElement
    expect(summary.value).toBe(draft.summary)
    expect(screen.queryByLabelText(/Chọn kỳ báo cáo/)).toBeNull()
  })

  it('shows legacy issues as read only while keeping them in the update payload', async () => {
    mount()
    const legacy = await screen.findByLabelText(/Khó khăn & rủi ro/) as HTMLTextAreaElement
    expect(legacy.readOnly).toBe(true)
    input('Tóm tắt tiến độ', 'Bản nháp mới')
    click('Lưu thay đổi')
    await screen.findByText(/Đã lưu thay đổi/)
    expect(api.updateProgressReport).toHaveBeenCalledWith(17, expect.objectContaining({ issuesAndRisks: draft.issuesAndRisks }))
  })

  it('fails closed when reporting cycles cannot be loaded', async () => {
    api.getReportingCycles.mockRejectedValueOnce(new HttpError('forbidden', 403))
    mount({ path: '/project/reports/new' })
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Lưu bản nháp' })).toBeNull()
    expect(api.createProgressReport).not.toHaveBeenCalled()
  })

  it('enables submit for canonical reports when all 6 canonical fields are completed', async () => {
    const completeCanonicalDraft: ReportDetail = {
      ...draft,
      issuesAndRisks: null,
      summary: 'Tóm tắt tuần',
      completedWork: 'Đã xong backend',
      inProgressWork: 'Đang làm frontend',
      blockers: 'Không có',
      risks: 'Không có',
      nextActions: 'Test tích hợp',
    }
    api.getProgressReport.mockResolvedValue(completeCanonicalDraft)
    mount()

    const submit = (await screen.findByRole('button', { name: 'Nộp cho GVHD' })) as HTMLButtonElement
    expect(submit.disabled).toBe(false)
  })

  it('gives general conflict guidance when the server supplies no stable business code', async () => {
    api.createProgressReport.mockRejectedValueOnce(
      new HttpError('conflict', 409, { detail: 'A progress report has already been created for this reporting cycle.' })
    )
    api.getProgressReports.mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports/new' })

    const cycleSelect = await screen.findByLabelText(/Chọn kỳ báo cáo/)
    fireEvent.change(cycleSelect, { target: { value: '101' } })
    input('Tóm tắt tiến độ', 'Nội dung hợp lệ')
    click('Lưu bản nháp')

    expect(await screen.findByText('Chưa hoàn tất thao tác. Kiểm tra kỳ báo cáo, báo cáo đã có và hạn nộp; tải lại trạng thái trước khi thử lại.')).toBeTruthy()
    expect(screen.queryByText(/already been created/)).toBeNull()
  })

  it('uses a stable stale-token code and only allowlisted validation field labels', () => {
    expect(reportError(new HttpError('conflict', 409, { code: 'STALE_CONCURRENCY_TOKEN', detail: 'private sentinel' }))).toBe('Báo cáo đã thay đổi. Tải lại trạng thái và đối chiếu trước khi lưu tiếp.')
    expect(reportError(new HttpError('validation', 400, { errors: { inProgressWork: ['private sentinel'], unknownPrivateField: ['internal'] }, traceId: 'private trace' }))).toBe('Kiểm tra các mục nội dung: Công việc đang thực hiện.')
    const noCode = reportError(new HttpError('conflict', 409, { detail: 'Submission deadline has passed for this reporting cycle. private sentinel' }))
    expect(noCode).toBe('Chưa hoàn tất thao tác. Kiểm tra kỳ báo cáo, báo cáo đã có và hạn nộp; tải lại trạng thái trước khi thử lại.')
  })

  it.each([
    ['REPORT_NOT_EDITABLE', 'không thể sửa'],
    ['REPORT_ALREADY_SUBMITTED', 'đã được nộp'],
  ])('renders verified report code %s in Vietnamese', (code, phrase) => {
    const message = reportError(new HttpError('private English detail', 409, { code, detail: 'private English detail', traceId: 'private trace' }))
    expect(message).toContain(phrase)
    expect(message).not.toMatch(/private English detail|private trace|REPORT_/)
  })

  it.each([
    ['REPORT_CYCLE_REQUIRED', 'phải gắn với chu kỳ báo cáo'],
    ['REPORT_DEADLINE_PASSED', 'Đã qua hạn nộp của chu kỳ này'],
    ['REPORT_ALREADY_EXISTS_FOR_CYCLE', 'đã có báo cáo cho chu kỳ này'],
    ['REPORT_ALREADY_EXISTS_FOR_PERIOD', 'đã có báo cáo trong khoảng thời gian này'],
    ['REPORT_FEEDBACK_ON_DRAFT_NOT_ALLOWED', 'Báo cáo vẫn là bản nháp'],
  ])('shows safe guidance for report code %s', (code, phrase) => {
    const message = reportError(new HttpError('private English detail', 409, { code, detail: 'private English detail' }))
    expect(message).toContain(phrase)
    expect(message).not.toMatch(/private English detail|REPORT_/)
  })

  it('maps safe field labels for inline errors without exposing backend text', async () => {
    const serverError = new HttpError('English validation', 422, {
      errors: { inProgressWork: ['private sentinel'], unknownPrivateField: ['internal'] }, traceId: 'private trace',
    })
    expect(reportFieldErrors(serverError)).toEqual({ inProgressWork: 'Kiểm tra mục Công việc đang thực hiện.' })
    api.createProgressReport.mockRejectedValueOnce(serverError)
    api.getProgressReports.mockResolvedValueOnce({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports/new' })
    fireEvent.change(await screen.findByLabelText(/Chọn kỳ báo cáo/), { target: { value: '101' } })
    input('Tóm tắt tiến độ', 'Nội dung chưa lưu')
    click('Lưu bản nháp')
    const field = await screen.findByLabelText(/Công việc đang thực hiện/)
    await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'))
    expect(screen.getByText('Kiểm tra mục Công việc đang thực hiện.')).toBeTruthy()
    expect((screen.getByLabelText(/Tóm tắt tiến độ/) as HTMLTextAreaElement).value).toBe('Nội dung chưa lưu')
    expect(screen.getAllByRole('alert').map(alert => alert.textContent).join(' ')).not.toMatch(/private sentinel|internal|private trace/)
  })

  it('displays "Nộp trễ hạn" badge only when isLate is true from BE', async () => {
    api.getProgressReport.mockResolvedValueOnce({
      ...draft,
      status: 'SUBMITTED',
      isLate: true,
    })
    mount({ path: '/project/reports/17' })
    expect(await screen.findByText('Nộp trễ hạn')).toBeTruthy()
  })
})

describe('Report list', () => {
  it('filters using the API, resets pagination, and preserves project context', async () => {
    mount({ path: '/project/reports?page=3' })
    await screen.findByText(draft.summary)
    fireEvent.click(screen.getByRole('tab', { name: 'Đã nộp' }))
    await waitFor(() =>
      expect(api.getProgressReports).toHaveBeenLastCalledWith(
        9,
        { status: 'SUBMITTED', reportType: undefined, page: 1, pageSize: 10 },
        expect.any(AbortSignal)
      )
    )
    expect(screen.getByRole('link', { name: /14\/09\/2026/ }).getAttribute('href')).toBe('/project/reports/17')
  })

  it('recovers from a load error and shows a useful empty state', async () => {
    api.getProgressReports.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue({ items: [], totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports', actor: 'supervisor' })
    await screen.findByRole('alert')
    click('Tải lại')
    await screen.findByText('Bắt đầu kỳ báo cáo đầu tiên')
    expect(screen.queryByRole('link', { name: /Tạo báo cáo/ })).toBeNull()
  })

  it('ignores late responses from a previous filter', async () => {
    let resolve!: (value: unknown) => void
    api.getProgressReports.mockReturnValueOnce(new Promise((done) => { resolve = done })).mockResolvedValue({ items: [], totalCount: 0, totalPages: 0 })
    mount({ path: '/project/reports' })
    fireEvent.click(screen.getByRole('tab', { name: 'Đã nhận xét' }))
    await screen.findByText('Chưa có báo cáo phù hợp')
    await act(async () => resolve({ items: [draft], totalCount: 1, totalPages: 1 }))
    expect(screen.queryByText(draft.summary)).toBeNull()
  })

  it('preserves existing suggestions when selecting an upcoming cycle that returns empty prefill data', async () => {
    api.getProgressReports.mockResolvedValue({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
    api.getProgressReportPrefill
      .mockResolvedValueOnce({
        progressReportPeriodId: null,
        reportType: 'WEEKLY',
        periodStart: '2026-11-25',
        periodEnd: '2026-12-02',
        suggested: {
          summary: 'Trong kỳ báo cáo, nhóm đã hoàn thành 2 công việc.',
          completedWork: '- Nộp gói minh chứng bắt buộc G1\n- xem xét thị trường',
          inProgressWork: null,
          blockers: null,
          risks: null,
          nextActions: null,
        },
        evidence: [],
        insufficientData: false,
      })
      .mockResolvedValueOnce({
        progressReportPeriodId: 101,
        reportType: 'WEEKLY',
        periodStart: '2026-12-03',
        periodEnd: '2026-12-10',
        suggested: {
          summary: null,
          completedWork: null,
          inProgressWork: null,
          blockers: null,
          risks: null,
          nextActions: null,
        },
        evidence: [],
        insufficientData: true,
      })

    mount({ path: '/project/reports/new' })
    const summary = (await screen.findByLabelText(/Tóm tắt tiến độ/)) as HTMLTextAreaElement
    fireEvent.click(await screen.findByRole('button', { name: 'Áp dụng gợi ý' }))
    await waitFor(() => expect(summary.value).toBe('Trong kỳ báo cáo, nhóm đã hoàn thành 2 công việc.'))

    // Select an upcoming cycle whose prefill is empty -> must NOT wipe existing suggested content!
    fireEvent.change(screen.getByLabelText(/Chọn kỳ báo cáo/), { target: { value: '101' } })
    await waitFor(() => expect(api.getProgressReportPrefill).toHaveBeenLastCalledWith(9, 101, expect.any(AbortSignal)))

    expect(summary.value).toBe('Trong kỳ báo cáo, nhóm đã hoàn thành 2 công việc.')
    expect((screen.getByLabelText(/Công việc đã hoàn thành/) as HTMLTextAreaElement).value).toContain('Nộp gói minh chứng bắt buộc G1')
    expect(await screen.findByText(/Kỳ vừa chọn chưa có dữ liệu mới phát sinh/)).toBeTruthy()
  })

  it('lets students auto-bundle weekly evidence files into 1 ZIP attached to the report and shows it read-only to supervisors', async () => {
    const bundleFile = {
      id: 901,
      parentType: 'REPORT',
      parentId: 17,
      fileName: 'MinhChung_BaoCao_20260914_20260920.zip',
      contentType: 'application/zip',
      sizeBytes: 24576,
      uploadedBy: 2,
      uploadedByName: 'Nguyễn Minh Anh',
      createdAt: '2026-09-20T09:00:00Z',
      canDelete: true,
    }
    api.getProgressReportEvidence
      .mockResolvedValueOnce({
        reportId: 17,
        projectId: 9,
        periodStart: '2026-09-14',
        periodEnd: '2026-09-20',
        candidates: [
          {
            fileId: 501,
            fileName: 'user-report.pdf',
            contentType: 'application/pdf',
            sizeBytes: 10240,
            sourceType: 'TASK',
            sourceId: 30,
            sourceTitle: 'Làm báo cáo người dùng',
            sourceStatus: 'DONE',
            uploadedByName: 'Nguyễn Minh Anh',
            createdAt: '2026-09-16T08:00:00Z',
            inReportWindow: true,
          },
          {
            fileId: 502,
            fileName: 'srs-v1.pdf',
            contentType: 'application/pdf',
            sizeBytes: 12288,
            sourceType: 'VERSION',
            sourceId: 41,
            sourceTitle: 'Hồ sơ SRS G1 (v1)',
            sourceStatus: 'SUBMITTED',
            uploadedByName: 'Nguyễn Minh Anh',
            createdAt: '2026-09-18T08:00:00Z',
            inReportWindow: true,
          },
        ],
        attachedFiles: [],
      })
      .mockResolvedValueOnce({
        reportId: 17,
        projectId: 9,
        periodStart: '2026-09-14',
        periodEnd: '2026-09-20',
        candidates: [],
        attachedFiles: [bundleFile],
      })
    api.bundleProgressReportEvidence.mockResolvedValueOnce({
      bundleFile,
      includedFileCount: 2,
      replacedPreviousCount: 0,
      warnings: [],
    })

    mount({ leader: false })
    const bundleBtn = await screen.findByRole('button', { name: /Gom 2 minh chứng thành 1 tệp/ })
    fireEvent.click(bundleBtn)

    await waitFor(() => expect(api.bundleProgressReportEvidence).toHaveBeenCalledWith(17, {
      fileIds: [501, 502],
      includeReportSummary: true,
      replacePreviousBundles: true,
    }))
    expect(await screen.findByText('MinhChung_BaoCao_20260914_20260920.zip')).toBeTruthy()
    expect(screen.getByText('Gói minh chứng tuần')).toBeTruthy()

    // Supervisor viewing submitted report sees the attached bundle read-only (with Preview & Download, no delete/bundler)
    cleanup()
    api.getProgressReport.mockResolvedValueOnce({ ...draft, status: 'SUBMITTED', attachmentCount: 1 })
    api.getProgressReportEvidence.mockResolvedValueOnce({
      reportId: 17,
      projectId: 9,
      periodStart: '2026-09-14',
      periodEnd: '2026-09-20',
      candidates: [],
      attachedFiles: [{ ...bundleFile, canDelete: false }],
    })
    mount({ actor: 'supervisor' })
    expect(await screen.findByText('MinhChung_BaoCao_20260914_20260920.zip')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Xem trước/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tải xuống/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Gom .* minh chứng/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Xóa tệp/ })).toBeNull()
  })

  it('includes post-meeting minutes in weekly evidence bundling and renders readable minutes for primary supervisor', async () => {
    const meetingMinutes = {
      meetingId: 90019,
      title: 'Họp nhóm đồ án TripMate AI',
      status: 'SCHEDULED',
      startAt: '2026-09-17T07:47:00Z',
      endAt: '2026-09-17T09:46:00Z',
      inReportWindow: true,
      isLocked: false,
      sourceLabel: 'Biên bản cuộc họp',
      suggestedFileName: 'BienBan_20260917_Hop_nhom_do_an_TripMate_AI_M90019.txt',
      summaryPreview: 'Đã thống nhất phạm vi hệ thống và phân công kiểm thử G1.',
      fullMinutesText: 'BIÊN BẢN CUỘC HỌP\nĐã thống nhất phạm vi hệ thống và phân công kiểm thử G1.',
      estimatedSizeBytes: 1438,
      updatedAt: '2026-09-17T07:56:00Z',
      includedInBundle: false,
    }
    const bundleFile = {
      id: 902,
      parentType: 'REPORT',
      parentId: 17,
      fileName: 'MinhChung_BaoCao_20260914_20260920.zip',
      contentType: 'application/zip',
      sizeBytes: 12000,
      uploadedBy: 2,
      uploadedByName: 'Nguyễn Minh Anh',
      createdAt: '2026-09-20T09:00:00Z',
      canDelete: true,
    }

    api.getProgressReportEvidence
      .mockResolvedValueOnce({
        reportId: 17,
        projectId: 9,
        periodStart: '2026-09-14',
        periodEnd: '2026-09-20',
        candidates: [],
        attachedFiles: [],
        meetingMinutes: [meetingMinutes],
      })
      .mockResolvedValueOnce({
        reportId: 17,
        projectId: 9,
        periodStart: '2026-09-14',
        periodEnd: '2026-09-20',
        candidates: [],
        attachedFiles: [bundleFile],
        meetingMinutes: [{ ...meetingMinutes, includedInBundle: true }],
      })
    api.bundleProgressReportEvidence.mockResolvedValueOnce({
      bundleFile,
      includedFileCount: 1,
      replacedPreviousCount: 0,
      warnings: [],
    })

    // 1. Draft student sees post-meeting minutes pre-selected even with 0 uploaded task files and bundles it
    mount({ leader: true })
    expect(await screen.findByText('Họp nhóm đồ án TripMate AI')).toBeTruthy()
    const bundleBtn = await screen.findByRole('button', { name: /Gom 1 minh chứng thành 1 tệp/ })
    fireEvent.click(bundleBtn)

    await waitFor(() => expect(api.bundleProgressReportEvidence).toHaveBeenCalledWith(17, {
      fileIds: [],
      meetingIds: [90019],
      includeReportSummary: true,
      replacePreviousBundles: true,
    }))

    // 2. Primary supervisor viewing submitted report sees the meeting minutes card and can preview full text
    cleanup()
    api.getProgressReport.mockResolvedValueOnce({ ...draft, status: 'SUBMITTED', attachmentCount: 1 })
    api.getProgressReportEvidence.mockResolvedValueOnce({
      reportId: 17,
      projectId: 9,
      periodStart: '2026-09-14',
      periodEnd: '2026-09-20',
      candidates: [],
      attachedFiles: [{ ...bundleFile, canDelete: false }],
      meetingMinutes: [{ ...meetingMinutes, includedInBundle: true }],
    })
    mount({ actor: 'supervisor' })
    expect(await screen.findByText(/Biên bản cuộc họp trong kỳ báo cáo \(1\)/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Xem biên bản/ }))
    expect(await screen.findByText(/BIÊN BẢN CUỘC HỌP/)).toBeTruthy()
  })

  it('places feedback in right sticky rail, evidence above read-only prose, removes dead status card & sec-num badges, and unifies list strip', async () => {
    api.getProgressReport.mockResolvedValueOnce({
      ...draft,
      status: 'REVIEWED',
      feedbacks: [{ id: 1, supervisorName: 'ThS. Mai', createdAt: '2026-09-21T08:00:00Z', feedbackText: 'Nhận xét rõ ràng.' }],
    })
    const { container } = mount({ actor: 'student', path: '/project/reports/17' })
    await screen.findByText('Nhận xét rõ ràng.')

    const aside = container.querySelector('aside.report-aside')
    expect(aside).not.toBeNull()
    expect(aside?.querySelector('#report-feedback-section')).not.toBeNull()
    expect(screen.queryByRole('heading', { name: 'Trạng thái báo cáo' })).toBeNull()
    expect(container.querySelector('.report-sec-num')).toBeNull()
    expect(container.querySelector('.ui-command-hero')).toBeNull()

    const evidenceEl = container.querySelector('#report-evidence-section')
    const readingEl = container.querySelector('.report-reading')
    expect(evidenceEl).not.toBeNull()
    expect(readingEl).not.toBeNull()
    expect(Boolean(evidenceEl && readingEl && (evidenceEl.compareDocumentPosition(readingEl) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true)

    cleanup()
    const listRender = mount({ actor: 'student', path: '/project/reports' })
    await screen.findByText(draft.summary)
    expect(listRender.container.querySelector('.ws-metric-strip--unified.ws-metric-strip--5')).not.toBeNull()
    expect(listRender.container.querySelector('.ui-command-hero')).toBeNull()
  })
})
