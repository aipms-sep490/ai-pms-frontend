import type { ExecutionAccess } from './context/ExecutionAccessContext'
import type { ExecutionActionCapability } from './hooks/useExecutionActionCapabilities'

const milestoneProjectActions = new Set(['create_milestone', 'reorder_milestones'])
const milestoneItemActions = new Set(['update_milestone', 'delete_milestone', 'reorder_milestones'])
const structuralProjectActions = new Set(['create_progress_report', 'schedule_meeting'])
const structuralTaskActions = new Set(['update_task', 'delete_task', 'assign_task', 'manage_task_dependencies', 'review_task_dependency_impact', 'approve_task'])
const mentorTaskActions = new Set(['change_task_status', 'add_task_evidence'])

function activePrimarySupervisor(access: ExecutionAccess): boolean {
  const assignment = access.supervisor
  return access.actor === 'supervisor' && assignment?.isPrimary === true && assignment.assignmentType === 'PRIMARY' && !assignment.endedAt
}

function studentLeader(access: ExecutionAccess): boolean {
  return access.actor === 'student' && access.canManageStructure
}

/**
 * A capability response is necessary but not sufficient for an execution CTA.
 * This client-side gate narrows UI exposure around known backend manager-scope
 * overreach; the mutation endpoint remains the final authorization authority.
 */
export function canUseProjectExecutionAction(access: ExecutionAccess, action: string): boolean {
  if (access.readOnly) return false
  if (access.executionCapabilities?.get(action as never).allowed !== true) return false
  // E2E-29: Regular team members can create non-core tasks within their own major (BE enforces major ownership).
  if (action === 'create_task') {
    return access.actor === 'student' || activePrimarySupervisor(access)
  }
  // Milestones are seeded by the Department and governed by Primary Supervisor / Lead Staff only.
  if (milestoneProjectActions.has(action)) {
    return activePrimarySupervisor(access)
  }
  if (!structuralProjectActions.has(action)) return false
  return studentLeader(access) || activePrimarySupervisor(access)
}

/** Milestones cannot be edited, closed, or deleted by students (including Team Leaders). */
export function canUseMilestoneExecutionAction(access: ExecutionAccess, action: string, capability: ExecutionActionCapability): boolean {
  if (access.readOnly) return false
  if (!capability.allowed) return false
  if (!milestoneItemActions.has(action)) return false
  return activePrimarySupervisor(access)
}

/** Quick-schedule editing on Gantt is restricted to the active Primary Supervisor. */
export function canEditMilestoneSchedule(access: ExecutionAccess): boolean {
  if (access.readOnly) return false
  if (!activePrimarySupervisor(access)) return false
  if (access.executionCapabilities && access.executionCapabilities.get('reorder_milestones').allowed !== true) return false
  return true
}

/** Keep task structural controls out of a discipline mentor route even if a broad backend manager predicate returns Allowed. */
export function canUseTaskExecutionAction(access: ExecutionAccess, action: string, capability: ExecutionActionCapability, mentorScopeProven = false): boolean {
  if (access.readOnly) return false
  if (!capability.allowed) return false
  if (structuralTaskActions.has(action)) return studentLeader(access) || activePrimarySupervisor(access)
  if (access.actor === 'mentor') return mentorScopeProven && mentorTaskActions.has(action) && access.supervisor?.assignmentType === 'DISCIPLINE_MENTOR' && Boolean(access.supervisor.majorId) && !access.supervisor.endedAt
  return true
}

/** True only for active Team Leader or Primary Supervisor who can accept/approve a task as DONE. */
export function isTaskApprovalManager(access: ExecutionAccess): boolean {
  if (access.readOnly) return false
  return studentLeader(access) || activePrimarySupervisor(access)
}

/**
 * Checks whether the current actor can approve a task to DONE (Leader or Primary Supervisor).
 * Falls back cleanly to change_task_status when an older capability payload omits approve_task.
 */
export function canApproveTaskDone(
  access: ExecutionAccess,
  changeStatusCapability: ExecutionActionCapability,
  approveCapability?: ExecutionActionCapability,
): boolean {
  if (!isTaskApprovalManager(access)) return false
  if (approveCapability && !approveCapability.reasons.includes('ACTION_NOT_PUBLISHED')) {
    return approveCapability.allowed
  }
  return changeStatusCapability.allowed
}
