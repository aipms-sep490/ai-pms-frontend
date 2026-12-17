import { env } from '../config/env'
import type { WorkspaceAccess, ProjectAssignment } from '../context/workspace-access'

export type NavigationSection = 'student' | 'lecturer' | 'governance' | 'administration' | 'account'

export interface WorkspaceRouteMeta {
  id: string
  path: string
  title: string
  breadcrumb: string
  icon: string
  section: NavigationSection
  group?: string
  groupOrder?: number
  identityRoles: readonly string[]
  /** Presentation metadata only; direct-route authorization remains separate. */
  requiredPermission?: string
  navigationVisibility: 'always' | 'contextual'
  requiredAssignment?: ProjectAssignment
  projectStates?: readonly string[]
  /** Hide entry when project is in any of these states (e.g. hide pre-ACTIVE setup routes once ACTIVE). */
  excludeProjectStates?: readonly string[]
  featureEnabled?: boolean
  /** Highlight with a subtle attention dot when relevant for the role. */
  actionDot?: boolean
}

const ACTIVE_EXECUTION_STATES = ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] as const
const PRE_ACTIVE_PROPOSAL_STATES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'REJECTED', 'APPROVED', 'SUPERVISOR_PENDING'] as const

/**
 * Option A Balanced Navigation Registry — AI-PMS V5.2/V5.3:
 * - Student: 14 balanced items in 4 open groups (ACTIVE); pre-ACTIVE surfaces Topics & Periods prominently.
 * - Lecturer: 6 balanced items in 2 open groups.
 * - Department Staff: 10 balanced items in 3 open groups + 6 Academic Setup tabs.
 * - Admin: 5 clean platform governance items.
 * - Shared utilities live in TopHeader icons + Footer Avatar card (kept in utilityRouteRegistry for Ctrl+K).
 */
