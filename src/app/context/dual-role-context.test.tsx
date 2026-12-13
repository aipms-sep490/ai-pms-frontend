import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  user: { id: 1, roles: ['ADMIN', 'LECTURER'] },
  assignments: vi.fn(),
  period: vi.fn(),
  team: vi.fn(),
  teamById: vi.fn(),
  projects: vi.fn(),
  projectById: vi.fn(),
}))
vi.mock('../../features/auth/context/useAuthSession', () => ({ useAuthSession: () => ({ session: sessionForTest, status: 'authenticated' }) }))
vi.mock('../../services/api/evaluations.api', () => ({ getMyEvaluationAssignments: mocks.assignments }))
vi.mock('../../services/service-gateway', () => ({
  services: {
    academic: { getRegistrationPeriod: mocks.period },
    team: { getCurrentTeam: mocks.team, getTeam: mocks.teamById },
    project: { getProjects: mocks.projects, getProject: mocks.projectById },
  },
}))
const academic = { workflowContext: null, status: 'ready', error: null, authorization: { permissions: [], departmentIds: [], majorIds: [] }, academic: { selectedSemester: { id: 7 } } }
vi.mock('./useAcademicWorkflow', () => ({ useAcademicWorkflow: () => academic }))
import { useWorkspaceAccess } from './workspace-access'
import { StudentJourneyProvider } from './StudentJourneyProvider'
import { useStudentJourney } from './useStudentJourney'
import { HttpError } from '../../services/http/http-client'
const sessionForTest = { user: mocks.user }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.user.roles = ['ADMIN', 'LECTURER']
  mocks.assignments.mockResolvedValue({ items: [{ id: 9 }] })
  mocks.period.mockResolvedValue(null)
  mocks.team.mockResolvedValue(null)
  mocks.teamById.mockResolvedValue(null)
  mocks.projects.mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 20, totalPages: 0 })
  mocks.projectById.mockResolvedValue(null)
})
afterEach(() => { cleanup(); Object.assign(academic, { workflowContext: null }) })
it('loads evaluator assignments for a dual Admin/Lecturer identity without changing its home role', async () => {
  const { result } = renderHook(() => useWorkspaceAccess())
  await waitFor(() => expect(result.current.assignments).toContain('EVALUATOR'))
  expect(result.current.identityRole).toBe('admin')
  expect(mocks.assignments).toHaveBeenCalledWith(1, 1, expect.any(AbortSignal))
})
it('loads the student journey for a dual Admin/Student identity', async () => {
  mocks.user.roles = ['ADMIN', 'STUDENT']
  const workflow = { user: { id: 1, effectiveRoles: ['ADMIN', 'STUDENT'] }, academic: {}, selectedSemester: { id: 7 } }
  Object.assign(academic, { workflowContext: workflow })
  render(<StudentJourneyProvider><span>child</span></StudentJourneyProvider>)
  await waitFor(() => expect(mocks.team).toHaveBeenCalledWith(7))
  Object.assign(academic, { workflowContext: null })
})

it.each([
  [401, 'Phiên đăng nhập đã hết hạn.'],
  [403, 'Hãy kiểm tra hồ sơ học vụ hoặc liên hệ cán bộ bộ môn.'],
  [503, 'Dịch vụ hiện chưa tải được thông tin đồ án.'],
])('explains journey HTTP %s without exposing server prose or blaming connectivity', async (status, message) => {
  mocks.user.roles = ['STUDENT']
  Object.assign(academic, { workflowContext: { user: { id: 1, effectiveRoles: ['STUDENT'] }, academic: {}, selectedSemester: { id: 7 } } })
  mocks.team.mockRejectedValue(new HttpError('An active student account is required.', Number(status)))
  function ErrorConsumer() { return <p role="alert">{useStudentJourney().error}</p> }
  render(<StudentJourneyProvider><ErrorConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(message))
  expect(screen.getByRole('alert').textContent).not.toContain('An active student')
  expect(screen.getByRole('alert').textContent).not.toContain('kiểm tra kết nối')
})

it('resolves an ACTIVE student project and team even when selectedSemester is null (multiple active semesters on staging)', async () => {
  mocks.user.roles = ['STUDENT']
  Object.assign(academic, {
    workflowContext: {
      user: { id: 1, effectiveRoles: ['STUDENT'] },
      academic: {},
      selectedSemester: null,
      currentSemesters: [{ id: 10 }, { id: 11 }],
    },
  })
  mocks.projects.mockResolvedValue({
    items: [{ id: 99, teamId: 44, code: 'P1-IT', title: 'AI-PMS', status: 'ACTIVE', createdAt: '2026-10-01T00:00:00Z' }],
    totalCount: 1,
    page: 1,
    pageSize: 20,
    totalPages: 1,
  })
  mocks.projectById.mockResolvedValue({ id: 99, teamId: 44, code: 'P1-IT', title: 'AI-PMS', status: 'ACTIVE' })
  mocks.teamById.mockResolvedValue({ id: 44, academicSemesterId: 10, code: 'T44', name: 'Team 44', status: 'LOCKED', members: [{ userId: 1, isLeader: true }] })

  function ProjectConsumer() {
    const j = useStudentJourney()
    return <p data-testid="state">{`${j.journeyState}|${j.project?.code ?? 'none'}|${j.team?.code ?? 'none'}`}</p>
  }
  render(<StudentJourneyProvider><ProjectConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ACTIVE|P1-IT|T44'))
})
