import { env } from '../config/env'
import { getWorkspaceBreadcrumb } from './workspace-route-registry'

export type UserRole = 'student' | 'supervisor' | 'department'

export type RouteStatus = 'implemented' | 'coming_soon'

export interface AppRouteMeta {
  id: string
  path: string
  title: string
  breadcrumb: string
  icon: string
  role: UserRole | 'all'
  status: RouteStatus
  badge?: string
  badgeVariant?: 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'se' | 'uiux' | 'ai' | 'qa'
  dot?: boolean
  section: 'workspace' | 'management' | 'auth'
}

export const mvpRoutes: readonly AppRouteMeta[] = [
  // Màn hình sinh viên chính + AI
  { id: 'student-home', path: '/project/home', title: 'Tổng quan đồ án', breadcrumb: 'Tổng quan đồ án', icon: 'dashboard', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-stages', path: '/project/stages', title: 'Thẩm định Chặng 1–3', breadcrumb: 'Thẩm định Chặng 1–3', icon: 'flag_circle', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-tasks', path: '/project/tasks', title: 'Bảng công việc', breadcrumb: 'Bảng công việc', icon: 'checklist', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-meetings', path: '/project/meetings', title: 'Lịch họp & Biên bản', breadcrumb: 'Lịch họp & Biên bản', icon: 'calendar_month', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-reports', path: '/project/reports', title: 'Báo cáo tiến độ tuần', breadcrumb: 'Báo cáo tiến độ tuần', icon: 'assignment', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-rubrics', path: '/project/rubrics', title: 'Tiêu chí & Biểu mẫu Khoa', breadcrumb: 'Tiêu chí & Biểu mẫu Khoa', icon: 'rule', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-peer-contribution', path: '/project/peer-contribution', title: 'Đánh giá chéo thành viên', breadcrumb: 'Đánh giá chéo thành viên', icon: 'how_to_vote', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-final-handover', path: '/project/final-handover', title: 'Nộp hồ sơ cuối kỳ', breadcrumb: 'Nộp hồ sơ cuối kỳ', icon: 'inventory_2', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-result', path: '/project/result', title: 'Kết quả đánh giá', breadcrumb: 'Kết quả đánh giá', icon: 'workspace_premium', role: 'student', status: 'implemented', section: 'workspace' },
  { id: 'student-ai', path: '/project/ai', title: 'Trợ lý AI & Phân tích', breadcrumb: 'Trợ lý AI & Phân tích', icon: 'neurology', role: 'student', status: 'implemented', section: 'workspace' },

  // Quản trị giảng viên & Khoa
  { id: 'lecturer-projects', path: '/lecturer/projects', title: 'Đồ án phụ trách', breadcrumb: 'Đồ án phụ trách', icon: 'supervisor_account', role: 'supervisor', status: 'implemented', badge: 'GVHD', section: 'management' },
  { id: 'dept-control-tower', path: '/department/control-tower', title: 'Tổng quan bộ môn', breadcrumb: 'Tổng quan bộ môn', icon: 'account_balance', role: 'department', status: 'implemented', badge: 'Khoa', section: 'management' },

  // Tài khoản
  { id: 'auth-login', path: '/login', title: 'Đăng nhập', breadcrumb: 'Đăng nhập', icon: 'lock', role: 'all', status: 'implemented', section: 'auth' },
  { id: 'account-profile', path: '/profile', title: 'Hồ sơ tài khoản', breadcrumb: 'Hồ sơ tài khoản', icon: 'account_circle', role: 'all', status: 'implemented', section: 'auth' },
] as const

export function getStudentNavItems() {
  const workspaceItems = mvpRoutes
    .filter((r) => r.section === 'workspace' && (r.role === 'student' || r.role === 'all'))
    .filter((route) => env.aiAdvisoryEnabled || env.aiProgressRiskEnabled || route.path !== '/project/ai')
  const managementItems = mvpRoutes.filter((r) => r.section === 'management')
  return { workspaceItems, managementItems }
}

