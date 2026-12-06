import { env } from '../../app/config/env'
import type { NotificationItem } from './notifications-api'

export interface NotificationLink { url: string; label: string }
type Target = NotificationLink | ((id: number) => NotificationLink)
const identities = { student: 'STUDENT', lecturer: 'LECTURER', department: 'DEPARTMENT_STAFF', admin: 'ADMIN' } as const
type RecipientRole = keyof typeof identities
const defaultPriority: readonly RecipientRole[] = ['student', 'lecturer', 'department', 'admin']
interface Rule {
  entities: readonly string[]
  targets: Partial<Record<RecipientRole, Target>>
  rolePriority?: readonly RecipientRole[]
  feature?: 'resultCorrectionEnabled' | 'defenseScheduleEnabled' | 'workingAgreementEnabled'
}

const ownProjects: NotificationLink = { url: '/supervisor/workspace', label: 'Xem đồ án được phân công' }
const studentTeam: NotificationLink = { url: '/team', label: 'Mở nhóm và lời mời' }
const studentDeliverables: NotificationLink = { url: '/project/deliverables', label: 'Xem hạng mục của đồ án hiện tại' }
const team: Rule = { entities: ['TEAM_INVITATION', 'TEAM'], targets: { student: studentTeam } }
const leaderChange: Rule = {
  entities: ['TEAM_LEADER_CHANGE_REQUEST', 'TEAM'],
  targets: {
    student: studentTeam,
    lecturer: ownProjects,
    department: { url: '/department/portfolio', label: 'Xem danh mục đồ án của bộ môn' },
  },
}
const supervision: Rule = {
  entities: ['SUPERVISOR_REQUEST', 'SUPERVISOR_ASSIGNMENT', 'PROJECT'],
  targets: {
    student: { url: '/project/supervisor', label: 'Xem đề nghị hướng dẫn hiện tại' },
    lecturer: ownProjects,
  },
}
const proposal: Rule = {
  entities: ['PROJECT'],
  rolePriority: ['student', 'department', 'lecturer'],
  targets: {
    student: { url: '/projects/lifecycle', label: 'Xem hồ sơ đồ án hiện tại' },
    lecturer: ownProjects,
    department: id => ({ url: `/department/projects/review/${id}`, label: 'Xem hồ sơ thẩm định' }),
  },
}
const task: Rule = { entities: ['TASK'], targets: {
  student: id => ({ url: `/project/tasks/${id}`, label: 'Xem công việc' }), lecturer: ownProjects,
} }
const deliverable: Rule = { entities: ['DELIVERABLE', 'DELIVERABLE_VERSION'], targets: { student: studentDeliverables, lecturer: ownProjects } }
const meeting: Rule = { entities: ['MEETING'], targets: {
  student: id => ({ url: `/project/meetings/${id}`, label: 'Xem cuộc họp' }),
  lecturer: { url: '/calendar', label: 'Xem lịch họp được mời' },
} }
const meetingAction: Rule = { entities: ['MEETING_ACTION_ITEM'], targets: {
  student: { url: '/project/meetings', label: 'Xem cuộc họp của đồ án hiện tại' }, lecturer: meeting.targets.lecturer,
} }
const report: Rule = { entities: ['PROGRESS_REPORT'], targets: {
  student: id => ({ url: `/project/reports/${id}`, label: 'Xem báo cáo' }), lecturer: ownProjects,
} }
const finalSubmission: Rule = { entities: ['PROJECT'], targets: {
  student: { url: '/project/final-submission', label: 'Xem bàn giao đồ án hiện tại' },
  lecturer: id => ({ url: `/supervisor/projects/${id}/final-submission`, label: 'Xem hồ sơ bàn giao cuối' }),
  department: id => ({ url: `/department/projects/${id}/final-submission`, label: 'Xem hồ sơ bàn giao' }),
} }
const result: Rule = { entities: ['PROJECT', 'STUDENT_RESULT'], targets: {
  student: { url: '/project/result', label: 'Xem kết quả đồ án hiện tại' },
} }
const projectResultPublished: Rule = { entities: ['PROJECT'], targets: {
  student: { url: '/project/result', label: 'Xem kết quả đồ án hiện tại' },
  lecturer: id => ({ url: `/supervisor/projects/${id}/result`, label: 'Xem kết quả đồ án hướng dẫn' }),
} }
const mentorReferenceNote: Rule = { entities: ['PROJECT'], targets: {
  lecturer: id => ({ url: `/supervisor/projects/${id}/individual-process`, label: 'Xem nhận xét tham khảo của Mentor (20%)' }),
} }
const processScoringReady: Rule = { entities: ['PROJECT'], targets: {
  lecturer: id => ({ url: `/supervisor/projects/${id}/individual-process`, label: 'Chấm điểm quá trình 20%' }),
} }
const risk: Rule = { entities: ['PROJECT'], targets: {
  student: { url: '/project/overview', label: 'Xem tiến độ đồ án hiện tại' }, lecturer: ownProjects,
  department: { url: '/department/portfolio', label: 'Xem danh mục đồ án của bộ môn' },
} }
const defense: Rule = { entities: ['DEFENSE_SESSION'], feature: 'defenseScheduleEnabled', targets: {
  student: { url: '/project/defense', label: 'Xem lịch bảo vệ đồ án hiện tại' },
  lecturer: id => ({ url: `/lecturer/defense-sessions/${id}`, label: 'Xem phiên bảo vệ được phân công' }),
} }
const defenseStandby: Rule = {
  entities: ['DEFENSE_SESSION'],
  feature: 'defenseScheduleEnabled',
  rolePriority: ['student', 'department', 'lecturer'],
  targets: {
    student: { url: '/project/defense', label: 'Xem lịch bảo vệ đồ án hiện tại' },
    lecturer: id => ({ url: `/lecturer/defense-sessions/${id}`, label: 'Xem phiên bảo vệ được phân công' }),
    department: { url: '/department/portfolio', label: 'Xem danh mục đồ án bảo vệ' },
  },
}
const gate3Schedule: Rule = { entities: ['GATE_SESSION_SCRIPT'], targets: {
  student: { url: '/project/timeline', label: 'Xem lịch cổng kiểm duyệt 3 của đồ án' },
  lecturer: { url: '/review/gate-assignments', label: 'Xem lịch cổng kiểm duyệt 3 được phân công' },
  department: { url: '/department/projects/progress-matrix', label: 'Xem tiến trình cổng kiểm duyệt 3' },
} }
const gateOnlineSchedule: Rule = { entities: ['GATE_SESSION_SCRIPT', 'PROJECT_GATE'], targets: {
  student: { url: '/project/timeline', label: 'Xem lịch họp trực tuyến Review Gate' },
  lecturer: { url: '/review/gate-assignments', label: 'Mở lịch họp thẩm định trực tuyến' },
  department: { url: '/department/projects/progress-matrix?tab=online-schedule', label: 'Quản lý lịch họp trực tuyến G1–G3' },
} }
const appeal: Rule = { entities: ['PROJECT'], feature: 'resultCorrectionEnabled', targets: {
  student: { url: '/project/result', label: 'Xem yêu cầu phúc khảo' },
  lecturer: id => ({ url: `/review/projects/${id}/corrections`, label: 'Xem yêu cầu phúc khảo' }),
  department: id => ({ url: `/review/projects/${id}/corrections`, label: 'Xem yêu cầu phúc khảo' }),
} }
const projectActivated: Rule = { entities: ['PROJECT'], targets: {
  student: { url: '/project/overview', label: 'Mở không gian đồ án' },
  lecturer: ownProjects,
  department: id => ({ url: `/department/projects/review/${id}`, label: 'Xem hồ sơ đồ án' }),
} }
const slotReleased: Rule = { entities: ['PROJECT', 'PROJECT_STATUS_HISTORY'], targets: {
  lecturer: ownProjects,
} }
const evaluatorRevoked: Rule = { entities: ['EVALUATION_ASSIGNMENT', 'PROJECT'], targets: {
  lecturer: { url: '/evaluator/workspace', label: 'Xem không gian chấm điểm' },
} }
const dailyDigest: Rule = { entities: ['DEPARTMENT'], targets: {
  department: { url: '/department/portfolio', label: 'Mở danh mục đồ án Bộ môn' },
} }
// Core Review Gates is always routed; VITE_ENABLE_GATES only controls legacy checkpoints.
const gates: Rule = { entities: ['PROJECT_GATE', 'PROJECT', 'REVIEW_GATE', 'GATE_REVIEW', 'EVIDENCE'], targets: {
  student: { url: '/project/timeline', label: 'Mở tiến trình thẩm định hiện tại' }, lecturer: ownProjects,
  department: { url: '/department/projects/progress-matrix', label: 'Mở ma trận tiến trình' },
} }
const gateQueue: Rule = { ...gates, entities: [...gates.entities, 'REVIEW_GATE_ASSIGNMENT'], targets: { ...gates.targets,
  lecturer: { url: '/review/gate-assignments', label: 'Mở hàng đợi thẩm định' },
} }
const gateDeadlineChangeRequested: Rule = {
  ...gates,
  rolePriority: ['department', 'lecturer', 'student'],
  targets: {
    ...gates.targets,
    department: { url: '/department/projects/progress-matrix?tab=deadlines', label: 'Mở hàng đợi đề nghị dời hạn Gate' },
  },
}
const gateSla: Rule = {
  entities: ['PROJECT_GATE', 'REVIEW_GATE', 'PROJECT'],
  rolePriority: ['department', 'lecturer'],
  targets: {
    lecturer: { url: '/review/gate-assignments', label: 'Mở hàng đợi thẩm định' },
    department: { url: '/department/projects/progress-matrix', label: 'Mở ma trận tiến trình' },
  },
}
const projectReviewSla: Rule = { entities: ['PROJECT_REVIEW'], targets: {
  department: { url: '/department/projects/review', label: 'Mở hàng đợi thẩm định đề cương' },
} }
const gatePolicy: Rule = { ...gates, rolePriority: ['department', 'lecturer', 'student'], entities: ['PROJECT_PERIOD', 'REVIEW_POLICY', 'PROJECT', 'PROJECT_GATE'] }
const blueprintStaff: Rule = {
  entities: ['ACADEMIC_BLUEPRINT'],
  targets: {
    department: { url: '/department/blueprints', label: 'Mở khung kế hoạch học vụ' },
  },
}
const blueprintPublished: Rule = {
  entities: ['ACADEMIC_BLUEPRINT'],
  rolePriority: ['student', 'department', 'lecturer'],
  targets: {
    student: { url: '/team', label: 'Xem nhóm & đăng ký theo khung học kỳ' },
    lecturer: ownProjects,
    department: { url: '/department/blueprints', label: 'Xem khung kế hoạch học vụ' },
  },
}
const blueprintApplied: Rule = {
  entities: ['PROJECT'],
  rolePriority: ['student', 'department', 'lecturer'],
  targets: {
    student: { url: '/project/timeline', label: 'Xem lộ trình cổng kiểm duyệt' },
    lecturer: ownProjects,
    department: id => ({ url: `/department/projects/${id}/governance`, label: 'Xem điều phối đồ án' }),
  },
}
const accountLockedWithObligations: Rule = {
  entities: ['USER', 'ACCOUNT'],
  rolePriority: ['department', 'admin'],
  targets: {
    department: { url: '/department/portfolio', label: 'Kiểm tra đồ án bị ảnh hưởng' },
    admin: id => ({ url: `/admin/access/users/${id}`, label: 'Xem hồ sơ tài khoản' }),
  },
}
const workingAgreementPublished: Rule = {
  entities: ['PROJECT', 'WORKING_AGREEMENT'],
  feature: 'workingAgreementEnabled',
  targets: {
    student: { url: '/project/agreement', label: 'Xem cam kết làm việc nhóm' },
    lecturer: ownProjects,
  },
}
const rubricApprovalRequested: Rule = {
  entities: ['RUBRIC', 'RUBRIC_VERSION'],
  targets: {
    department: { url: '/academic/rubrics', label: 'Mở quản lý bộ tiêu chí Rubric' },
  },
}
const profileVerification: Rule = {
  entities: ['USER', 'ACADEMIC_PROFILE', 'STUDENT_QUALIFICATION'],
  targets: {
    student: { url: '/profile', label: 'Xem hồ sơ học vụ cá nhân' },
    department: { url: '/academic/profile-verifications', label: 'Mở xác minh hồ sơ sinh viên' },
  },
}
const studentQualificationVerified: Rule = {
  entities: ['USER', 'STUDENT_QUALIFICATION', 'ACADEMIC_PROFILE'],
  targets: {
    student: { url: '/project/overview', label: 'Xem lộ trình đăng ký đồ án' },
    department: { url: '/department/student-qualifications', label: 'Xem điều kiện sinh viên' },
  },
}

