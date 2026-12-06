import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthSessionContext, type AuthSessionContextValue } from '../auth/context/auth-session-context'
import { EvaluatorAssignmentManagementPage } from './EvaluatorAssignmentManagementPage'
import { projectCapabilities } from '../../test/project-capabilities'
import { HttpError } from '../../services/http/http-client'

const capabilitiesApi = vi.hoisted(() => ({ getMyCapabilities: vi.fn() }))
vi.mock('../capabilities/capabilities-api', async () => ({ ...await vi.importActual<typeof import('../capabilities/capabilities-api')>('../capabilities/capabilities-api'), ...capabilitiesApi }))

const api = vi.hoisted(() => ({
  getProject: vi.fn(), getProjectPeriods: vi.fn(), getProjectEvaluationAssignments: vi.fn(), getTeam: vi.fn(),
  assignEvaluator: vi.fn(), revokeEvaluator: vi.fn(), getEligibleEvaluators: vi.fn(), getEvaluationSchemes: vi.fn(),
  getDefenseCommittees: vi.fn(),
}))
const namesApi = vi.hoisted(() => ({ getReviewDetail: vi.fn() }))
vi.mock('../projects/api/project-review-api', () => namesApi)
vi.mock('../../services/api/projects.api', () => ({ getProject: api.getProject }))
vi.mock('../academic/api/governance-api', () => ({ getProjectPeriods: api.getProjectPeriods }))
vi.mock('../../services/api/evaluations.api', () => ({
  getProjectEvaluationAssignments: api.getProjectEvaluationAssignments,
  assignEvaluator: api.assignEvaluator, revokeEvaluator: api.revokeEvaluator, getEligibleEvaluators: api.getEligibleEvaluators, getEvaluationSchemes: api.getEvaluationSchemes,
}))
vi.mock('../defense/defense-api', () => ({ getDefenseCommittees: api.getDefenseCommittees }))
vi.mock('../../services/api/teams.api', () => ({ getTeam: api.getTeam }))

const auth: AuthSessionContextValue = {
  session: {
    accessToken: 'department-token', tokenType: 'Bearer', expiresAtUtc: '', refreshToken: '', refreshTokenExpiresAtUtc: '',
    user: { id: 3, fullName: 'Department user', email: 'department@example.test', roles: ['DEPARTMENT_STAFF'] },
  },
  status: 'authenticated', error: null,
  login: async () => { throw new Error('unused') }, logout: async () => {}, refreshProfile: async () => {}, restoreSession: async () => {},
}

function renderPage(path = '/department/projects/2/evaluators', identity = auth) {
  return render(<AuthSessionContext.Provider value={identity}>
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/department/projects/:projectId/evaluators" element={<EvaluatorAssignmentManagementPage />} /><Route path="/department/projects/:projectId/evaluations" element={<EvaluatorAssignmentManagementPage />} /><Route path="/admin/projects/:projectId/evaluators" element={<EvaluatorAssignmentManagementPage />} /></Routes>
    </MemoryRouter>
  </AuthSessionContext.Provider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  capabilitiesApi.getMyCapabilities.mockResolvedValue(projectCapabilities(2))
  api.getProject.mockResolvedValue({ id: 2, teamId: 10 })
  api.getProjectPeriods.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
  api.getProjectEvaluationAssignments.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
  api.getEligibleEvaluators.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0 })
  api.getEvaluationSchemes.mockResolvedValue([])
  api.getDefenseCommittees.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0 })
  namesApi.getReviewDetail.mockResolvedValue({ latestSubmission: { evidence: { members: [] } } })
})
afterEach(cleanup)

