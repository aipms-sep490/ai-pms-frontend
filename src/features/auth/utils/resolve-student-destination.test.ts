import { describe, expect, it, vi } from 'vitest'
const envFlags = vi.hoisted(() => ({ workingAgreementEnabled: false }))
vi.mock('../../../app/config/env', async (importOriginal) => {
  const { env } = await importOriginal<typeof import('../../../app/config/env')>()
  return { env: { ...env, get workingAgreementEnabled() { return envFlags.workingAgreementEnabled } } }
})
import { studentNavigation } from '../constants/student-navigation'
import { resolveStudentDestination } from './resolve-student-destination'
import { resolveStudentNextAction } from './resolve-student-next-action'

describe('resolveStudentDestination', () => {
  it('sends an active project to stage progress instead of retired /project/workspace', () => {
    expect(resolveStudentDestination('ACTIVE')).toBe('/project/stages')
  })

  it('sends revision work to the real edit route and existing drafts back to edit', () => {
    expect(resolveStudentDestination('REVISION_REQUIRED')).toBe('/project/edit')
    expect(resolveStudentNextAction({ journeyState: 'TEAM_ELIGIBLE', projectStatus: 'Draft' })).toMatchObject({
      label: 'Tiếp tục bản nháp', route: '/project/edit',
    })
  })

  it('sends rejected projects to the read-only review status and history UI', () => {
    expect(resolveStudentNextAction({ journeyState: 'PROJECT_REJECTED', projectStatus: 'Rejected' })).toMatchObject({
      label: 'Xem kết quả thẩm định', route: '/project/status',
    })
  })

  it('resolves every journey state to a real protected student route', () => {
    const knownStudentRoutes = new Set([
      '/team/create', '/team', '/project/register', '/project/edit', '/project/status',
      '/project/supervisor', '/project/stages', '/project/final-submission', '/project/result', '/projects/lifecycle',
    ])

    for (const step of studentNavigation) {
      expect(knownStudentRoutes.has(step.route)).toBe(true)
      expect(step.availability).toBe('available')
    }
  })

  it('gates SUPERVISOR_PENDING agreement CTA behind workingAgreementEnabled', () => {
    envFlags.workingAgreementEnabled = false
    expect(resolveStudentNextAction({ journeyState: 'SUPERVISOR_PENDING', hasActivePrimarySupervisor: true }).route).toBe('/project/stages')
    envFlags.workingAgreementEnabled = true
    expect(resolveStudentNextAction({ journeyState: 'SUPERVISOR_PENDING', hasActivePrimarySupervisor: true }).route).toBe('/project/agreement')
  })
})
