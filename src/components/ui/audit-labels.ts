import { displayLabel } from './display-label'

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  // Authentication & Accounts
  AUTH_LOGIN: 'Đăng nhập',
  AUTH_LOGIN_SUCCESS: 'Đăng nhập thành công',
  AUTH_LOGIN_FAILED: 'Đăng nhập thất bại',
  AUTH_LOGOUT: 'Đăng xuất',
  AUTH_PASSWORD_CHANGED: 'Đổi mật khẩu',
  AUTH_PASSWORD_RESET: 'Đặt lại mật khẩu',
  AUTH_PASSWORD_RESET_REQUESTED: 'Yêu cầu đặt lại mật khẩu',
  AUTH_PASSWORD_RESET_TOKEN_CREATED: 'Tạo mã đặt lại mật khẩu',
  AUTH_REFRESH_TOKEN_ROTATED: 'Gia hạn phiên đăng nhập',
  ACCOUNT_CREATED: 'Tạo tài khoản',
  ACCOUNT_UPDATED: 'Cập nhật tài khoản',
  ACCOUNT_ACTIVATED: 'Kích hoạt tài khoản',
  ACCOUNT_DEACTIVATED: 'Vô hiệu hóa tài khoản',
  ACCOUNT_BLOCKED: 'Khóa tài khoản',
  ACCOUNT_UNBLOCKED: 'Mở khóa tài khoản',
  ACCOUNT_IMPORTED: 'Nhập lô tài khoản',
  ACCOUNT_ROLE_ASSIGNED: 'Gán vai trò cho tài khoản',
  ACCOUNT_ROLE_REMOVED: 'Gỡ vai trò khỏi tài khoản',
  STUDENT_ACCOUNTS_IMPORTED: 'Nhập danh sách tài khoản sinh viên',
  USER_ACCOUNTS_EXPORTED: 'Xuất danh sách tài khoản',
  USER_CREATED: 'Tạo người dùng',
  USER_UPDATED: 'Cập nhật người dùng',
  USER_STATUS_CHANGED: 'Đổi trạng thái người dùng',
  STUDENT_SELF_ACADEMIC_UPDATED: 'Sinh viên cập nhật hồ sơ học vụ',
  DEPARTMENT_STUDENT_ACADEMIC_UPDATED: 'Khoa cập nhật hồ sơ học vụ sinh viên',
  DEPARTMENT_STUDENTS_EXPORTED: 'Xuất danh sách sinh viên Khoa',
  ACADEMIC_PROFILE_UPDATED: 'Cập nhật hồ sơ học vụ',
  ACADEMIC_PROFILE_SCOPE_UPDATED: 'Cập nhật phạm vi Khoa/Ngành của hồ sơ',
  ACADEMIC_PROFILE_VERIFIED: 'Xác minh hồ sơ học vụ',
  ACADEMIC_PROFILES_BULK_VERIFIED: 'Xác minh hàng loạt hồ sơ học vụ',
  ACADEMIC_PROFILE_REJECTED: 'Yêu cầu bổ sung hồ sơ học vụ',

  // RBAC
  ROLE_PERMISSIONS_UPDATED: 'Cập nhật quyền của vai trò',
  ROLE_CREATED: 'Tạo vai trò',
  ROLE_UPDATED: 'Cập nhật vai trò',
  ROLE_DELETED: 'Xóa vai trò',
  PERMISSION_CREATED: 'Tạo quyền truy cập',
  PERMISSION_UPDATED: 'Cập nhật quyền truy cập',
  PERMISSION_DELETED: 'Xóa quyền truy cập',

  // Academic Blueprint, Pre-Semester, Templates & Specializations
  ACADEMIC_BLUEPRINT_CREATED: 'Tạo Khung kế hoạch học vụ (Blueprint)',
  ACADEMIC_BLUEPRINT_UPDATED: 'Cập nhật Khung kế hoạch học vụ',
  ACADEMIC_BLUEPRINT_APPROVAL_RECORDED: 'Ghi nhận duyệt Khoa cho Khung kế hoạch',
  ACADEMIC_BLUEPRINT_PUBLISHED: 'Công bố Khung kế hoạch học vụ',
  ACADEMIC_BLUEPRINT_APPLIED: 'Áp dụng Khung kế hoạch vào đồ án',
  PRE_SEMESTER_ROLLOVER_APPLIED: 'Chuyển tiếp cấu hình học kỳ mới',
  PRE_SEMESTER_AI_DIFF_CHECKED: 'Rà soát chênh lệch đầu kỳ bằng AI',
  DEPARTMENT_SPECIALIZATION_CREATED: 'Tạo chuyên ngành hẹp của Khoa',
  DEPARTMENT_SPECIALIZATION_UPDATED: 'Cập nhật chuyên ngành hẹp của Khoa',
  MILESTONE_TEMPLATE_CREATED: 'Tạo mẫu mốc tiến độ',
  MILESTONE_TEMPLATE_UPDATED: 'Cập nhật mẫu mốc tiến độ',
  MILESTONE_TEMPLATE_DELETED: 'Xóa mẫu mốc tiến độ',
  MILESTONE_TEMPLATE_VERSION_CREATED: 'Tạo phiên bản mẫu mốc tiến độ',
  MILESTONE_TEMPLATE_VERSION_PUBLISHED: 'Công bố phiên bản mẫu mốc tiến độ',
  MILESTONE_TEMPLATE_ITEM_CREATED: 'Thêm mốc vào mẫu tiến độ',
  MILESTONE_TEMPLATE_ITEM_UPDATED: 'Cập nhật mốc trong mẫu tiến độ',
  MILESTONE_TEMPLATE_ITEM_DELETED: 'Xóa mốc khỏi mẫu tiến độ',
  MILESTONE_TEMPLATE_ASSIGNED: 'Áp dụng mẫu mốc tiến độ',

  // Projects, Teams, Topics & Supervisors
  PROJECT_CREATED: 'Tạo đồ án',
  PROJECT_UPDATED: 'Cập nhật đồ án',
  PROJECT_SUBMITTED: 'Nộp thẩm định đề cương',
  PROJECT_APPROVED: 'Phê duyệt đề cương đồ án',
  PROJECT_REJECTED: 'Từ chối đề cương đồ án',
  PROJECT_DEPARTMENT_DECISION: 'Ghi nhận quyết định thẩm định của Khoa',
  PROJECT_ACTIVATED: 'Kích hoạt đồ án sang Thực hiện (ACTIVE)',
  PROJECT_ARCHIVED: 'Lưu trữ đồ án (ARCHIVED)',
  PROJECT_UNARCHIVED: 'Khôi phục đồ án từ lưu trữ',
  PROJECT_CHECKLIST_PUBLISHED: 'Công bố danh mục kiểm soát đồ án',
  PROJECT_LABEL_CREATED: 'Tạo nhãn công việc cho đồ án',
  ROSTER_MEMBER_WITHDRAWN: 'Ghi nhận sinh viên rút khỏi đồ án',
  SPEC_VERSION_CREATED: 'Tạo phiên bản đặc tả yêu cầu',
  CONTRIBUTION_SNAPSHOT_REBUILT: 'Tính lại tổng hợp đóng góp thành viên',
  SUPERVISOR_ASSIGNED: 'Phân công Giảng viên hướng dẫn',
  SUPERVISOR_REPLACED: 'Thay thế Giảng viên hướng dẫn chính',
  SUPERVISOR_ASSIGNMENT_ENDED: 'Kết thúc phân công hướng dẫn',
  SUPERVISOR_EXPERTISE_UPDATED: 'Cập nhật chuyên môn hướng dẫn của GV',
  TOPIC_SIMILARITY_WARNING: 'Cảnh báo trùng lặp tên đề tài',
  TOPIC_AI_SIMILARITY_CHECKED: 'Đối chiếu tương đồng ý tưởng đề tài bằng AI',

  // Tasks, Review Gates & Q-X-18 Deadline Changes
  TASK_CRITERIA_REPLACED: 'Cập nhật tiêu chí nghiệm thu công việc',
  TASK_CRITERION_TOGGLED: 'Đánh dấu hoàn thành tiêu chí công việc',
  TASK_DEPENDENCY_IMPACT_RESOLVED: 'Xác nhận xử lý tác động phụ thuộc công việc',
  REVIEW_GATE_DECISION_RECORDED: 'Ghi nhận kết quả thẩm định Review Gate',
  REVIEW_GATE_REOPENED: 'Mở lại Cổng kiểm duyệt (Review Gate)',
  GATE_DEADLINE_CHANGE_REQUESTED: 'Gửi đề nghị điều chỉnh hạn Review Gate',
  GATE_DEADLINE_CHANGE_REVIEWED: 'Xử lý đề nghị điều chỉnh hạn Review Gate',
  GATE_DEADLINE_CHANGE_CANCELLED: 'Hủy đề nghị điều chỉnh hạn Review Gate',

  // Pre-Defense Final Lock, Defense V4 & Appeals
  FINAL_LOCK_REQUESTED: 'Nhóm gửi yêu cầu khóa gói bàn giao cuối kỳ (Bước 1)',
  FINAL_LOCK_RETURNED: 'GVHD trả lại gói bàn giao cuối kỳ để chỉnh sửa',
  FINAL_SUBMISSION_LOCKED: 'Khóa chính thức gói bàn giao cuối kỳ (Bước 2)',
  FINAL_SUBMISSION_REOPENED: 'Mở lại gói bàn giao cuối kỳ',
  DEFENSE_ROOM_SCHEDULING_UPDATED: 'Cập nhật cấu hình xếp phòng bảo vệ',
  DEFENSE_SESSION_V4_SCHEDULED: 'Xếp lịch phiên bảo vệ V4',
  DEFENSE_TECH_CHECK_RECORDED: 'Ghi nhận kiểm tra kỹ thuật phiên bảo vệ',
  DEFENSE_STANDBY_SWAPPED: 'Hoán đổi giám khảo dự bị trong hội đồng',
  RESULT_CORRECTION_PUBLISHED: 'Công bố phiên bản điểm sau phúc khảo/đính chính',
  FILE_SCAN_QUARANTINED: 'Cách ly tệp vi phạm kiểm tra bảo mật (QUARANTINED)',

  // Collaboration, Dashboard & AI
  EXPERT_INVITED: 'Mời chuyên gia doanh nghiệp',
  EXPERT_INVITATION_REVOKED: 'Thu hồi lời mời chuyên gia',
  CHAT_CREATED: 'Tạo cuộc trò chuyện',
  CHAT_MESSAGE_SENT: 'Gửi tin nhắn',
  CHAT_MESSAGE_DELETED: 'Xóa tin nhắn',
  CHAT_CONVERTED_TO_TASK: 'Chuyển tin nhắn thành công việc',
  CHAT_CONVERTED_TO_DECISION: 'Chuyển tin nhắn thành quyết định đồ án',
  DASHBOARD_EXPORTED: 'Xuất báo cáo danh mục đồ án',
  ACADEMIC_ASSISTANT_ASKED: 'Hỏi đáp Trợ lý AI',
  ASSISTANT_CONVERSATION_CREATED: 'Tạo hội thoại Trợ lý AI',
  ASSISTANT_CONVERSATION_DELETED: 'Xóa hội thoại Trợ lý AI',
  AI_KNOWLEDGE_EMBEDDINGS_REINDEXED: 'Lập chỉ mục lại vector kho tri thức AI',
  AI_PROJECT_SETUP_APPLIED: 'Áp dụng đề xuất thiết lập đồ án từ AI',
  AI_RUBRIC_SETUP_APPLIED: 'Áp dụng đề xuất bộ tiêu chí Rubric từ AI',
  AI_REVIEW_GATE_SETUP_APPLIED: 'Áp dụng đề xuất mẫu Review Gate từ AI',
  AI_TOPIC_BATCH_SETUP_APPLIED: 'Áp dụng đề xuất danh sách đề tài từ AI',
  AI_COLD_TEMPLATE_SETUP_APPLIED: 'Áp dụng đề xuất mẫu Chấm nguội từ AI',
  AI_MILESTONE_TEMPLATE_SETUP_APPLIED: 'Áp dụng đề xuất mẫu Mốc tiến độ từ AI',
}

