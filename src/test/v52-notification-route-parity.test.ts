import { isValidElement } from 'react'
import { matchRoutes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const flags = vi.hoisted(() => ({
  resultCorrectionEnabled: true,
  defenseScheduleEnabled: true,
  workingAgreementEnabled: true,
}))

vi.mock('../app/config/env', async (importOriginal) => {
  const { env } = await importOriginal<typeof import('../app/config/env')>()
  return {
    env: {
      ...env,
      get resultCorrectionEnabled() { return flags.resultCorrectionEnabled },
      get defenseScheduleEnabled() { return flags.defenseScheduleEnabled },
      get workingAgreementEnabled() { return flags.workingAgreementEnabled },
    },
  }
})

import { appRouter } from '../app/router'
import { RedirectParamPreserveQuery, RedirectPreserveQuery } from '../app/router/RedirectPreserveQuery'
import { utilityRouteRegistry, workspaceRouteRegistry } from '../app/router/workspace-route-registry'
import { RoleRoute } from '../features/auth/components/RoleRoute'
import { getWorkspaceRole } from '../features/auth/utils/role-access'
import { notificationCopy } from '../features/notifications/notification-copy'
import {
  REGISTERED_NOTIFICATION_LINK_TYPES,
  resolveNotificationLink,
} from '../features/notifications/notification-link-resolver'

const ALL_ROLES = ['STUDENT', 'LECTURER', 'DEPARTMENT_STAFF', 'ADMIN'] as const
const BANNED_ROUTE_PATTERNS = [/\/evaluator\//i, /\/cold\//i, /\/mentor-notes\b/i, /\/evaluation-schemes\b/i]

/** Exhaustive entity mapping covering every registered NotificationType in notification-link-resolver.ts */
const PARITY_MATRIX: ReadonlyArray<{ type: string; entities: readonly string[] }> = [
  { type: 'TEAM_INVITATION_SENT', entities: ['TEAM_INVITATION', 'TEAM'] },
  { type: 'TEAM_INVITATION_ACCEPTED', entities: ['TEAM_INVITATION', 'TEAM'] },
  { type: 'TEAM_INVITATION_REJECTED', entities: ['TEAM_INVITATION', 'TEAM'] },
  { type: 'TEAM_INVITATION_CANCELLED', entities: ['TEAM_INVITATION', 'TEAM'] },
  { type: 'TEAM_LEADER_CHANGE_REQUESTED', entities: ['TEAM_LEADER_CHANGE_REQUEST', 'TEAM'] },
  { type: 'TEAM_LEADER_CHANGE_APPROVED', entities: ['TEAM_LEADER_CHANGE_REQUEST', 'TEAM'] },
  { type: 'TEAM_LEADER_CHANGE_REJECTED', entities: ['TEAM_LEADER_CHANGE_REQUEST', 'TEAM'] },
  { type: 'SUPERVISOR_REQUEST_SENT', entities: ['SUPERVISOR_REQUEST', 'SUPERVISOR_ASSIGNMENT', 'PROJECT'] },
  { type: 'SUPERVISOR_REQUEST_ACCEPTED', entities: ['SUPERVISOR_REQUEST', 'SUPERVISOR_ASSIGNMENT', 'PROJECT'] },
  { type: 'SUPERVISOR_REQUEST_REJECTED', entities: ['SUPERVISOR_REQUEST', 'SUPERVISOR_ASSIGNMENT', 'PROJECT'] },
  { type: 'SUPERVISOR_REQUEST_CANCELLED', entities: ['SUPERVISOR_REQUEST', 'SUPERVISOR_ASSIGNMENT', 'PROJECT'] },
  { type: 'SUPERVISOR_REPLACED', entities: ['SUPERVISOR_REQUEST', 'SUPERVISOR_ASSIGNMENT', 'PROJECT'] },
  { type: 'SUPERVISOR_DIRECTLY_ASSIGNED', entities: ['SUPERVISOR_REQUEST', 'SUPERVISOR_ASSIGNMENT', 'PROJECT'] },
  { type: 'SUPERVISOR_SLOT_RELEASED', entities: ['PROJECT', 'PROJECT_STATUS_HISTORY'] },
  { type: 'PROJECT_APPROVED', entities: ['PROJECT'] },
  { type: 'PROJECT_REJECTED', entities: ['PROJECT'] },
  { type: 'PROJECT_REVISION_REQUESTED', entities: ['PROJECT'] },
  { type: 'PROJECT_UPDATED', entities: ['PROJECT'] },
  { type: 'PROJECT_SUBMITTED_FOR_REVIEW', entities: ['PROJECT'] },
  { type: 'PROJECT_ACTIVATED', entities: ['PROJECT'] },
  { type: 'PROJECT_FORCE_ACTIVATED', entities: ['PROJECT'] },
  { type: 'PROGRESS_REPORT_SUBMITTED', entities: ['PROGRESS_REPORT'] },
  { type: 'SUPERVISOR_FEEDBACK_ADDED', entities: ['PROGRESS_REPORT', 'DELIVERABLE_VERSION', 'DELIVERABLE', 'MEETING', 'TASK', 'PROJECT'] },
  { type: 'TASK_DEADLINE_REMINDER', entities: ['TASK'] },
  { type: 'TASK_OVERDUE', entities: ['TASK'] },
  { type: 'TASK_DEPENDENCY_IMPACT', entities: ['TASK'] },
  { type: 'TASK_COMMENT_CREATED', entities: ['TASK'] },
  { type: 'DELIVERABLE_DEADLINE_REMINDER', entities: ['DELIVERABLE', 'DELIVERABLE_VERSION'] },
  { type: 'DELIVERABLE_OVERDUE', entities: ['DELIVERABLE', 'DELIVERABLE_VERSION'] },
  { type: 'DELIVERABLE_SUBMITTED', entities: ['DELIVERABLE', 'DELIVERABLE_VERSION'] },
  { type: 'DELIVERABLE_FEEDBACK_ADDED', entities: ['DELIVERABLE', 'DELIVERABLE_VERSION'] },
  { type: 'MEETING_SCHEDULED', entities: ['MEETING'] },
  { type: 'MEETING_START_REMINDER', entities: ['MEETING'] },
  { type: 'MEETING_ACTION_ASSIGNED', entities: ['MEETING_ACTION_ITEM', 'PROJECT_ACTION_ITEM'] },
  { type: 'FINAL_SUBMISSION_LOCKED', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'FINAL_SUBMISSION_DEADLINE_REMINDER', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'FINAL_SUBMISSION_OVERDUE', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'FINAL_LOCK_REQUESTED', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'FINAL_LOCK_RETURNED', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'PROJECT_RESULT_PUBLISHED', entities: ['PROJECT', 'STUDENT_RESULT'] },
  { type: 'STUDENT_RESULT_PUBLISHED', entities: ['PROJECT', 'STUDENT_RESULT'] },
  { type: 'PROJECT_RISK_MEDIUM', entities: ['PROJECT'] },
  { type: 'PROJECT_RISK_HIGH', entities: ['PROJECT'] },
  { type: 'PROJECT_RISK_CRITICAL', entities: ['PROJECT'] },
  { type: 'PROJECT_RISK_ALERT', entities: ['PROJECT'] },
  { type: 'DEFENSE_SCHEDULED', entities: ['DEFENSE_SESSION'] },
  { type: 'DEFENSE_CANCELLED', entities: ['DEFENSE_SESSION'] },
  { type: 'DEFENSE_SCHEDULE_CHANGED', entities: ['DEFENSE_SESSION'] },
  { type: 'DEFENSE_STANDBY_SWAPPED', entities: ['DEFENSE_SESSION'] },
  { type: 'REVIEW_GATE_3_SCHEDULED', entities: ['GATE_SESSION_SCRIPT'] },
  { type: 'REVIEW_GATE_3_SCHEDULE_CHANGED', entities: ['GATE_SESSION_SCRIPT'] },
  { type: 'REVIEW_GATE_3_CHANGED', entities: ['GATE_SESSION_SCRIPT'] },
  { type: 'REVIEW_GATE_ONLINE_SCHEDULED', entities: ['GATE_SESSION_SCRIPT', 'PROJECT_GATE'] },
  { type: 'REVIEW_GATE_ONLINE_SCHEDULE_CHANGED', entities: ['GATE_SESSION_SCRIPT', 'PROJECT_GATE'] },
  { type: 'REVIEW_GATE_ONLINE_CANCELLED', entities: ['GATE_SESSION_SCRIPT', 'PROJECT_GATE'] },
  { type: 'EVALUATOR_ASSIGNED', entities: ['EVALUATION_ASSIGNMENT'] },
  { type: 'COLD_EVALUATOR_ASSIGNED', entities: ['EVALUATION_ASSIGNMENT'] },
  { type: 'EVALUATOR_REVOKED', entities: ['EVALUATION_ASSIGNMENT', 'PROJECT'] },
  { type: 'EVALUATION_FINALIZED', entities: ['EVALUATION'] },
  { type: 'APPEAL_WINDOW_OPENED', entities: ['PROJECT'] },
  { type: 'APPEAL_REQUESTED', entities: ['PROJECT'] },
  { type: 'APPEAL_REVIEWER_ASSIGNED', entities: ['PROJECT'] },
  { type: 'APPEAL_REVIEWED', entities: ['PROJECT'] },
  { type: 'APPEAL_SUPERVISOR_ERRATA', entities: ['PROJECT'] },
  { type: 'APPEAL_DECIDED', entities: ['PROJECT'] },
  { type: 'REVIEW_GATE_UPDATED', entities: ['PROJECT_GATE', 'PROJECT', 'REVIEW_GATE', 'GATE_REVIEW', 'EVIDENCE'] },
  { type: 'REVIEW_POLICY_PUBLISHED', entities: ['PROJECT_PERIOD', 'REVIEW_POLICY', 'PROJECT', 'PROJECT_GATE'] },
  { type: 'REVIEW_DEADLINE_APPROACHING', entities: ['PROJECT_GATE'] },
  { type: 'REVIEW_GATE_ASSIGNED', entities: ['PROJECT_GATE', 'REVIEW_GATE_ASSIGNMENT'] },
  { type: 'REVIEW_GATE_REVOKED', entities: ['PROJECT_GATE', 'REVIEW_GATE_ASSIGNMENT'] },
  { type: 'GATE_REVIEW_ASSIGNED', entities: ['PROJECT_GATE', 'REVIEW_GATE_ASSIGNMENT'] },
  { type: 'GATE_REVIEW_SUBMITTED', entities: ['PROJECT_GATE'] },
  { type: 'GATE_REVISION_SUBMITTED', entities: ['PROJECT_GATE'] },
  { type: 'DEPARTMENT_DAILY_DIGEST', entities: ['DEPARTMENT'] },
  { type: 'GATE_REVISION_REQUIRED', entities: ['PROJECT_GATE'] },
  { type: 'EVIDENCE_VERIFIED', entities: ['PROJECT_GATE', 'EVIDENCE'] },
  { type: 'GATE_DECISION_RECORDED', entities: ['PROJECT_GATE'] },
  { type: 'DISCIPLINE_REVIEW_PENDING', entities: ['PROJECT_GATE'] },
  { type: 'DISCIPLINE_DECISION_RECORDED', entities: ['PROJECT_GATE'] },
  { type: 'DEFENSE_READINESS_CHANGED', entities: ['PROJECT_GATE'] },
  { type: 'SLA_REMINDER_48H', entities: ['PROJECT_GATE', 'REVIEW_GATE', 'PROJECT', 'PROJECT_REVIEW'] },
  { type: 'SLA_ESCALATION_72H', entities: ['PROJECT_GATE', 'REVIEW_GATE', 'PROJECT', 'PROJECT_REVIEW'] },
  { type: 'CHECKLIST_PUBLISHED', entities: ['PROJECT_GATE'] },
  { type: 'GATE_DEADLINE_CHANGE_REQUESTED', entities: ['PROJECT_GATE'] },
  { type: 'GATE_DEADLINE_CHANGE_DECIDED', entities: ['PROJECT_GATE'] },
  { type: 'GATE_PASSED_PROCESS_SCORING_READY', entities: ['PROJECT'] },
  { type: 'GATE_PASSED_MENTOR_NOTICE', entities: ['PROJECT'] },
  { type: 'CRITICAL_ANCHORED_COMMENT_ADDED', entities: ['PROJECT_GATE'] },
  { type: 'MENTOR_REFERENCE_NOTE_SAVED', entities: ['PROJECT'] },
  { type: 'ACADEMIC_BLUEPRINT_SUBMITTED', entities: ['ACADEMIC_BLUEPRINT'] },
  { type: 'ACADEMIC_BLUEPRINT_APPROVAL_RECORDED', entities: ['ACADEMIC_BLUEPRINT'] },
  { type: 'ACADEMIC_BLUEPRINT_PUBLISHED', entities: ['ACADEMIC_BLUEPRINT'] },
  { type: 'ACADEMIC_BLUEPRINT_APPLIED', entities: ['PROJECT'] },
  { type: 'ACCOUNT_LOCKED_WITH_OBLIGATIONS', entities: ['USER', 'ACCOUNT'] },
  { type: 'WORKING_AGREEMENT_PUBLISHED', entities: ['PROJECT', 'WORKING_AGREEMENT'] },
  { type: 'FINAL_SUBMISSION_REOPENED', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'REVIEW_GATE_REOPENED', entities: ['PROJECT_GATE'] },
  { type: 'PROJECT_DEPARTMENT_DECISION_RECORDED', entities: ['PROJECT'] },
  { type: 'PROJECT_PROPOSAL_LEAD_OVERRIDE', entities: ['PROJECT'] },
  { type: 'TEAM_LEADER_FORCED', entities: ['TEAM_LEADER_CHANGE_REQUEST', 'TEAM'] },
  { type: 'TEAM_UNLOCKED_BY_DEPARTMENT', entities: ['TEAM'] },
  { type: 'RUBRIC_APPROVAL_REQUESTED', entities: ['RUBRIC', 'RUBRIC_VERSION'] },
  { type: 'ACADEMIC_PROFILE_VERIFIED', entities: ['USER', 'ACADEMIC_PROFILE', 'DEPARTMENT'] },
  { type: 'STUDENT_QUALIFICATION_VERIFIED', entities: ['USER', 'STUDENT_QUALIFICATION', 'ACADEMIC_PROFILE', 'DEPARTMENT'] },
  { type: 'STUDENT_ACCOUNTS_IMPORTED_PENDING_VERIFICATION', entities: ['USER', 'ACADEMIC_PROFILE', 'DEPARTMENT'] },
  { type: 'ACTION_ITEM_ASSIGNED', entities: ['MEETING_ACTION_ITEM', 'PROJECT_ACTION_ITEM'] },
  { type: 'PROJECT_ACTION_ITEM_CREATED', entities: ['PROJECT_ACTION_ITEM', 'MEETING_ACTION_ITEM'] },
  { type: 'PROJECT_ACTION_ITEM_UPDATED', entities: ['PROJECT_ACTION_ITEM', 'MEETING_ACTION_ITEM'] },
  { type: 'PROJECT_ACTION_ITEM_STATUS_CHANGED', entities: ['PROJECT_ACTION_ITEM', 'MEETING_ACTION_ITEM'] },
  // 9 V5.2 missing rules + BE aliases
  { type: 'EDUNEXT_SUBMISSION_REMINDER', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'STAGE_REVIEW_SESSION_PUBLISHED', entities: ['PROJECT', 'PROJECT_GATE', 'STAGE_REVIEW_SESSION', 'PROJECT_GATE_REVIEW_SESSION'] },
  { type: 'FINAL_MENTOR_RETURNED', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'FINAL_MENTOR_APPROVED', entities: ['PROJECT', 'FINAL_SUBMISSION'] },
  { type: 'TASK_READY_FOR_REVIEW', entities: ['TASK'] },
  { type: 'TASK_APPROVED', entities: ['TASK'] },
  { type: 'TASK_APPROVED_DONE', entities: ['TASK'] },
  { type: 'TASK_RETURNED', entities: ['TASK'] },
  { type: 'TASK_RETURNED_FOR_REVISION', entities: ['TASK'] },
  { type: 'TASK_HANDOFF_NUDGE', entities: ['TASK'] },
  { type: 'TEAM_LEADER_TRANSFERRED_ON_WITHDRAWAL', entities: ['PROJECT', 'TEAM', 'TEAM_LEADER_CHANGE_REQUEST'] },
  // 3 Box Voting rules
  { type: 'PEER_VOTING_OPENED', entities: ['PROJECT', 'PEER_EVALUATION_ROUND', 'PEER_VOTING_ROUND'] },
  { type: 'PEER_VOTING_COMPLETED', entities: ['PROJECT', 'PEER_EVALUATION_ROUND', 'PEER_VOTING_ROUND'] },
  { type: 'PEER_VOTING_OVERRIDE_CLOSED', entities: ['PROJECT', 'PEER_EVALUATION_ROUND', 'PEER_VOTING_ROUND'] },
  // 8 V5.3 rules (including DOCUMENT_ANNOTATION_VERIFIED & DOCUMENT_ANNOTATION_REOPENED)
  { type: 'DOCUMENT_ANNOTATIONS_PUBLISHED', entities: ['DOCUMENT_ANNOTATION'] },
  { type: 'DOCUMENT_ANNOTATION_VERIFIED', entities: ['DOCUMENT_ANNOTATION'] },
  { type: 'DOCUMENT_ANNOTATION_REOPENED', entities: ['DOCUMENT_ANNOTATION'] },
  { type: 'DOCUMENT_ANNOTATIONS_RESOLVED', entities: ['DOCUMENT_ANNOTATION'] },
  { type: 'SUPERVISOR_BROADCAST_SENT', entities: ['SUPERVISOR_BROADCAST', 'SUPERVISOR_BROADCAST_TARGET'] },
  { type: 'SUPERVISOR_BROADCAST_RESPONDED', entities: ['SUPERVISOR_BROADCAST', 'SUPERVISOR_BROADCAST_TARGET'] },
  { type: 'SUPERVISOR_BROADCAST_VERIFIED', entities: ['SUPERVISOR_BROADCAST', 'SUPERVISOR_BROADCAST_TARGET'] },
  { type: 'WEEKLY_FOCUS_PINNED_BY_SUPERVISOR', entities: ['PROJECT', 'TASK'] },
]

beforeEach(() => {
  flags.resultCorrectionEnabled = true
  flags.defenseScheduleEnabled = true
  flags.workingAgreementEnabled = true
})

describe('T30 CI Gate: V5.2/V5.3 NotificationType × Actor Role Route Parity', () => {
  it('covers 100% of registered notification link types in the parity matrix', () => {
    const tested = new Set(PARITY_MATRIX.map(entry => entry.type))
    const uncovered = REGISTERED_NOTIFICATION_LINK_TYPES.filter(type => !tested.has(type))
    expect(uncovered).toEqual([])
  })

  it('resolves every NotificationType × Entity × Role to a valid, non-404, role-authorized route and dedicated Vietnamese copy', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      for (const { type, entities } of PARITY_MATRIX) {
        const copy = notificationCopy({
          id: 1,
          notificationType: type,
          title: 'UNTRANSLATED_PLACEHOLDER',
          content: 'UNTRANSLATED_PLACEHOLDER',
          relatedEntityType: entities[0],
          relatedEntityId: 42,
          createdAt: '2026-12-16T00:00:00Z',
          isRead: false,
          readAt: null,
        })
        expect(copy.title, `${type} must have dedicated Vietnamese copy`).not.toBe('Có cập nhật mới trên hệ thống')

        let resolvedAtLeastOnce = false
        for (const entity of entities) {
          for (const role of ALL_ROLES) {
            const link = resolveNotificationLink(
              { notificationType: type, relatedEntityType: entity, relatedEntityId: 42 },
              [role],
            )
            if (!link) continue
            resolvedAtLeastOnce = true

            expect(link.url.startsWith('/'), `${type}/${entity}/${role} must be internal`).toBe(true)
            for (const banned of BANNED_ROUTE_PATTERNS) {
              expect(link.url, `${type}/${entity}/${role} must not link to removed V4 route`).not.toMatch(banned)
            }

            const matches = matchRoutes(appRouter.routes, link.url)
            expect(matches, `${type}/${entity}/${role} -> ${link.url} must match a router route`).not.toBeNull()
            expect(matches?.at(-1)?.route.path, `${type}/${entity}/${role} -> ${link.url} must not hit * 404`).not.toBe('*')

            const workspaceRole = getWorkspaceRole({ roles: [role] })
            for (const match of matches ?? []) {
              const element = match.route.element
              if (isValidElement<{ allowed: readonly string[] }>(element) && element.type === RoleRoute) {
                expect(
                  element.props.allowed,
                  `${type}/${entity}/${role} -> ${link.url} must pass RoleRoute guard`,
                ).toContain(workspaceRole)
              }
            }
          }
        }
        expect(resolvedAtLeastOnce, `${type} must resolve for at least one actor role`).toBe(true)
      }
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('prefers validated BE target.route & target.externalUrl and rejects unsafe target URLs', () => {
    const withServerTarget = resolveNotificationLink(
      {
        notificationType: 'EDUNEXT_SUBMISSION_REMINDER',
        relatedEntityType: 'PROJECT',
        relatedEntityId: 12,
        target: {
          route: '/mentor/projects/12/majors/3/final-submission?tab=receipt',
          label: 'Mở hồ sơ bàn giao',
          externalUrl: 'https://edunext.fpt.edu.vn/course/12',
          externalLabel: 'Mở cổng EduNext',
        },
      },
      ['LECTURER'],
    )
    expect(withServerTarget).toEqual({
      url: '/mentor/projects/12/majors/3/final-submission?tab=receipt',
      label: 'Mở hồ sơ bàn giao',
      externalUrl: 'https://edunext.fpt.edu.vn/course/12',
      externalLabel: 'Mở cổng EduNext',
    })
    const matches = matchRoutes(appRouter.routes, withServerTarget!.url)
    expect(matches?.at(-1)?.route.path).not.toBe('*')

    const withUnsafeTarget = resolveNotificationLink(
      {
        notificationType: 'EDUNEXT_SUBMISSION_REMINDER',
        relatedEntityType: 'PROJECT',
        relatedEntityId: 12,
        target: {
          route: '//evil.example/phish',
          externalUrl: 'javascript:alert(1)',
        },
      },
      ['STUDENT'],
    )
    expect(withUnsafeTarget).toEqual({
      url: '/project/final-handover',
      label: 'Mở Bàn giao cuối — EduNext',
    })

    // Rejects server target when feature flag is off or role prefix is unauthorized
    flags.workingAgreementEnabled = false
    expect(
      resolveNotificationLink(
        {
          notificationType: 'WORKING_AGREEMENT_PUBLISHED',
          relatedEntityType: 'PROJECT',
          relatedEntityId: 12,
          target: { route: '/project/agreement', label: 'Mở cam kết' },
        },
        ['STUDENT'],
      ),
    ).toBeNull()
    expect(
      resolveNotificationLink(
        {
          notificationType: 'PROJECT_APPROVED',
          relatedEntityType: 'PROJECT',
          relatedEntityId: 12,
          target: { route: '/admin/users', label: 'Admin only' },
        },
        ['STUDENT'],
      ),
    ).toEqual({
      url: '/projects/lifecycle',
      label: 'Xem hồ sơ đồ án hiện tại',
    })
    // Rejects obsolete/non-existent full paths so fallback wins
    expect(
      resolveNotificationLink(
        {
          notificationType: 'PROJECT_APPROVED',
          relatedEntityType: 'PROJECT',
          relatedEntityId: 12,
          target: { route: '/department/obsolete', label: 'Dead' },
        },
        ['DEPARTMENT_STAFF'],
      ),
    ).toEqual({
      url: '/department/projects/review/12',
      label: 'Xem hồ sơ thẩm định',
    })
    expect(
      resolveNotificationLink(
        {
          notificationType: 'TASK_APPROVED',
          relatedEntityType: 'TASK',
          relatedEntityId: 42,
          target: { route: '/project/tasks/42/obsolete', label: 'Dead' },
        },
        ['STUDENT'],
      ),
    ).toEqual({
      url: '/project/tasks/42',
      label: 'Xem công việc',
    })
  })

  it('guards 100% of Option A workspaceRouteRegistry and utilityRouteRegistry paths against 404, role mismatch, and banned V4 paths', () => {
    const allRegistered = [...workspaceRouteRegistry, ...utilityRouteRegistry]
    expect(allRegistered.length).toBeGreaterThanOrEqual(35)

    for (const entry of allRegistered) {
      for (const banned of BANNED_ROUTE_PATTERNS) {
        expect(entry.path, `${entry.id} (${entry.path}) must not use a removed V4 path`).not.toMatch(banned)
      }
      const matches = matchRoutes(appRouter.routes, entry.path)
      expect(matches, `${entry.id} (${entry.path}) must match a route in appRouter`).not.toBeNull()
      expect(matches?.at(-1)?.route.path, `${entry.id} (${entry.path}) must not fall through to * 404`).not.toBe('*')

      for (const rawRole of entry.identityRoles) {
        const workspaceRole = getWorkspaceRole({ roles: [rawRole] })
        for (const match of matches ?? []) {
          const element = match.route.element
          if (isValidElement<{ allowed: readonly string[] }>(element) && element.type === RoleRoute) {
            expect(
              element.props.allowed,
              `${entry.id} (${entry.path}) must allow role ${rawRole}`,
            ).toContain(workspaceRole)
          }
        }
      }
    }
  })

  it('guards ALL Option A soft redirects (RedirectPreserveQuery) and verifies every redirect destination is valid for its role', () => {
    const optionARedirects: ReadonlyArray<{ from: string; to: string; role: (typeof ALL_ROLES)[number] }> = [
      // Student legacy -> Option A canonical
      { from: '/project/workspace', to: '/project/home', role: 'STUDENT' },
      { from: '/project/overview', to: '/project/home', role: 'STUDENT' },
      { from: '/project/timeline', to: '/project/stages', role: 'STUDENT' },
      { from: '/project/review-gates', to: '/project/stages', role: 'STUDENT' },
      { from: '/project/peer-evaluation', to: '/project/peer-contribution', role: 'STUDENT' },
      { from: '/project/final-submission', to: '/project/final-handover', role: 'STUDENT' },
      // Lecturer legacy -> Option A canonical
      { from: '/supervisor/dashboard', to: '/lecturer/inbox', role: 'LECTURER' },
      { from: '/supervisor/workspace', to: '/lecturer/projects', role: 'LECTURER' },
      { from: '/mentor/workspace', to: '/lecturer/projects', role: 'LECTURER' },
      { from: '/supervisor/profile', to: '/profile', role: 'LECTURER' },
      { from: '/supervisor/projects/12/progress', to: '/supervisor/projects/12/reports', role: 'LECTURER' },
      { from: '/review/gate-assignments', to: '/lecturer/stage-reviews', role: 'LECTURER' },
      // Department legacy -> Option A consolidated
      { from: '/department/workspace', to: '/department/control-tower', role: 'DEPARTMENT_STAFF' },
      { from: '/department/portfolio', to: '/department/control-tower', role: 'DEPARTMENT_STAFF' },
      { from: '/department/student-operations', to: '/department/students', role: 'DEPARTMENT_STAFF' },
      { from: '/department/student-qualifications', to: '/department/students', role: 'DEPARTMENT_STAFF' },
      { from: '/academic/profile-verifications', to: '/department/students', role: 'DEPARTMENT_STAFF' },
      { from: '/department/pre-semester-setup', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      { from: '/department/blueprints', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      { from: '/academic/review-gates', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      { from: '/academic/rubrics', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      { from: '/academic', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      { from: '/academic/governance', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      { from: '/academic/knowledge', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      { from: '/department/documents', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      { from: '/department/milestone-templates', to: '/department/academic-setup', role: 'DEPARTMENT_STAFF' },
      // Admin legacy -> Option A canonical
      { from: '/admin/access', to: '/admin/users', role: 'ADMIN' },
      { from: '/admin/access/rbac', to: '/admin/audit-security', role: 'ADMIN' },
      { from: '/admin/portfolio', to: '/admin/users', role: 'ADMIN' },
      { from: '/admin/projects/99', to: '/admin/users', role: 'ADMIN' },
    ]

    for (const { from, to, role } of optionARedirects) {
      const fromMatches = matchRoutes(appRouter.routes, from)
      expect(fromMatches, `Redirect ${from} must match a route`).not.toBeNull()
      const leaf = fromMatches?.at(-1)?.route.element
      expect(
        isValidElement(leaf) && (leaf.type === RedirectPreserveQuery || leaf.type === RedirectParamPreserveQuery),
        `Redirect ${from} must render RedirectPreserveQuery or RedirectParamPreserveQuery`,
      ).toBe(true)

      const toMatches = matchRoutes(appRouter.routes, to)
      expect(toMatches, `Redirect target ${to} must match a route`).not.toBeNull()
      expect(toMatches?.at(-1)?.route.path, `Redirect target ${to} must not hit * 404`).not.toBe('*')

      const workspaceRole = getWorkspaceRole({ roles: [role] })
      for (const match of toMatches ?? []) {
        const element = match.route.element
        if (isValidElement<{ allowed: readonly string[] }>(element) && element.type === RoleRoute) {
          expect(element.props.allowed, `Redirect target ${to} must allow ${role}`).toContain(workspaceRole)
        }
      }
    }
  })

  it('ensures removed V4 410 routes are unmounted and fall through to the wildcard NotFound route', () => {
    const removedV4Routes = [
      '/evaluator/evaluations',
      '/evaluator/projects/12/final-submission',
      '/projects/12/mentor-notes',
      '/department/evaluation-schemes',
      '/projects/12/cold/checklist',
    ]
    for (const deadPath of removedV4Routes) {
      const matches = matchRoutes(appRouter.routes, deadPath)
      expect(matches?.at(-1)?.route.path, `${deadPath} must remain unmounted (*)`).toBe('*')
    }
  })
})
