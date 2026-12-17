import { isValidElement } from 'react'
import { matchRoutes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { appRouter } from './index'
import { getWorkspaceNavigation, workspaceRouteRegistry } from './workspace-route-registry'
import type { WorkspaceAccess } from '../context/workspace-access'
import { RoleRoute } from '../../features/auth/components/RoleRoute'
import type { WorkspaceRole } from '../../features/auth/utils/role-access'

const identityRole: Record<string, WorkspaceRole> = {
  STUDENT: 'student',
  LECTURER: 'lecturer',
  DEPARTMENT_STAFF: 'department',
  ADMIN: 'admin',
}

const access = (overrides: Partial<WorkspaceAccess>): WorkspaceAccess => ({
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
})

describe('workspace route registry (Grouped role navigation + V5.2 screens)', () => {
  it.each(workspaceRouteRegistry.filter((route) => route.featureEnabled !== false))(
    'keeps $id visible only to identities accepted by its actual route',
    (route) => {
      const matches = matchRoutes(appRouter.routes, route.path)
      expect(matches, `${route.id} must resolve to a registered route`).not.toBeNull()
      expect(matches?.at(-1)?.route.path, `${route.id} must not resolve to the not-found fallback`).not.toBe('*')
      for (const role of route.identityRoles) {
        expect(identityRole[role], `${route.id} has an unmapped identity ${role}`).toBeDefined()
        for (const match of matches ?? []) {
          const element = match.route.element
          if (isValidElement<{ allowed: readonly WorkspaceRole[] }>(element) && element.type === RoleRoute) {
            expect(element.props.allowed, `${route.id} exposes ${role} outside its route guard`).toContain(identityRole[role])
          }
        }
      }
    },
  )

  it('has unique IDs and paths across the entire registry', () => {
    expect(new Set(workspaceRouteRegistry.map((route) => route.id)).size).toBe(workspaceRouteRegistry.length)
    expect(new Set(workspaceRouteRegistry.map((route) => route.path)).size).toBe(workspaceRouteRegistry.length)
  })

  it('preserves Option A balanced navigation per role (14 Student, 6 Lecturer, 10 Dept, 5 Admin) without bottom utility clutter', () => {
    const paths = workspaceRouteRegistry.map((r) => r.path)
    expect(paths).toEqual(
      expect.arrayContaining([
        '/project/home',
        '/project/profile-team',
        '/project/stages',
        '/project/tasks',
        '/project/milestones',
        '/project/meetings',
        '/project/reports',
        '/project/deliverables',
        '/project/files',
        '/project/evidence',
        '/project/rubrics',
        '/project/contributions',
        '/project/peer-contribution',
        '/project/final-handover',
        '/lecturer/inbox',
        '/lecturer/projects',
        '/lecturer/stage-reviews',
        '/lecturer/topics',
        '/lecturer/availability',
        '/profile?tab=lecturer',
        '/department/control-tower',
        '/department/students',
        '/department/projects/progress-matrix',
        '/department/projects/review',
        '/department/topics',
        '/department/supervisors',
        '/department/stage-reviews',
        '/department/council-proposals',
        '/department/projects/archived',
        '/department/academic-setup',
        '/admin/users',
        '/admin/organization',
        '/admin/semesters',
        '/admin/audit-security',
        '/admin/ai-telemetry',
      ]),
    )
    // Duplicate /project/workspace and bottom sidebar utilities are retired from primary sidebar registry
    expect(paths).not.toContain('/project/workspace')
    expect(paths).not.toContain('/messages')
    expect(paths).not.toContain('/calendar')

    const lecturer = getWorkspaceNavigation(access({ identityRole: 'lecturer', identityRoles: ['LECTURER'] }))
    expect(lecturer).toHaveLength(6)

    const department = getWorkspaceNavigation(access({ identityRole: 'department', identityRoles: ['DEPARTMENT_STAFF'] }))
    expect(department).toHaveLength(10)
  })

  it('excludes all decommissioned V4 410 Gone routes from navigation registry', () => {
    const paths = workspaceRouteRegistry.map((r) => r.path)
    for (const removed of [
      '/evaluator/workspace',
      '/project/cold-reports',
      '/department/cold-templates',
      '/project/weekly-assessments',
      '/project/gates',
      '/project/defense',
      '/campus-map',
    ]) {
      expect(paths).not.toContain(removed)
    }
  })

  it('keeps student-member and student-leader navigation consistent (14 ACTIVE items, hides /topics & /project/periods once ACTIVE)', () => {
    const member = getWorkspaceNavigation(access({ identityRole: 'student', identityRoles: ['STUDENT'], projectId: 4, projectState: 'ACTIVE', assignments: ['TEAM_MEMBER'] }))
    const leader = getWorkspaceNavigation(access({ identityRole: 'student', identityRoles: ['STUDENT'], projectId: 4, projectState: 'FinalSubmission', assignments: ['TEAM_LEADER'] }))
    expect(leader.map((route) => route.path)).toEqual(member.map((route) => route.path))
    expect(leader).toHaveLength(14)
    expect(leader.map((route) => route.path)).toEqual([
      '/project/home',
      '/project/profile-team',
      '/project/stages',
      '/project/tasks',
      '/project/milestones',
      '/project/meetings',
      '/project/reports',
      '/project/deliverables',
      '/project/files',
      '/project/evidence',
      '/project/rubrics',
      '/project/contributions',
      '/project/peer-contribution',
      '/project/final-handover',
    ])

    const preActive = getWorkspaceNavigation(access({ identityRole: 'student', identityRoles: ['STUDENT'], projectId: null, projectState: null }))
    expect(preActive.map((route) => route.path)).toEqual(expect.arrayContaining(['/project/home', '/project/profile-team', '/topics', '/project/periods', '/project/rubrics']))
  })

  it('keeps department academic governance strictly isolated from platform administration', () => {
    const department = getWorkspaceNavigation(access({ identityRole: 'department', identityRoles: ['DEPARTMENT_STAFF'] }))
    const admin = getWorkspaceNavigation(access({ identityRole: 'admin', identityRoles: ['ADMIN'] }))
    expect(department.some((r) => r.section === 'administration')).toBe(false)
    expect(admin.some((r) => r.section === 'governance')).toBe(false)
    expect(admin.filter((r) => r.section === 'administration').map((route) => route.path)).toEqual([
      '/admin/users',
      '/admin/organization',
      '/admin/semesters',
      '/admin/audit-security',
      '/admin/ai-telemetry',
    ])
  })

  it('returns empty navigation while context is loading or unavailable', () => {
    expect(getWorkspaceNavigation(access({ identityRole: 'student', identityRoles: ['STUDENT'], contextStatus: 'loading' }))).toEqual([])
    expect(getWorkspaceNavigation(access({ identityRole: 'student', identityRoles: ['STUDENT'], contextStatus: 'unavailable', projectId: 4, projectState: 'ACTIVE' }))).toEqual([])
  })
})