const VERB_FALLBACKS: Record<string, string> = {
  CREATED: 'Tạo mới',
  UPDATED: 'Cập nhật',
  DELETED: 'Xóa',
  PUBLISHED: 'Công bố',
  APPROVED: 'Phê duyệt',
  REJECTED: 'Từ chối',
  CANCELLED: 'Hủy',
  LOCKED: 'Khóa',
  UNLOCKED: 'Mở khóa',
  REOPENED: 'Mở lại',
  ASSIGNED: 'Phân công',
  REVOKED: 'Thu hồi',
  SUBMITTED: 'Nộp',
  FINALIZED: 'Chốt',
  ARCHIVED: 'Lưu trữ',
  EXPORTED: 'Xuất dữ liệu',
  IMPORTED: 'Nhập dữ liệu',
  VERIFIED: 'Xác minh',
  RECORDED: 'Ghi nhận',
  REQUESTED: 'Yêu cầu',
  REVIEWED: 'Thẩm định',
}

export function auditActionLabel(code: string | null | undefined): string {
  if (!code) return 'Chưa xác định'
  const normalized = code.trim().toUpperCase()
  if (Object.hasOwn(AUDIT_ACTION_LABELS, normalized)) {
    return AUDIT_ACTION_LABELS[normalized]
  }
  const direct = displayLabel(normalized)
  if (direct !== normalized) return direct

  const parts = normalized.split('_')
  const verb = parts.at(-1)
  if (verb && Object.hasOwn(VERB_FALLBACKS, verb) && parts.length > 1) {
    const subjectKey = parts.slice(0, -1).join('_')
    const subject = displayLabel(subjectKey)
    if (subject !== subjectKey) {
      return `${VERB_FALLBACKS[verb]} ${subject.toLowerCase()}`
    }
  }
  return normalized
}
