import { isValidElement } from 'react'
import { matchRoutes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
const flags = vi.hoisted(() => ({ resultCorrectionEnabled: true, defenseScheduleEnabled: true, workingAgreementEnabled: true }))
vi.mock('../../app/config/env', async importOriginal => {
  const { env } = await importOriginal<typeof import('../../app/config/env')>()
  return { env: { ...env, get resultCorrectionEnabled() { return flags.resultCorrectionEnabled }, get defenseScheduleEnabled() { return flags.defenseScheduleEnabled }, get workingAgreementEnabled() { return flags.workingAgreementEnabled } } }
})
import { resolveNotificationLink } from './notification-link-resolver'
import { appRouter } from '../../app/router'
import { RoleRoute } from '../auth/components/RoleRoute'
import { getWorkspaceRole } from '../auth/utils/role-access'

// Independent producer/legacy inventory; IDs below identify the entity in column two.
const cases: Array<[string[], string, Partial<Record<string, string>>]> = [
  [['TEAM_INVITATION_SENT', 'TEAM_INVITATION_ACCEPTED', 'TEAM_INVITATION_REJECTED', 'TEAM_INVITATION_CANCELLED'], 'TEAM_INVITATION', { STUDENT: '/team' }],
  [['TEAM_LEADER_CHANGE_REQUESTED', 'TEAM_LEADER_CHANGE_APPROVED', 'TEAM_LEADER_CHANGE_REJECTED'], 'TEAM_LEADER_CHANGE_REQUEST', { STUDENT: '/team', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/portfolio' }],
  [['SUPERVISOR_REQUEST_SENT', 'SUPERVISOR_REQUEST_ACCEPTED', 'SUPERVISOR_REQUEST_REJECTED', 'SUPERVISOR_REQUEST_CANCELLED', 'SUPERVISOR_REPLACED'], 'SUPERVISOR_REQUEST', { STUDENT: '/project/supervisor', LECTURER: '/supervisor/workspace' }],
  [['PROJECT_APPROVED', 'PROJECT_REJECTED', 'PROJECT_REVISION_REQUESTED', 'PROJECT_UPDATED'], 'PROJECT', { STUDENT: '/projects/lifecycle', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/projects/review/17' }],
  [['SUPERVISOR_FEEDBACK_ADDED', 'PROGRESS_REPORT_SUBMITTED'], 'PROGRESS_REPORT', { STUDENT: '/project/reports/17', LECTURER: '/supervisor/workspace' }],
  [['TASK_DEADLINE_REMINDER', 'TASK_OVERDUE', 'TASK_DEPENDENCY_IMPACT'], 'TASK', { STUDENT: '/project/tasks/17', LECTURER: '/supervisor/workspace' }],
  [['DELIVERABLE_DEADLINE_REMINDER', 'DELIVERABLE_OVERDUE', 'DELIVERABLE_SUBMITTED', 'DELIVERABLE_FEEDBACK_ADDED'], 'DELIVERABLE_VERSION', { STUDENT: '/project/deliverables', LECTURER: '/supervisor/workspace' }],
  [['MEETING_SCHEDULED', 'MEETING_START_REMINDER'], 'MEETING', { STUDENT: '/project/meetings/17', LECTURER: '/calendar' }],
  [['MEETING_ACTION_ASSIGNED'], 'MEETING_ACTION_ITEM', { STUDENT: '/project/meetings', LECTURER: '/calendar' }],
  [['FINAL_SUBMISSION_LOCKED', 'FINAL_SUBMISSION_DEADLINE_REMINDER', 'FINAL_SUBMISSION_OVERDUE', 'FINAL_LOCK_REQUESTED', 'FINAL_LOCK_RETURNED'], 'PROJECT', { STUDENT: '/project/final-handover', LECTURER: '/supervisor/projects/17/final-submission', DEPARTMENT_STAFF: '/department/projects/17/final-submission' }],
  [['PROJECT_RESULT_PUBLISHED', 'STUDENT_RESULT_PUBLISHED'], 'STUDENT_RESULT', { STUDENT: '/project/result' }],
  [['PROJECT_RISK_MEDIUM', 'PROJECT_RISK_HIGH', 'PROJECT_RISK_CRITICAL', 'PROJECT_RISK_ALERT'], 'PROJECT', { STUDENT: '/project/home', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/portfolio' }],
  [['DEFENSE_SCHEDULED', 'DEFENSE_CANCELLED', 'DEFENSE_SCHEDULE_CHANGED'], 'DEFENSE_SESSION', { STUDENT: '/project/result', LECTURER: '/calendar' }],
  [['DEFENSE_STANDBY_SWAPPED'], 'DEFENSE_SESSION', { STUDENT: '/project/result', LECTURER: '/calendar', DEPARTMENT_STAFF: '/department/council-proposals' }],
  [['REVIEW_GATE_3_SCHEDULED', 'REVIEW_GATE_3_SCHEDULE_CHANGED'], 'GATE_SESSION_SCRIPT', { STUDENT: '/project/stages', LECTURER: '/lecturer/stage-reviews', DEPARTMENT_STAFF: '/department/stage-reviews' }],
  [['REVIEW_GATE_ONLINE_SCHEDULED', 'REVIEW_GATE_ONLINE_SCHEDULE_CHANGED', 'REVIEW_GATE_ONLINE_CANCELLED'], 'GATE_SESSION_SCRIPT', { STUDENT: '/project/stages', LECTURER: '/lecturer/stage-reviews', DEPARTMENT_STAFF: '/department/stage-reviews' }],
  [['EVALUATOR_ASSIGNED', 'COLD_EVALUATOR_ASSIGNED'], 'EVALUATION_ASSIGNMENT', { LECTURER: '/lecturer/stage-reviews' }],
  [['EVALUATION_FINALIZED'], 'EVALUATION', { DEPARTMENT_STAFF: '/department/portfolio' }],
  [['APPEAL_REQUESTED', 'APPEAL_REVIEWER_ASSIGNED', 'APPEAL_REVIEWED', 'APPEAL_DECIDED'], 'PROJECT', { STUDENT: '/project/result', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/control-tower' }],
  [['REVIEW_GATE_UPDATED', 'REVIEW_DEADLINE_APPROACHING', 'GATE_REVISION_REQUIRED', 'EVIDENCE_VERIFIED', 'GATE_DECISION_RECORDED', 'DISCIPLINE_REVIEW_PENDING', 'DISCIPLINE_DECISION_RECORDED', 'DEFENSE_READINESS_CHANGED', 'CHECKLIST_PUBLISHED', 'GATE_DEADLINE_CHANGE_DECIDED', 'CRITICAL_ANCHORED_COMMENT_ADDED'], 'PROJECT_GATE', { STUDENT: '/project/stages', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/stage-reviews' }],
  [['GATE_DEADLINE_CHANGE_REQUESTED'], 'PROJECT_GATE', { STUDENT: '/project/stages', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/stage-reviews' }],
  [['SLA_REMINDER_48H', 'SLA_ESCALATION_72H'], 'REVIEW_GATE', { LECTURER: '/lecturer/stage-reviews', DEPARTMENT_STAFF: '/department/stage-reviews' }],
  [['SLA_REMINDER_48H', 'SLA_ESCALATION_72H'], 'PROJECT_REVIEW', { DEPARTMENT_STAFF: '/department/projects/review' }],
  [['SLA_REMINDER_48H', 'SLA_ESCALATION_72H'], 'PROJECT_GATE', { LECTURER: '/lecturer/stage-reviews', DEPARTMENT_STAFF: '/department/stage-reviews' }],
  [['GATE_REVIEW_ASSIGNED', 'GATE_REVIEW_SUBMITTED', 'GATE_REVISION_SUBMITTED'], 'PROJECT_GATE', { STUDENT: '/project/stages', LECTURER: '/lecturer/stage-reviews', DEPARTMENT_STAFF: '/department/stage-reviews' }],
  [['REVIEW_POLICY_PUBLISHED'], 'PROJECT_PERIOD', { STUDENT: '/project/stages', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/stage-reviews' }],
  [['ACADEMIC_BLUEPRINT_SUBMITTED', 'ACADEMIC_BLUEPRINT_APPROVAL_RECORDED'], 'ACADEMIC_BLUEPRINT', { DEPARTMENT_STAFF: '/department/blueprints' }],
  [['ACADEMIC_BLUEPRINT_PUBLISHED'], 'ACADEMIC_BLUEPRINT', { STUDENT: '/team', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/blueprints' }],
  [['ACADEMIC_BLUEPRINT_APPLIED'], 'PROJECT', { STUDENT: '/project/stages', LECTURER: '/supervisor/workspace', DEPARTMENT_STAFF: '/department/projects/17/governance' }],
  [['DOCUMENT_ANNOTATIONS_PUBLISHED', 'DOCUMENT_ANNOTATION_VERIFIED', 'DOCUMENT_ANNOTATION_REOPENED'], 'DOCUMENT_ANNOTATION', { STUDENT: '/project/files?annotationId=17', LECTURER: '/lecturer/inbox' }],
  [['DOCUMENT_ANNOTATIONS_RESOLVED'], 'DOCUMENT_ANNOTATION', { STUDENT: '/project/files?annotationId=17', LECTURER: '/lecturer/inbox' }],
  [['SUPERVISOR_BROADCAST_SENT', 'SUPERVISOR_BROADCAST_VERIFIED'], 'SUPERVISOR_BROADCAST_TARGET', { STUDENT: '/project/home', LECTURER: '/lecturer/inbox' }],
  [['SUPERVISOR_BROADCAST_RESPONDED'], 'SUPERVISOR_BROADCAST_TARGET', { LECTURER: '/lecturer/inbox' }],
  [['WEEKLY_FOCUS_PINNED_BY_SUPERVISOR'], 'PROJECT', { STUDENT: '/project/tasks?focus=true', LECTURER: '/supervisor/workspace' }],
]
const rows = cases.flatMap(([types, entity, destinations]) => types.map(type => ({ type, entity, destinations })))
const roles = ['STUDENT', 'LECTURER', 'DEPARTMENT_STAFF', 'ADMIN']
const item = (type: string, entity: string, id: number | null = 17) => ({ notificationType: type, relatedEntityType: entity, relatedEntityId: id })
beforeEach(() => { flags.resultCorrectionEnabled = true; flags.defenseScheduleEnabled = true; flags.workingAgreementEnabled = true })

describe('recipient notification destinations', () => {
  it.each(rows)('maps $type for every identity to the intended screen or null', ({ type, entity, destinations }) => {
    for (const role of roles) {
      const link = resolveNotificationLink(item(type, entity), [role])
      expect(link?.url ?? null).toBe(destinations[role] ?? null)
      if (link) {
        const matches = matchRoutes(appRouter.routes, link.url)
        expect(matches, `${type}/${role} has a real route`).not.toBeNull()
        expect(matches?.at(-1)?.route.path).not.toBe('*')
        for (const match of matches ?? []) {
          const element = match.route.element
          if (isValidElement<{ allowed: readonly string[] }>(element) && element.type === RoleRoute) {
            expect(element.props.allowed, `${type}/${role} must pass the destination identity guard`).toContain(getWorkspaceRole({ roles: [role] }))
          }
        }
      }
    }
  })

  it.each([null, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects an unsafe external entity ID %s', id => {
    expect(resolveNotificationLink(item('TEAM_INVITATION_SENT', 'TEAM_INVITATION', id), ['STUDENT'])).toBeNull()
  })
  it('rejects absent/wrong entity types and unknown or inherited event names', () => {
    for (const type of ['FUTURE_EVENT', '__proto__', 'constructor', 'GATE_FUTURE']) expect(resolveNotificationLink(item(type, 'PROJECT'), ['STUDENT'])).toBeNull()
    expect(resolveNotificationLink(item('MEETING_SCHEDULED', 'PROJECT'), ['STUDENT'])).toBeNull()
    expect(resolveNotificationLink(item('TASK_DEPENDENCY_IMPACT', 'PROJECT'), ['STUDENT'])).toBeNull()
    expect(resolveNotificationLink({ ...item('TEAM_INVITATION_SENT', 'TEAM_INVITATION'), relatedEntityType: null }, ['STUDENT'])).toBeNull()
  })
  it('uses parent IDs for report/meeting feedback without treating request IDs as project IDs', () => {
    expect(resolveNotificationLink(item('SUPERVISOR_FEEDBACK_ADDED', 'MEETING'), ['STUDENT'])?.url).toBe('/project/meetings/17')
    expect(resolveNotificationLink(item('SUPERVISOR_FEEDBACK_ADDED', 'DELIVERABLE_VERSION'), ['STUDENT'])?.url).toBe('/project/deliverables')
    expect(resolveNotificationLink(item('SUPERVISOR_REQUEST_SENT', 'SUPERVISOR_REQUEST'), ['LECTURER'])?.url).toBe('/supervisor/workspace')
    expect(resolveNotificationLink(item('STUDENT_RESULT_PUBLISHED', 'STUDENT_RESULT'), ['STUDENT'])?.url).toBe('/project/result')
  })
  it('closes gated destinations when rollout flags are off but keeps core Review Gates independent', () => {
    flags.resultCorrectionEnabled = false; flags.defenseScheduleEnabled = false
    expect(resolveNotificationLink(item('APPEAL_DECIDED', 'PROJECT'), ['STUDENT'])).toBeNull()
    expect(resolveNotificationLink(item('DEFENSE_SCHEDULED', 'DEFENSE_SESSION'), ['LECTURER'])).toBeNull()
    expect(resolveNotificationLink(item('REVIEW_GATE_UPDATED', 'PROJECT_GATE'), ['STUDENT'])?.url).toBe('/project/stages')
  })
  it.each([
    ['GATE_REVIEW_ASSIGNED', 'PROJECT_GATE', ['ADMIN', 'LECTURER'], '/lecturer/stage-reviews'],
    ['GATE_REVIEW_ASSIGNED', 'PROJECT_GATE', ['DEPARTMENT_STAFF', 'LECTURER'], '/lecturer/stage-reviews'],
    ['GATE_REVIEW_ASSIGNED', 'PROJECT_GATE', ['LECTURER', 'DEPARTMENT_STAFF'], '/lecturer/stage-reviews'],
    ['REVIEW_POLICY_PUBLISHED', 'PROJECT_PERIOD', ['DEPARTMENT_STAFF', 'LECTURER'], '/department/stage-reviews'],
    ['REVIEW_POLICY_PUBLISHED', 'PROJECT_PERIOD', ['LECTURER', 'ADMIN'], '/supervisor/workspace'],
    ['REVIEW_POLICY_PUBLISHED', 'PROJECT_PERIOD', ['ADMIN'], null],
    ['TEAM_INVITATION_SENT', 'TEAM_INVITATION', ['ADMIN', 'STUDENT'], '/team'],
    ['PROJECT_APPROVED', 'PROJECT', ['ADMIN'], null],
    ['GATE_REVIEW_ASSIGNED', 'PROJECT_GATE', ['admin', 'lecturer'], '/lecturer/stage-reviews'],
  ])('resolves %s by the recipient roles and event priority', (type, entity, identities, url) => {
    const link = resolveNotificationLink(item(type, entity), identities as string[])
    expect(link?.url ?? null).toBe(url)
    if (link) {
      const matches = matchRoutes(appRouter.routes, link.url)
      expect(matches?.at(-1)?.route.path).not.toBe('*')
      expect(matches).not.toBeNull()
      for (const match of matches ?? []) {
        const element = match.route.element
        if (isValidElement<{ allowed: readonly string[] }>(element) && element.type === RoleRoute) {
          expect(element.props.allowed.some(role => (identities as string[]).some(identity => getWorkspaceRole({ roles: [identity] }) === role))).toBe(true)
        }
      }
    }
  })
  it('fails closed when none of the recipient identities has an event destination', () => {
    expect(resolveNotificationLink(item('PROJECT_APPROVED', 'PROJECT'), [] )).toBeNull()
    expect(resolveNotificationLink(item('PROJECT_APPROVED', 'PROJECT'), ['UNKNOWN'])).toBeNull()
  })

  it.each([
    ['PROJECT_ACTIVATED', 'PROJECT', ['STUDENT'], '/project/home'],
    ['PROJECT_ACTIVATED', 'PROJECT', ['LECTURER'], '/supervisor/workspace'],
    ['PROJECT_FORCE_ACTIVATED', 'PROJECT', ['DEPARTMENT_STAFF'], '/department/projects/review/17'],
    ['SUPERVISOR_SLOT_RELEASED', 'PROJECT_STATUS_HISTORY', ['LECTURER'], '/supervisor/workspace'],
    ['PROJECT_RESULT_PUBLISHED', 'PROJECT', ['LECTURER'], '/supervisor/projects/17/result'],
    ['MENTOR_REFERENCE_NOTE_SAVED', 'PROJECT', ['LECTURER'], '/supervisor/projects/17/workspace'],
    ['GATE_PASSED_PROCESS_SCORING_READY', 'PROJECT', ['LECTURER'], '/supervisor/projects/17/workspace'],
    ['EVALUATOR_REVOKED', 'EVALUATION_ASSIGNMENT', ['LECTURER'], '/lecturer/stage-reviews'],
    ['APPEAL_WINDOW_OPENED', 'PROJECT', ['STUDENT'], '/project/result'],
    ['APPEAL_SUPERVISOR_ERRATA', 'PROJECT', ['DEPARTMENT_STAFF'], '/department/control-tower'],
    ['DEPARTMENT_DAILY_DIGEST', 'DEPARTMENT', ['DEPARTMENT_STAFF'], '/department/control-tower'],
  ])('maps Wave 4 notification %s for %s to %s', (type, entity, identities, expectedUrl) => {
    const link = resolveNotificationLink(item(type, entity), identities)
    expect(link?.url).toBe(expectedUrl)
  })

  it('hides APPEAL_WINDOW_OPENED and APPEAL_SUPERVISOR_ERRATA when resultCorrectionEnabled is false', () => {
    flags.resultCorrectionEnabled = false
    expect(resolveNotificationLink(item('APPEAL_WINDOW_OPENED', 'PROJECT'), ['STUDENT'])).toBeNull()
    expect(resolveNotificationLink(item('APPEAL_SUPERVISOR_ERRATA', 'PROJECT'), ['DEPARTMENT_STAFF'])).toBeNull()
  })

  it('gates WORKING_AGREEMENT_PUBLISHED behind workingAgreementEnabled', () => {
    flags.workingAgreementEnabled = true
    expect(resolveNotificationLink(item('WORKING_AGREEMENT_PUBLISHED', 'PROJECT'), ['STUDENT'])?.url).toBe('/project/agreement')
    flags.workingAgreementEnabled = false
    expect(resolveNotificationLink(item('WORKING_AGREEMENT_PUBLISHED', 'PROJECT'), ['STUDENT'])).toBeNull()
    expect(resolveNotificationLink(item('WORKING_AGREEMENT_PUBLISHED', 'WORKING_AGREEMENT'), ['LECTURER'])).toBeNull()
  })

  it.each([
    ['EDUNEXT_SUBMISSION_REMINDER', 'PROJECT', ['STUDENT'], '/project/final-handover'],
    ['STAGE_REVIEW_SESSION_PUBLISHED', 'PROJECT', ['LECTURER'], '/lecturer/stage-reviews'],
    ['FINAL_MENTOR_RETURNED', 'PROJECT', ['STUDENT'], '/project/final-handover'],
    ['FINAL_MENTOR_APPROVED', 'PROJECT', ['LECTURER'], '/supervisor/projects/17/final-submission'],
    ['TASK_READY_FOR_REVIEW', 'TASK', ['STUDENT'], '/project/tasks/17'],
    ['TASK_APPROVED', 'TASK', ['STUDENT'], '/project/tasks/17'],
    ['TASK_RETURNED', 'TASK', ['STUDENT'], '/project/tasks/17'],
    ['TASK_HANDOFF_NUDGE', 'TASK', ['STUDENT'], '/project/tasks/17'],
    ['TEAM_LEADER_TRANSFERRED_ON_WITHDRAWAL', 'PROJECT', ['STUDENT'], '/team'],
    ['PEER_VOTING_OPENED', 'PROJECT', ['STUDENT'], '/project/peer-contribution'],
    ['PEER_VOTING_COMPLETED', 'PROJECT', ['LECTURER'], '/supervisor/projects/17/peer-contribution'],
    ['PEER_VOTING_OVERRIDE_CLOSED', 'PROJECT', ['DEPARTMENT_STAFF'], '/department/projects/17/peer-contribution'],
    ['ACTION_ITEM_ASSIGNED', 'PROJECT_ACTION_ITEM', ['STUDENT'], '/project/meetings'],
    ['STUDENT_QUALIFICATION_VERIFIED', 'DEPARTMENT', ['STUDENT'], '/project/home'],
    ['STUDENT_ACCOUNTS_IMPORTED_PENDING_VERIFICATION', 'DEPARTMENT', ['DEPARTMENT_STAFF'], '/academic/profile-verifications'],
  ])('resolves V5.2/Box Voting/entity-fix rule %s (%s) for %s -> %s', (type, entity, identities, expectedUrl) => {
    expect(resolveNotificationLink(item(type, entity), identities)?.url).toBe(expectedUrl)
  })
})
