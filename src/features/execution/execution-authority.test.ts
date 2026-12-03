import { describe, expect, it } from 'vitest'
import { canEditMilestoneSchedule, canUseMilestoneExecutionAction, canUseProjectExecutionAction, canUseTaskExecutionAction } from './execution-authority'
import type { ExecutionAccess } from './context/ExecutionAccessContext'

const allowed = { state: 'allowed' as const, allowed: true, reasons: [] }
const denied = { state: 'denied' as const, allowed: false, reasons: ['PROJECT_ACCESS_DENIED'] }
function access(overrides: Partial<ExecutionAccess>): ExecutionAccess {
  return { project: { id: 9 } as never, actor: 'student', canManageStructure: false, routeBase: '/project', executionCapabilities: { status: 'ready', get: () => allowed }, ...overrides }
}

describe('execution authority compatibility gates', () => {
  it('keeps every execution write hidden in a read-only project despite an allowed capability', () => {
    const frozen = access({ actor: 'supervisor', readOnly: true, supervisor: { isPrimary: true, assignmentType: 'PRIMARY', endedAt: null } as never })
    expect(canUseProjectExecutionAction(frozen, 'create_task')).toBe(false)
    expect(canUseProjectExecutionAction(frozen, 'create_milestone')).toBe(false)
    expect(canUseMilestoneExecutionAction(frozen, 'update_milestone', allowed)).toBe(false)
    expect(canEditMilestoneSchedule(frozen)).toBe(false)
    expect(canUseTaskExecutionAction(frozen, 'assign_task', allowed)).toBe(false)
    expect(canUseTaskExecutionAction(frozen, 'change_task_status', allowed)).toBe(false)
  })
  it('locks milestone management for student leaders while preserving task creation and primary supervisor milestone governance', () => {
    const leader = access({ canManageStructure: true })
    const primarySup = access({ actor: 'supervisor', canManageStructure: true, supervisor: { isPrimary: true, assignmentType: 'PRIMARY', endedAt: null } as never })
    const mentor = access({ actor: 'mentor', supervisor: { isPrimary: false, assignmentType: 'DISCIPLINE_MENTOR', endedAt: null } as never })

    // Student leader cannot create/edit/delete/reorder milestones, only tasks & meetings/reports
    expect(canUseProjectExecutionAction(leader, 'create_milestone')).toBe(false)
    expect(canUseProjectExecutionAction(leader, 'reorder_milestones')).toBe(false)
    expect(canUseMilestoneExecutionAction(leader, 'update_milestone', allowed)).toBe(false)
    expect(canUseMilestoneExecutionAction(leader, 'delete_milestone', allowed)).toBe(false)
    expect(canEditMilestoneSchedule(leader)).toBe(false)
    expect(canUseProjectExecutionAction(leader, 'create_task')).toBe(true)
    expect(canUseProjectExecutionAction(leader, 'schedule_meeting')).toBe(true)

    // Ordinary student can create non-core tasks (E2E-29) but never milestones
    expect(canUseProjectExecutionAction(access({}), 'create_milestone')).toBe(false)
    expect(canUseProjectExecutionAction(access({}), 'create_task')).toBe(true)

    // Primary supervisor retains milestone management; discipline mentor does not
    expect(canUseProjectExecutionAction(primarySup, 'create_milestone')).toBe(true)
    expect(canUseProjectExecutionAction(primarySup, 'reorder_milestones')).toBe(true)
    expect(canUseMilestoneExecutionAction(primarySup, 'update_milestone', allowed)).toBe(true)
    expect(canEditMilestoneSchedule(primarySup)).toBe(true)
    expect(canUseProjectExecutionAction(mentor, 'create_task')).toBe(false)
    expect(canUseProjectExecutionAction(primarySup, 'schedule_meeting')).toBe(true)
    expect(canUseProjectExecutionAction(access({ actor: 'supervisor', supervisor: { isPrimary: false, assignmentType: 'DISCIPLINE_MENTOR', endedAt: null } as never }), 'schedule_meeting')).toBe(false)
  })

  it('keeps structural task actions out of the mentor route and fails closed on a denied capability', () => {
    const mentor = access({ actor: 'mentor', supervisor: { assignmentType: 'DISCIPLINE_MENTOR', majorId: 4, endedAt: null } as never })
    expect(canUseTaskExecutionAction(mentor, 'update_task', allowed, true)).toBe(false)
    expect(canUseTaskExecutionAction(mentor, 'change_task_status', allowed)).toBe(false)
    expect(canUseTaskExecutionAction(mentor, 'change_task_status', allowed, true)).toBe(true)
    expect(canUseTaskExecutionAction(mentor, 'add_task_evidence', allowed, true)).toBe(true)
    expect(canUseTaskExecutionAction(mentor, 'change_task_status', denied, true)).toBe(false)
  })
})
