import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { ExecutionAccessProvider } from '../execution/context/ExecutionAccessProvider'
import type { ExecutionAccess } from '../execution/context/ExecutionAccessContext'
import { HttpError } from '../../services/http/http-client'
import { ColdChecklistPage, DepartmentColdChecklistPage } from './ColdChecklistPage'
import type { ColdChecklist, ColdSubmission } from '../../services/api/cold.api'

const api = vi.hoisted(() => ({
  getColdChecklist: vi.fn(),
  saveColdDraft: vi.fn(),
  uploadColdSubmissionFile: vi.fn(),
  removeColdSubmissionFile: vi.fn(),
  submitColdSubmission: vi.fn(),
  downloadColdSubmissionFile: vi.fn(),
  getColdProgress: vi.fn(),
  lockColdChecklist: vi.fn(),
  getColdSubmissionHistory: vi.fn(),
}))
const projectsApi = vi.hoisted(() => ({
  getProject: vi.fn(),
}))
vi.mock('../../services/api/cold.api', () => api)
vi.mock('../../services/api/projects.api', () => projectsApi)

const draftSubmission: ColdSubmission = {
  id: 501, checklistItemId: 1, projectId: 9, reportType: 'SOFTWARE_REQUIREMENT', scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null,
  version: 1, status: 'DRAFT', note: 'Ghi chú ban đầu', createdBy: 2, createdAt: '2026-10-01T00:00:00Z', submittedAt: null, lockedAt: null,
  concurrencyToken: 'sub-token-1', files: [],
}

function checklistWith(items: ColdChecklist['items'], blockers: string[] = []): ColdChecklist {
  return { id: 1, projectId: 9, projectPeriodId: 3, deadline: '2026-12-10T16:59:59Z', status: 'OPEN', concurrencyToken: 'pkg-token', lockedAt: null, canLock: false, blockers, items }
}

function mount(checklist: ColdChecklist, overrides: Partial<ExecutionAccess> = {}) {
  api.getColdChecklist.mockResolvedValue(checklist)
  const access: ExecutionAccess = { project: { id: 9, title: 'Quản lý đồ án', status: 'ACTIVE' } as ExecutionAccess['project'], actor: 'student', canManageStructure: true, currentUserId: 2, routeBase: '/project', ...overrides }
  const router = createMemoryRouter([{ element: <ExecutionAccessProvider value={access}><Outlet /></ExecutionAccessProvider>, children: [
    { path: '/project/cold-reports', element: <ColdChecklistPage /> },
  ] }], { initialEntries: ['/project/cold-reports'] })
  return render(<RouterProvider router={router} />)
}

beforeEach(() => {
  vi.resetAllMocks()
  api.getColdProgress.mockResolvedValue({
    projectId: 9,
    packageStatus: 'OPEN',
    visibleReports: 1,
    submittedReports: 0,
    lockedReports: 0,
    ready: false,
    blockers: [],
    grading: [],
  })
  api.getColdSubmissionHistory.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
  projectsApi.getProject.mockResolvedValue({ id: 9, code: 'PRJ-09', title: 'Quản lý đồ án', status: 'ACTIVE' })
})
afterEach(cleanup)

