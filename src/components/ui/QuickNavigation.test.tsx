import { isValidElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { matchRoutes, MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appRouter } from '../../app/router/index'
import type { WorkspaceAccess } from '../../app/context/workspace-access'
import { RoleRoute } from '../../features/auth/components/RoleRoute'
import type { WorkspaceRole } from '../../features/auth/utils/role-access'
import { getQuickNavigationItems, QuickNavigation } from './QuickNavigation'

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
    expect(screen.getByText('Đề xuất Hội đồng (.xlsx)')).toBeTruthy()

    fireEvent.change(searchInput, { target: { value: 'khong-ton-tai-xyz' } })
    expect(screen.getByText(/Không tìm thấy chức năng/)).toBeTruthy()
  })
})
