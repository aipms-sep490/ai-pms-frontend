import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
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
const academic = { workflowContext: null as unknown, status: 'ready', error: null, authorization: { permissions: [], departmentIds: [], majorIds: [] }, academic: { selectedSemester: { id: 7 } } }
vi.mock('./useAcademicWorkflow', () => ({ useAcademicWorkflow: () => academic }))
import { useWorkspaceAccess } from './workspace-access'
import { StudentJourneyProvider } from './StudentJourneyProvider'
import { useStudentJourney } from './useStudentJourney'
import { HttpError } from '../../services/http/http-client'
const sessionForTest = { user: mocks.user }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.user.id = 1
  mocks.user.roles = ['ADMIN', 'LECTURER']
  mocks.assignments.mockResolvedValue({ items: [{ id: 9 }] })
  mocks.period.mockResolvedValue(null)
  mocks.team.mockResolvedValue(null)
  mocks.teamById.mockResolvedValue(null)
  mocks.projects.mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 20, totalPages: 0 })
  mocks.projectById.mockResolvedValue(null)
})
afterEach(() => { cleanup(); Object.assign(academic, { workflowContext: null }) })

it('keeps Admin home role for a dual Admin/Lecturer identity without calling decommissioned V4 evaluation-assignments', async () => {
  const { result } = renderHook(() => useWorkspaceAccess())
  await waitFor(() => expect(result.current.assignmentStatus).toBe('ready'))
  expect(result.current.identityRole).toBe('admin')
  expect(result.current.assignments).not.toContain('EVALUATOR')
  expect(mocks.assignments).not.toHaveBeenCalled()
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
  Object.assign(academic, { workflowContext: { user: { id: 1, effectiveRoles: ['STUDENT'] }, academic: { hasEligibleStudentProfile: true }, selectedSemester: { id: 7 } } })
  mocks.team.mockRejectedValue(new HttpError('An active student account is required.', Number(status)))
  function ErrorConsumer() { return <p role="alert">{useStudentJourney().error}</p> }
  render(<StudentJourneyProvider><ErrorConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(message))
  expect(screen.getByRole('alert').textContent).not.toContain('An active student')
  expect(screen.getByRole('alert').textContent).not.toContain('kiểm tra kết nối')
})

it('fails closed when a verified student gets 403 on period or has ACADEMIC_SCOPE_INACTIVE conflict', async () => {
  mocks.user.id = 14
  mocks.user.roles = ['STUDENT']
  Object.assign(academic, {
    workflowContext: {
      user: { id: 14, effectiveRoles: ['STUDENT'] },
      academic: { hasEligibleStudentProfile: true, issues: ['ACADEMIC_SCOPE_INACTIVE'] },
      selectedSemester: { id: 7 },
    },
  })
  mocks.period.mockRejectedValue(new HttpError('Forbidden', 403))
  function Consumer() {
    const j = useStudentJourney()
    const access = useWorkspaceAccess()
    return <p data-testid="verified-403">{`${access.contextStatus}|${j.error ? 'err' : 'ok'}`}</p>
  }
  render(<StudentJourneyProvider><Consumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByTestId('verified-403').textContent).toBe('unavailable|err'))
})