function individualFixture() {
  api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', periodType: 'EVALUATION', status: 'ACTIVE' }], page: 1, pageSize: 100, totalCount: 1 })
  api.getEvaluationSchemes.mockResolvedValue([{ id: 31, projectPeriodId: 7, status: 'PUBLISHED', name: 'Scheme', version: 1, students: [{ studentId: 9, majorId: 101, departmentId: 1 }, { studentId: 10, majorId: 101, departmentId: 1 }], components: [{ id: 42, name: 'Cá nhân', scope: 'INDIVIDUAL', majorId: 101, rubricId: 4, projectWeightPercent: 0, studentWeightPercent: 100, requiredEvaluators: 1 }] }])
}

async function selectIndividual() {
  fireEvent.change(await screen.findByLabelText('Đợt đánh giá'), { target: { value: '7' } })
  fireEvent.change(screen.getByLabelText('Thành phần đánh giá'), { target: { value: '42' } })
  return screen.getByRole('group', { name: /Chọn sinh viên cần chấm/ }) as HTMLFieldSetElement
}

it('blocks individual choice while names load and distinguishes duplicate names and missing major names', async () => {
  individualFixture()
  let finish!: (value: unknown) => void
  namesApi.getReviewDetail.mockReturnValue(new Promise(resolve => { finish = resolve }))
  renderPage(); const group = await selectIndividual()
  expect(group.disabled).toBe(true)
  expect(screen.getByText(/Đang tải tên sinh viên/)).toBeDefined()
  finish({ latestSubmission: { evidence: { members: [{ userId: 9, fullName: 'Tên giống nhau' }, { userId: 10, fullName: 'Tên giống nhau' }] } } })
  await waitFor(() => expect(group.disabled).toBe(false))
  expect(screen.getByRole('checkbox', { name: 'Sinh viên #9 · Tên giống nhau · Ngành #101' })).toBeDefined()
  expect(screen.getByRole('checkbox', { name: 'Sinh viên #10 · Tên giống nhau · Ngành #101' })).toBeDefined()
  expect(api.assignEvaluator).not.toHaveBeenCalled()
})

it('keeps scoped unique IDs usable after a name read fails, then retries that read', async () => {
  individualFixture()
  namesApi.getReviewDetail.mockRejectedValueOnce(new HttpError('PRIVATE', 403)).mockResolvedValueOnce({ latestSubmission: { evidence: { members: [{ userId: 9, fullName: 'Đã tải lại' }] } } })
  renderPage(); const group = await selectIndividual()
  await screen.findByRole('alert')
  expect(group.disabled).toBe(false)
  expect(screen.getByRole('checkbox', { name: 'Sinh viên #9 · Ngành #101' })).toBeDefined()
  expect(screen.getByRole('checkbox', { name: 'Sinh viên #10 · Ngành #101' })).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại tên sinh viên' }))
  await screen.findByRole('checkbox', { name: 'Sinh viên #9 · Đã tải lại · Ngành #101' })
  expect(namesApi.getReviewDetail).toHaveBeenCalledTimes(2)
  expect(api.assignEvaluator).not.toHaveBeenCalled()
})

