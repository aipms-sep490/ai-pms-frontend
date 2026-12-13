import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HttpError } from '../../services/http/http-client'

const finalApi = vi.hoisted(() => ({
  getFinalPeriods: vi.fn(),
  getFinalDraft: vi.fn(),
  getFinalChecklist: vi.fn(),
  getLockedFinalSubmission: vi.fn(),
  createFinalDraft: vi.fn(),
  updateFinalDraft: vi.fn(),
  submitFinalSubmission: vi.fn(),
  getFinalRequirements: vi.fn(),
  configureFinalRequirements: vi.fn(),
  createRequiredDeliverable: vi.fn(),
  downloadLockedFile: vi.fn(),
  saveEdunextReceipt: vi.fn(),
  mentorReviewFinalSubmission: vi.fn(),
  getFinalHandoverLockStatus: vi.fn(),
}))
const deliverablesApi = vi.hoisted(() => ({ getDeliverables: vi.fn(), getDeliverableVersions: vi.fn(), submitDeliverableVersion: vi.fn(), downloadDeliverableFile: vi.fn(), deleteDeliverable: vi.fn() }))
vi.mock('./final-submission-api', () => finalApi)
vi.mock('../../services/api/deliverables.api', () => deliverablesApi)
const journeyMock = vi.hoisted(() => ({ projectStatus: 'COMPLETED' as string }))
vi.mock('../../app/context', () => ({ useStudentJourney: () => ({ isLoading: false, project: { id: 9, status: journeyMock.projectStatus }, refreshAll: vi.fn() }) }))

import { FinalRequirementsPage, StudentFinalSubmissionPage } from './FinalSubmissionPage'

afterEach(() => { cleanup(); vi.resetAllMocks(); journeyMock.projectStatus = 'COMPLETED' })