const rules: Record<string, Rule | null> = {
  TEAM_INVITATION_SENT: team, TEAM_INVITATION_ACCEPTED: team, TEAM_INVITATION_REJECTED: team, TEAM_INVITATION_CANCELLED: team,
  TEAM_LEADER_CHANGE_REQUESTED: leaderChange, TEAM_LEADER_CHANGE_APPROVED: leaderChange, TEAM_LEADER_CHANGE_REJECTED: leaderChange,
  SUPERVISOR_REQUEST_SENT: supervision, SUPERVISOR_REQUEST_ACCEPTED: supervision, SUPERVISOR_REQUEST_REJECTED: supervision,
  SUPERVISOR_REQUEST_CANCELLED: supervision, SUPERVISOR_REPLACED: supervision,
  PROJECT_APPROVED: proposal, PROJECT_REJECTED: proposal, PROJECT_REVISION_REQUESTED: proposal, PROJECT_UPDATED: proposal,
  PROJECT_SUBMITTED_FOR_REVIEW: proposal, PROJECT_ACTIVATED: projectActivated, PROJECT_FORCE_ACTIVATED: projectActivated,
  SUPERVISOR_SLOT_RELEASED: slotReleased, SUPERVISOR_DIRECTLY_ASSIGNED: supervision,
  PROGRESS_REPORT_SUBMITTED: report,
  TASK_DEADLINE_REMINDER: task, TASK_OVERDUE: task, TASK_DEPENDENCY_IMPACT: task, TASK_COMMENT_CREATED: task,
  DELIVERABLE_DEADLINE_REMINDER: deliverable, DELIVERABLE_OVERDUE: deliverable,
  DELIVERABLE_SUBMITTED: deliverable, DELIVERABLE_FEEDBACK_ADDED: deliverable,
  MEETING_SCHEDULED: meeting, MEETING_START_REMINDER: meeting, MEETING_ACTION_ASSIGNED: meetingAction,
  FINAL_SUBMISSION_LOCKED: finalSubmission, FINAL_SUBMISSION_DEADLINE_REMINDER: finalSubmission, FINAL_SUBMISSION_OVERDUE: finalSubmission,
  FINAL_LOCK_REQUESTED: finalSubmission, FINAL_LOCK_RETURNED: finalSubmission,
  PROJECT_RESULT_PUBLISHED: result, STUDENT_RESULT_PUBLISHED: result,
  PROJECT_RISK_MEDIUM: risk, PROJECT_RISK_HIGH: risk, PROJECT_RISK_CRITICAL: risk, PROJECT_RISK_ALERT: risk,
  DEFENSE_SCHEDULED: defense, DEFENSE_CANCELLED: defense, DEFENSE_SCHEDULE_CHANGED: defense,
  DEFENSE_STANDBY_SWAPPED: defenseStandby,
  REVIEW_GATE_3_SCHEDULED: gate3Schedule, REVIEW_GATE_3_SCHEDULE_CHANGED: gate3Schedule, REVIEW_GATE_3_CHANGED: gate3Schedule,
  REVIEW_GATE_ONLINE_SCHEDULED: gateOnlineSchedule, REVIEW_GATE_ONLINE_SCHEDULE_CHANGED: gateOnlineSchedule, REVIEW_GATE_ONLINE_CANCELLED: gateOnlineSchedule,
  EVALUATOR_ASSIGNED: { entities: ['EVALUATION_ASSIGNMENT'], targets: {
    lecturer: id => ({ url: `/evaluator/assignments/${id}`, label: 'Xem phân công đánh giá' }),
  } },
  COLD_EVALUATOR_ASSIGNED: { entities: ['EVALUATION_ASSIGNMENT'], targets: {
    lecturer: id => ({ url: `/evaluator/assignments/${id}`, label: 'Chấm nguội được phân công' }),
  } },
  EVALUATOR_REVOKED: evaluatorRevoked,
  EVALUATION_FINALIZED: { entities: ['EVALUATION'], targets: { department: risk.targets.department } },
  APPEAL_WINDOW_OPENED: appeal, APPEAL_REQUESTED: appeal, APPEAL_REVIEWER_ASSIGNED: appeal, APPEAL_REVIEWED: appeal, APPEAL_SUPERVISOR_ERRATA: appeal, APPEAL_DECIDED: appeal,
  REVIEW_GATE_UPDATED: gates, REVIEW_POLICY_PUBLISHED: gatePolicy, REVIEW_DEADLINE_APPROACHING: gates,
  REVIEW_GATE_ASSIGNED: gateQueue, REVIEW_GATE_REVOKED: gateQueue,
  GATE_REVIEW_ASSIGNED: gateQueue, GATE_REVIEW_SUBMITTED: gateQueue, GATE_REVISION_SUBMITTED: gateQueue,
  DEPARTMENT_DAILY_DIGEST: dailyDigest,
  GATE_REVISION_REQUIRED: gates, EVIDENCE_VERIFIED: gates, GATE_DECISION_RECORDED: gates,
  DISCIPLINE_REVIEW_PENDING: gates, DISCIPLINE_DECISION_RECORDED: gates, DEFENSE_READINESS_CHANGED: gates,
  SLA_REMINDER_48H: gateSla, SLA_ESCALATION_72H: gateSla,
  CHECKLIST_PUBLISHED: gates, GATE_DEADLINE_CHANGE_REQUESTED: gateDeadlineChangeRequested, GATE_DEADLINE_CHANGE_DECIDED: gates,
  GATE_PASSED_PROCESS_SCORING_READY: processScoringReady,
  GATE_PASSED_MENTOR_NOTICE: { entities: ['PROJECT'], targets: { lecturer: { url: '/mentor/workspace', label: 'Mở không gian hướng dẫn chuyên ngành' } } },
  CRITICAL_ANCHORED_COMMENT_ADDED: gates,
  MENTOR_REFERENCE_NOTE_SAVED: mentorReferenceNote,
  ACADEMIC_BLUEPRINT_SUBMITTED: blueprintStaff,
  ACADEMIC_BLUEPRINT_APPROVAL_RECORDED: blueprintStaff,
  ACADEMIC_BLUEPRINT_PUBLISHED: blueprintPublished,
  ACADEMIC_BLUEPRINT_APPLIED: blueprintApplied,
  // E2E-62: 13 previously missing backend notification types
  ACCOUNT_LOCKED_WITH_OBLIGATIONS: accountLockedWithObligations,
  WORKING_AGREEMENT_PUBLISHED: workingAgreementPublished,
  FINAL_SUBMISSION_REOPENED: finalSubmission,
  REVIEW_GATE_REOPENED: gates,
  PROJECT_DEPARTMENT_DECISION_RECORDED: proposal,
  PROJECT_PROPOSAL_LEAD_OVERRIDE: proposal,
  TEAM_LEADER_FORCED: leaderChange,
  TEAM_UNLOCKED_BY_DEPARTMENT: team,
  RUBRIC_APPROVAL_REQUESTED: rubricApprovalRequested,
  ACADEMIC_PROFILE_VERIFIED: profileVerification,
  STUDENT_QUALIFICATION_VERIFIED: studentQualificationVerified,
  STUDENT_ACCOUNTS_IMPORTED_PENDING_VERIFICATION: profileVerification,
  ACTION_ITEM_ASSIGNED: meetingAction,
}