/** Giải mã tiêu đề thanh điều hướng (breadcrumb) theo đường dẫn hiện tại — chuẩn thuật ngữ V5.2. */
export function getBreadcrumbForPath(pathname: string): string {
  const registryBreadcrumb = getWorkspaceBreadcrumb(pathname)
  if (registryBreadcrumb && (pathname !== '/project/ai' || env.aiAdvisoryEnabled || env.aiProgressRiskEnabled)) {
    return registryBreadcrumb
  }
  if (pathname === '/' || pathname === '/project/home' || pathname === '/project/overview') return 'Tổng quan đồ án'
  if (pathname === '/project/profile-team') return 'Hồ sơ & Thành viên'
  if (pathname === '/project/stages' || pathname === '/project/timeline' || pathname === '/project/review-gates') return 'Thẩm định Chặng 1–3'
  if (pathname === '/project/rubrics' || /^\/(?:supervisor|mentor)\/projects\/\d+(?:\/majors\/\d+)?\/rubrics(?:\/|$)/.test(pathname)) return 'Tiêu chí & Biểu mẫu Khoa'
  if (pathname === '/project/peer-contribution' || pathname === '/project/peer-evaluation') return 'Đánh giá chéo thành viên'
  if (pathname === '/project/final-handover' || pathname === '/project/final-submission') return 'Nộp hồ sơ cuối kỳ'
  if (pathname === '/project/result') return 'Kết quả đánh giá'
  if (pathname === '/project/workspace') return 'Tổng quan đồ án'
  if (pathname === '/project/templates') return 'Tài liệu tham khảo Khoa'
  if (pathname === '/project/agreement') return 'Cam kết làm việc nhóm'
  if (pathname === '/projects/lifecycle') return 'Hồ sơ đồ án'
  if (pathname === '/team') return 'Thành viên nhóm'
  if (pathname === '/team/create') return 'Tạo nhóm đồ án'
  if (pathname === '/topics') return 'Danh mục đề tài'
  if (pathname === '/project/periods') return 'Kỳ đăng ký đồ án'
  if (pathname === '/project/source') return 'Chọn cách đăng ký đồ án'
  if (pathname === '/project/register') return 'Đăng ký đồ án'
  if (pathname === '/project/edit') return 'Chỉnh sửa đề cương'
  if (pathname === '/project/status') return 'Trạng thái duyệt đề cương'
  if (pathname === '/project/supervisor') return 'Chọn giảng viên hướng dẫn'
  if (pathname === '/project/deliverables' || /^\/(?:supervisor|mentor)\/projects\/\d+(?:\/majors\/\d+)?\/deliverables(?:\/|$)/.test(pathname)) return 'Sản phẩm bàn giao'
  if (pathname === '/project/files' || /^\/(?:supervisor|department|mentor)\/projects\/\d+(?:\/majors\/\d+)?\/files(?:\/|$)/.test(pathname)) return 'Tài liệu đồ án'
  if (pathname === '/project/evidence' || /^\/(?:supervisor|department|mentor)\/projects\/\d+(?:\/majors\/\d+)?\/evidence(?:\/|$)/.test(pathname)) return 'Minh chứng thực hiện'
  if (pathname === '/project/contributions' || /^\/(?:supervisor|department|mentor)\/projects\/\d+(?:\/majors\/\d+)?\/contributions(?:\/|$)/.test(pathname)) return 'Thống kê đóng góp nhóm'
  if (/^\/(?:supervisor|department|mentor)\/projects\/\d+(?:\/majors\/\d+)?\/peer-contribution(?:\/|$)/.test(pathname)) return 'Đánh giá chéo thành viên'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/meetings\/new(?:\/|$)/.test(pathname)) return 'Lên lịch họp'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+|review\/projects\/\d+)\/meetings\/\d+\/video(?:\/|$)/.test(pathname)) return 'Phòng họp trực tuyến'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+|review\/projects\/\d+)\/meetings\/\d+(?:\/|$)/.test(pathname)) return 'Chi tiết cuộc họp'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/meetings(?:\/|$)/.test(pathname)) return 'Lịch họp & Biên bản'
  if (/^\/(?:project|supervisor\/projects\/\d+)\/reports\/new(?:\/|$)/.test(pathname)) return 'Soạn báo cáo tuần'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/reports\/\d+(?:\/|$)/.test(pathname)) return 'Chi tiết báo cáo tuần'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/reports(?:\/|$)/.test(pathname)) return 'Báo cáo tiến độ tuần'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/milestones(?:\/[^/]+)?(?:\/|$)/.test(pathname)) return 'Mốc tiến độ & Lịch trình'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/tasks\/\d+(?:\/|$)/.test(pathname)) return 'Chi tiết công việc'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/tasks(?:\/|$)/.test(pathname)) return 'Bảng công việc'
  if (/^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/gantt(?:\/|$)/.test(pathname)) return 'Biểu đồ tiến độ'
  if (pathname === '/project/archive-view' || /^\/(?:supervisor|department)\/projects\/\d+\/archive-view(?:\/|$)/.test(pathname)) return 'Hồ sơ lưu trữ đồ án'
  if (pathname === '/project/ai' || /^\/supervisor\/projects\/\d+\/ai(?:\/|$)/.test(pathname)) return env.aiAdvisoryEnabled || env.aiProgressRiskEnabled ? 'Trợ lý AI & Phân tích' : 'Trang không tồn tại'
  if (pathname === '/academic/assistant') return env.academicAiAssistantEnabled ? 'Trợ lý AI học vụ' : 'Trang không tồn tại'

  // Lecturer
  if (pathname === '/lecturer/inbox' || pathname === '/supervisor/dashboard') return 'Việc cần xử lý'
  if (pathname === '/lecturer/projects' || pathname === '/supervisor/workspace') return 'Đồ án phụ trách'
  if (pathname === '/lecturer/stage-reviews' || pathname === '/review/gate-assignments') return 'Thẩm định Chặng'
  if (pathname === '/lecturer/availability') return 'Lịch làm việc & Lịch bận'
  if (pathname === '/supervisor/profile') return 'Hồ sơ & Định mức'
  if (pathname === '/mentor/workspace') return 'Đồ án phụ trách'
  if (/^\/lecturer\/topics(?:\/\d+)?(?:\/|$)/.test(pathname)) return 'Đề xuất đề tài'
  if (/^\/supervisor\/projects\/\d+\/workspace(?:\/|$)/.test(pathname)) return 'Không gian đồ án'
  if (/^\/supervisor\/projects\/\d+\/progress(?:\/|$)/.test(pathname)) return 'Theo dõi tiến độ'
  if (/^\/supervisor\/projects\/\d+\/result(?:\/|$)/.test(pathname)) return 'Kết quả đồ án'
  if (/^\/mentor\/projects\/\d+\/majors\/\d+\/workspace(?:\/|$)/.test(pathname)) return 'Không gian cố vấn chuyên ngành'
  if (/^\/(?:supervisor|department|mentor)\/projects\/\d+(?:\/majors\/\d+)?\/review-gates(?:\/|$)/.test(pathname)) return 'Thẩm định Chặng 1–3'
  if (/^\/(?:supervisor|department|mentor)\/projects\/\d+(?:\/majors\/\d+)?\/final-submission(?:\/|$)/.test(pathname)) return 'Nộp hồ sơ cuối kỳ'

  // Department
  if (pathname === '/department/control-tower' || pathname === '/department/workspace') return 'Tổng quan bộ môn'
  if (pathname === '/department/students') return 'Sinh viên & Nhóm'
  if (pathname === '/department/student-operations') return 'Nhập sinh viên & Ghép nhóm'
  if (pathname === '/department/student-qualifications') return 'Điều kiện tham gia đồ án'
  if (pathname === '/academic/profile-verifications') return 'Xác minh hồ sơ học vụ'
  if (/^\/department\/students\/\d+(?:\/|$)/.test(pathname)) return 'Chi tiết sinh viên'
  if (pathname.startsWith('/department/supervisors')) return 'Điều phối Giảng viên'
  if (pathname === '/department/academic-setup') return 'Thiết lập quy chế học vụ'
  if (pathname === '/department/stage-reviews') return 'Điều phối Chặng 1–3'
  if (pathname === '/department/council-proposals') return 'Danh sách Hội đồng bảo vệ'
  if (pathname === '/department/projects/progress-matrix') return 'Tiến độ thẩm định Chặng'
  if (pathname === '/department/portfolio') return 'Danh mục đồ án'
  if (pathname === '/department/projects/archived') return 'Kho lưu trữ đồ án'
  if (pathname.startsWith('/department/projects/review')) return 'Duyệt đề cương'
  if (/^\/department\/projects\/\d+\/result(?:\/|$)/.test(pathname)) return 'Kết quả đồ án'
  if (/^\/department\/projects\/\d+\/governance(?:\/|$)/.test(pathname)) return 'Điều phối đồ án'
  if (/^\/department\/projects\/\d+\/final-requirements(?:\/|$)/.test(pathname)) return 'Yêu cầu bàn giao cuối'
  if (/^\/department\/projects\/\d+\/risk(?:\/|$)/.test(pathname)) return env.aiAdvisoryEnabled || env.aiProgressRiskEnabled ? 'Phân tích rủi ro tiến độ' : 'Trang không tồn tại'
  if (pathname.startsWith('/department/topics')) return 'Ngân hàng đề tài mẫu'
  if (pathname === '/department/documents') return 'Tài liệu tham khảo Khoa'
  if (pathname === '/department/milestone-templates') return 'Mẫu cột mốc đồ án'
  if (pathname === '/department/pre-semester-setup') return 'Chuẩn bị đầu kỳ'
  if (pathname === '/department/blueprints') return 'Khung kế hoạch học vụ'
  if (pathname === '/academic') return 'Cấu trúc đào tạo'
  if (pathname === '/academic/governance') return 'Học kỳ & Giai đoạn đồ án'
  if (/^\/academic\/project-periods\/\d+\/policy(?:\/|$)/.test(pathname)) return 'Chính sách kỳ đồ án'
  if (/^\/academic\/project-periods\/\d+\/review-gates(?:\/|$)/.test(pathname) || pathname === '/academic/review-gates') return 'Thiết lập các Chặng thẩm định'
  if (/^\/academic\/project-periods\/\d+\/room-planner(?:\/|$)/.test(pathname)) return 'Xếp phòng & Lịch phiên'
  if (pathname === '/academic/rubrics') return 'Bộ tiêu chí tham khảo'
  if (pathname === '/academic/knowledge') return 'Kho tri thức AI học vụ'

  // Admin
  if (pathname === '/admin/users' || pathname === '/admin/access') return 'Quản trị tài khoản'
  if (pathname === '/admin/organization') return 'Tổ chức & Bộ môn'
  if (pathname === '/admin/semesters') return 'Học kỳ & Cổng FPTU'
  if (pathname === '/admin/audit-security' || pathname === '/admin/access/rbac') return 'Kiểm toán & Quyền'
  if (pathname === '/admin/ai-telemetry') return 'Giám sát tính năng AI'
  if (/^\/admin\/access\/users\/\d+(?:\/|$)/.test(pathname)) return 'Chi tiết tài khoản'

  // Shared
  if (pathname === '/notifications') return 'Thông báo'
  if (pathname === '/calendar') return 'Lịch tổng hợp'
  if (pathname === '/messages' || pathname.startsWith('/messages/')) return 'Tin nhắn'
  if (pathname === '/profile') return 'Hồ sơ tài khoản'
  if (pathname === '/profile/security') return 'Đổi mật khẩu'
  if (pathname === '/forgot-password') return 'Quên mật khẩu'
  if (pathname === '/reset-password') return 'Đặt lại mật khẩu'

  const match = mvpRoutes.find((r) => r.path === pathname)
  if (match) return match.title
  return 'Trang không tồn tại'
}
