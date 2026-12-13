import { describe, expect, it } from 'vitest'
import { matchRoutes, Navigate } from 'react-router-dom'
import { appRouter } from './index'
import { RoleRoute } from '../../features/auth/components/RoleRoute'
import { DepartmentAcademicScopeRoute } from '../../features/department/components/DepartmentAcademicScopeRoute'
import { isValidElement } from 'react'

describe('admin academic boundary & V5.2 soft redirects', () => {
  it.each(['portfolio', 'projects/9/evaluation-schemes', 'projects/9/evaluators', 'projects/9/final-submission', 'projects/9/result'])(
    'redirects legacy /admin/%s to /admin/users without rendering academic pages',
    (subpath) => {
      const matches = matchRoutes(appRouter.routes, `/admin/${subpath}`) ?? []
      const elements = matches.map((match) => match.route.element).filter(isValidElement)
      const leaf = elements.at(-1)
      expect(leaf?.type).toBe(Navigate)
      expect(leaf?.props).toMatchObject({ to: '/admin/users', replace: true })
    },
  )

  it.each([
    ['/project/overview', '/project/home'],
    ['/project/timeline', '/project/stages'],
    ['/project/peer-evaluation', '/project/peer-contribution'],
    ['/project/final-submission', '/project/final-handover'],
    ['/supervisor/dashboard', '/lecturer/inbox'],
    ['/supervisor/workspace', '/lecturer/projects'],
    ['/department/workspace', '/department/control-tower'],
  ])('soft-redirects legacy notification URL %s -> %s', (from, to) => {
    const matches = matchRoutes(appRouter.routes, from) ?? []
    const elements = matches.map((match) => match.route.element).filter(isValidElement)
    const leaf = elements.at(-1)
    expect(leaf?.type).toBe(Navigate)
    expect(leaf?.props).toMatchObject({ to, replace: true })
  })

  it.each([
    '/department/control-tower',
    '/department/students',
    '/department/student-operations',
    '/department/academic-setup',
    '/department/stage-reviews',
    '/department/council-proposals',
    '/academic/rubrics',
  ])('restricts %s strictly to department staff with active academic scope', (path) => {
    const elements = (matchRoutes(appRouter.routes, path) ?? []).map((match) => match.route.element).filter(isValidElement)
    expect(elements.find((element) => element.type === RoleRoute)?.props).toEqual({ allowed: ['department'] })
    expect(elements.some((element) => element.type === DepartmentAcademicScopeRoute)).toBe(true)
  })
})
