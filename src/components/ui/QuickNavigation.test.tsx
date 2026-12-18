import { isValidElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { matchRoutes, MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appRouter } from '../../app/router/index'
import type { WorkspaceAccess } from '../../app/context/workspace-access'
import { AuthSessionContext, type AuthSessionContextValue } from '../../features/auth/context/auth-session-context'
import { RoleRoute } from '../../features/auth/components/RoleRoute'
import type { WorkspaceRole } from '../../features/auth/utils/role-access'
import * as projectsApi from '../../services/api/projects.api'
import * as tasksApi from '../../services/api/tasks.api'
import * as reportsApi from '../../services/api/progress-reports.api'
import * as notificationsApi from '../../features/notifications/notifications-api'
import { getQuickNavigationItems, QuickNavigation } from './QuickNavigation'

vi.mock('../../services/api/projects.api', () => ({ getProjects: vi.fn() }))
vi.mock('../../services/api/tasks.api', () => ({ getProjectTasks: vi.fn() }))
vi.mock('../../services/api/progress-reports.api', () => ({ getProgressReports: vi.fn() }))
vi.mock('../../features/notifications/notifications-api', () => ({ getNotifications: vi.fn() }))

function makeAuth(roles: string[] = ['LECTURER']): AuthSessionContextValue {
  return {
    session: {
      accessToken: 'tok-live',
      tokenType: 'Bearer',
      expiresAtUtc: '2026-12-31T00:00:00Z',
      refreshToken: 'ref',
      refreshTokenExpiresAtUtc: '2026-12-31T00:00:00Z',
      user: { id: 10, email: 'gv@fpt.edu.vn', fullName: 'Giảng viên', roles },
    },
    status: 'authenticated',
    error: null,
    login: vi.fn(),
    refreshProfile: vi.fn(),
    logout: vi.fn(),
    restoreSession: vi.fn(),
  }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function makeAccess(overrides: Partial<WorkspaceAccess>): WorkspaceAccess {
  return {
    identityRole: 'unknown',
    identityRoles: [],
    permissions: [],
    departmentIds: [],
    departments: [],
    majorIds: [],
    selectedSemesterId: null,
    teamId: null,
    projectId: null,
    projectState: null,
    assignments: [],
    teamActions: null,
    projectActions: null,
    contextStatus: 'ready',
    contextError: null,
    actionStatus: 'unknown',
    assignmentStatus: 'unknown',
    isWorkflowActionAllowed: () => false,
    ...overrides,
  }
}

function assertAllLinksMatchEnabledRoutes(access: WorkspaceAccess, pathname: string) {
  const items = getQuickNavigationItems(access, pathname)
  expect(items.length).toBeGreaterThan(0)
  for (const item of items) {
    const matches = matchRoutes(appRouter.routes, item.path)
    expect(matches, `${item.id} (${item.path}) must resolve to a registered route`).not.toBeNull()
    expect(matches?.at(-1)?.route.path, `${item.id} (${item.path}) must NOT hit 404 wildcard`).not.toBe('*')
    for (const match of matches ?? []) {
      const element = match.route.element
      if (isValidElement<{ allowed: readonly WorkspaceRole[] }>(element) && element.type === RoleRoute) {
        expect(element.props.allowed, `${item.id} (${item.path}) must allow role ${access.identityRole}`).toContain(access.identityRole)
      }
    }
  }
  return items
}

describe('QuickNavigation route integrity & V5.2 UX', () => {
  it('ensures every QuickNavigation link across all 4 roles matches a real enabled V5.2 route', () => {
    const studentItems = assertAllLinksMatchEnabledRoutes(
      makeAccess({ identityRole: 'student', identityRoles: ['STUDENT'], projectId: 7, projectState: 'ACTIVE', assignments: ['TEAM_LEADER'] }),
      '/project/home',
    )
    expect(studentItems.map((i) => i.path)).toContain('/project/peer-contribution')
    expect(studentItems.map((i) => i.path)).toContain('/project/final-handover')

    const deptItems = assertAllLinksMatchEnabledRoutes(
      makeAccess({ identityRole: 'department', identityRoles: ['DEPARTMENT_STAFF'] }),
      '/department/projects/9/governance',
    )
    expect(deptItems.map((i) => i.path)).toContain('/department/stage-reviews')
    expect(deptItems.map((i) => i.path)).toContain('/department/council-proposals')

    assertAllLinksMatchEnabledRoutes(
      makeAccess({ identityRole: 'lecturer', identityRoles: ['LECTURER'] }),
      '/supervisor/projects/9/workspace',
    )
    assertAllLinksMatchEnabledRoutes(
      makeAccess({ identityRole: 'lecturer', identityRoles: ['LECTURER'] }),
      '/mentor/projects/9/majors/1/workspace',
    )
    assertAllLinksMatchEnabledRoutes(
      makeAccess({ identityRole: 'admin', identityRoles: ['ADMIN'] }),
      '/admin/users',
    )
  })

  it('opens via Ctrl+K and filters without Vietnamese accents', () => {
    const access = makeAccess({ identityRole: 'department', identityRoles: ['DEPARTMENT_STAFF'] })
    render(
      <MemoryRouter initialEntries={['/department/control-tower']}>
        <QuickNavigation access={access} />
      </MemoryRouter>,
    )

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const searchInput = screen.getByLabelText('Tên chức năng')
    expect(searchInput).toBeTruthy()

    fireEvent.change(searchInput, { target: { value: 'hoi dong' } })
    expect(screen.getByText('Danh sách Hội đồng bảo vệ')).toBeTruthy()

    fireEvent.change(searchInput, { target: { value: 'khong-ton-tai-xyz' } })
    expect(screen.getByText(/Không tìm thấy chức năng/)).toBeTruthy()
  })

  it('surfaces live Projects (PRJ-*), Tasks, Weekly Reports, and Notifications grouped by category when signed in (T27)', async () => {
    vi.mocked(projectsApi.getProjects).mockResolvedValue({
      items: [
        { id: 42, code: 'PRJ-2026-042', title: 'Nền tảng AI-PMS', teamId: 7, teamName: 'SE42', status: 'ACTIVE', majors: [], createdAt: '2026-09-01T00:00:00Z', submittedAt: null, tags: [] },
      ],
      totalCount: 1, page: 1, pageSize: 20, totalPages: 1,
    })
    vi.mocked(tasksApi.getProjectTasks).mockResolvedValue({
      items: [
        { id: 108, projectId: 42, milestoneId: 1, title: 'Hoàn thiện API Chặng 2', status: 'IN_PROGRESS', priority: 'HIGH' } as never,
      ],
      totalCount: 1, page: 1, pageSize: 15, totalPages: 1,
    })
    vi.mocked(reportsApi.getProgressReports).mockResolvedValue({
      items: [
        { id: 209, projectId: 42, submittedBy: 3, submittedByName: 'SV A', reportType: 'WEEKLY', periodStart: '2026-10-01', periodEnd: '2026-10-07', summary: 'Báo cáo tuần 5 hoàn thành module Auth', completedWork: null, plannedWork: null, issuesAndRisks: null, status: 'SUBMITTED', submittedAt: null, isLate: false, createdAt: '2026-10-07T00:00:00Z', updatedAt: '2026-10-07T00:00:00Z' },
      ],
      totalCount: 1, page: 1, pageSize: 10, totalPages: 1,
    })
    vi.mocked(notificationsApi.getNotifications).mockResolvedValue({
      items: [
        { id: 301, notificationType: 'TASK_READY_FOR_REVIEW', title: 'Công việc chờ nghiệm thu', content: 'SV nộp task', relatedEntityType: 'TASK', relatedEntityId: 108, createdAt: '2026-10-08T00:00:00Z', isRead: false, readAt: null },
      ],
      totalCount: 1, page: 1, pageSize: 10, totalPages: 1,
    })

    const access = makeAccess({ identityRole: 'lecturer', identityRoles: ['LECTURER'], projectId: 42 })
    render(
      <AuthSessionContext.Provider value={makeAuth(['LECTURER'])}>
        <MemoryRouter initialEntries={['/supervisor/projects/42/workspace']}>
          <QuickNavigation access={access} />
        </MemoryRouter>
      </AuthSessionContext.Provider>,
    )

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(await screen.findByText('PRJ-2026-042 · Nền tảng AI-PMS')).toBeTruthy()
    expect(screen.getByText('Hoàn thiện API Chặng 2')).toBeTruthy()
    expect(screen.getByText('Báo cáo tuần 5 hoàn thành module Auth')).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Điều hướng' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Đồ án' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Công việc' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Báo cáo' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Thông báo' })).toBeTruthy()

    const searchInput = screen.getByLabelText('Tên chức năng')
    fireEvent.change(searchInput, { target: { value: 'PRJ-2026-042' } })
    expect(screen.getByText('PRJ-2026-042 · Nền tảng AI-PMS')).toBeTruthy()
  })

  it('falls back silently to static routes without error banners when live entity APIs reject (T27)', async () => {
    vi.mocked(projectsApi.getProjects).mockRejectedValue(new Error('403 forbidden'))
    vi.mocked(tasksApi.getProjectTasks).mockRejectedValue(new Error('500 error'))
    vi.mocked(reportsApi.getProgressReports).mockRejectedValue(new Error('500 error'))
    vi.mocked(notificationsApi.getNotifications).mockRejectedValue(new Error('500 error'))

    const access = makeAccess({ identityRole: 'student', identityRoles: ['STUDENT'], projectId: 7, projectState: 'ACTIVE' })
    render(
      <AuthSessionContext.Provider value={makeAuth(['STUDENT'])}>
        <MemoryRouter initialEntries={['/project/home']}>
          <QuickNavigation access={access} />
        </MemoryRouter>
      </AuthSessionContext.Provider>,
    )

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    await waitFor(() => expect(notificationsApi.getNotifications).toHaveBeenCalled())
    expect(screen.getByRole('group', { name: 'Điều hướng' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