it('resolves an ACTIVE student project and team even when selectedSemester is null (multiple active semesters on staging)', async () => {
  mocks.user.roles = ['STUDENT']
  Object.assign(academic, {
    workflowContext: {
      user: { id: 1, effectiveRoles: ['STUDENT'] },
      academic: { hasEligibleStudentProfile: true },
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

it('fails closed during multi-semester scan on mixed 403/404 or network failure without attaching projects', async () => {
  mocks.user.roles = ['STUDENT']
  Object.assign(academic, {
    workflowContext: {
      user: { id: 1, effectiveRoles: ['STUDENT'] },
      academic: { hasEligibleStudentProfile: true },
      selectedSemester: null,
      currentSemesters: [{ id: 10 }, { id: 11 }],
    },
  })
  mocks.team.mockImplementation((semId: number) =>
    semId === 10 ? Promise.reject(new HttpError('Not found', 404)) : Promise.reject(new HttpError('Forbidden', 403)),
  )
  mocks.projects.mockResolvedValue({
    items: [{ id: 99, teamId: 44, code: 'P99', title: 'Other', status: 'ACTIVE', createdAt: '2026-10-01T00:00:00Z' }],
    totalCount: 1,
    page: 1,
    pageSize: 20,
    totalPages: 1,
  })

  function ScanConsumer() {
    const j = useStudentJourney()
    const access = useWorkspaceAccess()
    return <p data-testid="scan-err">{`${access.contextStatus}|${j.error ? 'err' : 'ok'}|${j.project?.code ?? 'none'}`}</p>
  }
  const { rerender } = render(<StudentJourneyProvider><ScanConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByTestId('scan-err').textContent).toBe('unavailable|err|none'))

  // Network error on candidate semester must also fail closed
  mocks.team.mockRejectedValue(new TypeError('Failed to fetch'))
  Object.assign(academic, {
    workflowContext: {
      user: { id: 1, effectiveRoles: ['STUDENT'] },
      academic: { hasEligibleStudentProfile: true },
      selectedSemester: null,
      currentSemesters: [{ id: 12 }],
    },
  })
  rerender(<StudentJourneyProvider><ScanConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByTestId('scan-err').textContent).toBe('unavailable|err|none'))
  expect(mocks.team).toHaveBeenCalledWith(12)

  // Error-then-success candidate sequence must fail closed immediately without querying semester 14
  mocks.team.mockClear()
  mocks.team.mockImplementation((semId: number) =>
    semId === 13
      ? Promise.reject(new HttpError('Forbidden', 403))
      : Promise.resolve({ id: 55, academicSemesterId: 14, code: 'T55', name: 'Team 55', status: 'LOCKED', members: [{ userId: 1, isLeader: true }] }),
  )
  Object.assign(academic, {
    workflowContext: {
      user: { id: 1, effectiveRoles: ['STUDENT'] },
      academic: { hasEligibleStudentProfile: true },
      selectedSemester: null,
      currentSemesters: [{ id: 13 }, { id: 14 }],
    },
  })
  rerender(<StudentJourneyProvider><ScanConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(mocks.team).toHaveBeenCalledWith(13))
  await waitFor(() => expect(screen.getByTestId('scan-err').textContent).toBe('unavailable|err|none'))
  expect(mocks.team).not.toHaveBeenCalledWith(14)
})

it('fails closed when unverified student receives 403 with a conflicting scope-denial problem code', async () => {
  mocks.user.id = 14
  mocks.user.roles = ['STUDENT']
  Object.assign(academic, {
    workflowContext: {
      user: { id: 14, effectiveRoles: ['STUDENT'] },
      academic: {
        hasEligibleStudentProfile: false,
        issues: ['ACADEMIC_PROFILE_NOT_VERIFIED'],
      },
      selectedSemester: { id: 7 },
    },
  })
  mocks.team.mockRejectedValue(
    new HttpError('An active student account is required.', 403, { code: 'DEPARTMENT_SCOPE_DENIED', detail: 'An active student account is required.' }),
  )
  function ScopeConflictConsumer() {
    const j = useStudentJourney()
    const access = useWorkspaceAccess()
    return <p data-testid="scope-conflict">{`${access.contextStatus}|${j.error ? 'err' : 'ok'}`}</p>
  }
  render(<StudentJourneyProvider><ScopeConflictConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByTestId('scope-conflict').textContent).toBe('unavailable|err'))
})

it('treats unverified-profile 403 as blocked NO_TEAM even when hasEligibleStudentProfile is true (exact BE contract) without attaching another semester project', async () => {
  mocks.user.id = 14
  mocks.user.roles = ['STUDENT']
  Object.assign(academic, {
    workflowContext: {
      user: { id: 14, effectiveRoles: ['STUDENT'] },
      academic: {
        hasEligibleStudentProfile: true,
        issues: ['ACADEMIC_PROFILE_NOT_VERIFIED'],
      },
      selectedSemester: { id: 7 },
      currentSemesters: [{ id: 7 }, { id: 10 }],
    },
  })
  mocks.team.mockRejectedValue(
    new HttpError('An active student account is required.', 403, { code: 'FORBIDDEN', detail: 'An active student account is required.' }),
  )
  mocks.projects.mockResolvedValue({
    items: [{ id: 99, teamId: 44, code: 'P10', title: 'Old Sem Project', status: 'ACTIVE', createdAt: '2026-10-01T00:00:00Z' }],
    totalCount: 1,
    page: 1,
    pageSize: 20,
    totalPages: 1,
  })

  function UnverifiedConsumer() {
    const j = useStudentJourney()
    const access = useWorkspaceAccess()
    return (
      <p data-testid="unverified">
        {`${j.journeyState}|${j.error ?? 'ok'}|${access.contextStatus}|${j.profileVerificationBlocked ? 'blocked' : 'open'}|${j.project?.code ?? 'none'}`}
      </p>
    )
  }
  render(<StudentJourneyProvider><UnverifiedConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByTestId('unverified').textContent).toBe('NO_TEAM|ok|ready|blocked|none'))
  expect(mocks.projects).not.toHaveBeenCalled()
})

it('clears stale team and project when switching semesters into a 403 failure and ignores stale refresh scopes', async () => {
  mocks.user.id = 14
  mocks.user.roles = ['STUDENT']
  Object.assign(academic, {
    workflowContext: {
      user: { id: 14, effectiveRoles: ['STUDENT'] },
      academic: { hasEligibleStudentProfile: true },
      selectedSemester: { id: 10 },
    },
  })
  mocks.team.mockImplementation((semId: number) =>
    semId === 10
      ? Promise.resolve({ id: 44, academicSemesterId: 10, code: 'T10', name: 'Team 10', status: 'LOCKED', members: [{ userId: 14, isLeader: true }] })
      : Promise.reject(new HttpError('Forbidden', 403)),
  )
  mocks.projects.mockResolvedValue({
    items: [{ id: 99, teamId: 44, code: 'P10', title: 'Sem 10', status: 'ACTIVE', createdAt: '2026-10-01T00:00:00Z' }],
    totalCount: 1,
    page: 1,
    pageSize: 20,
    totalPages: 1,
  })
  mocks.projectById.mockResolvedValue({ id: 99, teamId: 44, code: 'P10', title: 'Sem 10', status: 'ACTIVE' })

  const captured = { refresh: null as (() => Promise<void>) | null }
  function SwitchConsumer() {
    const j = useStudentJourney()
    return (
      <div>
        <p data-testid="switch-state">{`${j.project?.code ?? 'none'}|${j.team?.code ?? 'none'}|${j.error ? 'err' : 'ok'}`}</p>
        <button type="button" onClick={() => { captured.refresh = j.refreshAll }}>capture</button>
      </div>
    )
  }
  const { rerender } = render(<StudentJourneyProvider><SwitchConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByTestId('switch-state').textContent).toBe('P10|T10|ok'))
  screen.getByRole('button', { name: 'capture' }).click()

  Object.assign(academic, {
    workflowContext: {
      user: { id: 14, effectiveRoles: ['STUDENT'] },
      academic: { hasEligibleStudentProfile: true },
      selectedSemester: { id: 11 },
    },
  })
  rerender(<StudentJourneyProvider><SwitchConsumer /></StudentJourneyProvider>)
  await waitFor(() => expect(screen.getByTestId('switch-state').textContent).toBe('none|none|err'))

  // Invoking the earlier refresh callback must use semester 11, never restoring semester 10 data
  await act(async () => { await captured.refresh?.() })
  expect(screen.getByTestId('switch-state').textContent).toBe('none|none|err')
})