export function resolveNotificationLink(
  item: Pick<NotificationItem, 'notificationType' | 'relatedEntityId' | 'relatedEntityType'>,
  roles: readonly string[],
): NotificationLink | null {
  const id = item.relatedEntityId
  if (!Number.isSafeInteger(id) || (id ?? 0) <= 0 || typeof item.relatedEntityType !== 'string') return null
  const entity = item.relatedEntityType.toUpperCase()
  // Feedback IDs are remapped to their actual parent by the recipient inbox endpoint.
  const rule = item.notificationType === 'SUPERVISOR_FEEDBACK_ADDED'
    ? ({ PROGRESS_REPORT: report, DELIVERABLE_VERSION: deliverable, DELIVERABLE: deliverable, MEETING: meeting, TASK: task, PROJECT: risk } as Record<string, Rule>)[entity]
    : item.notificationType === 'PROJECT_RESULT_PUBLISHED' && entity === 'PROJECT'
      ? projectResultPublished
      : (item.notificationType === 'SLA_REMINDER_48H' || item.notificationType === 'SLA_ESCALATION_72H') && entity === 'PROJECT_REVIEW'
        ? projectReviewSla
        : Object.hasOwn(rules, item.notificationType) ? rules[item.notificationType] : null
  if (!rule || !rule.entities.includes(entity) || (rule.feature && !env[rule.feature])) return null
  const mine = new Set(roles.map(role => role.toUpperCase()))
  for (const role of rule.rolePriority ?? defaultPriority) {
    if (!mine.has(identities[role])) continue
    const target = rule.targets[role]
    if (target) return typeof target === 'function' ? target(id!) : target
  }
  return null
}
