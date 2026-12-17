import { describe, expect, it } from 'vitest'
import { matchRoutes } from 'react-router-dom'
import { appRouter } from './index'
import { buildPreservedRedirectTarget, RedirectPreserveQuery } from './RedirectPreserveQuery'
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
      expect(leaf?.type).toBe(RedirectPreserveQuery)
      expect(leaf?.props).toMatchObject({ to: '/admin/users' })
    },
  )

  it.each([
    ['/project/overview', { to: '/project/home' }],
    ['/project/workspace', { to: '/project/home' }],
    ['/project/timeline', { to: '/project/stages' }],
    ['/project/review-gates', { to: '/project/stages' }],
    ['/project/peer-evaluation', { to: '/project/peer-contribution' }],
    ['/project/final-submission', { to: '/project/final-handover' }],
    ['/supervisor/dashboard', { to: '/lecturer/inbox' }],
    ['/supervisor/workspace', { to: '/lecturer/projects' }],
    ['/mentor/workspace', { to: '/lecturer/projects', defaultParams: { role: 'mentor' } }],
    ['/supervisor/profile', { to: '/profile', defaultParams: { tab: 'lecturer' } }],
    ['/review/gate-assignments', { to: '/lecturer/stage-reviews' }],
    ['/department/workspace', { to: '/department/control-tower' }],
    ['/department/portfolio', { to: '/department/control-tower', forceParams: { tab: 'portfolio' } }],
    ['/department/student-operations', { to: '/department/students', forceParams: { tab: 'operations' } }],
    ['/department/blueprints', { to: '/department/academic-setup', forceParams: { tab: 'templates', sub: 'blueprints' }, remapParams: { tab: 'childTab' } }],
    ['/academic/review-gates', { to: '/department/academic-setup', forceParams: { tab: 'stages' }, remapParams: { tab: 'childTab' } }],
  ])('soft-redirects legacy/merged URL %s via RedirectPreserveQuery', (from, expectedProps) => {
    const matches = matchRoutes(appRouter.routes, from) ?? []
    const elements = matches.map((match) => match.route.element).filter(isValidElement)
    const leaf = elements.at(-1)
    expect(leaf?.type).toBe(RedirectPreserveQuery)
    expect(leaf?.props).toMatchObject(expectedProps)
  })

  it('preserves nested legacy tab deep links via forceParams + remapParams without overwriting outer setup tab', () => {
    const blueprintCal = buildPreservedRedirectTarget(
      '/department/academic-setup',
      '?tab=calendar&periodType=EXECUTION',
      '',
      undefined,
      { tab: 'templates', sub: 'blueprints' },
      { tab: 'childTab' },
    )
    expect(blueprintCal.pathname).toBe('/department/academic-setup')
    const calParams = new URLSearchParams(blueprintCal.search)
    expect(calParams.get('tab')).toBe('templates')
    expect(calParams.get('sub')).toBe('blueprints')
    expect(calParams.get('childTab')).toBe('calendar')
    expect(calParams.get('periodType')).toBe('EXECUTION')

    const gateDeadlines = buildPreservedRedirectTarget(
      '/department/academic-setup',
      '?tab=deadlines',
      '',
      undefined,
      { tab: 'stages' },
      { tab: 'childTab' },
    )
    const gateParams = new URLSearchParams(gateDeadlines.search)
    expect(gateParams.get('tab')).toBe('stages')
    expect(gateParams.get('childTab')).toBe('deadlines')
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
