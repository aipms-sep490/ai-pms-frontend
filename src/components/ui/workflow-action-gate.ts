import type { WorkflowActionDto } from '../../types/backend'

export type WorkflowActionGateState = 'allowed' | 'denied' | 'loading' | 'unavailable'

const WORKFLOW_REASON_LABELS: Record<string, string> = {
  INVALID_PROJECT_STATE: 'Trạng thái hiện tại của đồ án không còn ở bước cho phép thực hiện thao tác này.',
  PROJECT_NOT_EDITABLE: 'Đồ án hiện không ở trạng thái cho phép chỉnh sửa.',
  PROJECT_NOT_ACTIVE: 'Đồ án chưa ở trạng thái đang thực hiện.',
  PROJECT_NOT_FINAL_SUBMISSION: 'Đồ án chưa ở giai đoạn bàn giao cuối kỳ.',
  LEAD_DEPARTMENT_REVIEWER_REQUIRED: 'Chỉ cán bộ bộ môn chủ trì mới có quyền phê duyệt cuối cùng cho đề cương này.',
  LEAD_DEPARTMENT_REQUIRED: 'Thao tác này thuộc thẩm quyền của bộ môn chủ trì.',
  LEAD_DEPARTMENT_REQUIRED_FOR_PUBLICATION: 'Chỉ bộ môn chủ trì mới có quyền công bố kết quả.',
  PARTICIPATING_DEPARTMENTS_NOT_ALL_APPROVED: 'Cần tất cả bộ môn tham gia đồng ý trước khi phê duyệt cuối.',
  DEPARTMENT_DECISION_REQUIRED: 'Còn bộ môn tham gia chưa ghi nhận quyết định thẩm định.',
  SUPERVISOR_NOT_CONFIRMED: 'Chưa có GVHD chính xác nhận hướng dẫn.',
  MENTOR_NOT_CONFIRMED: 'Còn chuyên ngành chưa có Mentor chuyên ngành xác nhận.',
  SUPERVISOR_SELECTION_STATE_INVALID: 'Trạng thái hiện tại của đồ án không mở vị trí mời giảng viên.',
  SUPERVISOR_SELECTION_POLICY_UNAVAILABLE: 'Chính sách chọn giảng viên hướng dẫn của học kỳ chưa được cấu hình đầy đủ.',
  WORKING_AGREEMENT_MISSING: 'Nhóm chưa có cam kết làm việc đang áp dụng.',
  WORKING_AGREEMENT_ROSTER_CHANGED: 'Thành viên nhóm đã thay đổi, cần cập nhật lại cam kết làm việc.',
  WORKING_AGREEMENT_INCOMPLETE: 'Chưa đủ thành viên nhóm xác nhận cam kết làm việc.',
  WORKING_AGREEMENT_POLICY_NOT_LOCKED: 'Chính sách cam kết làm việc của kỳ học chưa được khóa.',
  PROPOSAL_FIELDS_REQUIRED: 'Cần bổ sung đầy đủ tên đề tài, bài toán, mục tiêu và kết quả dự kiến.',
  PROPOSAL_TAGS_REQUIRED: 'Cần bổ sung lĩnh vực, công nghệ và từ khóa cho đề cương.',
  PROJECT_MAJORS_REQUIRED: 'Cần chọn đầy đủ chuyên ngành của đồ án.',
  PROJECT_MAJOR_SCOPE_MISMATCH: 'Chuyên ngành của đồ án chưa khớp phạm vi học vụ đã đăng ký của nhóm.',
  PROJECT_MANAGER_REQUIRED: 'Thao tác này cần trưởng nhóm hoặc GVHD chính thực hiện.',
  MILESTONE_MANAGEMENT_RESTRICTED: 'Các mốc đồ án do Bộ môn / GVHD chính thiết lập. Trưởng nhóm sinh viên chỉ được quản lý công việc trong mốc.',
  TEAM_LEADER_REQUIRED: 'Chỉ trưởng nhóm hiện tại mới được thực hiện thao tác này.',
  LEADER_REQUIRED: 'Chỉ trưởng nhóm hiện tại mới được thực hiện thao tác này.',
  ACTIVE_TEAM_MEMBER_REQUIRED: 'Cần là thành viên đang hoạt động của nhóm.',
  NOT_PROJECT_MEMBER: 'Bạn không phải thành viên của đồ án này.',
  ACADEMIC_SCOPE_UNKNOWN_OR_INACTIVE: 'Phạm vi học vụ chưa hợp lệ hoặc đã ngừng hoạt động.',
  ACADEMIC_SCOPE_INACTIVE: 'Phạm vi học vụ đã ngừng hoạt động.',
  SEMESTER_CLOSED: 'Học kỳ áp dụng đã đóng.',
  PERIOD_INACTIVE: 'Đợt học vụ áp dụng không còn hoạt động.',
  WINDOW_NOT_STARTED: 'Đợt thực hiện chưa đến thời gian mở.',
  WINDOW_CLOSED: 'Đợt thực hiện đã hết hạn.',
  FINAL_PACKAGE_REQUIRED: 'Cần gói bàn giao cuối kỳ đã khóa trước khi tiếp tục.',
  PUBLISHED_SCHEME_REQUIRED: 'Cần phương án chấm đã công bố phù hợp cho học kỳ.',
  EVALUATION_WINDOW_CLOSED: 'Hiện chưa có đợt chấm đang mở phù hợp.',
  MISSING_EVALUATOR: 'Còn cấu phần chấm chưa được phân công giảng viên chấm.',
  MISSING_FINAL_EVALUATION: 'Chưa có đủ phiếu đánh giá đã chốt để công bố kết quả.',
  RESULT_NOT_READY: 'Kết quả đánh giá chưa đủ điều kiện để công bố.',
  RESULT_PUBLICATION_FORBIDDEN: 'Tài khoản hiện tại không có quyền công bố kết quả.',
  ARCHIVE_NOT_ALLOWED: 'Đồ án chưa đáp ứng đủ điều kiện để lưu trữ.',
  PROJECT_NOT_COMPLETED: 'Chỉ có thể lưu trữ khi đồ án đã ở trạng thái hoàn thành.',
  FINAL_RESULT_NOT_PUBLISHED: 'Cần công bố kết quả chính thức trước khi lưu trữ đồ án.',
  UNRESOLVED_APPEALS: 'Đồ án còn đơn phúc khảo chưa xử lý xong nên chưa thể lưu trữ.',
  OPEN_APPEALS_EXIST: 'Đồ án còn đơn phúc khảo đang mở nên chưa thể lưu trữ.',
  APPEAL_WINDOWS_OPEN: 'Vẫn còn cửa sổ phúc khảo đang mở nên chưa thể lưu trữ.',
  APPEALS_PENDING: 'Vẫn còn đơn phúc khảo đang chờ xử lý nên chưa thể lưu trữ.',
  STUDENT_RESULTS_MISSING: 'Chưa công bố đầy đủ kết quả cá nhân của tất cả sinh viên trong nhóm.',
  ARCHIVE_REASON_REQUIRED: 'Cần cung cấp lý do trước khi lưu trữ đồ án.',

  // V5.2 Workflow blockers
  INDIVIDUAL_PROCESS_SCORE_MISSING: 'Chưa hoàn tất điều kiện Chặng 1–3 cho toàn bộ thành viên.',
  COMPONENT_EVALUATIONS_INCOMPLETE: 'Còn cấu phần đánh giá chưa hoàn tất.',
  MISSING_COMPONENT_EVALUATIONS: 'Còn cấu phần đánh giá chưa có hồ sơ hoàn tất.',
  SCHEME_NOT_PUBLISHED: 'Bộ tiêu chí áp dụng chưa ở trạng thái Đã công bố.',
  SCHEME_POLICY_NOT_OFFICIAL: 'Cấu hình đánh giá đang ở chế độ nháp; cần bản chính thức để áp dụng.',
  PROVISIONAL_SCHEME_CANNOT_PUBLISH: 'Bản tạm tính chưa thể dùng để công bố chính thức.',
  STUDENT_NOT_IN_SCHEME_SCOPE: 'Còn sinh viên trong nhóm chưa khớp phạm vi chuyên ngành.',
  RESULT_ALREADY_PUBLISHED: 'Kết quả học vụ cho đồ án này đã được công bố trước đó.',
  PROJECT_RESULT_REQUIRED_FIRST: 'Cần hoàn tất xác nhận cấp Đồ án trước khi cập nhật từng sinh viên.',
  DEFENSE_ABSENCE_CONFLICT: 'Có xung đột trạng thái vắng mặt bảo vệ cần kiểm tra lại.',
  COLD_EVALUATIONS_INCOMPLETE: 'Hồ sơ bàn giao cuối kỳ chưa hoàn tất xác nhận theo yêu cầu.',
  DEFENSE_EVALUATIONS_INCOMPLETE: 'Hồ sơ Bảo vệ hội đồng chưa hoàn tất theo yêu cầu.',
  INTEGRATION_COMPONENT_INCOMPLETE: 'Chưa hoàn tất đầu ra Tích hợp liên ngành theo yêu cầu.',
  COMMITTEE_NOT_READY: 'Hội đồng bảo vệ chưa đủ điều kiện hoặc chưa được cấu hình đầy đủ.',
  DISCREPANCY_UNRESOLVED: 'Còn nội dung cần rà soát lại giữa các thành viên hội đồng.',

  // Final handover & Stage review blockers
  COLD_PACKAGE_ALREADY_LOCKED: 'Hồ sơ bàn giao cuối kỳ đã được xác nhận chính thức.',
  COLD_PACKAGE_NOT_OPEN: 'Hồ sơ bàn giao cuối kỳ hiện không ở trạng thái mở để cập nhật.',
  COLD_REPORT_REQUIRED: 'Còn tài liệu bàn giao bắt buộc chưa được nộp.',
  COLD_REPORT_MISSING: 'Còn hạng mục bàn giao bắt buộc chưa tải lên tệp.',
  COLD_REPORT_NOT_SUBMITTED: 'Còn tài liệu bàn giao đang ở trạng thái bản nháp, chưa bấm nộp.',
  COLD_REPORT_QUARANTINED: 'Có tệp đính kèm không đạt kiểm tra bảo mật, cần tải lên tệp thay thế hợp lệ.',
  COLD_DEADLINE_PASSED: 'Đã quá hạn nộp hồ sơ bàn giao cuối kỳ.',
  GATE_3_NOT_PASSED: 'Đồ án chưa hoàn tất Chặng 3 (Đạt điều kiện bảo vệ).',
  COLD_TEMPLATE_NOT_PUBLISHED: 'Khoa chưa công bố danh mục tài liệu bàn giao cho học kỳ này.',
  BOX_VOTING_INCOMPLETE: 'Nhóm chưa hoàn tất Đánh giá chéo nội bộ Mốc 4.',
  MENTOR_REVIEW_PENDING: 'Đang chờ Cố vấn Marketing kiểm tra phần Marketing trước khi GVHD chính xác nhận.',
}

