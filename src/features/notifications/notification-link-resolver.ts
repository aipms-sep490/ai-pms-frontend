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
  student: { url: '/project/final-handover', label: 'Mở Bàn giao cuối — EduNext' },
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
  lecturer: id => ({ url: `/supervisor/projects/${id}/workspace`, label: 'Xem nhận xét của Cố vấn chuyên ngành' }),
} }
const processScoringReady: Rule = { entities: ['PROJECT'], targets: {
  lecturer: id => ({ url: `/supervisor/projects/${id}/workspace`, label: 'Mở không gian hướng dẫn đồ án' }),
} }
const risk: Rule = { entities: ['PROJECT'], targets: {
  student: { url: '/project/home', label: 'Xem tiến độ đồ án hiện tại' }, lecturer: ownProjects,
  department: { url: '/department/portfolio', label: 'Xem danh mục đồ án của bộ môn' },
} }
const defense: Rule = { entities: ['DEFENSE_SESSION'], feature: 'defenseScheduleEnabled', targets: {
  student: { url: '/project/result', label: 'Xem lịch & kết quả bảo vệ' },
  lecturer: { url: '/calendar', label: 'Xem lịch bảo vệ trên Lịch làm việc' },
} }
const defenseStandby: Rule = {
  entities: ['DEFENSE_SESSION'],
  feature: 'defenseScheduleEnabled',
  rolePriority: ['student', 'department', 'lecturer'],
  targets: {
    student: { url: '/project/result', label: 'Xem lịch & kết quả bảo vệ' },
    lecturer: { url: '/calendar', label: 'Xem lịch bảo vệ trên Lịch làm việc' },
    department: { url: '/department/council-proposals', label: 'Xem Đề xuất Hội đồng bảo vệ' },
  },
}
const gate3Schedule: Rule = { entities: ['GATE_SESSION_SCRIPT'], targets: {
  student: { url: '/project/stages', label: 'Xem lịch Phiên đánh giá Chặng 3' },
  lecturer: { url: '/lecturer/stage-reviews', label: 'Mở hàng đợi Phản biện Chặng' },
  department: { url: '/department/stage-reviews', label: 'Xem Phiên đánh giá Chặng' },
} }
const gateOnlineSchedule: Rule = { entities: ['GATE_SESSION_SCRIPT', 'PROJECT_GATE'], targets: {
  student: { url: '/project/stages', label: 'Xem lịch Phiên đánh giá Chặng' },
  lecturer: { url: '/lecturer/stage-reviews', label: 'Mở lịch Phản biện Chặng trực tuyến' },
  department: { url: '/department/stage-reviews', label: 'Quản lý lịch Phiên đánh giá Chặng' },
} }
const appeal: Rule = { entities: ['PROJECT'], feature: 'resultCorrectionEnabled', targets: {
  student: { url: '/project/result', label: 'Xem thông tin kết quả trên FAP' },
  lecturer: ownProjects,
  department: { url: '/department/control-tower', label: 'Mở Bảng điều hành Khoa' },
} }
const projectActivated: Rule = { entities: ['PROJECT'], targets: {
  student: { url: '/project/home', label: 'Mở không gian đồ án' },
  lecturer: ownProjects,
  department: id => ({ url: `/department/projects/review/${id}`, label: 'Xem hồ sơ đồ án' }),
} }
const slotReleased: Rule = { entities: ['PROJECT', 'PROJECT_STATUS_HISTORY'], targets: {
  lecturer: ownProjects,
} }
const evaluatorRevoked: Rule = { entities: ['EVALUATION_ASSIGNMENT', 'PROJECT'], targets: {
  lecturer: { url: '/lecturer/stage-reviews', label: 'Xem phân công Phản biện Chặng' },
} }
const dailyDigest: Rule = { entities: ['DEPARTMENT'], targets: {
  department: { url: '/department/control-tower', label: 'Mở Bảng điều hành Khoa' },
} }
// Core stage reviews are always routed in V5.2.
const gates: Rule = { entities: ['PROJECT_GATE', 'PROJECT', 'REVIEW_GATE', 'GATE_REVIEW', 'EVIDENCE'], targets: {
  student: { url: '/project/stages', label: 'Mở Đánh giá Chặng (1–3)' }, lecturer: ownProjects,
  department: { url: '/department/stage-reviews', label: 'Mở Phiên đánh giá Chặng' },
} }
const gateQueue: Rule = { ...gates, entities: [...gates.entities, 'REVIEW_GATE_ASSIGNMENT'], targets: { ...gates.targets,
  lecturer: { url: '/lecturer/stage-reviews', label: 'Mở hàng đợi Phản biện Chặng' },
} }
const gateDeadlineChangeRequested: Rule = {
  ...gates,
  rolePriority: ['department', 'lecturer', 'student'],
  targets: {
    ...gates.targets,
    department: { url: '/department/stage-reviews', label: 'Mở danh sách đề nghị điều chỉnh hạn Chặng' },
  },
}
const gateSla: Rule = {
  entities: ['PROJECT_GATE', 'REVIEW_GATE', 'PROJECT'],
  rolePriority: ['department', 'lecturer'],
  targets: {
    lecturer: { url: '/lecturer/stage-reviews', label: 'Mở hàng đợi Phản biện Chặng' },
    department: { url: '/department/stage-reviews', label: 'Mở Phiên đánh giá Chặng' },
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
    student: { url: '/project/stages', label: 'Xem lộ trình Chặng đánh giá' },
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
    student: { url: '/project/home', label: 'Xem lộ trình đăng ký đồ án' },
    department: { url: '/department/students', label: 'Xem điều kiện sinh viên' },
  },
}

