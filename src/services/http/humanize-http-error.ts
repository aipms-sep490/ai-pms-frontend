import { HttpError } from './http-client'

/**
 * Canonical Vietnamese messages for all 128 backend WorkflowErrorCodes
 * plus extended domain problem codes (MAP-06 / STG-13).
 */
export const ERROR_CODE_MAP: Record<string, string> = {
  // Core evaluation, locking & task workflow
  FINAL_PACKAGE_REQUIRED: 'Cần có gói bàn giao cuối kỳ (Final Submission) đã khóa trước khi tiếp tục.',
  EVALUATION_WINDOW_CLOSED: 'Đợt đánh giá hiện chưa mở hoặc đã hết thời gian chấm điểm.',
  PUBLISHED_RUBRIC_REQUIRED: 'Chưa có bộ tiêu chí đánh giá (Rubric) ở trạng thái Đã công bố phù hợp với học kỳ.',
  EVALUATOR_INELIGIBLE: 'Giảng viên không đủ điều kiện hoặc không thuộc chuyên ngành phù hợp để chấm thành phần này.',
  SUPERVISOR_REQUIRED: 'Đồ án cần có Giảng viên hướng dẫn chính đang hoạt động trước khi thực hiện thao tác này.',
  STALE_CONCURRENCY_TOKEN: 'Dữ liệu vừa được cập nhật bởi người khác. Vui lòng tải lại trang để lấy bản mới nhất rồi thử lại.',
  AVATAR_VERSION_CONFLICT: 'Dữ liệu vừa được cập nhật bởi người khác. Vui lòng tải lại trang để lấy bản mới nhất rồi thử lại.',
  PERIOD_CALENDAR_STALE: 'Lịch làm việc vừa được cập nhật bởi người khác. Vui lòng tải lại trang để lấy bản mới nhất rồi thử lại.',
  LOW_RATING_COMMENT_REQUIRED: 'Khi đánh giá đồng đẳng từ 2/5 sao trở xuống, bắt buộc nhập lý do khách quan tối thiểu 30 ký tự.',
  FINALIZED_ASSIGNMENT: 'Phiếu đánh giá này đã được chốt chính thức (FINALIZED) nên không thể chỉnh sửa thêm.',
  ARCHIVE_NOT_ALLOWED: 'Đồ án chưa đủ điều kiện lưu trữ (cần hoàn thành, đã công bố kết quả và không còn đơn phúc khảo đang mở).',
  TASK_DEPENDENCY_BLOCKED: 'Công việc này đang bị chặn bởi một công việc phụ thuộc chưa hoàn thành.',
  TASK_ASSIGNEES_LOCKED: 'Danh sách người phụ trách công việc đã bị khóa theo trạng thái hiện tại.',
  TASK_REOPEN_REASON_REQUIRED: 'Vui lòng nhập lý do rõ ràng trước khi mở lại công việc đã hoàn thành.',
  TASK_DEPENDENCY_IMPACT_PENDING: 'Công việc phụ thuộc vừa bị mở lại; cần xác nhận đánh giá tác động trước khi tiếp tục.',

  // Deliverables
  EXECUTION_WINDOW_REQUIRED: 'Chưa có đợt Thực hiện (EXECUTION) đang mở hợp lệ cho học kỳ này.',
  PROJECT_NOT_ACTIVE: 'Đồ án chưa chuyển sang trạng thái Đang thực hiện (ACTIVE) nên chưa thể thực hiện thao tác này.',
  DELIVERABLE_LOCKED: 'Hạng mục bàn giao này đã bị khóa nên không thể chỉnh sửa hoặc tải lên phiên bản mới.',
  DELIVERABLE_DEADLINE_PASSED: 'Đã quá hạn nộp của hạng mục bàn giao này.',
  STALE_LATEST_VERSION: 'Phiên bản mới nhất của hạng mục đã thay đổi. Vui lòng tải lại để xem bản cập nhật.',
  NOT_LATEST_PENDING_VERSION: 'Chỉ có thể thẩm định hoặc phản hồi trên phiên bản chờ duyệt mới nhất.',
  MILESTONE_NOT_IN_PROJECT: 'Mốc tiến độ đã chọn không thuộc đồ án hiện tại.',
  DELIVERABLE_HAS_SUBMITTED_HISTORY: 'Hạng mục bàn giao đã phát sinh lịch sử nộp bài nên không thể xóa.',

  // Milestones, Tasks & Execution Window
  TASK_OUTSIDE_MILESTONE: 'Thời hạn công việc nằm ngoài khoảng thời gian của Mốc tiến độ tương ứng.',
  TASK_OUTSIDE_EXECUTION_WINDOW: 'Thời hạn công việc nằm ngoài khoảng thời gian của đợt Thực hiện đồ án.',
  MILESTONE_OUTSIDE_EXECUTION_WINDOW: 'Khoảng thời gian của Mốc tiến độ nằm ngoài đợt Thực hiện đồ án.',
  PARENT_DATE_CONFLICT: 'Ngày của công việc hoặc mốc cha xung đột với các mục con bên trong.',
  MILESTONE_DEPENDENCY_CYCLE: 'Phát hiện vòng lặp phụ thuộc giữa các mốc tiến độ.',
  MILESTONE_DEPENDENCY_ORDER_VIOLATION: 'Ngày bắt đầu mốc sau không hợp lệ so với hạn hoàn thành mốc phụ thuộc trước.',
  MILESTONE_DEPENDENCY_NOT_SELF: 'Một mốc tiến độ không thể tự phụ thuộc vào chính nó.',
  MILESTONE_DEPENDENCY_SAME_PROJECT: 'Chỉ có thể thiết lập phụ thuộc giữa các mốc trong cùng một đồ án.',
  REPORT_DEADLINE_INVALID: 'Hạn nộp báo cáo tiến độ không hợp lệ so với khoảng thời gian của kỳ báo cáo.',

  // Progress Reports
  REPORT_ALREADY_EXISTS_FOR_CYCLE: 'Đã tồn tại báo cáo tiến độ cho chu kỳ này.',
  REPORT_ALREADY_EXISTS_FOR_PERIOD: 'Đã tồn tại báo cáo tiến độ cho kỳ báo cáo này.',
  REPORT_NOT_EDITABLE: 'Báo cáo tiến độ đã nộp hoặc đã khóa nên không thể chỉnh sửa.',
  REPORT_ALREADY_SUBMITTED: 'Báo cáo tiến độ này đã được nộp trước đó.',
  REPORT_CYCLE_REQUIRED: 'Vui lòng chọn kỳ/chu kỳ báo cáo tiến độ hợp lệ.',
  REPORT_DEADLINE_PASSED: 'Đã quá hạn nộp báo cáo tiến độ của kỳ này.',
  REPORT_FEEDBACK_ON_DRAFT_NOT_ALLOWED: 'Chỉ có thể ghi nhận xét cho báo cáo tiến độ đã được nhóm nộp.',

  // Core V5.2 Security, Governance & Academic Invariants
  EVALUATOR_ROLE_CONFLICT: 'Xung đột vai trò: GVHD chính hoặc Cố vấn chuyên ngành của đồ án không thể đồng thời làm giảng viên Phản biện Chặng hay thành viên Hội đồng bảo vệ.',
  SUPERVISOR_ROLE_CONFLICT: 'Xung đột vai trò hướng dẫn: Giảng viên đã tham gia vai trò phản biện độc lập hoặc không thể kiêm nhiệm vị trí này trên cùng đồ án.',
  MEMBER_MAJOR_NOT_ALLOWED: 'Chuyên ngành của sinh viên không nằm trong danh sách ngành được phép của nhóm/đồ án.',
  PROJECT_MODE_NOT_ALLOWED_BY_PERIOD: 'Đợt đăng ký hiện tại không mở phương thức đồ án (Đơn ngành / Liên ngành) này.',
  STUDENT_ALREADY_IN_TEAM: 'Sinh viên này đã là thành viên của một nhóm đồ án khác trong cùng học kỳ.',
  INVALID_ACADEMIC_SCOPE: 'Phạm vi học vụ (Khoa chủ trì, Khoa phối hợp hoặc Chuyên ngành) không hợp lệ.',
  ASSIGNMENT_REVOKED: 'Phân công của bạn đã bị thu hồi hoặc hết hiệu lực. Dữ liệu đang nhập vẫn được giữ lại để đối chiếu.',
  SCOPE_ACCESS_DENIED: 'Tài nguyên này nằm ngoài phạm vi Khoa, Chuyên ngành hoặc phân công được cấp quyền của bạn.',
  REGISTRATION_WINDOW_CLOSED: 'Đợt đăng ký nhóm và đề tài đã đóng nên không thể thay đổi đội hình hoặc tạo đề cương mới.',
  INCOMPLETE_SCORES: 'Còn tiêu chí chưa hoàn tất đánh giá. Vui lòng rà soát đầy đủ trước khi gửi.',
  RESTRICTED_DELETE: 'Không thể xóa mục lõi bắt buộc gắn với Chặng đánh giá hoặc dữ liệu đã phát sinh lịch sử. Vui lòng giữ lại mục này.',
  GATE_3_NOT_PASSED: 'Đồ án chưa hoàn tất Chặng 3 (Đạt điều kiện bảo vệ) nên chưa thể xác nhận phiên bản cuối.',
  BLUEPRINT_NOT_PUBLISHED: 'Học kỳ chưa có Khung kế hoạch học vụ ở trạng thái Đã công bố cho mô hình đồ án này. Vui lòng công bố trước khi tiếp tục.',
  PERIOD_CALENDAR_NOT_CONFIGURED: 'Học kỳ chưa cấu hình Lịch làm việc và Ngày nghỉ lễ (PeriodCalendar) cho đợt Đăng ký/Thực hiện. Vui lòng thiết lập lịch trước khi mở đợt.',
  IMMUTABLE_VERSION: 'Bản ghi hoặc phiên bản này đã được công bố/chốt bất biến nên không thể chỉnh sửa trực tiếp. Hãy bấm "Nhân bản" hoặc tạo phiên bản mới nếu cần cập nhật.',
  IDEMPOTENCY_CONFLICT: 'Yêu cầu gửi trùng khóa chống lặp với dữ liệu khác. Vui lòng tải lại trạng thái mới nhất rồi thử lại.',
  STALE_EVIDENCE_VERSION: 'Phiên bản minh chứng hoặc hồ sơ Chặng đánh giá đã thay đổi. Vui lòng tải lại trước khi xác minh.',
  INTEGRATION_DELIVERABLE_REQUIRED: 'Đồ án liên ngành CNTT – Marketing bắt buộc phải khai báo ít nhất 1 đầu ra tích hợp dùng chung theo quy chế.',
  ATTRIBUTION_LIMITS_REQUIRED: 'Đồ án có ngành Marketing bắt buộc ghi rõ giới hạn đo lường dữ liệu và phạm vi không chạy quảng cáo trả phí theo quy chế.',
  STALE_REVIEW_ROUND: 'Vòng phản biện đã chuyển sang lượt mới. Vui lòng tải lại trang để cập nhật gói hồ sơ hiện hành.',
  EVIDENCE_REQUIRED: 'Cần đính kèm đầy đủ minh chứng bắt buộc trước khi thực hiện bước này.',
  CIRCULAR_DEPENDENCY: 'Phát hiện quan hệ phụ thuộc vòng tròn giữa các hạng mục.',
  INVALID_INITIAL_STATUS: 'Trạng thái khởi tạo không hợp lệ cho đối tượng này.',
  REPORT_LOCKED: 'Báo cáo đã bị khóa và không thể chỉnh sửa thêm.',
  ACADEMIC_PROFILE_LOCKED: 'Hồ sơ học vụ đã được xác minh và khóa. Vui lòng liên hệ Cán bộ Khoa nếu cần đính chính.',
  INVALID_SPECIALIZATION_FOR_SCOPE: 'Chuyên ngành hẹp không khớp với chuyên ngành chính đã chọn.',
  SELF_EVALUATION_FORBIDDEN: 'Không thể tự đánh giá chính mình trong phiếu Đánh giá chéo nội bộ.',
  INVALID_CATEGORY_FOR_MAJOR: 'Danh mục đề tài không thuộc phạm vi chuyên ngành được chọn.',
  UNRESOLVED_CRITICAL_COMMENTS: 'Còn nhận xét mức nghiêm trọng chưa được giải quyết nên chưa thể hoàn tất.',
  COLD_WINDOW_NOT_COMPLETED: 'Chưa hoàn tất giai đoạn xác nhận hồ sơ bàn giao cuối kỳ.',
  COUNCIL_QUORUM_UNMET: 'Hội đồng bảo vệ chưa đủ số lượng thành viên tối thiểu (quorum) hoặc thiếu chuyên ngành bắt buộc.',
  SCHEDULE_CONFLICT: 'Phát hiện trùng lịch phòng, giảng viên hoặc nhóm sinh viên trong khung giờ đã chọn.',
  RATE_LIMITED: 'Bạn gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng đợi ít phút rồi thử lại.',
  FILE_QUARANTINED: 'Tệp không vượt qua kiểm tra bảo mật (bị cách ly do sai định dạng, chứa macro hoặc nén bất thường).',
  AI_FEATURE_DISABLED: 'Tính năng AI này hiện đang được tắt trên cấu hình môi trường hiện tại.',
  AI_DAILY_QUOTA_EXCEEDED: 'Bạn đã dùng hết hạn mức sử dụng AI trong ngày. Vui lòng thử lại vào ngày mai.',
  RBAC_PERMISSION_MATRIX_READ_ONLY: 'Ma trận phân quyền hệ thống hiện đang ở chế độ chỉ đọc để đảm bảo an toàn.',
  ROLE_COMBINATION_CONFLICT: 'Tổ hợp vai trò được chọn xung đột theo quy chế bảo mật (ví dụ: không thể vừa là Sinh viên vừa là Giảng viên/Cán bộ).',
  ADMIN_NOT_ACADEMIC_AUTHORITY: 'Tài khoản quản trị hệ thống (chưa có vai trò Cán bộ Khoa) không thể thực hiện thao tác nghiệp vụ học vụ này.',
  ACTIVE_OBLIGATIONS_ACKNOWLEDGEMENT_REQUIRED: 'Tài khoản đang có nghĩa vụ học vụ hoạt động; cần xác nhận cam kết xử lý trước khi khóa tài khoản.',
  STUDENT_IDENTITY_LOCKED: 'Thông tin định danh sinh viên (Họ tên, MSSV, Chuyên ngành) đã bị khóa; chỉ Cán bộ/Quản trị viên mới có quyền đính chính.',
  STUDENT_IN_ACTIVE_PROJECT: 'Sinh viên đang tham gia một đồ án hoạt động nên không thể thay đổi chuyên ngành hoặc hồ sơ học vụ lúc này.',
  INVALID_QUALIFICATION_TYPE: 'Loại chứng chỉ/điều kiện tham gia không hợp lệ với ngành học của sinh viên.',
  QUALIFICATION_ALREADY_VERIFIED: 'Điều kiện tham gia đồ án của sinh viên này đã được xác minh trước đó.',
  STUDENT_OUTSIDE_DEPARTMENT: 'Sinh viên này thuộc phạm vi quản lý của Khoa khác.',
  PERIOD_SHRINK_CONFLICTS_WITH_USAGE: 'Không thể thu hẹp thời gian kỳ học vụ vì đã có mốc hoặc Chặng nằm ngoài khoảng mới.',
  APPROVAL_REFERENCE_REQUIRED: 'Vui lòng nhập Số quyết định / mã phê duyệt trước khi công bố phương án đánh giá chính thức.',
  GATE_REQUIREMENTS_REQUIRED: 'Mỗi Chặng đánh giá cần có ít nhất 1 yêu cầu minh chứng bắt buộc.',
  TEAM_MANUAL_LOCK_DISABLED: 'Chức năng khóa nhóm thủ công đã tắt; đội hình sẽ tự động khóa theo mốc đóng đợt đăng ký.',
  TEAM_HAS_ACTIVE_PROJECT: 'Nhóm đã có đồ án đang thực hiện nên không thể giải tán hoặc thay đổi đội hình.',
  PRIMARY_SUPERVISOR_REPLACE_REQUIRED: 'Đồ án đã có GVHD chính; vui lòng dùng thao tác thay thế GVHD chính thay vì gán mới trùng lặp.',
  SUPERVISOR_CAPACITY_FULL: 'Giảng viên đã đạt hạn mức số đồ án hướng dẫn tối đa trong học kỳ này.',
  MAX_PENDING_SUPERVISOR_REQUESTS_REACHED: 'Nhóm đã đạt số lượng lời mời hướng dẫn đang chờ phản hồi tối đa.',
  TRACK_MODE_MISMATCH: 'Mô hình đồ án (Đơn ngành CNTT / Đơn ngành Marketing / Liên ngành) không khớp với cơ cấu chuyên ngành của nhóm.',
  TOPIC_CAPACITY_FULL: 'Đề tài này đã đạt số lượng nhóm đăng ký tối đa.',
  PUBLISHED_TOPIC_TITLE_LOCKED: 'Tên đề tài lấy từ Danh mục đã công bố của Khoa được cố định và không thể tự ý đổi tên.',
  OVERRIDE_REASON_TOO_SHORT: 'Lý do quyết định vượt cấp của Khoa chủ trì quá ngắn; vui lòng ghi rõ căn cứ chuyên môn.',
  LEAD_OVERRIDE_SLA_NOT_ELAPSED: 'Chưa hết thời hạn chờ phối hợp liên khoa nên Khoa chủ trì chưa thể kích hoạt quyết định vượt cấp.',
  SUPERVISION_INCOMPLETE: 'Đồ án chưa đủ GVHD chính và/hoặc Cố vấn chuyên ngành theo yêu cầu.',
  REASON_REQUIRED: 'Vui lòng nhập lý do đầy đủ trước khi xác nhận thao tác.',
  ACTION_ITEM_TERMINAL_LOCKED: 'Đầu việc cuộc họp đã ở trạng thái kết thúc và bị khóa chỉnh sửa.',
  MEETING_NOTES_LOCKED: 'Biên bản cuộc họp đã được khóa nên không thể chỉnh sửa nội dung.',
  GATE_MAJOR_REVIEWER_LIMIT: 'Đã vượt quá số lượng giảng viên phản biện cho phép trên chuyên ngành này tại Chặng đánh giá.',
  GATE_REVIEW_PANEL_REQUIRED: 'Chặng đánh giá chưa được phân công đủ giảng viên phản biện theo yêu cầu.',
  USE_OVERRIDE_OR_ROUND_DECISION: 'Chặng có nhiều phản biện; vui lòng ghi nhận quyết định theo từng phản biện hoặc dùng quy trình chốt vòng.',
  GATE_IMMUTABLE_LOCKED: 'Chặng đánh giá đã chốt kết quả cuối cùng nên không thể chỉnh sửa.',
  GATE_NOT_IN_REVIEW: 'Chặng đánh giá hiện không ở trạng thái cho phép nộp phản biện. Vui lòng kiểm tra xem nhóm đã gửi hồ sơ hay Chặng đã chốt chưa.',
  GATE_NOT_PASSED: 'Chặng đánh giá trước đó chưa đạt nên chưa thể mở hoặc thực hiện bước kế tiếp.',
  GATE_DEADLINE_CHANGE_CLOSED: 'Yêu cầu đổi hạn Chặng này đã được xử lý hoặc đã đóng nên không thể thao tác thêm.',
  DUPLICATE_PENDING_DEADLINE_REQUEST: 'Chặng đánh giá này đã có một đề nghị đổi hạn đang chờ Khoa chủ trì xem xét.',
  GATE_WINDOW_CLOSED: 'Đã đóng cửa sổ nộp hoặc phản biện của Chặng đánh giá này.',
  INDIVIDUAL_PROCESS_MANAGED_BY_SUPERVISOR: 'Tiến độ Chặng 1–3 do GVHD chính theo dõi trực tiếp, không phân công giám khảo ngoài.',
  PRIMARY_SUPERVISOR_REQUIRED: 'Đồ án cần có GVHD chính trước khi thực hiện bước này.',
  LEGACY_ONE_STEP_FINAL_LOCK_DISABLED: 'Hệ thống áp dụng quy trình xác nhận nhiều bước trước khi nộp bài chính thức lên EduNext.',
  FINAL_LOCK_PENDING: 'Hồ sơ bàn giao cuối kỳ đang chờ xác nhận phiên bản cuối.',
  EVALUATION_ALREADY_STARTED: 'Đồ án đã chuyển sang giai đoạn bảo vệ nên không thể mở lại hồ sơ bàn giao.',
  COLD_PACKAGE_REQUIRED: 'Cần xác nhận phiên bản cuối của hồ sơ bàn giao cuối kỳ trước khi tiếp tục.',
  COLD_PACKAGE_INCOMPLETE: 'Hồ sơ bàn giao cuối kỳ chưa hoàn tất đầy đủ các mục bắt buộc theo chuyên ngành.',
  BOX_VOTING_INCOMPLETE: 'Nhóm chưa hoàn tất Đánh giá chéo nội bộ trước khi gửi xác nhận phiên bản cuối.',
  MENTOR_REVIEW_PENDING: 'Đang chờ Cố vấn chuyên ngành kiểm tra trước khi GVHD chính xác nhận.',
  DEFENSE_COMMITTEE_REQUIRED: 'Cần lập đề xuất Hội đồng bảo vệ trước khi xếp lịch bảo vệ.',
  DEFENSE_ROOM_SCHEDULING_DISABLED: 'Phân hệ xếp phòng bảo vệ đang tắt trên môi trường hiện tại.',
  DEFENSE_NON_WORKING_DAY: 'Ngày đã chọn là ngày nghỉ/cuối tuần, không thuộc lịch làm việc tổ chức bảo vệ.',
  DEFENSE_ROOM_CAPACITY: 'Sức chứa phòng họp không đáp ứng yêu cầu của phiên bảo vệ.',
  DEFENSE_ALREADY_SCHEDULED: 'Đồ án này đã được xếp lịch bảo vệ trước đó.',
  CHANGE_REQUEST_WINDOW_EXPIRED: 'Đã quá mốc thời hạn tối thiểu 24 giờ trước giờ bảo vệ nên không thể gửi đề xuất đổi lịch.',
  APPEAL_PROCESS_20_NO_EXTERNAL_REVIEWER: 'Đề nghị rà soát hồ sơ thuộc thẩm quyền GVHD chính và Khoa chủ trì xử lý.',
  DEFENSE_ABSENCE_NOT_FOUND: 'Không tìm thấy bản ghi vắng mặt bảo vệ tương ứng.',
  PROJECT_ARCHIVED: 'Đồ án đã được lưu trữ ở trạng thái chỉ đọc bất biến.',
  FEATURE_DISABLED: 'Tính năng này hiện đang tạm tắt trên hệ thống.',
  INTERDISCIPLINARY_DEFENSE_COMMON_BELOW_FLOOR: 'Kết quả đồ án liên ngành chưa đạt yêu cầu học vụ theo quy chế.',
  TASK_APPROVAL_MANAGER_REQUIRED: 'Chỉ Trưởng nhóm hoặc GVHD chính mới có quyền xác nhận hoàn thành công việc. Hãy chuyển công việc sang Chờ nghiệm thu.',
  TASK_CRITERIA_INCOMPLETE: 'Công việc vẫn còn tiêu chí nghiệm thu chưa hoàn tất. Cần đánh dấu hoàn thành toàn bộ tiêu chí trước khi chốt.',
  LEADER_REPLACEMENT_REQUIRED: 'Thành viên rút học đang là Trưởng nhóm. Vui lòng chỉ định Trưởng nhóm kế nhiệm trước khi xác nhận rút học.',
  RESULT_ALREADY_EXISTS: 'Đồ án đã hoàn tất kết quả nên không thể thay đổi hồ sơ đã chốt.',
  UNAUTHORIZED: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  NOT_FOUND: 'Không tìm thấy dữ liệu được yêu cầu. Dữ liệu có thể đã bị xóa hoặc chuyển trạng thái.',
  VALIDATION_FAILED: 'Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.',
  INTERNAL_SERVER_ERROR: 'Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau ít phút.',

  // Extended domain codes emitted outside WorkflowErrorCodes.cs
  BLUEPRINT_DUAL_APPROVAL_REQUIRED: 'Khung kế hoạch liên ngành (IT × MKT) bắt buộc phải có cả Khoa chủ trì và Khoa phối hợp bấm "Duyệt Khoa" trước khi Công bố.',
  INVALID_GATE_DEADLINE_ORDER: 'Thứ tự 3 mốc hạn không hợp lệ: Hạn nộp bài phải trước Hạn chấm, và Hạn chấm phải trước Hạn sửa bài.',
  AMENDMENT_TARGET_MISMATCH: 'Điểm điều chỉnh phúc khảo không khớp với cấu phần hoặc đối tượng sinh viên mục tiêu.',
  DEFENSE_SCORE_REQUIRED: 'Vui lòng nhập đầy đủ điểm thành phần bảo vệ cần phục hồi trước khi chấp thuận khiếu nại vắng mặt.',
  RESULT_NOT_PUBLISHED: 'Kết quả đánh giá chưa được Khoa công bố chính thức nên chưa thể xem.',
  AI_HISTORY_SCOPE_CHANGED: 'Phạm vi truy cập đã thay đổi nên minh chứng của lần phân tích AI này không còn hiển thị.',
  GATE_ALREADY_SUBMITTED: 'Hồ sơ Chặng này đã được gửi và đóng băng để Phản biện thẩm định. Chỉ có thể nộp vòng mới khi Chặng chuyển sang trạng thái Cần chỉnh sửa.',
  GATE_ALREADY_IN_REVIEW: 'Hồ sơ Chặng này đã được gửi thẩm định và đang đóng băng chờ hội đồng đánh giá. Chỉ có thể nộp lại khi có yêu cầu chỉnh sửa.',
  TEMPLATE_IN_USE: 'Mẫu bảng kiểm đang được sử dụng bởi một hoặc nhiều đồ án nên không thể xóa.',
  INVALID_TEMPLATE_DOCUMENT: 'Tài liệu mẫu không hợp lệ hoặc không đúng cấu trúc theo quy định của Khoa.',
  INVALID_RUBRIC_CRITERION: 'Tiêu chí bộ tiêu chí đã chọn không hợp lệ hoặc không thuộc bộ tiêu chí áp dụng cho đồ án.',
  OFFICIAL_ROSTER_REFERENCE_REQUIRED: 'Cần có mã tham chiếu danh sách sinh viên chính thức trước khi thực hiện thao tác này.',

  // V5.2 WorkflowErrorCodes
  FEATURE_DECOMMISSIONED_V5: 'Tính năng này đã ngừng áp dụng trong quy trình đồ án phiên bản hiện tại.',
  MAJOR_QUOTA_FULL: 'Chuyên ngành này đã đạt đủ số lượng thành viên tối đa theo quy chế nhóm.',
  MAJOR_NOT_IN_TEAM_SCOPE: 'Chuyên ngành của sinh viên không nằm trong cơ cấu chuyên ngành của nhóm.',
  STAGE_ALREADY_PASSED: 'Chặng đánh giá này đã đạt yêu cầu trước đó nên không thể thao tác lại.',
  PEER_VOTING_REQUIRED: 'Nhóm cần hoàn tất Đánh giá chéo nội bộ trước khi gửi xác nhận phiên bản cuối.',
  MENTOR_MKT_REVIEW_REQUIRED: 'Đang chờ Cố vấn chuyên ngành kiểm tra trước khi GVHD chính xác nhận.',
  REQUEST_TIMEOUT: 'Yêu cầu vượt quá thời gian chờ phản hồi từ máy chủ. Vui lòng thử lại.',
  DEFENSE_NOT_ELIGIBLE: 'Đồ án chưa đủ điều kiện tham gia Hội đồng bảo vệ theo kết quả Chặng 3.',
  BOX_VOTING_SUM_INVALID: 'Tổng điểm phân bổ Đánh giá chéo nội bộ không khớp hạn mức quy định.',

  // V5.3 Seamless Execution WorkflowErrorCodes
  BROADCAST_PROJECT_OUT_OF_SCOPE: 'Một hoặc nhiều nhóm được chọn không thuộc phạm vi đồ án bạn đang hướng dẫn.',
  ANNOTATION_ALREADY_PUBLISHED: 'Ghi chú tài liệu này đã được công bố nên không thể xóa hoặc sửa nội dung gốc.',
  CHAT_MESSAGE_NOT_PROMOTABLE: 'Tin nhắn này không đủ điều kiện chuyển đổi (chỉ hỗ trợ tin nhắn còn hiệu lực trong kênh nhóm đồ án).',
  WEEKLY_FOCUS_LIMIT_EXCEEDED: 'Đã đạt giới hạn tối đa số công việc trọng tâm trong tuần (tối đa 5 mục do sinh viên ghim hoặc 7 mục toàn nhóm).',
  STREAM_PDF_UNSUPPORTED: 'Định dạng tệp này không hỗ trợ chuyển đổi sang PDF trực tuyến để tô đen.',

  // V5.2 Extended Defense Council Proposals (V5-T12)
  COUNCIL_PLAN_LOCKED: 'Hội đồng này đang được cố định. Vui lòng bỏ cố định kèm lý do trước khi chỉnh sửa.',
  COUNCIL_EXPORT_BLOCKED: 'Phương án chưa đạt điều kiện xuất Excel. Vui lòng kiểm tra toàn bộ và xử lý hết các lỗi chặn.',
  COUNCIL_STRUCTURE_INVALID: 'Cơ cấu Hội đồng không hợp lệ: cần 3–5 thành viên, đúng 1 Chủ tịch, 1 Thư ký và đủ đại diện chuyên ngành.',
  COUNCIL_ROOM_INVALID: 'Phòng bảo vệ không hoạt động, không thuộc danh sách kế hoạch hoặc không đủ sức chứa.',
  COUNCIL_TIME_WINDOW_INVALID: 'Khung giờ hoặc thứ tự ca bảo vệ vượt quá khung làm việc cho phép của kế hoạch.',
  SECOND_DEFENSE_RECORD_INCOMPLETE: 'Hồ sơ bảo vệ đợt 2 chưa đầy đủ căn cứ lần đầu, số thành viên hoặc vượt quá thời hạn một tháng theo quy định.',
  PREVIEW_EXPIRED_OR_STALE: 'Bản xem trước đã hết hạn hoặc dữ liệu nguồn đã thay đổi. Vui lòng chạy lại Tự động đề xuất.',
  EMPTY_COUNCIL_NOT_ALLOWED: 'Phương án còn hội đồng rỗng chưa có nhóm. Vui lòng gán nhóm hoặc gỡ hội đồng rỗng trước khi xuất.',
}

