import { isValidElement } from 'react'
import { matchRoutes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
vi.mock('../config/env', async (importOriginal) => {
  const { env } = await importOriginal<typeof import('../config/env')>()
  return { env: { ...env, workingAgreementEnabled: true } }
})
import { appRouter } from './index'
import { RoleRoute } from '../../features/auth/components/RoleRoute'
import { ActiveStudentProjectRoute } from '../../features/projects/components/ActiveStudentProjectRoute'
import { DepartmentAcademicScopeRoute } from '../../features/department/components/DepartmentAcademicScopeRoute'
import { getHomePath, getWorkspaceRole } from '../../features/auth/utils/role-access'

const elements = (path: string) => (matchRoutes(appRouter.routes, path) ?? []).map((match) => match.route.element).filter(isValidElement)

describe('V5.2 route boundaries & role home paths', () => {
  it.each(['/academic/governance', '/academic/project-periods/3/policy'])(
    'restricts %s to department staff (Admin isolated from academic configuration)',
    (path) => {
      const rows = elements(path)
      expect(rows.find((row) => row.type === RoleRoute)?.props).toEqual({ allowed: ['department'] })
      expect(rows.some((row) => row.type === DepartmentAcademicScopeRoute)).toBe(false)
    },
  )

  it('keeps agreement outside ACTIVE while preserving the task execution guard', () => {
    expect(elements('/project/agreement').some((row) => row.type === ActiveStudentProjectRoute)).toBe(false)
    expect(elements('/project/tasks').some((row) => row.type === ActiveStudentProjectRoute)).toBe(true)
  })

  it('maps each role to its canonical V5.2 home path without manufacturing a role', () => {
    expect(getWorkspaceRole({ roles: [] })).toBe('unknown')
    expect(getHomePath({ roles: [] })).toBe('/profile')
    expect(getHomePath({ roles: ['STUDENT'] })).toBe('/project/home')
    expect(getHomePath({ roles: ['LECTURER'] })).toBe('/lecturer/inbox')
    expect(getHomePath({ roles: ['DEPARTMENT_STAFF'] })).toBe('/department/control-tower')
    expect(getHomePath({ roles: ['ADMIN', 'LECTURER'] })).toBe('/admin/users')
  })
})
