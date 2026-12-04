export interface WorkflowErrorFeedback {
  message: string
  retryable: boolean
  nextAction?: 'reload' | 'retry'
  fieldErrors?: Record<string, string>
}

const verifiedErrors: Record<string, WorkflowErrorFeedback> = {
  TASK_ASSIGNEES_LOCKED: {
    message: 'Phân công đã khóa khi công việc chờ nghiệm thu, hoàn thành hoặc đã hủy. Trưởng nhóm hoặc GVHD cần mở lại công việc trước khi điều chỉnh.',
    retryable: false,
  },
  TASK_REOPEN_REASON_REQUIRED: {
    message: 'Cần ghi lý do khi thay đổi công việc đã hoàn thành để lưu lịch sử và kiểm tra ảnh hưởng.',
    retryable: false,
  },
  TASK_DEPENDENCY_IMPACT_PENDING: {
    message: 'Còn ảnh hưởng từ công việc tiền nhiệm chưa được kết luận. Trưởng nhóm hoặc GVHD cần đối chiếu trước khi xác nhận hoàn thành.',
    retryable: false,
  },
  TASK_APPROVAL_MANAGER_REQUIRED: {
    message: 'Chỉ Trưởng nhóm hoặc Giảng viên hướng dẫn chính mới có quyền xác nhận hoàn thành (DONE). Vui lòng chuyển sang Chờ nghiệm thu (IN_REVIEW).',
    retryable: false,
  },
  TASK_CRITERIA_INCOMPLETE: {
    message: 'Cần hoàn thành toàn bộ tiêu chí nghiệm thu của công việc trước khi xác nhận hoàn thành (DONE).',
    retryable: false,
  },
  LEADER_REPLACEMENT_REQUIRED: {
    message: 'Thành viên rút học đang là Trưởng nhóm. Vui lòng chỉ định Trưởng nhóm kế nhiệm trước khi rút học.',
    retryable: false,
  },
  RESULT_ALREADY_EXISTS: {
    message: 'Đồ án đã có kết quả tổng hợp hoặc đã công bố điểm nên không thể mở khóa chỉnh sửa.',
    retryable: false,
  },
  EXECUTION_WINDOW_REQUIRED: {
    message: 'Đồ án chưa có kỳ thực hiện đang mở nên chưa nộp được hạng mục. Liên hệ bộ môn để mở kỳ.',
    retryable: false,
  },
  PROJECT_NOT_ACTIVE: {
    message: 'Đồ án chưa ở trạng thái đang thực hiện. Liên hệ bộ môn để kiểm tra trạng thái trước khi thao tác.',
    retryable: false,
  },
  DELIVERABLE_LOCKED: {
    message: 'Hạng mục đã được chấp nhận hoặc khóa. Xem lịch sử phiên bản hoặc liên hệ giảng viên hướng dẫn.',
    retryable: false,
  },
  DELIVERABLE_DEADLINE_PASSED: {
    message: 'Đã qua hạn nộp của hạng mục. Liên hệ giảng viên hướng dẫn để được hướng dẫn.',
    retryable: false,
  },
  STALE_LATEST_VERSION: {
    message: 'Hạng mục đã có phiên bản mới hơn. Tải lại dữ liệu và đối chiếu trước khi nộp tiếp.',
    retryable: true,
    nextAction: 'reload',
  },
  NOT_LATEST_PENDING_VERSION: {
    message: 'Chỉ phiên bản đang chờ mới nhất mới được đánh giá. Tải lại danh sách phiên bản để đối chiếu.',
    retryable: true,
    nextAction: 'reload',
  },
  MILESTONE_NOT_IN_PROJECT: {
    message: 'Mốc tiến độ đã chọn không thuộc đồ án này. Chọn mốc hợp lệ trước khi lưu.',
    retryable: false,
  },
  MILESTONE_MANAGEMENT_RESTRICTED: {
    message: 'Các mốc đồ án đã được Bộ môn / GVHD thiết lập. Trưởng nhóm sinh viên chỉ có quyền tạo và quản lý công việc trong mốc.',
    retryable: false,
  },
  MILESTONE_OUTSIDE_EXECUTION_WINDOW: {
    message: 'Ngày bắt đầu và hạn hoàn thành của mốc phải nằm trong khung thời gian đợt thực hiện của đồ án.',
    retryable: false,
  },
  TASK_OUTSIDE_EXECUTION_WINDOW: {
    message: 'Thời gian bắt đầu và hạn của công việc phải nằm trong khung thời gian đợt thực hiện của đồ án.',
    retryable: false,
  },
  TASK_OUTSIDE_MILESTONE: {
    message: 'Thời gian công việc phải nằm trong khung ngày bắt đầu và hạn của mốc tiến độ chứa nó.',
    retryable: false,
  },
  PARENT_DATE_CONFLICT: {
    message: 'Khung thời gian mới xung đột với các công việc con hiện có trong mốc. Hãy điều chỉnh lại hạn công việc hoặc mở rộng khung ngày mốc.',
    retryable: false,
  },
  MILESTONE_DEPENDENCY_ORDER_VIOLATION: {
    message: 'Thứ tự ngày của mốc vi phạm phụ thuộc với mốc tiền nhiệm hoặc kế tiếp.',
    retryable: false,
  },
  MILESTONE_DEPENDENCY_CYCLE: {
    message: 'Không thể tạo phụ thuộc vòng giữa các mốc tiến độ.',
    retryable: false,
  },
  DELIVERABLE_HAS_SUBMITTED_HISTORY: {
    message: 'Hạng mục đã có lịch sử nộp, không thể xóa.',
    retryable: false,
  },
  REPORT_NOT_EDITABLE: {
    message: 'Báo cáo đã nộp hoặc được nhận xét, không thể sửa. Xem nội dung đã lưu.',
    retryable: false,
  },
  REPORT_ALREADY_SUBMITTED: {
    message: 'Báo cáo đã được nộp. Xem bản đã khóa trước khi thực hiện thao tác khác.',
    retryable: false,
  },
  REPORT_CYCLE_REQUIRED: {
    message: 'Báo cáo phải gắn với chu kỳ báo cáo. Chọn chu kỳ trước khi nộp.',
    retryable: false,
  },
  REPORT_DEADLINE_PASSED: {
    message: 'Đã qua hạn nộp của chu kỳ này và kỳ học không cho phép nộp muộn. Liên hệ bộ môn để được hướng dẫn.',
    retryable: false,
  },
  REPORT_ALREADY_EXISTS_FOR_CYCLE: {
    message: 'Nhóm đã có báo cáo cho chu kỳ này. Mở báo cáo đã có thay vì tạo bản trùng.',
    retryable: false,
  },
  REPORT_ALREADY_EXISTS_FOR_PERIOD: {
    message: 'Đồ án đã có báo cáo trong khoảng thời gian này. Mở báo cáo đã có hoặc chọn khoảng khác.',
    retryable: false,
  },
  REPORT_FEEDBACK_ON_DRAFT_NOT_ALLOWED: {
    message: 'Báo cáo vẫn là bản nháp. Nhóm cần nộp báo cáo trước khi giảng viên gửi nhận xét.',
    retryable: false,
  },
  STALE_CONCURRENCY_TOKEN: {
    message: 'Báo cáo đã thay đổi. Tải lại trạng thái và đối chiếu trước khi lưu tiếp.',
    retryable: true,
    nextAction: 'reload',
  },
  TASK_DEPENDENCY_BLOCKED: {
    message: 'Công việc chưa thể chuyển trạng thái vì công việc tiền đề vẫn chưa hoàn thành. Mở danh sách công việc liên quan và cập nhật sau khi tiền đề hoàn tất.',
    retryable: false,
    nextAction: 'reload',
  },
  BLOCKER_REASON_TOO_SHORT: {
    message: 'Khi chuyển sang Đang vướng mắc cần nhập lý do cụ thể tối thiểu 15 ký tự.',
    retryable: false,
  },
  RESTRICTED_DELETE: {
    message: 'Không thể xóa công việc lõi gắn với cổng kiểm duyệt (sinh từ Khung kế hoạch học vụ) hoặc công việc đã có dữ liệu lịch sử. Vui lòng giữ lại công việc này.',
    retryable: false,
  },
}

export function workflowErrorFromCode(code?: string): WorkflowErrorFeedback | undefined {
  return code && Object.hasOwn(verifiedErrors, code) ? verifiedErrors[code] : undefined
}
