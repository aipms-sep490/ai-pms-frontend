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
}

/** Canonical metadata for the app-shell routes migrated in Workspace Phase 1. */
export const workspaceRouteRegistry: readonly WorkspaceRouteMeta[] = [
  // 1. Điều phối & Tiến độ (Coordination & Review Gates)
  { id: 'student-workspace', path: '/project/workspace', title: 'Phối hợp nhóm', breadcrumb: 'Phối hợp nhóm', icon: 'space_dashboard', section: 'student', group: '1. Điều phối & Tiến độ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-review-timeline', path: '/project/timeline', title: 'Tiến trình Review Gates', breadcrumb: 'Tiến trình Review Gates', icon: 'flag_circle', section: 'student', group: '1. Điều phối & Tiến độ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-milestones', path: '/project/milestones', title: 'Mốc đồ án', breadcrumb: 'Mốc đồ án', icon: 'flag', section: 'student', group: '1. Điều phối & Tiến độ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-gantt', path: '/project/gantt', title: 'Lịch thực hiện', breadcrumb: 'Lịch thực hiện', icon: 'view_timeline', section: 'student', group: '1. Điều phối & Tiến độ', groupOrder: 1, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },

  // 2. Thực thi công việc (Daily Work & Deliverables)
  { id: 'student-tasks', path: '/project/tasks', title: 'Công việc', breadcrumb: 'Công việc', icon: 'checklist', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-meetings', path: '/project/meetings', title: 'Lịch họp và biên bản', breadcrumb: 'Lịch họp và biên bản', icon: 'calendar_month', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-reports', path: '/project/reports', title: 'Báo cáo tiến độ', breadcrumb: 'Báo cáo tiến độ', icon: 'assignment', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-deliverables', path: '/project/deliverables', title: 'Hạng mục cần nộp', breadcrumb: 'Hạng mục cần nộp', icon: 'description', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-files', path: '/project/files', title: 'Kho tệp đồ án', breadcrumb: 'Kho tệp đồ án', icon: 'folder_open', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-evidence', path: '/project/evidence', title: 'Sổ minh chứng', breadcrumb: 'Sổ minh chứng', icon: 'verified', section: 'student', group: '2. Thực thi công việc', groupOrder: 2, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },

  // 3. Tương tác & Hỗ trợ (Collaboration, AI & Peer Evaluation)
  { id: 'student-contributions', path: '/project/contributions', title: 'Đóng góp thành viên', breadcrumb: 'Đóng góp thành viên', icon: 'diversity_3', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-weekly-assessments', path: '/project/weekly-assessments', title: 'Nhận xét tuần từ GVHD', breadcrumb: 'Nhận xét tuần', icon: 'rate_review', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'], featureEnabled: env.weeklyAssessmentEnabled },
  { id: 'student-peer-eval', path: '/project/peer-evaluation', title: 'Đánh giá đồng đội', breadcrumb: 'Đánh giá đồng đội', icon: 'groups', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE'], featureEnabled: env.peerEvaluationEnabled },
  { id: 'ai-advisory', path: '/project/ai', title: 'Trợ lý AI và phân tích', breadcrumb: 'Trợ lý AI và phân tích', icon: 'neurology', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'], featureEnabled: env.aiAdvisoryEnabled || env.aiProgressRiskEnabled },
  { id: 'student-agreement', path: '/project/agreement', title: 'Cam kết nhóm', breadcrumb: 'Cam kết làm việc nhóm', icon: 'handshake', section: 'student', group: '3. Tương tác & Hỗ trợ', groupOrder: 3, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['APPROVED', 'SUPERVISOR_PENDING', 'ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'], featureEnabled: env.workingAgreementEnabled },

  // 4. Nghiệm thu & Bảo vệ (Finalization & Defense)
  { id: 'student-final-submission', path: '/project/final-submission', title: 'Bàn giao cuối kỳ', breadcrumb: 'Gói bàn giao cuối', icon: 'inventory_2', section: 'student', group: '4. Nghiệm thu & Bảo vệ', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-defense', path: '/project/defense', title: 'Lịch bảo vệ', breadcrumb: 'Lịch bảo vệ', icon: 'gavel', section: 'student', group: '4. Nghiệm thu & Bảo vệ', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'], featureEnabled: env.defenseScheduleEnabled },
  { id: 'student-result', path: '/project/result', title: 'Kết quả đồ án', breadcrumb: 'Kết quả', icon: 'workspace_premium', section: 'student', group: '4. Nghiệm thu & Bảo vệ', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'] },
  { id: 'student-cold-reports', path: '/project/cold-reports', title: 'Chấm nguội', breadcrumb: 'Chấm nguội theo ngành', icon: 'fact_check', section: 'student', group: '4. Nghiệm thu & Bảo vệ', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE', 'FINAL_SUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'], featureEnabled: env.coldReportEnabled },
  { id: 'student-department-documents', path: '/project/templates', title: 'Tài liệu mẫu', breadcrumb: 'Tài liệu mẫu theo ngành', icon: 'description', section: 'student', group: '4. Nghiệm thu & Bảo vệ', groupOrder: 4, identityRoles: ['STUDENT'], navigationVisibility: 'always' },

  // 5. Hồ sơ & Đề tài (Profile, Lifecycle & Team)
  { id: 'student-overview', path: '/project/overview', title: 'Tổng quan lộ trình', breadcrumb: 'Tổng quan lộ trình', icon: 'dashboard', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-proposal-edit', path: '/project/edit', title: 'Chỉnh sửa đề cương', breadcrumb: 'Chỉnh sửa đề cương', icon: 'edit_document', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['DRAFT', 'REVISION_REQUIRED'] },
  { id: 'student-proposal-status', path: '/project/status', title: 'Trạng thái thẩm định', breadcrumb: 'Trạng thái đề cương', icon: 'fact_check', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'REJECTED', 'APPROVED', 'SUPERVISOR_PENDING'] },
  { id: 'student-lifecycle', path: '/projects/lifecycle', title: 'Hồ sơ đồ án', breadcrumb: 'Hồ sơ đồ án', icon: 'badge', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-team', path: '/team', title: 'Thành viên nhóm', breadcrumb: 'Thành viên nhóm', icon: 'group', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-topics', path: '/topics', title: 'Danh mục đề tài', breadcrumb: 'Danh mục đề tài đã công bố', icon: 'lightbulb', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-periods', path: '/project/periods', title: 'Kỳ đăng ký đồ án', breadcrumb: 'Kỳ đăng ký đồ án', icon: 'date_range', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'always' },
  { id: 'student-gates', path: '/project/gates', title: 'Cổng kiểm soát', breadcrumb: 'Cổng kiểm soát tiến độ', icon: 'verified_user', section: 'student', group: '5. Hồ sơ & Đề tài', groupOrder: 5, identityRoles: ['STUDENT'], navigationVisibility: 'contextual', projectStates: ['ACTIVE'], featureEnabled: env.gatesEnabled },

  // Lecturer & Supervision
  { id: 'lecturer-dashboard', path: '/supervisor/dashboard', title: 'Tổng quan hướng dẫn', breadcrumb: 'Tổng quan hướng dẫn', icon: 'space_dashboard', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-workspace', path: '/supervisor/workspace', title: 'Hướng dẫn đồ án', breadcrumb: 'Hướng dẫn đồ án', icon: 'supervisor_account', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-profile', path: '/supervisor/profile', title: 'Hồ sơ giảng viên', breadcrumb: 'Hồ sơ giảng viên', icon: 'badge', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'lecturer-topics', path: '/lecturer/topics', title: 'Đề xuất đề tài', breadcrumb: 'Đề xuất đề tài', icon: 'lightbulb', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'mentor-work', path: '/mentor/workspace', title: 'Hướng dẫn chuyên ngành', breadcrumb: 'Hướng dẫn chuyên ngành', icon: 'school', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
  { id: 'evaluator-work', path: '/evaluator/workspace', title: 'Đánh giá đồ án', breadcrumb: 'Đánh giá đồ án', icon: 'grading', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'contextual', requiredAssignment: 'EVALUATOR' },

  // Department Academic Governance
  { id: 'governance-home', path: '/department/workspace', title: 'Tổng quan bộ môn', breadcrumb: 'Tổng quan bộ môn', icon: 'dashboard', section: 'governance', group: '1. Tổng quan & hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-students', path: '/department/students', title: 'Quản lý sinh viên', breadcrumb: 'Quản lý sinh viên Khoa', icon: 'groups', section: 'governance', group: '1. Tổng quan & hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-qualifications', path: '/department/student-qualifications', title: 'Điều kiện sinh viên', breadcrumb: 'Xác minh điều kiện tham gia', icon: 'verified', section: 'governance', group: '1. Tổng quan & hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-archives', path: '/department/projects/archived', title: 'Đồ án lưu trữ', breadcrumb: 'Đồ án lưu trữ', icon: 'inventory_2', section: 'governance', group: '1. Tổng quan & hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-portfolio', path: '/department/portfolio', title: 'Danh mục đồ án', breadcrumb: 'Danh mục đồ án', icon: 'space_dashboard', section: 'governance', group: '1. Tổng quan & hồ sơ', groupOrder: 1, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-review', path: '/department/projects/review', title: 'Thẩm định đề cương', breadcrumb: 'Thẩm định đề cương', icon: 'fact_check', section: 'governance', group: '2. Đề tài & hướng dẫn', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-supervisors', path: '/department/supervisors', title: 'Giảng viên hướng dẫn', breadcrumb: 'Giảng viên hướng dẫn', icon: 'school', section: 'governance', group: '2. Đề tài & hướng dẫn', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-topics', path: '/department/topics', title: 'Quản lý đề tài', breadcrumb: 'Quản lý đề tài', icon: 'lightbulb', section: 'governance', group: '2. Đề tài & hướng dẫn', groupOrder: 2, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-pre-semester-setup', path: '/department/pre-semester-setup', title: 'Chuẩn bị đầu kỳ', breadcrumb: 'Chuẩn bị đầu kỳ', icon: 'rocket_launch', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-blueprints', path: '/department/blueprints', title: 'Khung kế hoạch học vụ (Blueprint)', breadcrumb: 'Khung kế hoạch học vụ', icon: 'architecture', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-academic', path: '/academic', title: 'Cấu trúc đào tạo', breadcrumb: 'Cấu trúc đào tạo', icon: 'account_balance', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-periods', path: '/academic/governance', title: 'Học kỳ và kỳ đồ án', breadcrumb: 'Quản lý học vụ', icon: 'date_range', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-cold-templates', path: '/department/cold-templates', title: 'Mẫu báo cáo chấm nguội', breadcrumb: 'Mẫu báo cáo chấm nguội theo ngành', icon: 'rule', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always', featureEnabled: env.coldReportEnabled },
  { id: 'governance-milestone-templates', path: '/department/milestone-templates', title: 'Mẫu mốc tiến độ', breadcrumb: 'Mẫu mốc tiến độ', icon: 'flag', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-department-documents', path: '/department/documents', title: 'Tài liệu mẫu', breadcrumb: 'Tài liệu mẫu theo ngành', icon: 'description', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-rubrics', path: '/academic/rubrics', title: 'Bộ tiêu chí đánh giá', breadcrumb: 'Bộ tiêu chí đánh giá', icon: 'grading', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-knowledge', path: '/academic/knowledge', title: 'Kho tài liệu AI học vụ', breadcrumb: 'Kho tài liệu AI học vụ', icon: 'menu_book', section: 'governance', group: '3. Cấu hình học vụ', groupOrder: 3, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always', featureEnabled: env.academicAiAssistantEnabled },

  // Platform Administration (strictly isolated from deep project / academic operations)
  { id: 'administration-access', path: '/admin/access', title: 'Quản trị nền tảng', breadcrumb: 'Quản trị quyền', icon: 'admin_panel_settings', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'administration-organization', path: '/admin/organization', title: 'Tổ chức & Bộ môn', breadcrumb: 'Tổ chức & Bộ môn', icon: 'account_balance', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'administration-semesters', path: '/admin/semesters', title: 'Học kỳ & Cờ Defense', breadcrumb: 'Học kỳ & Cờ Defense', icon: 'date_range', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'administration-ai-telemetry', path: '/admin/ai-telemetry', title: 'Giám sát AI & MLOps', breadcrumb: 'Giám sát AI & MLOps', icon: 'monitoring', section: 'administration', identityRoles: ['ADMIN'], navigationVisibility: 'always' },
  { id: 'academic-profile-verifications', path: '/academic/profile-verifications', title: 'Xác minh hồ sơ học vụ', breadcrumb: 'Xác minh hồ sơ học vụ', icon: 'verified_user', section: 'governance', group: '4. Review Gates & kiểm soát', groupOrder: 4, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },

  // Shared Account, AI Assistant & Calendar
  { id: 'shared-ai-assistant', path: '/academic/assistant', title: 'Trợ lý AI', breadcrumb: 'Trợ lý AI', icon: 'auto_awesome', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always', featureEnabled: env.academicAiAssistantEnabled },
  { id: 'account-profile', path: '/profile', title: 'Hồ sơ tài khoản', breadcrumb: 'Hồ sơ tài khoản', icon: 'account_circle', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always' },
  { id: 'calendar-attention', path: '/calendar', title: 'Lịch tổng hợp', breadcrumb: 'Lịch tổng hợp', icon: 'calendar_month', section: 'account', identityRoles: ['DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always' },
  { id: 'campus-3d-map', path: '/campus-map', title: 'Bản đồ Campus 3D', breadcrumb: 'Bản đồ Campus 3D', icon: 'map', section: 'account', identityRoles: ['ADMIN', 'DEPARTMENT_STAFF', 'LECTURER', 'STUDENT'], navigationVisibility: 'always', featureEnabled: env.campusMapEnabled },

  // Review Gates Governance & Assignments
  { id: 'governance-review-gates', path: '/academic/review-gates', title: 'Chính sách cổng kiểm duyệt', breadcrumb: 'Chính sách cổng kiểm duyệt', icon: 'rule_settings', section: 'governance', group: '4. Review Gates & kiểm soát', groupOrder: 4, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'governance-progress-matrix', path: '/department/projects/progress-matrix', title: 'Ma trận tiến độ đồ án', breadcrumb: 'Ma trận tiến độ đồ án', icon: 'view_timeline', section: 'governance', group: '4. Review Gates & kiểm soát', groupOrder: 4, identityRoles: ['DEPARTMENT_STAFF'], navigationVisibility: 'always' },
  { id: 'reviewer-gate-assignments', path: '/review/gate-assignments', title: 'Thẩm định cổng kiểm duyệt', breadcrumb: 'Thẩm định cổng kiểm duyệt', icon: 'verified_user', section: 'lecturer', identityRoles: ['LECTURER'], navigationVisibility: 'always' },
]

export function getWorkspaceNavigation(access: WorkspaceAccess): readonly WorkspaceRouteMeta[] {
  if (access.contextStatus !== 'ready') return []
  return workspaceRouteRegistry.filter((route) => {
    if (route.featureEnabled === false || !route.identityRoles.some((role) => access.identityRoles.includes(role))) return false
    if (route.requiredAssignment && !access.assignments.includes(route.requiredAssignment)) return false
    if (route.projectStates && !route.projectStates.includes(access.projectState?.toUpperCase() ?? '')) return false
    return route.navigationVisibility === 'always' || Boolean(access.projectId || access.assignments.length)
  })
}

export function getWorkspaceBreadcrumb(pathname: string): string | null {
  if (pathname === '/messages' || pathname.startsWith('/messages/')) return 'Tin nhắn'
  return workspaceRouteRegistry.find((route) => route.path === pathname)?.breadcrumb ?? null
}