describe('StudentFinalSubmissionPage (V5.2 EduNext Receipt & Clean Final Handover)', () => {
  it('explains validation failures without displaying raw backend details', async () => {
    finalApi.getFinalPeriods.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
    finalApi.getFinalDraft.mockResolvedValue(null)
    finalApi.getFinalChecklist.mockRejectedValue(new HttpError('internal', 422, { detail: 'SQL internal path and private identifier' }))
    finalApi.getLockedFinalSubmission.mockResolvedValue(null)
    deliverablesApi.getDeliverables.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
    render(<MemoryRouter><StudentFinalSubmissionPage /></MemoryRouter>)
    expect((await screen.findByRole('alert')).textContent).toContain('Thông tin bàn giao chưa hợp lệ')
    expect(screen.queryByText(/SQL internal path/)).toBeNull()
  })

  it('keeps draft and confirm controls disabled outside the backend-derived ACTIVE state', async () => {
    finalApi.getFinalPeriods.mockResolvedValue({ items: [{ id: 3, name: 'Final', status: 'ACTIVE', startAt: '', endAt: '', canPrepareDraft: true, blockers: [] }], page: 1, pageSize: 100, totalCount: 1 })
    finalApi.getFinalDraft.mockResolvedValue(null)
    finalApi.getFinalChecklist.mockResolvedValue({ projectId: 9, projectPeriodId: 3, deadline: null, draftConcurrencyToken: 'draft', requirementsConcurrencyToken: 'requirements', canSubmit: false, blockers: ['WINDOW_CLOSED'], items: [] })
    finalApi.getLockedFinalSubmission.mockResolvedValue(null)
    deliverablesApi.getDeliverables.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
    render(<MemoryRouter><StudentFinalSubmissionPage /></MemoryRouter>)

    expect(await screen.findByText('Bản nháp bàn giao')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Tạo bản nháp' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Gửi xác nhận phiên bản cuối' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Chưa đủ điều kiện gửi xác nhận')).toBeTruthy()
    expect(screen.getByText('Đã hết thời gian bàn giao cuối')).toBeTruthy()
  })

  it('shows EduNext banner and saves EduNext receipt when final handover is LOCKED', async () => {
    journeyMock.projectStatus = 'FINAL_SUBMISSION'
    finalApi.getFinalPeriods.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
    finalApi.getFinalDraft.mockResolvedValue(null)
    finalApi.getFinalChecklist.mockResolvedValue({ projectId: 9, projectPeriodId: 3, deadline: null, draftConcurrencyToken: null, requirementsConcurrencyToken: null, canSubmit: false, blockers: [], items: [] })
    finalApi.getLockedFinalSubmission.mockResolvedValue({
      id: 20,
      projectId: 9,
      projectPeriodId: 3,
      status: 'LOCKED',
      isLocked: true,
      submittedBy: 1,
      submittedAt: '2026-12-10T08:00:00Z',
      deadline: '2026-12-15T23:59:00Z',
      notes: null,
      items: [],
    })
    deliverablesApi.getDeliverables.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
    finalApi.saveEdunextReceipt.mockResolvedValue({
      submissionUrl: 'https://fu-edunext.fpt.edu.vn/sub/9',
      receiptCode: 'EDN-2026-099',
      submittedAt: '2026-12-12T10:00:00Z',
    })

    render(<MemoryRouter><StudentFinalSubmissionPage /></MemoryRouter>)

    expect(await screen.findByRole('link', { name: /Mở EduNext nộp bài chính thức/ })).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Đường dẫn bài nộp trên EduNext/i), {
      target: { value: 'https://fu-edunext.fpt.edu.vn/sub/9' },
    })
    fireEvent.change(screen.getByLabelText(/Mã biên nhận EduNext/i), {
      target: { value: 'EDN-2026-099' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu biên nhận EduNext' }))

    await waitFor(() =>
      expect(finalApi.saveEdunextReceipt).toHaveBeenCalledWith(9, {
        submissionUrl: 'https://fu-edunext.fpt.edu.vn/sub/9',
        receiptCode: 'EDN-2026-099',
      }),
    )
    expect(await screen.findByText(/Đã lưu biên nhận nộp bài EduNext thành công/i)).toBeTruthy()
  })

  it('lets department staff create a required deliverable directly on FinalRequirementsPage', async () => {
    finalApi.getFinalRequirements
      .mockResolvedValueOnce({ projectId: 9, concurrencyToken: null, items: [] })
      .mockResolvedValueOnce({ projectId: 9, concurrencyToken: 'tok-2', items: [{ deliverableId: 77, title: 'Báo cáo tổng hợp cuối kỳ' }] })
    deliverablesApi.getDeliverables
      .mockResolvedValueOnce({ items: [], page: 1, pageSize: 100, totalCount: 0 })
      .mockResolvedValueOnce({ items: [{ id: 77, projectId: 9, milestoneId: null, title: 'Báo cáo tổng hợp cuối kỳ', description: 'Bản PDF cuối', deliverableType: 'REPORT', dueAt: null, status: 'OPEN', createdBy: 5, latestVersion: 0 }], page: 1, pageSize: 100, totalCount: 1 })
    finalApi.createRequiredDeliverable.mockResolvedValue({
      deliverable: { id: 77, projectId: 9, milestoneId: null, title: 'Báo cáo tổng hợp cuối kỳ', description: 'Bản PDF cuối', deliverableType: 'REPORT', dueAt: null, status: 'OPEN', createdBy: 5, latestVersion: 0 },
      requirements: { projectId: 9, concurrencyToken: 'tok-2', items: [{ deliverableId: 77, title: 'Báo cáo tổng hợp cuối kỳ' }] },
    })

    render(
      <MemoryRouter initialEntries={['/department/projects/9/final-requirements']}>
        <Routes>
          <Route path="/department/projects/:projectId/final-requirements" element={<FinalRequirementsPage />} />
        </Routes>
      </MemoryRouter>,
    )

    const titleInput = await screen.findByLabelText(/Tên hạng mục cần nộp/i)
    fireEvent.change(titleInput, { target: { value: 'Báo cáo tổng hợp cuối kỳ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo hạng mục cần nộp' }))

    await waitFor(() => expect(finalApi.createRequiredDeliverable).toHaveBeenCalledWith(9, {
      title: 'Báo cáo tổng hợp cuối kỳ',
      description: null,
      deliverableType: 'REPORT',
      dueAt: null,
      markAsRequired: true,
    }))
    expect(await screen.findByText(/Đã tạo hạng mục bắt buộc "Báo cáo tổng hợp cuối kỳ"/)).toBeTruthy()
  })

  it('shows only required deliverables prominently and collapses optional items by default', async () => {
    journeyMock.projectStatus = 'ACTIVE'
    finalApi.getFinalPeriods.mockResolvedValue({ items: [{ id: 3, name: 'Final', status: 'ACTIVE', startAt: '', endAt: '', canPrepareDraft: true, blockers: [] }], page: 1, pageSize: 100, totalCount: 1 })
    finalApi.getFinalDraft.mockResolvedValue(null)
    finalApi.getFinalChecklist.mockResolvedValue({
      projectId: 9, projectPeriodId: 3, deadline: null, draftConcurrencyToken: null, requirementsConcurrencyToken: 'req', canSubmit: false, blockers: ['REQUIRED_DELIVERABLE_MISSING:1'],
      items: [{ deliverableId: 1, title: 'BÀN GIAO CUỐI KÌ', selectedVersionId: null, isComplete: false }],
    })
    finalApi.getLockedFinalSubmission.mockResolvedValue(null)
    deliverablesApi.getDeliverables.mockResolvedValue({
      items: [
        { id: 1, projectId: 9, milestoneId: null, title: 'BÀN GIAO CUỐI KÌ', description: null, deliverableType: 'REPORT', dueAt: null, status: 'OPEN', createdBy: 1, latestVersion: 0 },
        { id: 2, projectId: 9, milestoneId: null, title: 'SRS nội bộ do AI tạo', description: null, deliverableType: 'DOCUMENT', dueAt: null, status: 'OPEN', createdBy: 2, latestVersion: 0 },
      ],
      page: 1, pageSize: 100, totalCount: 2,
    })

    render(<MemoryRouter><StudentFinalSubmissionPage /></MemoryRouter>)

    expect(await screen.findByText('1. Hạng mục bắt buộc bàn giao cuối kỳ (1)')).toBeTruthy()
    const expandBtn = screen.getByRole('button', { name: /Xem thêm 1 hạng mục thực hiện khác/ })
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(expandBtn)
    expect(screen.getByRole('button', { name: /Ẩn 1 hạng mục thực hiện khác/ }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByText('SRS nội bộ do AI tạo').length).toBeGreaterThanOrEqual(1)
  })
})