export const workspaceRouteRegistry: readonly WorkspaceRouteMeta[] = [
  // ======================== SINH VIÊN (4 NHÓM — 14 MỤC KHI ACTIVE) ========================
  // Group 1 — Tổng quan & Hồ sơ
  { id: 'student-home', path: '/project/home', title: 'Tổng quan lộ trình', breadcrumb: 'Tổng quan lộ trình', icon: 'dashboard', section: 'student', group: 'Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-profile-team', path: '/project/profile-team', title: 'Nhóm, Hồ sơ & Cam kết', breadcrumb: 'Nhóm, Hồ sơ & Cam kết', icon: 'groups', section: 'student', group: 'Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-proposal-edit', path: '/project/edit', title: 'Chỉnh sửa đề cương', breadcrumb: 'Chỉnh sửa đề cương', icon: 'edit_document', section: 'student', group: 'Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['DRAFT', 'REVISION_REQUIRED'] },
  { id: 'student-proposal-status', path: '/project/status', title: 'Trạng thái duyệt đề cương', breadcrumb: 'Trạng thái duyệt đề cương', icon: 'fact_check', section: 'student', group: 'Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: PRE_ACTIVE_PROPOSAL_STATES },
  { id: 'student-topics', path: '/topics', title: 'Danh mục đề tài', breadcrumb: 'Danh mục đề tài', icon: 'lightbulb', section: 'student', group: 'Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'always', excludeProjectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-periods', path: '/project/periods', title: 'Kỳ đăng ký đồ án', breadcrumb: 'Kỳ đăng ký đồ án', icon: 'date_range', section: 'student', group: 'Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'always', excludeProjectStates: ACTIVE_EXECUTION_STATES },

  // Group 2 — Tiến độ & Thực thi
  { id: 'student-stages', path: '/project/stages', title: 'Tiến trình Chặng 1–3', breadcrumb: 'Tiến trình Chặng 1–3', icon: 'flag_circle', section: 'student', group: 'Tiến độ & Thực thi', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-tasks', path: '/project/tasks', title: 'Công việc', breadcrumb: 'Công việc', icon: 'checklist', section: 'student', group: 'Tiến độ & Thực thi', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-milestones', path: '/project/milestones', title: 'Cột mốc & Gantt', breadcrumb: 'Cột mốc & Gantt', icon: 'flag', section: 'student', group: 'Tiến độ & Thực thi', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-meetings', path: '/project/meetings', title: 'Lịch họp & Biên bản', breadcrumb: 'Lịch họp & Biên bản', icon: 'calendar_month', section: 'student', group: 'Tiến độ & Thực thi', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-reports', path: '/project/reports', title: 'Báo cáo tiến độ tuần', breadcrumb: 'Báo cáo tiến độ tuần', icon: 'assignment', section: 'student', group: 'Tiến độ & Thực thi', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },

  // Group 3 — Tài liệu & Minh chứng
  { id: 'student-deliverables', path: '/project/deliverables', title: 'Hạng mục bàn giao', breadcrumb: 'Hạng mục bàn giao', icon: 'description', section: 'student', group: 'Tài liệu & Minh chứng', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-files', path: '/project/files', title: 'Kho tệp & Tham chiếu', breadcrumb: 'Kho tệp & Tham chiếu', icon: 'folder_open', section: 'student', group: 'Tài liệu & Minh chứng', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-evidence', path: '/project/evidence', title: 'Sổ minh chứng', breadcrumb: 'Sổ minh chứng', icon: 'verified', section: 'student', group: 'Tài liệu & Minh chứng', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-reference-rubrics', path: '/project/rubrics', title: 'Tiêu chí & Gợi ý Khoa', breadcrumb: 'Tiêu chí & Gợi ý Khoa', icon: 'rule', section: 'student', group: 'Tài liệu & Minh chứng', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'always' },

  // Group 4 — Đánh giá & Bàn giao
  { id: 'student-contributions', path: '/project/contributions', title: 'Đóng góp & Bản đồ 4 tuần', breadcrumb: 'Đóng góp & Bản đồ 4 tuần', icon: 'diversity_3', section: 'student', group: 'Đánh giá & Bàn giao', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-peer-contribution', path: '/project/peer-contribution', title: 'Đánh giá chéo Mốc 4', breadcrumb: 'Đánh giá chéo Mốc 4', icon: 'how_to_vote', section: 'student', group: 'Đánh giá & Bàn giao', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES, featureEnabled: env.peerEvaluationEnabled },
  { id: 'student-final-handover', path: '/project/final-handover', title: 'Bàn giao cuối & FAP', breadcrumb: 'Bàn giao cuối & FAP', icon: 'inventory_2', section: 'student', group: 'Đánh giá & Bàn giao', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES, actionDot: true },

  // ======================== GIẢNG VIÊN (2 NHÓM — 6 MỤC) ========================
  // Group 1 — Xử lý & Hướng dẫn
  { id: 'lecturer-inbox', path: '/lecturer/inbox', title: 'Việc cần xử lý', breadcrumb: 'Việc cần xử lý', icon: 'inbox', section: 'lecturer', group: 'Xử lý & Hướng dẫn', groupOrder: 1, identityRoles: ['LECTURER'], navigationVisibility: 'always', actionDot: true },
  { id: 'lecturer-projects', path: '/lecturer/projects', title: 'Đồ án phụ trách', breadcrumb: 'Đồ án phụ trách', icon: 'supervisor_account', section: 'lecturer', group: 'Xử lý & Hướng dẫn', groupOrder: 1, identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-stage-reviews', path: '/lecturer/stage-reviews', title: 'Phản biện Chặng', breadcrumb: 'Phản biện Chặng', icon: 'verified_user', section: 'lecturer', group: 'Xử lý & Hướng dẫn', groupOrder: 1, identityRoles: ['LECTURER'], navigationVisibility: 'always' },

  // Group 2 — Học vụ & Cá nhân
  { id: 'lecturer-topics', path: '/lecturer/topics', title: 'Đề xuất đề tài', breadcrumb: 'Đề xuất đề tài', icon: 'lightbulb', section: 'lecturer', group: 'Học vụ & Cá nhân', groupOrder: 2, identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-availability', path: '/lecturer/availability', title: 'Lịch bận & Lịch .ics', breadcrumb: 'Lịch bận & Lịch .ics', icon: 'event_busy', section: 'lecturer', group: 'Học vụ & Cá nhân', groupOrder: 2, identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-profile', path: '/profile?tab=lecturer', title: 'Hồ sơ & Hạn mức', breadcrumb: 'Hồ sơ & Hạn mức', icon: 'badge', section: 'lecturer', group: 'Học vụ & Cá nhân', groupOrder: 2, identityRoles: ['LECTURER'], navigationVisibility: 'always' },

  // ======================== KHOA / BỘ MÔN (3 NHÓM — 10 MỤC) ========================
  // Group 1 — Điều hành & Sinh viên
  { id: 'dept-control-tower', path: '/department/control-tower', title: 'Tổng quan & Danh mục', breadcrumb: 'Tổng quan & Danh mục', icon: 'dashboard', section: 'governance', group: 'Điều hành & Sinh viên', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-students', path: '/department/students', title: 'Sinh viên & Nhóm', breadcrumb: 'Sinh viên & Nhóm', icon: 'groups', section: 'governance', group: 'Điều hành & Sinh viên', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-progress-matrix', path: '/department/projects/progress-matrix', title: 'Ma trận tiến độ Chặng', breadcrumb: 'Ma trận tiến độ Chặng', icon: 'table_chart', section: 'governance', group: 'Điều hành & Sinh viên', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },

  // Group 2 — Đề tài & Phân công
  { id: 'governance-review', path: '/department/projects/review', title: 'Duyệt đề cương', breadcrumb: 'Duyệt đề cương', icon: 'fact_check', section: 'governance', group: 'Đề tài & Phân công', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always', actionDot: true },
  { id: 'governance-topics', path: '/department/topics', title: 'Quản lý đề tài', breadcrumb: 'Quản lý đề tài', icon: 'lightbulb', section: 'governance', group: 'Đề tài & Phân công', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-supervisors', path: '/department/supervisors', title: 'Điều phối Giảng viên', breadcrumb: 'Điều phối Giảng viên', icon: 'school', section: 'governance', group: 'Đề tài & Phân công', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },

  // Group 3 — Chặng, Hội đồng & Cấu hình
  { id: 'dept-stage-reviews', path: '/department/stage-reviews', title: 'Điều phối Chặng 1–3', breadcrumb: 'Điều phối Chặng 1–3', icon: 'view_timeline', section: 'governance', group: 'Chặng, Hội đồng & Cấu hình', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'dept-council-proposals', path: '/department/council-proposals', title: 'Đề xuất Hội đồng (.xlsx)', breadcrumb: 'Đề xuất Hội đồng (.xlsx)', icon: 'gavel', section: 'governance', group: 'Chặng, Hội đồng & Cấu hình', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-archives', path: '/department/projects/archived', title: 'Kho lưu trữ đồ án', breadcrumb: 'Kho lưu trữ đồ án', icon: 'inventory_2', section: 'governance', group: 'Chặng, Hội đồng & Cấu hình', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'dept-academic-setup', path: '/department/academic-setup', title: 'Cấu hình Học vụ (6 Tab)', breadcrumb: 'Cấu hình Học vụ (6 Tab)', icon: 'tune', section: 'governance', group: 'Chặng, Hội đồng & Cấu hình', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },

  // ======================== QUẢN TRỊ NỀN TẢNG (ADMIN — 5 MỤC) ========================
  { id: 'admin-users', path: '/admin/users', title: 'Quản trị tài khoản', breadcrumb: 'Quản trị tài khoản', icon: 'admin_panel_settings', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'admin-organization', path: '/admin/organization', title: 'Tổ chức & Bộ môn', breadcrumb: 'Tổ chức & Bộ môn', icon: 'account_balance', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'admin-semesters', path: '/admin/semesters', title: 'Học kỳ & Cổng FPTU', breadcrumb: 'Học kỳ & Cổng FPTU', icon: 'date_range', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'admin-audit-security', path: '/admin/audit-security', title: 'Kiểm toán & Quyền', breadcrumb: 'Kiểm toán & Quyền', icon: 'shield', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'admin-ai-telemetry', path: '/admin/ai-telemetry', title: 'Giám sát & Cờ AI', breadcrumb: 'Giám sát & Cờ AI', icon: 'monitoring', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
]

/** Shared utility routes surfaced in TopHeader & Ctrl+K QuickNavigation (no longer duplicated at bottom of Sidebar). */
export const utilityRouteRegistry: readonly WorkspaceRouteMeta[] = [
  { id: 'shared-ai-assistant', path: '/academic/assistant', title: 'Trợ lý AI học vụ', breadcrumb: 'Trợ lý AI học vụ', icon: 'auto_awesome', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always', featureEnabled: env.academicAiAssistantEnabled },
  { id: 'calendar-attention', path: '/calendar', title: 'Lịch tổng hợp', breadcrumb: 'Lịch tổng hợp', icon: 'calendar_month', section: 'account', identityRoles: ['DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always' },
  { id: 'chat', path: '/messages', title: 'Tin nhắn', breadcrumb: 'Tin nhắn', icon: 'chat', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always' },
  { id: 'account-profile', path: '/profile', title: 'Hồ sơ tài khoản', breadcrumb: 'Hồ sơ tài khoản', icon: 'account_circle', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always' },
]

function normalizeProjectState(value: string | null | undefined): string {
  return (value ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
}

export function getWorkspaceNavigation(access: WorkspaceAccess): readonly WorkspaceRouteMeta[] {
  if (access.contextStatus !== 'ready') return []
  const currentState = normalizeProjectState(access.projectState)
  return workspaceRouteRegistry.filter((route) => {
    if (route.featureEnabled === false || !route.identityRoles.some((role) => access.identityRoles.includes(role))) return false
    if (route.requiredAssignment && !access.assignments.includes(route.requiredAssignment)) return false
    if (route.projectStates && !route.projectStates.some((state) => normalizeProjectState(state) === currentState)) return false
    if (route.excludeProjectStates && currentState && route.excludeProjectStates.some((state) => normalizeProjectState(state) === currentState)) return false
    return route.navigationVisibility === 'always' || Boolean(access.projectId || access.assignments.length)
  })
}

export function getWorkspaceBreadcrumb(pathname: string): string | null {
  if (pathname === '/messages' || pathname.startsWith('/messages/')) return 'Tin nhắn'
  const direct = workspaceRouteRegistry.find((route) => route.path === pathname)
    ?? utilityRouteRegistry.find((route) => route.path === pathname)
  return direct?.breadcrumb ?? null
}
