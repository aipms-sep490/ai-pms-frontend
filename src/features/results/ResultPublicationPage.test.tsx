import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HttpError } from '../../services/http/http-client'
import { ResultPublicationPage } from './ResultPublicationPage'
import { projectCapabilities } from '../../test/project-capabilities'

const capabilitiesApi = vi.hoisted(() => ({ getMyCapabilities: vi.fn() }))
const auth = vi.hoisted(() => ({ session: { accessToken: 'fixture', user: { roles: ['DEPARTMENT_STAFF'] } } }))
vi.mock('../auth/context/useAuthSession', () => ({ useAuthSession: () => auth }))
vi.mock('../capabilities/capabilities-api', async () => ({ ...await vi.importActual<typeof import('../capabilities/capabilities-api')>('../capabilities/capabilities-api'), ...capabilitiesApi }))

const api = vi.hoisted(() => ({ getProjectResult: vi.fn(), getResultPreview: vi.fn(), publishProjectResult: vi.fn(), publishBatchResults: vi.fn(), getProjectStudentResults: vi.fn(), configureResultPolicy: vi.fn() }))
const evalApi = vi.hoisted(() => ({ getProjectEvaluationAssignments: vi.fn(), getEvaluationSchemes: vi.fn() }))
vi.mock('../../services/api/project-results.api', () => api)
vi.mock('../../services/api/evaluations.api', () => evalApi)
vi.mock('../../app/context/useAcademicWorkflow', () => ({ useAcademicWorkflow: () => ({ academic: { departments: [{ id: 2 }] } }) }))
vi.mock('./StudentResultPublicationPanel', () => ({ StudentResultPublicationPanel: ({ departmentId }: { departmentId?: number }) => <section aria-label="Kết quả sinh viên độc lập" data-department={departmentId} /> }))
vi.mock('./ResultHistoryPanel', () => ({ ResultHistoryPanel: () => <section aria-label="Lịch sử kết quả độc lập" /> }))
const preview = (token = 'current-token') => ({ canPublish: true, totalScore: 8, passThreshold: 5, outcome: 'PASS', blockers: [], confirmationToken: token })
function page() { render(<MemoryRouter initialEntries={['/department/projects/9/result']}><Routes><Route path="/department/projects/:projectId/result" element={<ResultPublicationPage />} /></Routes></MemoryRouter>) }
beforeEach(() => {
  auth.session = { accessToken: 'fixture', user: { roles: ['DEPARTMENT_STAFF'] } }
  capabilitiesApi.getMyCapabilities.mockResolvedValue(projectCapabilities(9))
  api.getProjectResult.mockResolvedValue(null)
  api.getResultPreview.mockResolvedValue(preview())
  api.publishProjectResult.mockResolvedValue({})
  api.publishBatchResults.mockResolvedValue({ projectResult: {}, studentResults: [] })
  api.getProjectStudentResults.mockResolvedValue([])
  evalApi.getProjectEvaluationAssignments.mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 20 })
  evalApi.getEvaluationSchemes.mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('keeps admin navigation and all authorized student targets even with a linked department', async () => {
  auth.session = { accessToken: 'fixture', user: { roles: ['ADMIN', 'DEPARTMENT_STAFF'] } }
  render(<MemoryRouter initialEntries={['/admin/projects/9/result']}><Routes><Route path="/admin/projects/:projectId/result" element={<ResultPublicationPage />} /></Routes></MemoryRouter>)
  await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  expect(screen.getByRole('link', { name: 'Quản lý phương án đánh giá' }).getAttribute('href')).toBe('/admin/projects/9/evaluation-schemes')
  expect(screen.getByRole('link', { name: 'Phân công người chấm' }).getAttribute('href')).toBe('/admin/projects/9/evaluators')
  expect(screen.getByRole('region', { name: 'Kết quả sinh viên độc lập' }).getAttribute('data-department')).toBeNull()
})

