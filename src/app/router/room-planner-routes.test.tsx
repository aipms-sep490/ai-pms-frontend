import { isValidElement } from 'react'
import { matchRoutes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('V5.2 stage reviews, council proposals & room planner routes', () => {
  it('mounts room planner for department staff while removing legacy 410 defense routes', async () => {
    const { appRouter } = await import('./index')
    const { RoleRoute } = await import('../../features/auth/components/RoleRoute')
    const matches = matchRoutes(appRouter.routes, '/academic/project-periods/3/room-planner') ?? []
    expect(matches.some((match) => match.route.path === 'academic/project-periods/:periodId/room-planner')).toBe(true)
    const elements = matches.map((match) => match.route.element).filter(isValidElement)
    expect(elements.find((element) => element.type === RoleRoute)?.props).toEqual({ allowed: ['department'] })

    // Legacy 410 defense routes resolve only to catch-all '*'
    for (const removed of ['/project/defense', '/department/projects/12/defense', '/department/projects/12/committee']) {
      const m = matchRoutes(appRouter.routes, removed)
      expect(m?.at(-1)?.route.path).toBe('*')
    }
    appRouter.dispose()
  })
})
