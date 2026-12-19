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
const checklistsApi = vi.hoisted(() => ({
  getPreDefenseLockStatus: vi.fn(),
  requestFinalLock: vi.fn(),
}))
vi.mock('./final-submission-api', () => finalApi)
vi.mock('../../services/api/deliverables.api', () => deliverablesApi)
vi.mock('../review-gates/api/project-checklists-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../review-gates/api/project-checklists-api')>()
  return {
    ...actual,
    getPreDefenseLockStatus: checklistsApi.getPreDefenseLockStatus,
    requestFinalLock: checklistsApi.requestFinalLock,
  }
})
const journeyMock = vi.hoisted(() => ({ projectStatus: 'COMPLETED' as string, isLeader: true }))
vi.mock('../../app/context', () => ({
  useStudentJourney: () => ({
    isLoading: false,
    profile: { id: 1 },
    team: { members: [{ userId: 1, isLeader: journeyMock.isLeader }] },
    project: { id: 9, status: journeyMock.projectStatus },
    refreshAll: vi.fn(),
  }),
}))

import { FinalRequirementsPage, StudentFinalSubmissionPage } from './FinalSubmissionPage'

afterEach(() => { cleanup(); vi.resetAllMocks(); journeyMock.projectStatus = 'COMPLETED'; journeyMock.isLeader = true })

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

  it('renders clean read-only draft summary without disabled controls outside the backend-derived ACTIVE state', async () => {
    finalApi.getFinalPeriods.mockResolvedValue({ items: [{ id: 3, name: 'Final', status: 'ACTIVE', startAt: '', endAt: '', canPrepareDraft: true, blockers: [] }], page: 1, pageSize: 100, totalCount: 1 })
    finalApi.getFinalDraft.mockResolvedValue(null)
    finalApi.getFinalChecklist.mockResolvedValue({ projectId: 9, projectPeriodId: 3, deadline: null, draftConcurrencyToken: 'draft', requirementsConcurrencyToken: 'requirements', canSubmit: false, blockers: ['WINDOW_CLOSED'], items: [] })
    finalApi.getLockedFinalSubmission.mockResolvedValue(null)
    deliverablesApi.getDeliverables.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
    render(<MemoryRouter><StudentFinalSubmissionPage /></MemoryRouter>)

    expect(await screen.findByText('Bản nháp bàn giao')).toBeTruthy()
    expect(screen.getByText('Chỉ xem')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Tạo bản nháp' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Gửi xác nhận phiên bản cuối' })).toBeNull()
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

  it('hides EduNext receipt form from non-leader regular members on LOCKED handover (T05)', async () => {
    journeyMock.projectStatus = 'FINAL_SUBMISSION'
    journeyMock.isLeader = false
    checklistsApi.getPreDefenseLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
    })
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

    render(<MemoryRouter><StudentFinalSubmissionPage /></MemoryRouter>)

    expect(await screen.findByText('Hồ sơ cuối kỳ đã xác nhận')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Lưu biên nhận EduNext' })).toBeNull()
    expect(screen.queryByLabelText(/Mã biên nhận EduNext/i)).toBeNull()
    expect(screen.getByText(/do Trưởng nhóm cập nhật/i)).toBeTruthy()
  })

  it('skips GET /final-submission while draft is OPEN (zero 404) and re-fetches lock-status after requestFinalLock to show mentorReviews & draftItems without F5', async () => {
    journeyMock.projectStatus = 'ACTIVE'
    journeyMock.isLeader = true
    const openLockStatus = {
      projectId: 9,
      projectStatus: 'ACTIVE',
      lockWorkflowStatus: 'OPEN' as const,
      draftConcurrencyToken: 'draft-tok-1',
      blockers: [],
      submissionCycle: 1,
      boxVotingStatus: 'CLOSED',
      mentorReviews: [],
      draftItems: [],
    }
    const pendingLockStatus = {
      projectId: 9,
      projectStatus: 'ACTIVE',
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK' as const,
      draftConcurrencyToken: 'draft-tok-2',
      blockers: [],
      submissionCycle: 1,
      boxVotingStatus: 'CLOSED',
      mentorReviews: [
        {
          reviewId: 801,
          reviewerUserId: 50,
          reviewerName: 'TS. Lê SE',
          majorId: 1,
          majorCode: 'SE',
          majorName: 'Kỹ thuật phần mềm',
          decision: 'PENDING' as const,
          concurrencyToken: 'rev-tok-801',
        },
      ],
      draftItems: [
        {
          deliverableVersionId: 901,
          deliverableId: 1,
          title: 'Báo cáo tổng kết cuối kỳ',
          versionNumber: 3,
          versionStatus: 'SUBMITTED',
          wasRequired: true,
          files: [{ id: 1001, fileName: 'FinalReport_v3.pdf', contentType: 'application/pdf', sizeBytes: 4096 }],
        },
      ],
    }
    checklistsApi.getPreDefenseLockStatus
      .mockResolvedValueOnce(openLockStatus)
      .mockResolvedValue(pendingLockStatus)
    checklistsApi.requestFinalLock.mockResolvedValue({
      projectId: 9,
      projectStatus: 'ACTIVE',
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK',
      draftConcurrencyToken: 'draft-tok-2',
      mentorReviews: [],
      draftItems: [],
    })
    finalApi.getFinalPeriods.mockResolvedValue({ items: [{ id: 3, name: 'Final', status: 'ACTIVE', startAt: '', endAt: '', canPrepareDraft: true, blockers: [] }], page: 1, pageSize: 100, totalCount: 1 })
    finalApi.getFinalDraft.mockResolvedValue({ id: 5, projectId: 9, projectPeriodId: 3, status: 'DRAFT', isLocked: false, notes: null, concurrencyToken: 'draft-tok-1', canEdit: true, editBlockers: [], items: [] })
    finalApi.getFinalChecklist.mockResolvedValue({ projectId: 9, projectPeriodId: 3, deadline: null, draftConcurrencyToken: 'draft-tok-1', requirementsConcurrencyToken: 'req-1', canSubmit: true, blockers: [], items: [] })
    finalApi.getLockedFinalSubmission.mockResolvedValue(null)
    deliverablesApi.getDeliverables.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })

    render(<MemoryRouter><StudentFinalSubmissionPage /></MemoryRouter>)

    const confirmCheckbox = await screen.findByRole('checkbox')
    // Must NOT call GET /final-submission when lock-status is OPEN
    expect(finalApi.getLockedFinalSubmission).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()

    fireEvent.click(confirmCheckbox)
    fireEvent.click(screen.getByRole('button', { name: 'Gửi xác nhận phiên bản cuối' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(dialog.querySelector('button.app-modal__button--primary') ?? screen.getAllByRole('button', { name: 'Gửi xác nhận phiên bản cuối' })[1])

    await waitFor(() => expect(checklistsApi.requestFinalLock).toHaveBeenCalledWith(9, 'draft-tok-1'))
    expect(await screen.findByText('TS. Lê SE')).toBeTruthy()
    expect(screen.getByText('FinalReport_v3.pdf')).toBeTruthy()
    expect(screen.getAllByText(/Kỹ thuật phần mềm/).length).toBeGreaterThanOrEqual(1)
  })
})