export function hasMappedHttpErrorCode(code: string | null | undefined): boolean {
  if (!code) return false
  return Object.hasOwn(ERROR_CODE_MAP, code.trim().toUpperCase())
}

const EXACT_PHRASE_MAP: Array<[RegExp, string]> = [
  [/^failed to fetch$/i, 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.'],
  [/networkerror|load failed|network request failed/i, 'Kết nối mạng bị gián đoạn. Vui lòng thử lại sau ít phút.'],
  [/^unauthenticated$/i, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'],
  [/administrative accounts without academic department staff authority/i, 'Tài khoản quản trị chưa được gán quyền cán bộ bộ môn nên không thể thao tác mục này.'],
  [/not authorized|forbidden|access denied/i, 'Bạn không có quyền thực hiện thao tác này.'],
  [/concurrency|modified by another|conflict/i, 'Dữ liệu vừa được cập nhật bởi người khác. Vui lòng tải lại trang để lấy bản mới nhất rồi thử lại.'],
  [/too many requests|rate limit/i, 'Bạn thao tác quá nhanh. Vui lòng chờ một lát rồi thử lại.'],
  [/session expired/i, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'],
]

function isTechnicalEnglishMessage(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return true
  if (/^request failed with status \d+/i.test(trimmed)) return true
  if (/^http \d{3}\b/i.test(trimmed)) return true
  if (/^(bad request|unauthorized|forbidden|not found|conflict|internal server error|service unavailable|gateway timeout)\.?$/i.test(trimmed)) return true
  const hasVietnamese = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i.test(trimmed)
  if (!hasVietnamese && /[a-z]{3,}\s+[a-z]{3,}/i.test(trimmed)) return true
  return false
}

function statusFallback(status: number, fallback: string): string {
  switch (status) {
    case 400:
      return 'Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại dữ liệu đã nhập.'
    case 401:
      return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    case 403:
      return 'Bạn không có quyền thực hiện thao tác này.'
    case 404:
      return 'Không tìm thấy dữ liệu được yêu cầu. Dữ liệu có thể đã bị xóa hoặc chuyển trạng thái.'
    case 408:
      return 'Yêu cầu vượt quá thời gian chờ phản hồi từ máy chủ. Vui lòng thử lại.'
    case 409:
      return 'Dữ liệu đã thay đổi trước đó. Vui lòng tải lại trang để cập nhật bản mới nhất.'
    case 422:
      return 'Yêu cầu chưa đáp ứng điều kiện nghiệp vụ. Vui lòng kiểm tra lại thông tin.'
    case 429:
      return 'Bạn gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút.'
    default:
      if (status >= 500) return 'Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau ít phút.'
      return fallback
  }
}

/**
 * Converts transport, HTTP status, or raw English backend ProblemDetails errors
 * into concise, natural Vietnamese messages safe for end-user alerts and toasts.
 */
export function humanizeHttpError(
  error: unknown,
  fallback = 'Không thể hoàn tất thao tác. Vui lòng thử lại.',
): string {
  if (!error) return fallback

  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'Yêu cầu đã bị hủy.'
  }

  const rawMessage = error instanceof Error
    ? error.message.trim()
    : typeof error === 'string'
      ? error.trim()
      : ''

  if (error instanceof HttpError) {
    const code = (error.problem?.code || error.problem?.errorCode || '').trim().toUpperCase()
    if (code && Object.hasOwn(ERROR_CODE_MAP, code)) {
      return ERROR_CODE_MAP[code]
    }
  }

  for (const [pattern, localized] of EXACT_PHRASE_MAP) {
    if (pattern.test(rawMessage)) return localized
  }

  if (error instanceof HttpError) {
    if (rawMessage && !isTechnicalEnglishMessage(rawMessage)) {
      return rawMessage
    }
    return statusFallback(error.status, fallback)
  }

  if (rawMessage && !isTechnicalEnglishMessage(rawMessage)) {
    return rawMessage
  }

  return fallback
}