describe('COLD checklist page', () => {
  it('shows lock blockers and an explicit empty checklist state for leader', async () => {
    mount(checklistWith([], ['WINDOW_CLOSED']))
    expect(await screen.findByText('Chưa đủ điều kiện khóa gói')).toBeTruthy()
    expect(screen.getByText('Đợt thực hiện đã hết hạn.')).toBeTruthy()
    expect(screen.getByText('Chưa có checklist báo cáo')).toBeTruthy()
  })

  it('hides lock ActionVerdict for non-leader students who cannot lock', async () => {
    mount(checklistWith([], ['WINDOW_CLOSED']), { canManageStructure: false })
    await screen.findByText('Chưa có checklist báo cáo')
    expect(screen.queryByText('Chưa đủ điều kiện khóa gói')).toBeNull()
  })

  it('renders required items with their latest status and the package deadline', async () => {
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: draftSubmission, canWrite: true }]))
    expect(await screen.findByText('Software Requirement')).toBeTruthy()
    expect(screen.getByText('Bản nháp', { selector: '.cold-badge' })).toBeTruthy()
    expect(screen.getByText(/Hạn nộp/)).toBeTruthy()
  })

  it('lets a writable student with no prior version create the first draft and open the upload drawer', async () => {
    api.saveColdDraft.mockResolvedValue(draftSubmission)
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: null, canWrite: true }]))
    await screen.findByText('Chưa có bản nào')
    fireEvent.click(screen.getByRole('button', { name: /Tải tệp & nộp/ }))
    await waitFor(() => expect(api.saveColdDraft).toHaveBeenCalledWith(1, { expectedLatestVersion: 0 }))
    expect(await screen.findByText('Bản nháp', { selector: '.cold-badge' })).toBeTruthy()
  })

  it('saves the note inside the draft modal with current version and concurrency token', async () => {
    api.saveColdDraft.mockResolvedValue({ ...draftSubmission, note: 'Đã cập nhật' })
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: draftSubmission, canWrite: true }]))
    fireEvent.click(await screen.findByRole('button', { name: /Chỉnh sửa & nộp/ }))
    const note = await screen.findByLabelText('Ghi chú') as HTMLTextAreaElement
    fireEvent.change(note, { target: { value: 'Đã cập nhật' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ghi chú' }))
    await waitFor(() => expect(api.saveColdDraft).toHaveBeenCalledWith(1, { expectedLatestVersion: 1, note: 'Đã cập nhật', concurrencyToken: 'sub-token-1' }))
  })

  it('disables submit until at least one file is attached', async () => {
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: draftSubmission, canWrite: true }]))
    fireEvent.click(await screen.findByRole('button', { name: /Chỉnh sửa & nộp/ }))
    const submit = await screen.findByRole('button', { name: 'Nộp báo cáo' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
  })

  it('allows previewing attached files even in DRAFT mode', async () => {
    const draftWithFile: ColdSubmission = { ...draftSubmission, files: [{ id: 10, fileName: 'draft.pdf', contentType: 'application/pdf', sizeBytes: 1024, sha256: 'xyz', downloadUrl: '' }] }
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: draftWithFile, canWrite: true }]))
    await screen.findByText('draft.pdf')
    expect(screen.getAllByRole('button', { name: 'Xem trước' }).length).toBeGreaterThan(0)
  })

  it('hides write controls for a read-only actor and shows the download action instead', async () => {
    const withFile: ColdSubmission = { ...draftSubmission, status: 'SUBMITTED', submittedAt: '2026-10-02T00:00:00Z', files: [{ id: 9, fileName: 'srs.pdf', contentType: 'application/pdf', sizeBytes: 2048, sha256: 'abc', downloadUrl: '' }] }
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: withFile, canWrite: false }]))
    await screen.findByText('srs.pdf')
    expect(screen.queryByRole('button', { name: /Chỉnh sửa & nộp/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Tải xuống' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Nộp lại (tạo phiên bản mới)' })).toBeNull()
  })

  it('reloads the checklist instead of replaying the mutation on a 409 conflict', async () => {
    api.saveColdDraft.mockRejectedValue(new HttpError('stale', 409))
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: draftSubmission, canWrite: true }]))
    fireEvent.click(await screen.findByRole('button', { name: /Chỉnh sửa & nộp/ }))
    await screen.findByLabelText('Ghi chú')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ghi chú' }))
    await screen.findByRole('alert')
    await waitFor(() => expect(api.getColdChecklist).toHaveBeenCalledTimes(2))
  })

  it('surfaces history loading error with retry button', async () => {
    api.getColdSubmissionHistory.mockRejectedValueOnce(new Error('network'))
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: draftSubmission, canWrite: true }]))
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lịch sử nộp' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tải lại' })).toBeTruthy()
  })

  it('surfaces lock blockers without hiding the item list', async () => {
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: draftSubmission, canWrite: true }], ['Còn báo cáo bắt buộc chưa nộp']))
    expect(await screen.findByText('Còn báo cáo bắt buộc chưa nộp')).toBeTruthy()
    expect(screen.getByText('Software Requirement')).toBeTruthy()
  })

  it('renders a clear non-error empty state with return link when no Cold package is applied (404)', async () => {
    api.getColdChecklist.mockRejectedValueOnce(new HttpError('not found', 404, { code: 'NOT_FOUND' }))
    const access: ExecutionAccess = {
      project: { id: 9, title: 'Quản lý đồ án', status: 'ACTIVE' } as ExecutionAccess['project'],
      actor: 'supervisor',
      canManageStructure: false,
      currentUserId: 7,
      routeBase: '/supervisor/projects/9',
    }
    const router = createMemoryRouter([{
      element: <ExecutionAccessProvider value={access}><Outlet /></ExecutionAccessProvider>,
      children: [{ path: '/supervisor/projects/9/cold-reports', element: <ColdChecklistPage /> }],
    }], { initialEntries: ['/supervisor/projects/9/cold-reports'] })
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Chưa áp dụng danh mục Chấm nguội (Cold)')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('link', { name: 'Quay lại Gói bàn giao cuối' }).getAttribute('href')).toBe('/supervisor/projects/9/final-submission')
  })

  it('shows human-readable report names without LEADER_REQUIRED alarm for department monitoring view', async () => {
    const item = { id: 6, templateId: 5, templateVersion: 1, reportType: 'TONG_QUAN_DE_TAI', name: 'Tổng quan đề tài', required: true, scope: 'COMMON', majorId: null, studentId: null, latest: null, canWrite: false }
    api.getColdChecklist.mockResolvedValue(checklistWith([item], ['LEADER_REQUIRED', 'COLD_REPORT_REQUIRED:6']))
    const router = createMemoryRouter([
      { path: '/department/projects/:projectId/cold-reports', element: <DepartmentColdChecklistPage /> },
    ], { initialEntries: ['/department/projects/9/cold-reports'] })
    render(<RouterProvider router={router} />)
    expect(await screen.findByText(/Hồ sơ Chấm nguội đang mở — chờ nhóm sinh viên nộp và khóa gói/)).toBeTruthy()
    expect(screen.getByText(/Còn thiếu báo cáo bắt buộc: Tổng quan đề tài \(TONG_QUAN_DE_TAI\)/)).toBeTruthy()
    expect(screen.queryByText(/Chỉ trưởng nhóm hiện tại/)).toBeNull()
  })

  it('lets the active student leader lock a ready COLD package directly when project is FINAL_SUBMISSION', async () => {
    const readyChecklist: ColdChecklist = {
      ...checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'TONG_QUAN', name: 'Tổng quan', required: true, scope: 'COMMON', majorId: null, studentId: null, latest: { ...draftSubmission, status: 'SUBMITTED' }, canWrite: true }], []),
      canLock: true,
    }
    api.lockColdChecklist.mockResolvedValue({ ...readyChecklist, status: 'LOCKED', canLock: false, lockedAt: '2026-12-03T08:00:00Z' })
    mount(readyChecklist, { project: { id: 9, title: 'Quản lý đồ án', status: 'FINAL_SUBMISSION' } as ExecutionAccess['project'] })
    fireEvent.click(await screen.findByRole('button', { name: 'Khóa gói chấm nguội' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận khóa gói' }))
    await waitFor(() => expect(api.lockColdChecklist).toHaveBeenCalledWith(9, 'pkg-token'))
    expect(await screen.findByText(/Đã khóa gói hồ sơ Chấm nguội/)).toBeTruthy()
  })

  it('auto-saves an edited note before submitting from the upload drawer', async () => {
    const draftWithFile: ColdSubmission = {
      ...draftSubmission,
      files: [{ id: 10, fileName: 'report.pdf', contentType: 'application/pdf', sizeBytes: 2048, sha256: 'xyz', downloadUrl: '' }],
    }
    const savedDraft: ColdSubmission = { ...draftWithFile, note: 'Đã bổ sung phụ lục', concurrencyToken: 'sub-token-2' }
    const submitted: ColdSubmission = { ...savedDraft, status: 'SUBMITTED', submittedAt: '2026-12-03T09:00:00Z' }
    api.saveColdDraft.mockResolvedValue(savedDraft)
    api.submitColdSubmission.mockResolvedValue(submitted)
    mount(checklistWith([{ id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Software Requirement', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: draftWithFile, canWrite: true }]))
    fireEvent.click(await screen.findByRole('button', { name: /Chỉnh sửa & nộp/ }))
    const note = await screen.findByLabelText('Ghi chú')
    fireEvent.change(note, { target: { value: 'Đã bổ sung phụ lục' } })
    fireEvent.click(screen.getByRole('button', { name: 'Nộp báo cáo' }))
    await waitFor(() => expect(api.saveColdDraft).toHaveBeenCalledWith(1, { expectedLatestVersion: 1, note: 'Đã bổ sung phụ lục', concurrencyToken: 'sub-token-1' }))
    await waitFor(() => expect(api.submitColdSubmission).toHaveBeenCalledWith(501, 'sub-token-2'))
  })

  it('opens the next pending required item directly from the progress card shortcut', async () => {
    api.saveColdDraft.mockResolvedValue(draftSubmission)
    mount(checklistWith([
      { id: 2, templateId: 5, templateVersion: 1, reportType: 'DONE_DOC', name: 'Đã nộp xong', required: true, scope: 'COMMON', majorId: null, studentId: null, latest: { ...draftSubmission, id: 500, checklistItemId: 2, status: 'SUBMITTED' }, canWrite: true },
      { id: 1, templateId: 5, templateVersion: 1, reportType: 'SOFTWARE_REQUIREMENT', name: 'Báo cáo tiếp theo', required: true, scope: 'MAJOR_SPECIFIC', majorId: 12, studentId: null, latest: null, canWrite: true },
    ]))
    fireEvent.click(await screen.findByRole('button', { name: /Nộp báo cáo tiếp theo/ }))
    await waitFor(() => expect(api.saveColdDraft).toHaveBeenCalledWith(1, { expectedLatestVersion: 0 }))
    expect(await screen.findByText(/Kéo thả tệp vào đây hoặc nhấn để chọn tệp/)).toBeTruthy()
  })

  it('shows completed/published archived state instead of assign-evaluator prompt for COMPLETED department projects', async () => {
    const lockedItem = {
      id: 1,
      templateId: 5,
      templateVersion: 1,
      reportType: 'COLD_OVERVIEW_COMMON',
      name: 'Tổng quan đề tài và phạm vi',
      required: true,
      scope: 'COMMON',
      majorId: null,
      studentId: null,
      latest: { ...draftSubmission, status: 'LOCKED', lockedAt: '2026-12-06T10:09:19Z' },
      canWrite: false,
    }
    api.getColdChecklist.mockResolvedValue({
      ...checklistWith([lockedItem], []),
      projectId: 110018,
      status: 'LOCKED',
      lockedAt: '2026-12-06T10:09:19Z',
    })
    api.getColdProgress.mockResolvedValue({
      projectId: 110018,
      packageStatus: 'LOCKED',
      visibleReports: 1,
      submittedReports: 1,
      lockedReports: 1,
      ready: true,
      blockers: [],
      grading: [{ componentId: 1, name: 'COLD', scope: 'COMMON', majorId: null, studentId: null, requiredEvaluators: 2, assignedEvaluators: 2, finalizedEvaluators: 2, score: 8.5, contributesToResult: true }],
    })
    projectsApi.getProject.mockResolvedValue({
      id: 110018,
      code: 'PRJ-110018',
      title: 'TripMate AI',
      status: 'COMPLETED',
    })

    const router = createMemoryRouter([
      { path: '/department/projects/:projectId/cold-reports', element: <DepartmentColdChecklistPage /> },
    ], { initialEntries: ['/department/projects/110018/cold-reports'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Hồ sơ Chấm nguội đã hoàn tất & lưu trữ bất biến')).toBeTruthy()
    expect(screen.getByText('Đã hoàn tất & công bố')).toBeTruthy()
    expect(screen.getByText('Đồ án đã hoàn thành & công bố kết quả')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Xem kết quả đã công bố/ }).getAttribute('href')).toBe('/department/projects/110018/result')
    expect(screen.getByRole('link', { name: 'Hồ sơ lưu trữ' }).getAttribute('href')).toBe('/department/projects/110018/archive-view')
    expect(screen.queryByRole('link', { name: /Phân công người chấm ngay/ })).toBeNull()
    expect(screen.queryByText(/sẵn sàng chuyển hội đồng chấm/)).toBeNull()
  })

  it('shows accurate grading-completed state when evaluators finalized COLD scores before project publication', async () => {
    const lockedItem = {
      id: 1,
      templateId: 5,
      templateVersion: 1,
      reportType: 'COLD_OVERVIEW_COMMON',
      name: 'Tổng quan đề tài và phạm vi',
      required: true,
      scope: 'COMMON',
      majorId: null,
      studentId: null,
      latest: { ...draftSubmission, status: 'LOCKED', lockedAt: '2026-12-06T10:09:19Z' },
      canWrite: false,
    }
    api.getColdChecklist.mockResolvedValue({
      ...checklistWith([lockedItem], []),
      projectId: 110018,
      status: 'LOCKED',
      lockedAt: '2026-12-06T10:09:19Z',
    })
    api.getColdProgress.mockResolvedValue({
      projectId: 110018,
      packageStatus: 'LOCKED',
      visibleReports: 1,
      submittedReports: 1,
      lockedReports: 1,
      ready: true,
      blockers: [],
      grading: [{ componentId: 1, name: 'COLD', scope: 'COMMON', majorId: null, studentId: null, requiredEvaluators: 2, assignedEvaluators: 2, finalizedEvaluators: 2, score: 8.5, contributesToResult: true }],
    })
    projectsApi.getProject.mockResolvedValue({
      id: 110018,
      code: 'PRJ-110018',
      title: 'TripMate AI',
      status: 'FINAL_SUBMISSION',
    })

    const router = createMemoryRouter([
      { path: '/department/projects/:projectId/cold-reports', element: <DepartmentColdChecklistPage /> },
    ], { initialEntries: ['/department/projects/110018/cold-reports'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Hồ sơ Chấm nguội đã chấm hoàn tất (2/2 lượt chốt)')).toBeTruthy()
    expect(screen.getByText('Đã chấm xong')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Xem điểm & Công bố kết quả/ }).getAttribute('href')).toBe('/department/projects/110018/result')
    expect(screen.queryByRole('link', { name: /Phân công người chấm ngay/ })).toBeNull()
  })
})
