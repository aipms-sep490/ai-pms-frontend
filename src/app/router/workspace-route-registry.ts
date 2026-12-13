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
  featureEnabled?: boolean
  /** Highlight with a subtle attention dot when relevant for the role. */
  actionDot?: boolean
}

const ACTIVE_EXECUTION_STATES = ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] as const

/**
 * Bản đồ điều hướng đa nhóm cho toàn bộ vai trò AI-PMS V5.2:
 * - Giữ trọn cấu trúc nhóm & đầy đủ tính năng nghiệp vụ của từng vai trò (SV 5 nhóm · GV · Khoa 4 nhóm · Admin · Tiện ích chung).
 * - Chỉ loại bỏ các tính năng V4 đã ngừng hỗ trợ (HTTP 410: Chấm nguội, Nhận xét tuần cũ, Cổng kiểm soát cũ, Lịch bảo vệ Khảo thí cũ, Không gian chấm điểm số, Bản đồ 3D).
 * - Tích hợp đầy đủ màn hình mới của V5.2 với thuật ngữ tiếng Việt học thuật nhất quán.
 */
export const workspaceRouteRegistry: readonly WorkspaceRouteMeta[] = [
  // ======================== SINH VIÊN (5 NHÓM) ========================
  // 1. Điều phối & Tiến độ
  { id: 'student-workspace', path: '/project/workspace', title: 'Phối hợp nhóm', breadcrumb: 'Phối hợp nhóm', icon: 'space_dashboard', section: 'student', group: '1. Điều phối & Tiến độ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-stages', path: '/project/stages', title: 'Tiến trình các Chặng', breadcrumb: 'Tiến trình các Chặng', icon: 'flag_circle', section: 'student', group: '1. Điều phối & Tiến độ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-milestones', path: '/project/milestones', title: 'Cột mốc đồ án', breadcrumb: 'Cột mốc đồ án', icon: 'flag', section: 'student', group: '1. Điều phối & Tiến độ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-gantt', path: '/project/gantt', title: 'Biểu đồ tiến độ', breadcrumb: 'Biểu đồ tiến độ', icon: 'view_timeline', section: 'student', group: '1. Điều phối & Tiến độ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },

  // 2. Thực thi công việc
  { id: 'student-tasks', path: '/project/tasks', title: 'Công việc', breadcrumb: 'Công việc', icon: 'checklist', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-meetings', path: '/project/meetings', title: 'Lịch họp & Biên bản', breadcrumb: 'Lịch họp & Biên bản', icon: 'calendar_month', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-reports', path: '/project/reports', title: 'Báo cáo tiến độ tuần', breadcrumb: 'Báo cáo tiến độ tuần', icon: 'assignment', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-deliverables', path: '/project/deliverables', title: 'Hạng mục bàn giao', breadcrumb: 'Hạng mục bàn giao', icon: 'description', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-files', path: '/project/files', title: 'Kho tệp đồ án', breadcrumb: 'Kho tệp đồ án', icon: 'folder_open', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-evidence', path: '/project/evidence', title: 'Sổ minh chứng', breadcrumb: 'Sổ minh chứng', icon: 'verified', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },

  // 3. Tương tác & Hỗ trợ
  { id: 'student-contributions', path: '/project/contributions', title: 'Đóng góp thành viên', breadcrumb: 'Đóng góp thành viên', icon: 'diversity_3', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-peer-contribution', path: '/project/peer-contribution', title: 'Đánh giá chéo nội bộ', breadcrumb: 'Đánh giá chéo nội bộ', icon: 'groups', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES, featureEnabled: env.peerEvaluationEnabled },
  { id: 'ai-advisory', path: '/project/ai', title: 'Trợ lý AI & Phân tích', breadcrumb: 'Trợ lý AI & Phân tích', icon: 'neurology', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES, featureEnabled: env.aiAdvisoryEnabled || env.aiProgressRiskEnabled },
  { id: 'student-agreement', path: '/project/agreement', title: 'Cam kết làm việc nhóm', breadcrumb: 'Cam kết làm việc nhóm', icon: 'handshake', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['APPROVED', 'SUPERVISOR_PENDING', ...ACTIVE_EXECUTION_STATES], featureEnabled: env.workingAgreementEnabled },

  // 4. Nghiệm thu & Kết quả
  { id: 'student-final-handover', path: '/project/final-handover', title: 'Bàn giao cuối — EduNext', breadcrumb: 'Bàn giao cuối — EduNext', icon: 'inventory_2', section: 'student', group: '4. Nghiệm thu & Kết quả', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES, actionDot: true },
  { id: 'student-result', path: '/project/result', title: 'Kết quả — FAP', breadcrumb: 'Kết quả — FAP', icon: 'workspace_premium', section: 'student', group: '4. Nghiệm thu & Kết quả', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ACTIVE_EXECUTION_STATES },
  { id: 'student-reference-rubrics', path: '/project/rubrics', title: 'Bộ tiêu chí tham khảo', breadcrumb: 'Bộ tiêu chí tham khảo', icon: 'rule', section: 'student', group: '4. Nghiệm thu & Kết quả', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-department-documents', path: '/project/templates', title: 'Tài liệu gợi ý tham khảo', breadcrumb: 'Tài liệu gợi ý tham khảo', icon: 'article', section: 'student', group: '4. Nghiệm thu & Kết quả', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'always' },

  // 5. Hồ sơ & Đề tài
  { id: 'student-home', path: '/project/home', title: 'Tổng quan lộ trình', breadcrumb: 'Tổng quan lộ trình', icon: 'dashboard', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-proposal-edit', path: '/project/edit', title: 'Chỉnh sửa đề cương', breadcrumb: 'Chỉnh sửa đề cương', icon: 'edit_document', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['DRAFT', 'REVISION_REQUIRED'] },
  { id: 'student-proposal-status', path: '/project/status', title: 'Trạng thái duyệt đề cương', breadcrumb: 'Trạng thái duyệt đề cương', icon: 'fact_check', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'REJECTED', 'APPROVED', 'SUPERVISOR_PENDING'] },
  { id: 'student-lifecycle', path: '/projects/lifecycle', title: 'Hồ sơ đồ án', breadcrumb: 'Hồ sơ đồ án', icon: 'badge', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-team', path: '/team', title: 'Thành viên nhóm', breadcrumb: 'Thành viên nhóm', icon: 'group', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-topics', path: '/topics', title: 'Danh mục đề tài', breadcrumb: 'Danh mục đề tài', icon: 'lightbulb', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-periods', path: '/project/periods', title: 'Kỳ đăng ký đồ án', breadcrumb: 'Kỳ đăng ký đồ án', icon: 'date_range', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },

  // ======================== GIẢNG VIÊN ========================
  { id: 'lecturer-inbox', path: '/lecturer/inbox', title: 'Việc cần xử lý', breadcrumb: 'Việc cần xử lý', icon: 'inbox', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always', actionDot: true },
  { id: 'lecturer-projects', path: '/lecturer/projects', title: 'Đồ án hướng dẫn', breadcrumb: 'Đồ án hướng dẫn', icon: 'supervisor_account', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'mentor-work', path: '/mentor/workspace', title: 'Cố vấn chuyên ngành', breadcrumb: 'Cố vấn chuyên ngành', icon: 'school', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-stage-reviews', path: '/lecturer/stage-reviews', title: 'Phản biện Chặng', breadcrumb: 'Phản biện Chặng', icon: 'verified_user', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-topics', path: '/lecturer/topics', title: 'Đề xuất đề tài', breadcrumb: 'Đề xuất đề tài', icon: 'lightbulb', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-availability', path: '/lecturer/availability', title: 'Lịch bận cá nhân', breadcrumb: 'Lịch bận cá nhân', icon: 'event_busy', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-profile', path: '/supervisor/profile', title: 'Hồ sơ giảng viên', breadcrumb: 'Hồ sơ giảng viên', icon: 'badge', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },

  // ======================== KHOA / BỘ MÔN (4 NHÓM) ========================
  // 1. Tổng quan & Hồ sơ
  { id: 'dept-control-tower', path: '/department/control-tower', title: 'Điều hành & Tổng quan Khoa', breadcrumb: 'Điều hành & Tổng quan Khoa', icon: 'dashboard', section: 'governance', group: '1. Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-students', path: '/department/students', title: 'Quản lý sinh viên', breadcrumb: 'Quản lý sinh viên', icon: 'groups', section: 'governance', group: '1. Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'dept-student-operations', path: '/department/student-operations', title: 'Nhập sinh viên & Ghép nhóm', breadcrumb: 'Nhập sinh viên & Ghép nhóm', icon: 'person_add', section: 'governance', group: '1. Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-qualifications', path: '/department/student-qualifications', title: 'Điều kiện tham gia đồ án', breadcrumb: 'Điều kiện tham gia đồ án', icon: 'verified', section: 'governance', group: '1. Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-portfolio', path: '/department/portfolio', title: 'Danh mục đồ án', breadcrumb: 'Danh mục đồ án', icon: 'space_dashboard', section: 'governance', group: '1. Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-archives', path: '/department/projects/archived', title: 'Kho lưu trữ đồ án', breadcrumb: 'Kho lưu trữ đồ án', icon: 'inventory_2', section: 'governance', group: '1. Tổng quan & Hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },

  // 2. Đề tài & Hướng dẫn
  { id: 'governance-review', path: '/department/projects/review', title: 'Duyệt đề cương', breadcrumb: 'Duyệt đề cương', icon: 'fact_check', section: 'governance', group: '2. Đề tài & Hướng dẫn', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always', actionDot: true },
  { id: 'governance-topics', path: '/department/topics', title: 'Quản lý đề tài', breadcrumb: 'Quản lý đề tài', icon: 'lightbulb', section: 'governance', group: '2. Đề tài & Hướng dẫn', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-supervisors', path: '/department/supervisors', title: 'Điều phối Giảng viên', breadcrumb: 'Điều phối Giảng viên', icon: 'school', section: 'governance', group: '2. Đề tài & Hướng dẫn', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },

  // 3. Cấu hình học vụ
  { id: 'dept-academic-setup', path: '/department/academic-setup', title: 'Cấu hình học vụ & Cổng FPTU', breadcrumb: 'Cấu hình học vụ & Cổng FPTU', icon: 'tune', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-pre-semester-setup', path: '/department/pre-semester-setup', title: 'Chuẩn bị đầu kỳ', breadcrumb: 'Chuẩn bị đầu kỳ', icon: 'rocket_launch', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-blueprints', path: '/department/blueprints', title: 'Khung kế hoạch học vụ', breadcrumb: 'Khung kế hoạch học vụ', icon: 'architecture', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-academic', path: '/academic', title: 'Cấu trúc đào tạo', breadcrumb: 'Cấu trúc đào tạo', icon: 'account_balance', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-periods', path: '/academic/governance', title: 'Học kỳ & Giai đoạn đồ án', breadcrumb: 'Học kỳ & Giai đoạn đồ án', icon: 'date_range', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-milestone-templates', path: '/department/milestone-templates', title: 'Mẫu cột mốc đồ án', breadcrumb: 'Mẫu cột mốc đồ án', icon: 'flag', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-department-documents', path: '/department/documents', title: 'Tài liệu gợi ý tham khảo', breadcrumb: 'Tài liệu gợi ý tham khảo', icon: 'description', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-rubrics', path: '/academic/rubrics', title: 'Bộ tiêu chí tham khảo', breadcrumb: 'Bộ tiêu chí tham khảo', icon: 'grading', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-knowledge', path: '/academic/knowledge', title: 'Kho tri thức AI học vụ', breadcrumb: 'Kho tri thức AI học vụ', icon: 'menu_book', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always', featureEnabled: env.academicAiAssistantEnabled },

  // 4. Đánh giá Chặng & Hội đồng
  { id: 'dept-stage-reviews', path: '/department/stage-reviews', title: 'Tổ chức Phiên Chặng 1–3', breadcrumb: 'Tổ chức Phiên Chặng 1–3', icon: 'view_timeline', section: 'governance', group: '4. Đánh giá Chặng & Hội đồng', groupOrder: 4, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'dept-council-proposals', path: '/department/council-proposals', title: 'Đề xuất Hội đồng bảo vệ', breadcrumb: 'Đề xuất Hội đồng bảo vệ', icon: 'gavel', section: 'governance', group: '4. Đánh giá Chặng & Hội đồng', groupOrder: 4, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-review-gates', path: '/academic/review-gates', title: 'Chính sách Chặng đánh giá', breadcrumb: 'Chính sách Chặng đánh giá', icon: 'rule_settings', section: 'governance', group: '4. Đánh giá Chặng & Hội đồng', groupOrder: 4, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-progress-matrix', path: '/department/projects/progress-matrix', title: 'Ma trận tiến độ Chặng', breadcrumb: 'Ma trận tiến độ Chặng', icon: 'table_chart', section: 'governance', group: '4. Đánh giá Chặng & Hội đồng', groupOrder: 4, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'academic-profile-verifications', path: '/academic/profile-verifications', title: 'Xác minh hồ sơ học vụ', breadcrumb: 'Xác minh hồ sơ học vụ', icon: 'verified_user', section: 'governance', group: '4. Đánh giá Chặng & Hội đồng', groupOrder: 4, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },

  // ======================== QUẢN TRỊ NỀN TẢNG (ADMIN) ========================
  { id: 'admin-users', path: '/admin/users', title: 'Quản trị tài khoản', breadcrumb: 'Quản trị tài khoản', icon: 'admin_panel_settings', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'admin-organization', path: '/admin/organization', title: 'Tổ chức & Bộ môn', breadcrumb: 'Tổ chức & Bộ môn', icon: 'account_balance', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'admin-semesters', path: '/admin/semesters', title: 'Học kỳ nền tảng', breadcrumb: 'Học kỳ nền tảng', icon: 'date_range', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'admin-audit-security', path: '/admin/audit-security', title: 'Kiểm toán & Ma trận quyền', breadcrumb: 'Kiểm toán & Ma trận quyền', icon: 'shield', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'admin-ai-telemetry', path: '/admin/ai-telemetry', title: 'Giám sát hệ thống AI', breadcrumb: 'Giám sát hệ thống AI', icon: 'monitoring', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },

  // ======================== TIỆN ÍCH CHUNG & TÀI KHOẢN ========================
  { id: 'shared-ai-assistant', path: '/academic/assistant', title: 'Trợ lý AI học vụ', breadcrumb: 'Trợ lý AI học vụ', icon: 'auto_awesome', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always', featureEnabled: env.academicAiAssistantEnabled },
  { id: 'calendar-attention', path: '/calendar', title: 'Lịch tổng hợp', breadcrumb: 'Lịch tổng hợp', icon: 'calendar_month', section: 'account', identityRoles: ['DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always' },
  { id: 'chat', path: '/messages', title: 'Tin nhắn', breadcrumb: 'Tin nhắn', icon: 'chat', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always' },
  { id: 'account-profile', path: '/profile', title: 'Hồ sơ tài khoản', breadcrumb: 'Hồ sơ tài khoản', icon: 'account_circle', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always' },
]

/** Nhóm tiện ích dùng chung (đồng bộ từ section `account`). */
export const utilityRouteRegistry: readonly WorkspaceRouteMeta[] = workspaceRouteRegistry.filter(
  (route) => route.section === 'account',
)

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
    return route.navigationVisibility === 'always' || Boolean(access.projectId || access.assignments.length)
  })
}

export function getWorkspaceBreadcrumb(pathname: string): string | null {
  if (pathname === '/messages' || pathname.startsWith('/messages/')) return 'Tin nhắn'
  return workspaceRouteRegistry.find((route) => route.path === pathname)?.breadcrumb ?? null
}