it('replaces legacy writes with scoped scheme navigation', async () => {
  page()
  expect(await screen.findByRole('region', { name: 'Bản xem trước kết quả' })).toBeDefined()
  expect(screen.getByRole('link', { name: 'Quản lý phương án đánh giá' }).getAttribute('href')).toBe('/department/projects/9/evaluation-schemes')
  expect(screen.queryByRole('button', { name: 'Lưu cách tính điểm' })).toBeNull()
  expect(api.configureResultPolicy).not.toHaveBeenCalled()
})
it('shows the two publication steps and explains preview blockers before enabling publication', async () => {
  api.getResultPreview.mockResolvedValue({ ...preview(), canPublish: false, blockers: ['MISSING_FINAL_EVALUATION'] })
  page()
  await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  expect(screen.getByText(/Bước 1.*Đã chốt điểm/)).toBeTruthy()
  expect(screen.getByText(/Bước 2.*Xem trước/)).toBeTruthy()
  expect(screen.getByText('Chưa có đủ phiếu đánh giá đã chốt để công bố kết quả.')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Công bố kết quả đồ án' }) as HTMLButtonElement).disabled).toBe(true)
})
it('preserves the backend-scoped roster for a lead department across participating departments', async () => {
  page()
  await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  expect(screen.getByRole('region', { name: 'Kết quả sinh viên độc lập' }).getAttribute('data-department')).toBeNull()
})
it('requires review and confirmation, and cancellation never publishes', async () => {
  page(); await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  const button = screen.getByRole('button', { name: 'Công bố kết quả đồ án' }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(button)
  expect(within(screen.getByRole('dialog')).getByText(/không thể hoàn tác trực tiếp/)).toBeTruthy()
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận công bố' }).className).toContain('app-modal__button--danger')
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hủy' }))
  expect(api.publishProjectResult).not.toHaveBeenCalled()
})
it('publishes only the current token and refreshes result', async () => {
  page(); await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByRole('button', { name: 'Công bố kết quả đồ án' }))
  api.getProjectResult.mockResolvedValue({ totalScore: 8, passThreshold: 5, outcome: 'PASS', publishedAt: '2026-10-07T00:00:00Z', calculationRule: 'server-rule' })
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận công bố' }))
  expect(await screen.findByRole('region', { name: 'Kết quả đồ án đã công bố' })).toBeDefined()
  expect(api.publishProjectResult).toHaveBeenCalledExactlyOnceWith(9, 'current-token')
})
it('invalidates confirmation and never replays publication after a conflict', async () => {
  page(); await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  api.publishProjectResult.mockRejectedValue(new HttpError('Stale token', 409))
  api.getResultPreview.mockResolvedValue(preview('fresh-token'))
  fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByRole('button', { name: 'Công bố kết quả đồ án' }))
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận công bố' }))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('thay đổi'))
  expect(api.getResultPreview).toHaveBeenCalledTimes(2)
  expect(api.publishProjectResult).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('checkbox')).toBeNull()
})
it('shows a project preview forbidden error while preserving independent student results', async () => {
  api.getResultPreview.mockRejectedValue(new HttpError('Cross-department', 403))
  page()
  expect((await screen.findByRole('alert')).textContent).toContain('quyền')
  expect(screen.getByRole('region', { name: 'Kết quả sinh viên độc lập' })).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Công bố kết quả đồ án' })).toBeNull()
})

