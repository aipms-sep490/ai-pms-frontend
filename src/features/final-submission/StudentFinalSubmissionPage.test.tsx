import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HttpError } from '../../services/http/http-client'

const finalApi = vi.hoisted(() => ({ getFinalPeriods: vi.fn(), getFinalDraft: vi.fn(), getFinalChecklist: vi.fn(), getLockedFinalSubmission: vi.fn(), createFinalDraft: vi.fn(), updateFinalDraft: vi.fn(), submitFinalSubmission: vi.fn(), getFinalRequirements: vi.fn(), configureFinalRequirements: vi.fn(), createRequiredDeliverable: vi.fn(), downloadLockedFile: vi.fn() }))
const deliverablesApi = vi.hoisted(() => ({ getDeliverables: vi.fn(), getDeliverableVersions: vi.fn(), submitDeliverableVersion: vi.fn(), downloadDeliverableFile: vi.fn(), deleteDeliverable: vi.fn() }))
vi.mock('./final-submission-api', () => finalApi)
vi.mock('../../services/api/deliverables.api', () => deliverablesApi)
const journeyMock = vi.hoisted(() => ({ projectStatus: 'COMPLETED' as string }))
vi.mock('../../app/context', () => ({ useStudentJourney: () => ({ isLoading: false, project: { id: 9, status: journeyMock.projectStatus }, refreshAll: vi.fn() }) }))

import { FinalRequirementsPage, StudentFinalSubmissionPage } from './FinalSubmissionPage'

afterEach(() => { cleanup(); vi.clearAllMocks(); journeyMock.projectStatus = 'COMPLETED' })

describe('StudentFinalSubmissionPage', () => {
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

  it('keeps draft and submit controls disabled outside the backend-derived ACTIVE state', async () => {
    finalApi.getFinalPeriods.mockResolvedValue({ items: [{ id: 3, name: 'Final', status: 'ACTIVE', startAt: '', endAt: '', canPrepareDraft: true, blockers: [] }], page: 1, pageSize: 100, totalCount: 1 })
    finalApi.getFinalDraft.mockResolvedValue(null)
    finalApi.getFinalChecklist.mockResolvedValue({ projectId: 9, projectPeriodId: 3, deadline: null, draftConcurrencyToken: 'draft', requirementsConcurrencyToken: 'requirements', canSubmit: false, blockers: ['WINDOW_CLOSED'], items: [] })
    finalApi.getLockedFinalSubmission.mockResolvedValue(null)
    deliverablesApi.getDeliverables.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
    render(<MemoryRouter><StudentFinalSubmissionPage /></MemoryRouter>)

    expect(await screen.findByText('Bản nháp bàn giao')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Tạo bản nháp' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Gửi duyệt khóa cho GVHD' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Chưa đủ điều kiện gửi duyệt khóa')).toBeTruthy()
    expect(screen.getByText('Đã hết thời gian bàn giao cuối')).toBeTruthy()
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

  it('shows only required deliverables prominently and collapses optional items by default on StudentFinalSubmissionPage', async () => {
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
    expect(screen.getAllByText('BÀN GIAO CUỐI KÌ').length).toBeGreaterThanOrEqual(1)
    // Optional AI item is collapsed by default
    const expandBtn = screen.getByRole('button', { name: /Xem thêm 1 hạng mục thực hiện khác/ })
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(expandBtn)
    expect(screen.getByRole('button', { name: /Ẩn 1 hạng mục thực hiện khác/ }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByText('SRS nội bộ do AI tạo').length).toBeGreaterThanOrEqual(1)
  })

  it('separates required vs optional deliverables and lets department staff delete unsubmitted v0 items on FinalRequirementsPage', async () => {
    finalApi.getFinalRequirements
      .mockResolvedValueOnce({ projectId: 9, concurrencyToken: 'tok-1', items: [{ deliverableId: 1, title: 'BÀN GIAO CUỐI KÌ' }] })
      .mockResolvedValueOnce({ projectId: 9, concurrencyToken: 'tok-1', items: [{ deliverableId: 1, title: 'BÀN GIAO CUỐI KÌ' }] })
    finalApi.getLockedFinalSubmission.mockResolvedValue(null)
    deliverablesApi.getDeliverables
      .mockResolvedValueOnce({
        items: [
          { id: 1, projectId: 9, milestoneId: null, title: 'BÀN GIAO CUỐI KÌ', description: 'ZIP', deliverableType: 'REPORT', dueAt: null, status: 'OPEN', createdBy: 1, latestVersion: 1 },
          { id: 2, projectId: 9, milestoneId: null, title: 'Hạng mục AI rác', description: 'Tiêu chí...', deliverableType: 'DOCUMENT', dueAt: null, status: 'OPEN', createdBy: 2, latestVersion: 0 },
        ],
        page: 1, pageSize: 100, totalCount: 2,
      })
      .mockResolvedValueOnce({
        items: [
          { id: 1, projectId: 9, milestoneId: null, title: 'BÀN GIAO CUỐI KÌ', description: 'ZIP', deliverableType: 'REPORT', dueAt: null, status: 'OPEN', createdBy: 1, latestVersion: 1 },
        ],
        page: 1, pageSize: 100, totalCount: 1,
      })
    deliverablesApi.deleteDeliverable.mockResolvedValue(undefined)

    render(
      <MemoryRouter initialEntries={['/department/projects/9/final-requirements']}>
        <Routes>
          <Route path="/department/projects/:projectId/final-requirements" element={<FinalRequirementsPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('1 hạng mục bắt buộc · 1 không bắt buộc')).toBeTruthy()
    expect(screen.getByText('Đang yêu cầu bắt buộc bàn giao (1)')).toBeTruthy()
    expect(screen.getByText('Hạng mục thực hiện khác của nhóm / AI tạo (1)')).toBeTruthy()
    // v1 submitted deliverable has no Delete button, while v0 unsubmitted deliverable has Delete
    expect(screen.queryByRole('button', { name: 'Xóa hạng mục BÀN GIAO CUỐI KÌ' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Xóa hạng mục Hạng mục AI rác' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận xóa' }))

    await waitFor(() => expect(deliverablesApi.deleteDeliverable).toHaveBeenCalledWith(2))
    expect(await screen.findByText(/Đã xóa hạng mục chưa nộp "Hạng mục AI rác"/)).toBeTruthy()
  })
})
