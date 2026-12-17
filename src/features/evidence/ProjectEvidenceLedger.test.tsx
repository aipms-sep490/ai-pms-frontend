import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../services/http/http-client'
import { ProjectEvidenceLedger } from './ProjectEvidenceLedger'

const api = vi.hoisted(() => ({ getProjectEvidence: vi.fn() }))
vi.mock('../projects/api/project-governance-api', () => api)
const reviewApi = vi.hoisted(() => ({ getEvidenceReviewTarget: vi.fn(), getEvidenceReviews: vi.fn(), reviewEvidence: vi.fn() }))
vi.mock('./evidence-review-api', () => reviewApi)

const page = {
  items: [{ id: 11, projectId: 9, sourceType: 'TASK', sourceId: 7, sourceTitle: 'Phân tích yêu cầu', majorId: 3, majorName: 'Phần mềm', classification: 'PRIMARY', verificationStatus: 'PENDING', submittedBy: 4, submittedByName: 'Nguyễn An', submittedAt: '2026-10-01T09:30:00Z', notes: 'Phân tích đã hoàn thành.' }],
  totalCount: 21, page: 1, pageSize: 20, totalPages: 2,
}

function renderLedger() {
  return render(<MemoryRouter><ProjectEvidenceLedger projectId={9} routeBase="/project" majors={[{ majorId: 3, majorName: 'Phần mềm' }, { majorId: 12, majorName: 'Thiết kế' }]} /></MemoryRouter>)
}

afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('ProjectEvidenceLedger', () => {
  it('renders server evidence and source deep-links without a privileged create action', async () => {
    api.getProjectEvidence.mockResolvedValue(page)
    renderLedger()
    expect(await screen.findByText('Công việc: Phân tích yêu cầu')).toBeTruthy()
    expect(screen.getByText(/Phần mềm ·/)).toBeTruthy()
    expect(screen.getAllByText('Chờ xác minh').length).toBeGreaterThan(1)
    expect(screen.getByRole('link', { name: 'Mở nguồn' }).getAttribute('href')).toBe('/project/tasks/7')
    expect(screen.queryByRole('button', { name: /ghi nhận evidence|tạo evidence/i })).toBeNull()
  })

  it('opens a FILE evidence at the authorized backend download target', async () => {
    api.getProjectEvidence.mockResolvedValue({ ...page, items: [{ ...page.items[0], sourceType: 'FILE', sourceId: 44, sourceTitle: 'spec.pdf', sourceUrl: '/api/v1/files/44/download' }] })
    renderLedger()
    await screen.findByText('Tệp: spec.pdf')
    expect(screen.getByRole('button', { name: 'Xem trước' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tải xuống' })).toBeTruthy()
  })

  it('passes source, status, major and pagination filters to the real evidence query', async () => {
    api.getProjectEvidence.mockResolvedValue(page)
    renderLedger()
    await screen.findByText('Công việc: Phân tích yêu cầu')
    fireEvent.change(screen.getByRole('combobox', { name: 'Nguồn' }), { target: { value: 'MEETING' } })
    await vi.waitFor(() => expect(api.getProjectEvidence).toHaveBeenLastCalledWith(9, expect.objectContaining({ sourceType: 'MEETING', page: 1, pageSize: 20 })))
    fireEvent.change(screen.getByRole('combobox', { name: 'Trạng thái xác minh' }), { target: { value: 'UNKNOWN' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Ngành' }), { target: { value: '12' } })
    await vi.waitFor(() => expect(api.getProjectEvidence).toHaveBeenLastCalledWith(9, expect.objectContaining({ sourceType: 'MEETING', verificationStatus: 'UNKNOWN', majorId: 12, page: 1 })))
    await screen.findByRole('button', { name: 'Trang sau' })
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
    await vi.waitFor(() => expect(api.getProjectEvidence).toHaveBeenLastCalledWith(9, expect.objectContaining({ page: 2 })))
  })

  it('keeps a 403 distinct from empty state and permits a safe retry', async () => {
    api.getProjectEvidence.mockRejectedValueOnce(new HttpError('Forbidden', 403)).mockResolvedValueOnce({ ...page, items: [], totalCount: 0, totalPages: 1 })
    renderLedger()
    expect((await screen.findByRole('alert')).textContent).toContain('Hệ thống không cấp quyền xem minh chứng')
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('Chưa có minh chứng phù hợp')).toBeTruthy()
  })
  it('keeps a discipline mentor filter when clearing other filters', async () => {
    api.getProjectEvidence.mockResolvedValue(page)
    render(<MemoryRouter><ProjectEvidenceLedger projectId={9} routeBase="/mentor/projects/9" majors={[{ majorId: 3, majorName: 'Phần mềm' }]} lockedMajorId={3} /></MemoryRouter>)
    await screen.findByText('Công việc: Phân tích yêu cầu')
    expect((screen.getByRole('combobox', { name: 'Ngành' }) as HTMLSelectElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Xóa bộ lọc|Xóa lọc/ }))
    await vi.waitFor(() => expect(api.getProjectEvidence).toHaveBeenLastCalledWith(9, expect.objectContaining({ majorId: 3 })))
  })
  it('ignores the old query response after a filter change', async () => {
    let old!: (value: unknown) => void
    api.getProjectEvidence.mockReturnValueOnce(new Promise(resolve => { old = resolve })).mockResolvedValue({ ...page, items: [] })
    renderLedger()
    fireEvent.change(screen.getByRole('combobox', { name: 'Nguồn' }), { target: { value: 'MEETING' } })
    await screen.findByText('Chưa có minh chứng phù hợp')
    await act(async () => old(page))
    expect(screen.queryByText('Công việc: Phân tích yêu cầu')).toBeNull()
  })

  it('never offers a review toggle for a student actor', async () => {
    api.getProjectEvidence.mockResolvedValue(page)
    render(<MemoryRouter><ProjectEvidenceLedger projectId={9} routeBase="/project" majors={[]} actor="student" /></MemoryRouter>)
    await screen.findByText('Công việc: Phân tích yêu cầu')
    expect(screen.queryByRole('button', { name: /Duyệt minh chứng/ })).toBeNull()
  })

  it('shows a denial reason instead of a form when the server says the actor cannot review', async () => {
    api.getProjectEvidence.mockResolvedValue(page)
    reviewApi.getEvidenceReviewTarget.mockResolvedValue({ evidenceId: 11, sourceVersionId: null, sourceVersion: 'v1', latestReviewId: 0, canReview: false, denialReason: 'Ngoài phạm vi ngành được phân công.' })
    reviewApi.getEvidenceReviews.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    render(<MemoryRouter><ProjectEvidenceLedger projectId={9} routeBase="/supervisor/projects/9" majors={[]} actor="supervisor" /></MemoryRouter>)
    await screen.findByText('Công việc: Phân tích yêu cầu')
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt minh chứng' }))
    expect(await screen.findByText('Ngoài phạm vi ngành được phân công.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ghi kết quả duyệt' })).toBeNull()
  })

  it('submits a review with the server-issued expected version and review id', async () => {
    api.getProjectEvidence.mockResolvedValue(page)
    reviewApi.getEvidenceReviewTarget.mockResolvedValue({ evidenceId: 11, sourceVersionId: null, sourceVersion: 'hash-v1', latestReviewId: 0, canReview: true, denialReason: null })
    reviewApi.getEvidenceReviews.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    reviewApi.reviewEvidence.mockResolvedValue({ id: 1, evidenceId: 11, sourceVersionId: null, sourceVersion: 'hash-v1', reviewerId: 5, decision: 'CHANGES_REQUESTED', reason: 'Thiếu minh chứng kiểm thử', reviewedAt: '2026-10-12T00:00:00Z' })
    render(<MemoryRouter><ProjectEvidenceLedger projectId={9} routeBase="/supervisor/projects/9" majors={[]} actor="supervisor" /></MemoryRouter>)
    await screen.findByText('Công việc: Phân tích yêu cầu')
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt minh chứng' }))
    await screen.findByRole('button', { name: 'Ghi kết quả duyệt' })
    fireEvent.change(screen.getByLabelText('Kết quả'), { target: { value: 'CHANGES_REQUESTED' } })
    fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Thiếu minh chứng kiểm thử' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ghi kết quả duyệt' }))
    await waitFor(() => expect(reviewApi.reviewEvidence).toHaveBeenCalledWith(11, { sourceVersionId: null, expectedSourceVersion: 'hash-v1', expectedLatestReviewId: 0, decision: 'CHANGES_REQUESTED', reason: 'Thiếu minh chứng kiểm thử' }))
  })

  it('reloads the ledger after a successful review so the status projection is visible', async () => {
    const updated = { ...page, items: [{ ...page.items[0], verificationStatus: 'VERIFIED' }] }
    api.getProjectEvidence.mockResolvedValueOnce(page).mockResolvedValueOnce(updated)
    reviewApi.getEvidenceReviewTarget.mockResolvedValue({ evidenceId: 11, sourceVersionId: null, sourceVersion: 'hash-v1', latestReviewId: 0, canReview: true, denialReason: null })
    reviewApi.getEvidenceReviews.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    reviewApi.reviewEvidence.mockResolvedValue({ id: 1, evidenceId: 11, sourceVersionId: null, sourceVersion: 'hash-v1', reviewerId: 5, decision: 'ACCEPTED', reason: 'Đủ', reviewedAt: '2026-10-12T00:00:00Z' })
    render(<MemoryRouter><ProjectEvidenceLedger projectId={9} routeBase="/supervisor/projects/9" majors={[]} actor="supervisor" /></MemoryRouter>)
    await screen.findByText('Công việc: Phân tích yêu cầu')
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt minh chứng' }))
    await screen.findByRole('button', { name: 'Ghi kết quả duyệt' })
    fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Đủ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ghi kết quả duyệt' }))
    await waitFor(() => expect(api.getProjectEvidence).toHaveBeenCalledTimes(2))
    expect((await screen.findAllByText('Đã xác minh')).length).toBeGreaterThan(1)
  })

  it('reloads the review target instead of replaying the mutation on a 409 conflict', async () => {
    api.getProjectEvidence.mockResolvedValue(page)
    reviewApi.getEvidenceReviewTarget.mockResolvedValue({ evidenceId: 11, sourceVersionId: null, sourceVersion: 'hash-v1', latestReviewId: 0, canReview: true, denialReason: null })
    reviewApi.getEvidenceReviews.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    reviewApi.reviewEvidence.mockRejectedValue(new HttpError('stale', 409))
    render(<MemoryRouter><ProjectEvidenceLedger projectId={9} routeBase="/supervisor/projects/9" majors={[]} actor="supervisor" /></MemoryRouter>)
    await screen.findByText('Công việc: Phân tích yêu cầu')
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt minh chứng' }))
    await screen.findByRole('button', { name: 'Ghi kết quả duyệt' })
    fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Thử lại' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ghi kết quả duyệt' }))
    await waitFor(() => expect(reviewApi.getEvidenceReviewTarget).toHaveBeenCalledTimes(2))
  })
})