it('refuses an old confirmation after identity and capability changes, even if the new actor is allowed', async () => {
  const ui = () => <MemoryRouter initialEntries={['/department/projects/9/result']}><Routes><Route path="/department/projects/:projectId/result" element={<ResultPublicationPage />} /></Routes></MemoryRouter>
  const rendered = render(ui())
  await screen.findByRole('checkbox')
  fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByRole('button', { name: 'Công bố kết quả đồ án' }))
  capabilitiesApi.getMyCapabilities.mockResolvedValue(projectCapabilities(9))
  auth.session = { accessToken: 'other-lead', user: { roles: ['DEPARTMENT_STAFF'] } }
  rendered.rerender(ui())
  await waitFor(() => expect(capabilitiesApi.getMyCapabilities).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(screen.getByRole('checkbox').getAttribute('checked')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận công bố' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(api.publishProjectResult).not.toHaveBeenCalled()
})

it('does not expose publication when server capability verification fails', async () => {
  capabilitiesApi.getMyCapabilities.mockRejectedValue(new HttpError('Unavailable', 503))
  page()
  await screen.findByText(/Chưa xác minh được thao tác khả dụng/)
  await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Công bố kết quả đồ án' })).toBeNull()
  expect(api.publishProjectResult).not.toHaveBeenCalled()
})

it('shows non-blocking QD-05 warning banner while keeping publication enabled', async () => {
  api.getResultPreview.mockResolvedValue({
    ...preview(),
    warnings: [{
      code: 'INTERDISCIPLINARY_DEFENSE_COMMON_BELOW_FLOOR',
      message: 'Cảnh báo QD-05: Điểm Bảo vệ chung (3.50) dưới ngưỡng 4.00 dù tổng Chung đạt 5.15.',
    }],
  })
  page()
  await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  expect(screen.getByText(/Cảnh báo QD-05/)).toBeTruthy()
  fireEvent.click(screen.getByRole('checkbox'))
  expect((screen.getByRole('button', { name: 'Công bố kết quả đồ án' }) as HTMLButtonElement).disabled).toBe(false)
})

it('warns when project result is published without student results and publishes remaining students in one click', async () => {
  const publishedProject = {
    id: 50, projectId: 9, finalSubmissionId: 1, totalScore: 8.34, passThreshold: 5,
    outcome: 'PASSED', outcomeDetail: 'PASSED', calculationRule: 'POL_V4_DECIMAL',
    publishedBy: 1, publishedAt: '2026-12-03T08:58:44Z', policyConcurrencyToken: 'policy-token-v1',
    contributions: [], version: 1,
  }
  const caps = {
    ...projectCapabilities(9, false),
    projectStatus: 'COMPLETED',
    leadDepartmentId: 2,
    managedDepartmentIds: [2, 3],
    actions: [
      { code: 'manage_evaluation_scheme', allowed: false, reasons: ['PROJECT_COMPLETED'] },
      { code: 'manage_evaluators', allowed: false, reasons: ['PROJECT_COMPLETED'] },
      { code: 'publish_project_result', allowed: false, reasons: ['ALREADY_PUBLISHED', 'PROJECT_NOT_FINAL_SUBMISSION'] },
    ],
  }
  capabilitiesApi.getMyCapabilities.mockResolvedValue(caps)
  api.getProjectResult.mockResolvedValue(publishedProject)
  evalApi.getEvaluationSchemes.mockResolvedValue([{
    id: 31, status: 'PUBLISHED',
    students: [{ studentId: 101, departmentId: 2 }, { studentId: 102, departmentId: 3 }],
  }])
  api.getProjectStudentResults.mockResolvedValueOnce([]).mockResolvedValueOnce([
    { id: 1, projectId: 9, studentId: 101, totalScore: 8.4, outcome: 'PASSED', version: 1 },
    { id: 2, projectId: 9, studentId: 102, totalScore: 8.28, outcome: 'PASSED', version: 1 },
  ])
  api.publishBatchResults.mockResolvedValue({
    projectResult: publishedProject,
    studentResults: [{ id: 1, studentId: 101 }, { id: 2, studentId: 102 }],
  })

  page()

  const banner = await screen.findByRole('region', { name: 'Cảnh báo sinh viên chưa được công bố điểm' })
  expect(banner.textContent).toContain('Còn 2/2 sinh viên chưa được công bố điểm cá nhân')
  expect(screen.queryByText('Đã công bố tới sinh viên.')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Công bố điểm cho 2 sinh viên còn lại' }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.textContent).toContain('Công bố điểm cho 2 sinh viên còn lại?')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Công bố 2 sinh viên' }))

  await waitFor(() => expect(api.publishBatchResults).toHaveBeenCalledExactlyOnceWith(9, 'policy-token-v1'))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Cảnh báo sinh viên chưa được công bố điểm' })).toBeNull())
  expect(screen.getByText('Đã công bố tới toàn bộ 2/2 sinh viên.')).toBeTruthy()
})

it('promotes batch publication as the primary action in preview mode', async () => {
  page()
  await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: 'Công bố hàng loạt toàn nhóm' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Công bố toàn nhóm' }))
  await waitFor(() => expect(api.publishBatchResults).toHaveBeenCalledExactlyOnceWith(9, 'current-token'))
})

it('shows affectedStudentCount and QD-05 warnings inside both single and batch ImpactDiffSheets', async () => {
  api.getResultPreview.mockResolvedValue({
    ...preview(),
    affectedStudentCount: 4,
    warnings: [{
      code: 'INTERDISCIPLINARY_DEFENSE_COMMON_BELOW_FLOOR',
      message: 'Cảnh báo QD-05: Điểm Bảo vệ chung dưới ngưỡng 4.00.',
    }],
  })
  page()
  await screen.findByRole('region', { name: 'Bản xem trước kết quả' })
  fireEvent.click(screen.getByRole('checkbox'))

  // Single publish ImpactDiffSheet
  fireEvent.click(screen.getByRole('button', { name: 'Công bố kết quả đồ án' }))
  const singleDialog = await screen.findByRole('dialog', { name: 'Công bố kết quả đồ án?' })
  expect(singleDialog.textContent).toContain('4 sinh viên thuộc đồ án')
  expect(singleDialog.textContent).toContain('Cảnh báo QD-05: Điểm Bảo vệ chung dưới ngưỡng 4.00.')
  fireEvent.click(within(singleDialog).getByRole('button', { name: 'Hủy' }))
  expect(api.publishProjectResult).not.toHaveBeenCalled()

  // Batch publish ImpactDiffSheet
  fireEvent.click(screen.getByRole('button', { name: 'Công bố hàng loạt toàn nhóm' }))
  const batchDialog = await screen.findByRole('dialog', { name: 'Công bố hàng loạt toàn nhóm?' })
  expect(batchDialog.textContent).toContain('Kết quả đồ án + 4 sinh viên')
  expect(batchDialog.textContent).toContain('Cảnh báo QD-05: Điểm Bảo vệ chung dưới ngưỡng 4.00.')
  fireEvent.click(within(batchDialog).getByRole('button', { name: 'Hủy' }))
  expect(api.publishBatchResults).not.toHaveBeenCalled()
})