it('keeps each individual roster in its frozen major while distinguishing unnamed majors', async () => {
  individualFixture()
  const scheme = (await api.getEvaluationSchemes())[0]
  scheme.students.push({ studentId: 11, majorId: 102, departmentId: 1 })
  scheme.components.push({ ...scheme.components[0], id: 43, majorId: 102 })
  renderPage(); await selectIndividual()
  expect(screen.getByRole('option', { name: /Cá nhân.*Ngành #101/ })).toBeDefined()
  expect(screen.getByRole('option', { name: /Cá nhân.*Ngành #102/ })).toBeDefined()
  expect(screen.queryByRole('checkbox', { name: 'Sinh viên #11 · Ngành #102' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Thành phần đánh giá'), { target: { value: '43' } })
  expect(screen.getByRole('checkbox', { name: 'Sinh viên #11 · Ngành #102' })).toBeDefined()
  expect(screen.queryByRole('checkbox', { name: 'Sinh viên #9 · Ngành #101' })).toBeNull()
  expect(api.assignEvaluator).not.toHaveBeenCalled()
})

describe('EvaluatorAssignmentManagementPage', () => {
  it('gives admin an explicit read-only assignment view without academic write controls', async () => {
    capabilitiesApi.getMyCapabilities.mockResolvedValue(projectCapabilities(2, false))
    api.getProjectEvaluationAssignments.mockResolvedValue({ items: [{ id: 8, projectId: 2, evaluatorId: 6, projectPeriodId: 7, rubricId: 4, departmentId: 1, evaluationType: 'LECTURER', status: 'ACTIVE', assignedAt: '2026-10-09', concurrencyToken: 't' }], page: 1, totalCount: 1 })
    const admin: AuthSessionContextValue = { ...auth, session: { ...auth.session!, user: { ...auth.session!.user, roles: ['ADMIN'] } } }

    renderPage('/admin/projects/2/evaluators', admin)

    expect(await screen.findByRole('heading', { name: 'Xem phân công người chấm' })).toBeDefined()
    expect(screen.getByText(/Chế độ theo dõi/)).toBeDefined()
    expect(screen.getByRole('link', { name: 'Xem kết quả' }).getAttribute('href')).toBe('/admin/projects/2/result')
    expect(screen.queryByRole('heading', { name: 'Phân công mới' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Thu hồi' })).toBeNull()
    expect(api.getEligibleEvaluators).not.toHaveBeenCalled()
  })
  it('preserves department assignment controls for an authorized dual-role admin', async () => {
    const dualRole: AuthSessionContextValue = { ...auth, session: { ...auth.session!, user: { ...auth.session!.user, roles: ['ADMIN', 'DEPARTMENT_STAFF'] } } }
    renderPage('/admin/projects/2/evaluators', dualRole)

    expect(await screen.findByRole('heading', { name: 'Phân công mới' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Phân công người chấm', level: 1 })).toBeDefined()
    expect(screen.queryByText(/Chế độ theo dõi/)).toBeNull()
  })
  it.each(['denied', 'unavailable'])('reads assignments without write or candidate access when capabilities are %s', async state => {
    if (state === 'denied') capabilitiesApi.getMyCapabilities.mockResolvedValue(projectCapabilities(2, false))
    else capabilitiesApi.getMyCapabilities.mockRejectedValue(new HttpError('Unavailable', 503))
    api.getProjectEvaluationAssignments.mockResolvedValue({ items: [{ id: 8, evaluatorId: 6, projectPeriodId: 7, rubricId: 4, departmentId: 1, evaluationType: 'LECTURER', status: 'ACTIVE', assignedAt: '2026-10-09', concurrencyToken: 't' }], page: 1, totalCount: 1 })
    renderPage()
    await screen.findByText(/Giảng viên được phân công/)
    expect(screen.queryByRole('heading', { name: 'Phân công mới' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Thu hồi' })).toBeNull()
    expect(api.getEligibleEvaluators).not.toHaveBeenCalled()
    expect(api.assignEvaluator).not.toHaveBeenCalled()
    expect(api.revokeEvaluator).not.toHaveBeenCalled()
  })
  it('loads scoped evaluation periods without requiring access to the student team', async () => {
    api.getTeam.mockRejectedValue(new Error('403'))
    renderPage()

    expect(await screen.findByText('Chưa có đợt đánh giá thuộc phạm vi quản lý của bạn.')).toBeDefined()
    expect(screen.getByText('Chưa có người chấm phù hợp với bộ lọc này.')).toBeDefined()
    expect(api.getProjectPeriods).toHaveBeenCalledWith('department-token', { search: '', periodType: 'EVALUATION' }, undefined, 1)
    expect(api.getProjectEvaluationAssignments).toHaveBeenCalledWith(2, undefined, undefined, 1)
    await waitFor(() => expect(api.getTeam).not.toHaveBeenCalled())
  })

  it('keeps the requested evaluations route and confirms a revoke with the loaded token', async () => {
    api.getProjectEvaluationAssignments.mockResolvedValue({ items: [{ id: 8, projectId: 2, evaluatorId: 6, rubricId: 4, projectPeriodId: 7, departmentId: 1, evaluationType: 'LECTURER', status: 'ACTIVE', assignedBy: 3, assignedAt: '2026-09-28T00:00:00Z', revokedAt: null, concurrencyToken: 'latest-token' }], page: 1, pageSize: 100, totalCount: 1 })
    api.revokeEvaluator.mockResolvedValue({ id: 8, status: 'REVOKED' })
    renderPage('/department/projects/2/evaluations')

    fireEvent.click(await screen.findByRole('button', { name: 'Thu hồi' }))
    expect(screen.getByLabelText('Lý do thu hồi')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Lý do thu hồi'), { target: { value: 'Đổi hội đồng' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận thu hồi' }))

    await waitFor(() => expect(api.revokeEvaluator).toHaveBeenCalledWith(8, 'latest-token', 'Đổi hội đồng'))
  })
  it('assigns only an evaluator returned for the selected published component target', async () => {
    api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', semesterName: 'Fall 2026', periodType: 'EVALUATION', status: 'ACTIVE', rubricId: 4 }], page: 1, pageSize: 100, totalCount: 1 })
    api.getEvaluationSchemes.mockResolvedValue([{ id: 31, rootId: 31, version: 1, projectId: 2, projectPeriodId: 7, name: 'Scheme Fall', status: 'PUBLISHED', passThreshold: 5, concurrencyToken: 'scheme-token', policyVersionId: 6, calculationRule: 'RULE', students: [], components: [{ id: 42, name: 'Common', scope: 'COMMON', majorId: null, rubricId: 4, projectWeightPercent: 100, studentWeightPercent: 0, requiredEvaluators: 1 }] }])
    api.getEligibleEvaluators.mockResolvedValue({ items: [{ userId: 6, displayName: 'GV Trần', departmentId: 1, departmentName: 'SE', evaluationTypes: ['LECTURER'] }], page: 1, pageSize: 100, totalCount: 1 })
    api.assignEvaluator.mockResolvedValue({ id: 8 })
    renderPage()
    fireEvent.change(await screen.findByLabelText('Đợt đánh giá'), { target: { value: '7' } })
    fireEvent.change(screen.getByLabelText('Thành phần đánh giá'), { target: { value: '42' } })
    await waitFor(() => expect(api.getEligibleEvaluators).toHaveBeenCalledWith(2, 7, { componentId: 42, scope: 'COMMON', majorId: null, studentId: null }, 1, 100, expect.any(AbortSignal)))
    fireEvent.click(await screen.findByRole('checkbox', { name: /GV Trần/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Phân công người chấm' }))
    await waitFor(() => expect(api.assignEvaluator).toHaveBeenCalledWith(2, { evaluatorId: 6, projectPeriodId: 7, evaluationType: 'LECTURER', componentId: 42, scope: 'COMMON', majorId: null, studentId: null }))
  })

  it('warns when a required component of the selected period lacks enough active evaluators', async () => {
    api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', semesterName: 'Fall 2026', periodType: 'EVALUATION', status: 'ACTIVE', rubricId: 4 }], page: 1, pageSize: 100, totalCount: 1 })
    api.getEvaluationSchemes.mockResolvedValue([{ id: 31, rootId: 31, version: 1, projectId: 2, projectPeriodId: 7, name: 'Scheme Fall', status: 'PUBLISHED', passThreshold: 5, concurrencyToken: 'scheme-token', policyVersionId: 6, calculationRule: 'RULE', students: [], components: [{ id: 42, name: 'Chuyên ngành Marketing', scope: 'MAJOR_SPECIFIC', majorId: 9, rubricId: 4, projectWeightPercent: 50, studentWeightPercent: 30, requiredEvaluators: 2 }] }])
    api.getProjectEvaluationAssignments.mockResolvedValue({ items: [{ id: 8, projectId: 2, evaluatorId: 6, rubricId: 4, projectPeriodId: 7, departmentId: 1, evaluationType: 'LECTURER', status: 'ACTIVE', assignedBy: 3, assignedAt: '2026-09-28T00:00:00Z', revokedAt: null, concurrencyToken: 't', scope: 'MAJOR_SPECIFIC', majorId: 9, studentId: null, componentId: 42, policyVersionId: 6 }], page: 1, pageSize: 100, totalCount: 1 })
    renderPage()
    fireEvent.change(await screen.findByLabelText('Đợt đánh giá'), { target: { value: '7' } })
    expect(await screen.findByText('Độ phủ người chấm theo thành phần')).toBeTruthy()
    expect(screen.getByText('1/2 người chấm')).toBeTruthy()
  })

  it('provides a search filter when there are more than 5 eligible evaluators (FE2-D4)', async () => {
    api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', periodType: 'EVALUATION', status: 'ACTIVE' }], page: 1, pageSize: 100, totalCount: 1 })
    api.getEvaluationSchemes.mockResolvedValue([{ id: 31, projectPeriodId: 7, status: 'PUBLISHED', name: 'Scheme', version: 1, students: [], components: [{ id: 42, name: 'Chung', scope: 'COMMON', majorId: null, rubricId: 4, projectWeightPercent: 100, studentWeightPercent: 0, requiredEvaluators: 1 }] }])
    const manyCandidates = Array.from({ length: 6 }, (_, i) => ({
      userId: 10 + i,
      displayName: `Giảng viên ${i + 1}`,
      departmentName: i % 2 === 0 ? 'Bộ môn Phần mềm' : 'Bộ môn Hệ thống',
      evaluationTypes: ['LECTURER'],
    }))
    api.getEligibleEvaluators.mockResolvedValue({ items: manyCandidates, page: 1, pageSize: 100, totalCount: 6 })
    renderPage()
    fireEvent.change(await screen.findByLabelText('Đợt đánh giá'), { target: { value: '7' } })
    fireEvent.change(screen.getByLabelText('Thành phần đánh giá'), { target: { value: '42' } })

    const searchInput = await screen.findByLabelText('Lọc người chấm')
    expect(searchInput).toBeDefined()

    fireEvent.change(searchInput, { target: { value: 'Phần mềm' } })
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  })

  it('displays D17 EVALUATOR_ROLE_CONFLICT explicitly when supervisor COI occurs on assign', async () => {
    api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', semesterName: 'Fall 2026', periodType: 'EVALUATION', status: 'ACTIVE', rubricId: 4 }], page: 1, pageSize: 100, totalCount: 1 })
    api.getEvaluationSchemes.mockResolvedValue([{ id: 31, rootId: 31, version: 1, projectId: 2, projectPeriodId: 7, name: 'Scheme Fall', status: 'PUBLISHED', passThreshold: 5, concurrencyToken: 'scheme-token', policyVersionId: 6, calculationRule: 'RULE', students: [], components: [{ id: 42, name: 'Common', scope: 'COMMON', majorId: null, rubricId: 4, projectWeightPercent: 100, studentWeightPercent: 0, requiredEvaluators: 1 }] }])
    api.getEligibleEvaluators.mockResolvedValue({ items: [{ userId: 6, displayName: 'GV Trần', departmentId: 1, departmentName: 'SE', evaluationTypes: ['LECTURER'] }], page: 1, pageSize: 100, totalCount: 1 })
    api.assignEvaluator.mockRejectedValue(new HttpError('COI', 409, {
      status: 409,
      code: 'EVALUATOR_ROLE_CONFLICT',
      detail: 'Primary supervisor cannot evaluate this project.',
    }))
    renderPage()
    fireEvent.change(await screen.findByLabelText('Đợt đánh giá'), { target: { value: '7' } })
    fireEvent.change(screen.getByLabelText('Thành phần đánh giá'), { target: { value: '42' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: /GV Trần/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Phân công người chấm' }))
    expect(await screen.findByText(/Xung đột lợi ích giữa hướng dẫn và đánh giá/)).toBeTruthy()
  })

  it('shows actionable COLD and Defense Committee prerequisite links when candidate loading returns structured 409 blockers', async () => {
    api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', semesterName: 'Fall 2026', periodType: 'EVALUATION', status: 'ACTIVE', rubricId: 4 }], page: 1, pageSize: 100, totalCount: 1 })
    api.getEvaluationSchemes.mockResolvedValue([{
      id: 31, rootId: 31, version: 1, projectId: 2, projectPeriodId: 7, name: 'Scheme Fall', status: 'PUBLISHED', passThreshold: 5, concurrencyToken: 'scheme-token', policyVersionId: 6, calculationRule: 'RULE', students: [],
      components: [{ id: 42, name: 'Chung — Cold', scope: 'COMMON', stage: 'COLD', majorId: null, rubricId: 4, projectWeightPercent: 12, studentWeightPercent: 12, requiredEvaluators: 2 }],
    }])
    api.getEligibleEvaluators.mockRejectedValue(new HttpError('Conflict', 409, {
      status: 409,
      code: 'DEFENSE_COMMITTEE_REQUIRED',
      blockingRequirements: [
        { code: 'DEFENSE_COMMITTEE_REQUIRED', message: 'Confirm the defense committee before assigning evaluators.' },
        { code: 'COLD_PACKAGE_REQUIRED', message: 'A locked COLD package is required.' },
      ],
    }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Chung — Cold/ }))
    expect(await screen.findByText('Chưa thể nạp danh sách người chấm')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Mở Hội đồng bảo vệ →' }).getAttribute('href')).toBe('/department/projects/2/defense')
    expect(screen.getByRole('link', { name: 'Mở Hồ sơ COLD →' }).getAttribute('href')).toBe('/department/projects/2/cold-reports')
  })

  it('assigns multiple selected evaluators in one batch and caps selection to remaining required slots', async () => {
    api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', semesterName: 'Fall 2026', periodType: 'EVALUATION', status: 'ACTIVE', rubricId: 4 }], page: 1, pageSize: 100, totalCount: 1 })
    api.getEvaluationSchemes.mockResolvedValue([{
      id: 31, rootId: 31, version: 1, projectId: 2, projectPeriodId: 7, name: 'Scheme Fall', status: 'PUBLISHED', passThreshold: 5, concurrencyToken: 'scheme-token', policyVersionId: 6, calculationRule: 'RULE', students: [],
      components: [{ id: 42, name: 'Chung — Cold', scope: 'COMMON', stage: 'COLD', majorId: null, rubricId: 4, projectWeightPercent: 12, studentWeightPercent: 12, requiredEvaluators: 2 }],
    }])
    api.getEligibleEvaluators.mockResolvedValue({
      items: [
        { userId: 6, displayName: 'GV Một', departmentId: 1, departmentName: 'SE', evaluationTypes: ['LECTURER'] },
        { userId: 7, displayName: 'GV Hai', departmentId: 2, departmentName: 'MKT', evaluationTypes: ['LECTURER'] },
        { userId: 8, displayName: 'GV Ba', departmentId: 1, departmentName: 'SE', evaluationTypes: ['LECTURER'] },
      ],
      page: 1, pageSize: 100, totalCount: 3,
    })
    api.assignEvaluator.mockResolvedValue({ id: 99 })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Chung — Cold/ }))
    const cb1 = await screen.findByRole('checkbox', { name: /GV Một/ }) as HTMLInputElement
    const cb2 = screen.getByRole('checkbox', { name: /GV Hai/ }) as HTMLInputElement
    const cb3 = screen.getByRole('checkbox', { name: /GV Ba/ }) as HTMLInputElement

    fireEvent.click(cb1)
    fireEvent.click(cb2)
    expect(cb3.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Phân công 2 người chấm' }))
    await waitFor(() => expect(api.assignEvaluator).toHaveBeenCalledTimes(2))
    expect(api.assignEvaluator).toHaveBeenNthCalledWith(1, 2, { evaluatorId: 6, projectPeriodId: 7, evaluationType: 'LECTURER', componentId: 42, scope: 'COMMON', majorId: null, studentId: null })
    expect(api.assignEvaluator).toHaveBeenNthCalledWith(2, 2, { evaluatorId: 7, projectPeriodId: 7, evaluationType: 'LECTURER', componentId: 42, scope: 'COMMON', majorId: null, studentId: null })
  })

  it('prominently surfaces publish result CTAs in header, ready banner, sticky sidebar, and footer once all evaluators finalize scores', async () => {
    api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', semesterName: 'Fall 2026', periodType: 'EVALUATION', status: 'ACTIVE', rubricId: 4 }], page: 1, pageSize: 100, totalCount: 1 })
    api.getEvaluationSchemes.mockResolvedValue([{
      id: 31, rootId: 31, version: 1, projectId: 2, projectPeriodId: 7, name: 'Scheme Fall', status: 'PUBLISHED', passThreshold: 5, concurrencyToken: 'scheme-token', policyVersionId: 6, calculationRule: 'RULE', students: [],
      components: [{ id: 42, name: 'Chung — Cold', scope: 'COMMON', stage: 'COLD', majorId: null, rubricId: 4, projectWeightPercent: 100, studentWeightPercent: 100, requiredEvaluators: 2 }],
    }])
    api.getProjectEvaluationAssignments.mockResolvedValue({
      items: [
        { id: 8, projectId: 2, evaluatorId: 6, rubricId: 4, projectPeriodId: 7, departmentId: 1, evaluationType: 'LECTURER', status: 'ACTIVE', assignedBy: 3, assignedAt: '2026-12-03T08:00:00Z', revokedAt: null, concurrencyToken: 't1', scope: 'COMMON', majorId: null, studentId: null, componentId: 42, policyVersionId: 6, hasFinalizedEvaluation: true },
        { id: 9, projectId: 2, evaluatorId: 7, rubricId: 4, projectPeriodId: 7, departmentId: 2, evaluationType: 'LECTURER', status: 'ACTIVE', assignedBy: 3, assignedAt: '2026-12-03T08:01:00Z', revokedAt: null, concurrencyToken: 't2', scope: 'COMMON', majorId: null, studentId: null, componentId: 42, policyVersionId: 6, hasFinalizedEvaluation: true },
      ],
      page: 1, pageSize: 100, totalCount: 2,
    })

    renderPage()

    expect(await screen.findByText('Đã chốt điểm xong — Sẵn sàng công bố kết quả')).toBeTruthy()
    expect(screen.getByText('2/2 phiếu đã chốt')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Đi tới Công bố kết quả/ }).getAttribute('href')).toBe('/department/projects/2/result')
    expect(screen.getByRole('link', { name: /Công bố kết quả ngay/ }).getAttribute('href')).toBe('/department/projects/2/result')
    // Idle assignment form collapses cleanly while all scores are finalized, and can still be toggled open if needed
    expect(screen.queryByRole('heading', { name: 'Phân công mới' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Mở biểu mẫu phân công mới/ }))
    expect(screen.getByRole('heading', { name: 'Phân công mới' })).toBeTruthy()
  })

  it('shows published completion state, confirmed committee count, and interactive read-only component filtering for COMPLETED projects', async () => {
    capabilitiesApi.getMyCapabilities.mockResolvedValue({
      ...projectCapabilities(2, false),
      projectStatus: 'COMPLETED',
      actions: [
        { code: 'manage_evaluation_scheme', allowed: false, reasons: ['PROJECT_NOT_FINAL_SUBMISSION'] },
        { code: 'manage_evaluators', allowed: false, reasons: ['PROJECT_NOT_FINAL_SUBMISSION'] },
        { code: 'publish_project_result', allowed: false, reasons: ['PROJECT_NOT_FINAL_SUBMISSION', 'ALREADY_PUBLISHED'] },
      ],
    })
    api.getProject.mockResolvedValue({ id: 2, teamId: 10, status: 'COMPLETED', majors: [] })
    api.getProjectPeriods.mockResolvedValue({ items: [{ id: 7, name: 'Đợt bảo vệ', semesterName: 'Fall 2026', periodType: 'EVALUATION', status: 'ACTIVE', rubricId: 4 }], page: 1, pageSize: 100, totalCount: 1 })
    api.getDefenseCommittees.mockResolvedValue({
      items: [{
        id: 50,
        projectId: 2,
        name: 'HOI DONG 1',
        status: 'CONFIRMED',
        members: [
          { id: 1, userId: 6, fullName: 'GV Cold', majorId: 1, role: 'MEMBER' },
          { id: 2, userId: 7, fullName: 'GV Defense', majorId: 2, role: 'CHAIR' },
        ],
      }],
      page: 1, pageSize: 20, totalCount: 1,
    })
    api.getEvaluationSchemes.mockResolvedValue([{
      id: 31, rootId: 31, version: 1, projectId: 2, projectPeriodId: 7, name: 'Scheme Fall', status: 'PUBLISHED', passThreshold: 5, concurrencyToken: 'scheme-token', policyVersionId: 6, calculationRule: 'RULE', students: [],
      components: [
        { id: 42, name: 'Chung — Chấm nguội', scope: 'COMMON', stage: 'COLD', majorId: null, rubricId: 4, projectWeightPercent: 40, studentWeightPercent: 40, requiredEvaluators: 1 },
        { id: 43, name: 'Chung — Bảo vệ', scope: 'COMMON', stage: 'DEFENSE', majorId: null, rubricId: 4, projectWeightPercent: 60, studentWeightPercent: 60, requiredEvaluators: 1 },
      ],
    }])
    api.getProjectEvaluationAssignments.mockResolvedValue({
      items: [
        { id: 8, projectId: 2, evaluatorId: 6, rubricId: 4, projectPeriodId: 7, departmentId: 1, evaluationType: 'LECTURER', status: 'ACTIVE', assignedBy: 3, assignedAt: '2026-12-03T08:00:00Z', revokedAt: null, concurrencyToken: 't1', scope: 'COMMON', majorId: null, studentId: null, componentId: 42, policyVersionId: 6, hasFinalizedEvaluation: true },
        { id: 9, projectId: 2, evaluatorId: 7, rubricId: 4, projectPeriodId: 7, departmentId: 2, evaluationType: 'COMMITTEE', status: 'ACTIVE', assignedBy: 3, assignedAt: '2026-12-03T08:01:00Z', revokedAt: null, concurrencyToken: 't2', scope: 'COMMON', majorId: null, studentId: null, componentId: 43, policyVersionId: 6, hasFinalizedEvaluation: true },
      ],
      page: 1, pageSize: 100, totalCount: 2,
    })

    renderPage()

    expect(await screen.findByText('Đã hoàn tất chấm điểm & công bố kết quả cho sinh viên')).toBeTruthy()
    expect(screen.queryByText(/Đồ án chưa đến trạng thái đánh giá hồ sơ bàn giao/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tải lại quyền thao tác' })).toBeNull()
    expect(screen.queryByText(/Rà soát & Công bố kết quả/)).toBeNull()
    expect(screen.getByText('2 thành viên')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: /Xem kết quả đã công bố/ }).length).toBeGreaterThanOrEqual(2)

    // Clicking a coverage card in read-only mode filters the assignment list below
    fireEvent.click(screen.getByRole('button', { name: /Chung — Chấm nguội/ }))
    expect(screen.getByText('1 / 2 phân công')).toBeTruthy()
    expect(screen.getByText(/GV Cold/)).toBeTruthy()
    expect(screen.queryByText(/GV Defense/)).toBeNull()
  })
})