const RAW_CODE_PATTERN = /^[A-Z][A-Z0-9_]+(?::.+)?$/

export function humanizeWorkflowReason(reason: string): string {
  const trimmed = reason.trim()
  if (!trimmed) return trimmed
  const sepIndex = trimmed.indexOf(':')
  const baseCode = sepIndex >= 0 ? trimmed.slice(0, sepIndex) : trimmed
  const suffix = sepIndex >= 0 ? trimmed.slice(sepIndex + 1).trim() : ''

  if (baseCode === 'INDIVIDUAL_PROCESS_SCORE_MISSING' && suffix) {
    return `Chưa hoàn tất điều kiện đánh giá Chặng cho ${suffix}.`
  }
  if ((baseCode === 'COLD_REPORT_REQUIRED' || baseCode === 'COLD_REPORT_MISSING') && suffix) {
    return `Còn thiếu tài liệu bàn giao bắt buộc: ${suffix}.`
  }
  if (Object.hasOwn(WORKFLOW_REASON_LABELS, baseCode)) {
    return suffix && !/^[A-Z0-9_]+$/.test(suffix)
      ? `${WORKFLOW_REASON_LABELS[baseCode]} (${suffix})`
      : WORKFLOW_REASON_LABELS[baseCode]
  }
  if (RAW_CODE_PATTERN.test(trimmed)) {
    return 'Điều kiện nghiệp vụ hiện chưa đáp ứng để thực hiện thao tác này.'
  }
  return trimmed
}

export function resolveWorkflowActionGate(actions: readonly WorkflowActionDto[] | null, code: string, status: 'ready' | 'loading' | 'unknown' | 'unavailable'): { state: WorkflowActionGateState; reasons: readonly string[] } {
  if (status === 'loading' || status === 'unknown') return { state: 'loading', reasons: [] }
  if (status === 'unavailable' || !actions) return { state: 'unavailable', reasons: [] }
  const action = actions.find((item) => item.code === code)
  if (!action || !action.allowed) return { state: 'denied', reasons: action?.reasons ?? [] }
  return { state: 'allowed', reasons: [] }
}