const documentAnnotation: Rule = {
  entities: ['DOCUMENT_ANNOTATION'],
  targets: {
    student: id => ({ url: `/project/files?annotationId=${id}`, label: 'Mở tài liệu & xem góp ý cần sửa' }),
    lecturer: { url: '/lecturer/inbox', label: 'Mở việc cần xử lý góp ý' },
  },
}
const documentAnnotationResolved: Rule = {
  entities: ['DOCUMENT_ANNOTATION'],
  targets: {
    lecturer: { url: '/lecturer/inbox', label: 'Kiểm tra & xác nhận tài liệu đã sửa' },
    student: id => ({ url: `/project/files?annotationId=${id}`, label: 'Mở tài liệu góp ý' }),
  },
}
const supervisorBroadcast: Rule = {
  entities: ['SUPERVISOR_BROADCAST', 'SUPERVISOR_BROADCAST_TARGET'],
  targets: {
    student: { url: '/project/home', label: 'Xem mốc kiểm tra chung' },
    lecturer: { url: '/lecturer/inbox', label: 'Xem mốc kiểm tra đã giao' },
  },
}
const supervisorBroadcastResponded: Rule = {
  entities: ['SUPERVISOR_BROADCAST', 'SUPERVISOR_BROADCAST_TARGET'],
  targets: {
    lecturer: { url: '/lecturer/inbox', label: 'Xem phản hồi mốc kiểm tra' },
  },
}
const weeklyFocusPinned: Rule = {
  entities: ['PROJECT', 'TASK'],
  targets: {
    student: { url: '/project/tasks?focus=true', label: 'Xem ★ Trọng tâm tuần này' },
    lecturer: ownProjects,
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
    lecturer: { url: '/lecturer/stage-reviews', label: 'Xem phân công Phản biện Chặng' },
  } },
  COLD_EVALUATOR_ASSIGNED: { entities: ['EVALUATION_ASSIGNMENT'], targets: {
    lecturer: { url: '/lecturer/stage-reviews', label: 'Xem hồ sơ bàn giao được phân công' },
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
  // V5.3 Seamless Execution notifications
  DOCUMENT_ANNOTATIONS_PUBLISHED: documentAnnotation,
  DOCUMENT_ANNOTATION_VERIFIED: documentAnnotation,
  DOCUMENT_ANNOTATION_REOPENED: documentAnnotation,
  DOCUMENT_ANNOTATIONS_RESOLVED: documentAnnotationResolved,
  SUPERVISOR_BROADCAST_SENT: supervisorBroadcast,
  SUPERVISOR_BROADCAST_RESPONDED: supervisorBroadcastResponded,
  SUPERVISOR_BROADCAST_VERIFIED: supervisorBroadcast,
  WEEKLY_FOCUS_PINNED_BY_SUPERVISOR: weeklyFocusPinned,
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
