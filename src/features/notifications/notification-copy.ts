import type { NotificationItem } from './notifications-api'
import { dateTimeLabel } from '../execution/execution-utils'

const copyByType: Record<string, { title: string; content: string; label: string; icon: string }> = {
  TEAM_INVITATION_SENT: {
    title: 'Bạn nhận được lời mời tham gia nhóm',
    content: 'Có lời mời tham gia nhóm mới. Hãy kiểm tra danh sách lời mời để xem và phản hồi.',
    label: 'Lời mời tham gia nhóm',
    icon: 'group_add',
  },
  TEAM_INVITATION_ACCEPTED: {
    title: 'Lời mời tham gia nhóm đã được chấp nhận',
    content: 'Một lời mời tham gia nhóm đã được chấp nhận. Hãy kiểm tra danh sách thành viên hiện tại.',
    label: 'Lời mời tham gia nhóm',
    icon: 'group_add',
  },
  TEAM_INVITATION_REJECTED: {
    title: 'Lời mời tham gia nhóm đã bị từ chối',
    content: 'Một lời mời tham gia nhóm đã bị từ chối. Hãy kiểm tra lại tình trạng lời mời của nhóm.',
    label: 'Lời mời tham gia nhóm',
    icon: 'group',
  },
  TEAM_INVITATION_CANCELLED: {
    title: 'Lời mời tham gia nhóm đã được hủy',
    content: 'Một lời mời tham gia nhóm đã được hủy. Hãy kiểm tra danh sách lời mời hiện tại.',
    label: 'Lời mời tham gia nhóm',
    icon: 'group',
  },
  SUPERVISOR_REQUEST_SENT: {
    title: 'Có đề nghị hướng dẫn đồ án mới',
    content: 'Một nhóm đã gửi đề nghị hướng dẫn. Hãy xem hồ sơ đề nghị để kiểm tra và phản hồi.',
    label: 'Đề nghị hướng dẫn',
    icon: 'school',
  },
  SUPERVISOR_REQUEST_ACCEPTED: {
    title: 'Đề nghị hướng dẫn đã được chấp nhận',
    content: 'Đề nghị hướng dẫn của nhóm đã được chấp nhận. Hãy kiểm tra thông tin hướng dẫn hiện tại.',
    label: 'Đề nghị hướng dẫn',
    icon: 'school',
  },
  SUPERVISOR_REQUEST_REJECTED: {
    title: 'Đề nghị hướng dẫn đã bị từ chối',
    content: 'Đề nghị hướng dẫn của nhóm đã bị từ chối. Hãy xem tình trạng đề nghị để chuẩn bị bước tiếp theo.',
    label: 'Đề nghị hướng dẫn',
    icon: 'school',
  },
  SUPERVISOR_REQUEST_CANCELLED: {
    title: 'Đề nghị hướng dẫn đã được hủy',
    content: 'Một đề nghị hướng dẫn đã được hủy. Hãy kiểm tra danh sách đề nghị hiện tại.',
    label: 'Đề nghị hướng dẫn',
    icon: 'school',
  },
  TEAM_LEADER_CHANGE_REQUESTED: {
    title: 'Có đề nghị thay đổi trưởng nhóm',
    content: 'Một nhóm đã gửi đề nghị thay đổi trưởng nhóm. Hãy kiểm tra hồ sơ đề nghị trong phạm vi được phân công.',
    label: 'Thay đổi trưởng nhóm',
    icon: 'manage_accounts',
  },
  TEAM_LEADER_CHANGE_APPROVED: {
    title: 'Đề nghị thay đổi trưởng nhóm đã được duyệt',
    content: 'Đề nghị thay đổi trưởng nhóm đã được chấp thuận. Hãy kiểm tra thông tin thành viên và vai trò hiện tại.',
    label: 'Thay đổi trưởng nhóm',
    icon: 'manage_accounts',
  },
  TEAM_LEADER_CHANGE_REJECTED: {
    title: 'Đề nghị thay đổi trưởng nhóm đã bị từ chối',
    content: 'Đề nghị thay đổi trưởng nhóm chưa được chấp thuận. Hãy xem lại hồ sơ đề nghị.',
    label: 'Thay đổi trưởng nhóm',
    icon: 'manage_accounts',
  },
  FINAL_SUBMISSION_LOCKED: {
    title: 'Hồ sơ bàn giao cuối kỳ đã được xác nhận',
    content: 'Phiên bản cuối của đồ án đã được xác nhận. Hãy tải hồ sơ nộp lên cổng EduNext và lưu biên nhận.',
    label: 'Bàn giao cuối kỳ',
    icon: 'verified',
  },
  EVALUATION_FINALIZED: {
    title: 'Một lượt đánh giá đã được hoàn tất',
    content: 'Một lượt đánh giá đã được chốt. Hãy kiểm tra hồ sơ đánh giá trong phạm vi được cấp quyền.',
    label: 'Đánh giá đồ án',
    icon: 'fact_check',
  },
  PROJECT_RESULT_PUBLISHED: {
    title: 'Kết quả đồ án đã được công bố',
    content: 'Kết quả đồ án đã được công bố. Hãy mở hồ sơ kết quả để xem phiên bản và nội dung được phép hiển thị.',
    label: 'Kết quả đồ án',
    icon: 'grading',
  },
  STUDENT_RESULT_PUBLISHED: {
    title: 'Kết quả cá nhân đã được công bố',
    content: 'Kết quả đánh giá cá nhân đã được công bố. Hãy kiểm tra hồ sơ kết quả của bạn.',
    label: 'Kết quả cá nhân',
    icon: 'grading',
  },
  PROJECT_APPROVED: {
    title: 'Đề cương đồ án đã được phê duyệt',
    content: 'Đề cương đồ án đã được phê duyệt. Hãy kiểm tra trạng thái hồ sơ và các bước tiếp theo của nhóm.',
    label: 'Thẩm định đề cương',
    icon: 'task_alt',
  },
  PROJECT_SUBMITTED_FOR_REVIEW: {
    title: 'Có hồ sơ đề xuất đồ án mới chờ thẩm định',
    content: 'Một nhóm sinh viên vừa nộp hoặc cập nhật hồ sơ đề xuất đồ án. Hãy kiểm tra và phân công thẩm định theo quy định.',
    label: 'Thẩm định đề cương',
    icon: 'assignment_turned_in',
  },
  PROJECT_ACTIVATED: {
    title: 'Đồ án đã chính thức kích hoạt',
    content: 'Đồ án đã hoàn tất điều kiện hướng dẫn và chuyển sang trạng thái Đang thực hiện.',
    label: 'Kích hoạt đồ án',
    icon: 'rocket_launch',
  },
  PROJECT_FORCE_ACTIVATED: {
    title: 'Khoa đã kích hoạt đồ án',
    content: 'Khoa chủ trì đã kích hoạt đồ án sang trạng thái Đang thực hiện. Vui lòng kiểm tra kế hoạch và các mốc thực hiện.',
    label: 'Kích hoạt đồ án',
    icon: 'rocket_launch',
  },
  SUPERVISOR_SLOT_RELEASED: {
    title: 'Giải phóng định mức hướng dẫn đồ án',
    content: 'Đề xuất đồ án đã bị từ chối và định mức hướng dẫn liên quan đã được giải phóng tự động.',
    label: 'Định mức hướng dẫn',
    icon: 'event_available',
  },
  SUPERVISOR_DIRECTLY_ASSIGNED: {
    title: 'Khoa đã phân công giảng viên hướng dẫn',
    content: 'Khoa/Bộ môn đã thực hiện phân công giảng viên hướng dẫn cho đồ án. Vui lòng kiểm tra không gian đồ án.',
    label: 'Phân công hướng dẫn',
    icon: 'school',
  },
  PROJECT_REJECTED: {
    title: 'Đề cương đồ án chưa được chấp thuận',
    content: 'Đề cương đồ án chưa được chấp thuận. Hãy xem kết quả thẩm định và hướng dẫn trong hồ sơ.',
    label: 'Thẩm định đề cương',
    icon: 'rate_review',
  },
  PROJECT_REVISION_REQUESTED: {
    title: 'Đề cương đồ án cần chỉnh sửa',
    content: 'Đề cương đồ án có yêu cầu chỉnh sửa. Hãy kiểm tra nhận xét và cập nhật nội dung theo hướng dẫn.',
    label: 'Thẩm định đề cương',
    icon: 'edit_note',
  },
  EVALUATOR_ASSIGNED: {
    title: 'Bạn được phân công đánh giá đồ án',
    content: 'Có phân công đánh giá mới. Hãy kiểm tra giai đoạn, phạm vi và tiêu chí của lượt đánh giá được giao.',
    label: 'Phân công đánh giá',
    icon: 'assignment_ind',
  },
  COLD_EVALUATOR_ASSIGNED: {
    title: 'Bạn được phân công rà soát hồ sơ cuối kỳ',
    content: 'Hãy kiểm tra hồ sơ bàn giao cuối kỳ và ghi nhận phản hồi trong phạm vi được phân công.',
    label: 'Hồ sơ cuối kỳ',
    icon: 'assignment_ind',
  },
  SUPERVISOR_REPLACED: {
    title: 'Phân công giảng viên hướng dẫn đã thay đổi',
    content: 'Phân công giảng viên hướng dẫn của đồ án đã được cập nhật. Hãy kiểm tra thông tin phân công hiện tại.',
    label: 'Phân công hướng dẫn',
    icon: 'school',
  },
  PROGRESS_REPORT_SUBMITTED: {
    title: 'Nhóm đã nộp báo cáo tiến độ',
    content: 'Có báo cáo tiến độ mới được nộp. Hãy kiểm tra báo cáo trong phạm vi hướng dẫn được giao.',
    label: 'Báo cáo tiến độ',
    icon: 'description',
  },
  TASK_DEADLINE_REMINDER: {
    title: 'Công việc sắp đến hạn',
    content: 'Một công việc sắp đến hạn hoàn thành. Hãy kiểm tra thời hạn và phần việc được giao.',
    label: 'Nhắc hạn công việc',
    icon: 'alarm',
  },
  TASK_OVERDUE: {
    title: 'Công việc đã quá hạn',
    content: 'Một công việc đã quá hạn. Hãy kiểm tra tiến độ và trao đổi về cách xử lý phần việc còn lại.',
    label: 'Cảnh báo quá hạn',
    icon: 'warning',
  },
  TASK_DEPENDENCY_IMPACT: {
    title: 'Cần kiểm tra ảnh hưởng từ công việc tiền nhiệm',
    content: 'Công việc tiền nhiệm đã được mở lại. Hãy mở công việc liên quan để đối chiếu ảnh hưởng tới kết quả đã hoàn thành và xem quyết định xử lý.',
    label: 'Ảnh hưởng công việc phụ thuộc',
    icon: 'rule',
  },
  DELIVERABLE_DEADLINE_REMINDER: {
    title: 'Hạng mục sắp đến hạn nộp',
    content: 'Một hạng mục sắp đến hạn nộp. Hãy kiểm tra yêu cầu và chuẩn bị phiên bản cần bàn giao.',
    label: 'Nhắc hạn hạng mục',
    icon: 'alarm',
  },
  DELIVERABLE_OVERDUE: {
    title: 'Hạng mục đã quá hạn nộp',
    content: 'Một hạng mục đã quá hạn nộp. Hãy kiểm tra hồ sơ và trao đổi về bước xử lý tiếp theo.',
    label: 'Cảnh báo quá hạn',
    icon: 'warning',
  },
  FINAL_SUBMISSION_DEADLINE_REMINDER: {
    title: 'Sắp đến hạn bàn giao cuối kỳ',
    content: 'Hồ sơ bàn giao cuối kỳ sắp đến hạn. Hãy kiểm tra yêu cầu và thời gian nhận hồ sơ của kỳ đồ án.',
    label: 'Nhắc hạn bàn giao',
    icon: 'alarm',
  },
  FINAL_SUBMISSION_OVERDUE: {
    title: 'Hồ sơ bàn giao cuối kỳ đã quá hạn',
    content: 'Đồ án đã quá hạn bàn giao cuối kỳ. Hãy kiểm tra trạng thái hồ sơ và hướng dẫn xử lý trong phạm vi được cấp quyền.',
    label: 'Cảnh báo quá hạn',
    icon: 'warning',
  },
  PROJECT_RISK_CRITICAL: {
    title: 'Đồ án có tín hiệu rủi ro nghiêm trọng',
    content: 'Hệ thống ghi nhận tín hiệu rủi ro nghiêm trọng về tiến độ. Hãy kiểm tra các yếu tố rủi ro và trao đổi với giảng viên hướng dẫn.',
    label: 'Cảnh báo tiến độ',
    icon: 'warning',
  },
  PROJECT_RISK_ALERT: {
    title: 'Cảnh báo rủi ro tiến độ đồ án',
    content: 'Hệ thống phát hiện dấu hiệu rủi ro tiến độ trên đồ án. Hãy kiểm tra các công việc bị vướng hoặc quá hạn để xử lý sớm.',
    label: 'Cảnh báo tiến độ',
    icon: 'warning',
  },
  DEFENSE_SCHEDULE_CHANGED: {
    title: 'Lịch bảo vệ đồ án đã thay đổi',
    content: 'Thời gian, phòng bảo vệ hoặc hội đồng của đồ án vừa được cập nhật. Hãy kiểm tra lại lịch mới nhất.',
    label: 'Lịch bảo vệ',
    icon: 'event_repeat',
  },
  REVIEW_GATE_3_SCHEDULED: {
    title: 'Đã có lịch Phiên đánh giá Chặng 3',
    content: 'Lịch tổ chức Phiên đánh giá Chặng 3 đã được sắp xếp. Hãy kiểm tra thời gian và phòng họp.',
    label: 'Lịch đánh giá Chặng',
    icon: 'event',
  },
  REVIEW_GATE_3_SCHEDULE_CHANGED: {
    title: 'Lịch Phiên đánh giá Chặng 3 đã thay đổi',
    content: 'Thời gian hoặc phòng họp của Phiên đánh giá Chặng 3 vừa được điều chỉnh. Hãy kiểm tra lịch mới.',
    label: 'Lịch đánh giá Chặng',
    icon: 'event_repeat',
  },
  REVIEW_GATE_3_CHANGED: {
    title: 'Lịch Phiên đánh giá Chặng 3 đã thay đổi',
    content: 'Thời gian hoặc phòng họp của Phiên đánh giá Chặng 3 vừa được điều chỉnh. Hãy kiểm tra lịch mới.',
    label: 'Lịch đánh giá Chặng',
    icon: 'event_repeat',
  },
  DELIVERABLE_SUBMITTED: {
    title: 'Có phiên bản hạng mục mới được nộp',
    content: 'Nhóm đã nộp một phiên bản hạng mục. Hãy kiểm tra tài liệu và yêu cầu phản hồi được phân công.',
    label: 'Hạng mục đã nộp',
    icon: 'inventory_2',
  },
  MEETING_START_REMINDER: {
    title: 'Cuộc họp sắp bắt đầu',
    content: 'Một cuộc họp bạn được mời sắp bắt đầu. Hãy kiểm tra thời gian và thông tin tham dự.',
    label: 'Nhắc lịch họp',
    icon: 'event',
  },
  DEFENSE_SCHEDULED: {
    title: 'Đồ án đã có lịch bảo vệ',
    content: 'Lịch bảo vệ của đồ án đã được tạo. Hãy kiểm tra thời gian và thông tin của buổi bảo vệ.',
    label: 'Lịch bảo vệ',
    icon: 'school',
  },
  DEFENSE_CANCELLED: {
    title: 'Lịch bảo vệ đã được hủy',
    content: 'Một lịch bảo vệ đã được hủy. Hãy kiểm tra lịch hiện tại trước khi chuẩn bị tham dự.',
    label: 'Lịch bảo vệ',
    icon: 'event_busy',
  },
  MEETING_ACTION_ASSIGNED: {
    title: 'Bạn được giao việc sau cuộc họp',
    content: 'Một việc sau cuộc họp đã được giao cho bạn. Hãy kiểm tra nội dung và thời hạn trong hồ sơ cuộc họp.',
    label: 'Công việc sau cuộc họp',
    icon: 'assignment',
  },
  APPEAL_REQUESTED: {
    title: 'Có yêu cầu phúc khảo mới',
    content: 'Một yêu cầu phúc khảo đã được gửi. Hãy kiểm tra hồ sơ trong phạm vi được cấp quyền.',
    label: 'Yêu cầu phúc khảo',
    icon: 'rate_review',
  },
  APPEAL_REVIEWER_ASSIGNED: {
    title: 'Bạn được phân công xem xét phúc khảo',
    content: 'Có phân công xem xét yêu cầu phúc khảo. Hãy kiểm tra phạm vi và nội dung của hồ sơ được giao.',
    label: 'Phân công phúc khảo',
    icon: 'assignment_ind',
  },
  APPEAL_REVIEWED: {
    title: 'Yêu cầu phúc khảo đã có nhận xét',
    content: 'Việc xem xét yêu cầu phúc khảo đã có cập nhật. Hãy kiểm tra nhận xét trong hồ sơ được cấp quyền.',
    label: 'Xem xét phúc khảo',
    icon: 'rate_review',
  },
  APPEAL_DECIDED: {
    title: 'Đã có quyết định về yêu cầu phúc khảo',
    content: 'Quyết định về yêu cầu phúc khảo đã được ghi nhận. Hãy xem hồ sơ để biết nội dung và phiên bản kết quả liên quan.',
    label: 'Quyết định phúc khảo',
    icon: 'gavel',
  },
  REVIEW_GATE_UPDATED: {
    title: 'Hồ sơ thẩm định tiến trình có cập nhật',
    content: 'Hồ sơ thẩm định tiến trình đã có thay đổi. Hãy kiểm tra minh chứng, phản hồi và trạng thái hiện tại.',
    label: 'Thẩm định tiến trình',
    icon: 'fact_check',
  },
  PROJECT_RISK_MEDIUM: {
    title: 'Rủi ro tiến độ ở mức trung bình',
    content: 'Đồ án đang có tín hiệu rủi ro mức trung bình. Hãy kiểm tra công việc quá hạn, phần việc bị vướng và báo cáo gần nhất.',
    label: 'Cảnh báo tiến độ',
    icon: 'warning',
  },
  PROJECT_RISK_HIGH: {
    title: 'Đồ án cần được chú ý',
    content: 'Đồ án đang có tín hiệu rủi ro cao. Nhóm nên rà soát tiến độ và trao đổi sớm với giảng viên hướng dẫn.',
    label: 'Cảnh báo tiến độ',
    icon: 'warning',
  },
  SUPERVISOR_FEEDBACK_ADDED: {
    title: 'Giảng viên đã gửi nhận xét',
    content: 'Giảng viên hướng dẫn vừa bổ sung phản hồi cho nội dung thực hiện của nhóm.',
    label: 'Nhận xét mới',
    icon: 'rate_review',
  },
  PROJECT_UPDATED: {
    title: 'Hồ sơ đồ án vừa được cập nhật',
    content: 'Thông tin hoặc trạng thái của đồ án đã thay đổi. Hãy mở hồ sơ để kiểm tra nội dung mới.',
    label: 'Cập nhật đồ án',
    icon: 'folder_open',
  },
  MEETING_SCHEDULED: {
    title: 'Có lịch họp mới',
    content: 'Một cuộc họp mới đã được lên lịch. Hãy kiểm tra thời gian và nội dung chuẩn bị.',
    label: 'Lịch họp',
    icon: 'event',
  },
  DELIVERABLE_FEEDBACK_ADDED: {
    title: 'Hạng mục đã có phản hồi',
    content: 'Giảng viên vừa gửi nhận xét cho một phiên bản đã nộp.',
    label: 'Phản hồi hạng mục',
    icon: 'inventory_2',
  },
  REVIEW_POLICY_PUBLISHED: {
    title: 'Chính sách thẩm định tiến trình đã ban hành',
    content: 'Chính sách và các đợt thẩm định tiến trình của kỳ đồ án đã được công bố chính thức.',
    label: 'Chính sách tiến trình',
    icon: 'policy',
  },
  REVIEW_DEADLINE_APPROACHING: {
    title: 'Sắp đến hạn nộp hồ sơ thẩm định',
    content: 'Đợt thẩm định sắp đóng nhận minh chứng. Nhóm vui lòng kiểm tra và hoàn thiện hồ sơ đúng hạn.',
    label: 'Nhắc nhở hạn nộp',
    icon: 'alarm',
  },
  GATE_REVIEW_ASSIGNED: {
    title: 'Có phân công thẩm định tiến trình mới',
    content: 'Bạn đã được phân công thẩm định minh chứng cho đồ án trong đợt thẩm định hiện tại.',
    label: 'Phân công thẩm định',
    icon: 'assignment_ind',
  },
  GATE_REVIEW_SUBMITTED: {
    title: 'Đồ án đã nộp hồ sơ thẩm định',
    content: 'Trưởng nhóm đã nộp trọn bộ minh chứng học thuật cho đợt thẩm định. Mời hội đồng tiến hành xem xét.',
    label: 'Hồ sơ thẩm định mới',
    icon: 'task',
  },
  GATE_REVISION_SUBMITTED: {
    title: 'Bản sửa đổi minh chứng mới đã nộp',
    content: 'Sinh viên đã cập nhật phiên bản minh chứng mới theo yêu cầu chỉnh sửa của giảng viên thẩm định.',
    label: 'Bản sửa đổi mới',
    icon: 'update',
  },
  GATE_REVISION_REQUIRED: {
    title: 'Hồ sơ thẩm định cần chỉnh sửa',
    content: 'Giảng viên thẩm định yêu cầu chỉnh sửa hoặc bổ sung minh chứng trước khi xét duyệt đạt đợt thẩm định.',
    label: 'Yêu cầu sửa đổi',
    icon: 'error_outline',
  },
  EVIDENCE_VERIFIED: {
    title: 'Minh chứng đã được xác minh',
    content: 'Giảng viên thẩm định đã ghi nhận kết quả xác minh cho một tài liệu minh chứng của nhóm.',
    label: 'Xác minh minh chứng',
    icon: 'verified',
  },
  GATE_DECISION_RECORDED: {
    title: 'Có quyết định thẩm định tiến trình',
    content: 'Quyết định thẩm định chính thức đã được công bố. Mời mở hồ sơ tiến trình để xem chi tiết.',
    label: 'Kết quả thẩm định',
    icon: 'gavel',
  },
  DISCIPLINE_REVIEW_PENDING: {
    title: 'Đồ án liên ngành cần xác nhận chuyên môn',
    content: 'Một đồ án liên ngành đang chờ bộ môn của bạn xác nhận minh chứng thuộc phạm vi ngành phụ trách.',
    label: 'Thẩm định liên ngành',
    icon: 'hub',
  },
  DISCIPLINE_DECISION_RECORDED: {
    title: 'Đã có quyết định ngành cho đồ án liên ngành',
    content: 'Bộ môn liên ngành đã hoàn tất thẩm định phạm vi chuyên môn của đợt thẩm định.',
    label: 'Quyết định liên ngành',
    icon: 'diversity_3',
  },
  DEFENSE_READINESS_CHANGED: {
    title: 'Cập nhật điều kiện tham gia bảo vệ',
    content: 'Trạng thái xét điều kiện bảo vệ của đồ án đã có sự thay đổi.',
    label: 'Điều kiện bảo vệ',
    icon: 'school',
  },
  SLA_REMINDER_48H: {
    title: 'Nhắc hạn xử lý hồ sơ thẩm định (48 giờ)',
    content: 'Hồ sơ thẩm định tiến trình đang chờ xử lý quá 48 giờ. Vui lòng kiểm tra và hoàn tất đánh giá đúng hạn.',
    label: 'Nhắc hạn xử lý',
    icon: 'alarm',
  },
  SLA_ESCALATION_72H: {
    title: 'Cảnh báo quá hạn xử lý hồ sơ thẩm định (72 giờ)',
    content: 'Hồ sơ thẩm định tiến trình đã vượt mốc 72 giờ chưa có quyết định. Giáo vụ Khoa và giảng viên cần xử lý ngay.',
    label: 'Cảnh báo quá hạn',
    icon: 'warning',
  },
  FINAL_LOCK_REQUESTED: {
    title: 'Nhóm gửi yêu cầu xác nhận phiên bản cuối',
    content: 'Trưởng nhóm đã gửi hồ sơ bàn giao cuối kỳ. Giảng viên vui lòng rà soát và xác nhận phiên bản cuối.',
    label: 'Bàn giao cuối kỳ',
    icon: 'verified',
  },
  FINAL_LOCK_RETURNED: {
    title: 'Hồ sơ bàn giao cuối kỳ được trả về chỉnh sửa',
    content: 'Giảng viên đã trả lại hồ sơ bàn giao cuối kỳ để nhóm bổ sung trước khi xác nhận phiên bản cuối.',
    label: 'Bàn giao cuối kỳ',
    icon: 'edit_note',
  },
  CHECKLIST_PUBLISHED: {
    title: 'Bộ yêu cầu tiến trình đã được ban hành',
    content: 'Danh mục hạng mục cần nộp cho các Chặng đánh giá đã được công bố. Nhóm và giảng viên vui lòng theo dõi để thực hiện.',
    label: 'Bộ yêu cầu tiến trình',
    icon: 'checklist',
  },
  GATE_DEADLINE_CHANGE_REQUESTED: {
    title: 'Có đề nghị điều chỉnh hạn Chặng đánh giá',
    content: 'Một yêu cầu điều chỉnh hạn nộp Chặng đánh giá vừa được gửi lên Khoa để xem xét phê duyệt.',
    label: 'Điều chỉnh hạn nộp',
    icon: 'schedule',
  },
  GATE_DEADLINE_CHANGE_DECIDED: {
    title: 'Đã có quyết định điều chỉnh hạn Chặng đánh giá',
    content: 'Khoa đã ghi nhận kết quả xử lý đối với đề nghị thay đổi hạn nộp Chặng đánh giá. Vui lòng kiểm tra lịch cập nhật.',
    label: 'Điều chỉnh hạn nộp',
    icon: 'event_available',
  },
  GATE_PASSED_PROCESS_SCORING_READY: {
    title: 'Chặng đánh giá đã đạt — Sẵn sàng bước tiếp theo',
    content: 'Đồ án hướng dẫn vừa hoàn tất Chặng đánh giá. Giảng viên có thể rà soát nhận xét và theo dõi lộ trình bảo vệ trên cổng FAP/FLM.',
    label: 'Đánh giá Chặng',
    icon: 'fact_check',
  },
  DEFENSE_STANDBY_SWAPPED: {
    title: 'Cập nhật thay đổi thành viên hội đồng bảo vệ',
    content: 'Giám khảo dự bị đã được điều động thay thế cho phiên bảo vệ. Vui lòng kiểm tra lại phân công hội đồng.',
    label: 'Hội đồng bảo vệ',
    icon: 'swap_horiz',
  },
  CRITICAL_ANCHORED_COMMENT_ADDED: {
    title: 'Có nhận xét nghiêm trọng cần xử lý ngay',
    content: 'Giảng viên vừa gắn nhận xét mức độ nghiêm trọng trên tài liệu minh chứng của nhóm. Hãy mở hồ sơ để khắc phục.',
    label: 'Nhận xét nghiêm trọng',
    icon: 'priority_high',
  },
  EVALUATOR_REVOKED: {
    title: 'Phân công Phản biện Chặng đã được thu hồi',
    content: 'Khoa/Bộ môn đã thu hồi một phân công đánh giá đồ án trước khi hoàn tất nhận xét.',
    label: 'Phân công đánh giá',
    icon: 'person_remove',
  },
  REVIEW_GATE_ASSIGNED: {
    title: 'Bạn được phân công Phản biện Chặng',
    content: 'Khoa đã phân công bạn thẩm định hồ sơ Phiên đánh giá Chặng. Vui lòng mở hàng đợi Phản biện Chặng để xử lý.',
    label: 'Phản biện Chặng',
    icon: 'assignment_ind',
  },
  REVIEW_GATE_REVOKED: {
    title: 'Phân công Phản biện Chặng đã thu hồi',
    content: 'Một phân công Phản biện Chặng đã được Khoa thu hồi hoặc điều chỉnh.',
    label: 'Phản biện Chặng',
    icon: 'assignment_late',
  },
  APPEAL_WINDOW_OPENED: {
    title: 'Cửa sổ đối chiếu kết quả đã mở',
    content: 'Khoa chủ trì đã mở thời gian rà soát kết quả trên cổng FAP. Vui lòng kiểm tra thông báo học vụ của Khoa.',
    label: 'Kết quả học vụ',
    icon: 'campaign',
  },
  APPEAL_SUPERVISOR_ERRATA: {
    title: 'GVHD chính đã gửi phản hồi đính chính hồ sơ',
    content: 'Giảng viên hướng dẫn chính đã phản hồi đề nghị rà soát hồ sơ. Khoa có thể kiểm tra và xác nhận.',
    label: 'Rà soát hồ sơ',
    icon: 'fact_check',
  },
  DEPARTMENT_DAILY_DIGEST: {
    title: 'Tổng hợp vận hành hằng ngày của Khoa',
    content: 'Hệ thống đã tổng hợp danh sách đề tài chờ duyệt, Phiên đánh giá Chặng và hồ sơ cần xử lý trong ngày.',
    label: 'Báo cáo hằng ngày',
    icon: 'summarize',
  },
  ACADEMIC_BLUEPRINT_SUBMITTED: {
    title: 'Có khung kế hoạch học vụ mới chờ đồng duyệt',
    content: 'Khoa chủ trì vừa trình duyệt một khung kế hoạch học vụ. Vui lòng kiểm tra các Chặng đánh giá, đầu ra tích hợp và xác nhận duyệt Khoa.',
    label: 'Khung kế hoạch học vụ',
    icon: 'architecture',
  },
  ACADEMIC_BLUEPRINT_APPROVAL_RECORDED: {
    title: 'Cập nhật trạng thái đồng duyệt khung kế hoạch học vụ',
    content: 'Một Khoa liên quan vừa ghi nhận kết quả duyệt đối với khung kế hoạch học vụ. Hãy mở danh sách khung kế hoạch để xem bước tiếp theo.',
    label: 'Khung kế hoạch học vụ',
    icon: 'fact_check',
  },
  ACADEMIC_BLUEPRINT_PUBLISHED: {
    title: 'Khoa đã công bố khung kế hoạch học vụ cho học kỳ',
    content: 'Khung kế hoạch và lộ trình 15 tuần cho đồ án đã được công bố chính thức. Sinh viên hãy xem kỹ các mốc nộp bài và yêu cầu bắt buộc.',
    label: 'Khung kế hoạch học vụ',
    icon: 'campaign',
  },
  ACADEMIC_BLUEPRINT_APPLIED: {
    title: 'Hệ thống đã khởi tạo lộ trình 15 tuần cho đồ án',
    content: 'Khung kế hoạch học vụ đã được áp dụng tự động cho đồ án của bạn, kèm lịch các Chặng đánh giá và danh sách công việc lõi bắt buộc.',
    label: 'Lộ trình đồ án',
    icon: 'rocket_launch',
  },
  // E2E-62: 14 missing backend notification copy entries
  ACCOUNT_LOCKED_WITH_OBLIGATIONS: {
    title: 'Cảnh báo khóa tài khoản đang có nghĩa vụ học vụ',
    content: 'Một tài khoản đang tham gia đồ án hoặc hội đồng vừa bị khóa. Cán bộ Khoa cần kiểm tra và phân công thay thế kịp thời.',
    label: 'Cảnh báo học vụ',
    icon: 'gpp_maybe',
  },
  WORKING_AGREEMENT_PUBLISHED: {
    title: 'Cam kết làm việc nhóm đã được công bố',
    content: 'Cam kết làm việc nhóm đã có hiệu lực. Các thành viên vui lòng vào xem và xác nhận để kích hoạt đồ án.',
    label: 'Cam kết nhóm',
    icon: 'handshake',
  },
  FINAL_SUBMISSION_REOPENED: {
    title: 'Hồ sơ bàn giao cuối kỳ đã được mở lại',
    content: 'Khoa đã mở lại hồ sơ bàn giao cuối kỳ để nhóm cập nhật tài liệu trước khi gửi xác nhận lại.',
    label: 'Bàn giao cuối kỳ',
    icon: 'lock_open',
  },
  REVIEW_GATE_REOPENED: {
    title: 'Phiên đánh giá Chặng đã được mở lại',
    content: 'Khoa chủ trì đã mở lại Phiên đánh giá Chặng để tiếp tục bổ sung tài liệu hoặc phản biện lại.',
    label: 'Đánh giá Chặng',
    icon: 'restart_alt',
  },
  PROJECT_DEPARTMENT_DECISION_RECORDED: {
    title: 'Khoa đã ghi nhận quyết định thẩm định đề cương',
    content: 'Một bộ môn tham gia đã cập nhật kết quả thẩm định cho đề cương đồ án. Vui lòng theo dõi trạng thái hồ sơ.',
    label: 'Thẩm định đề cương',
    icon: 'fact_check',
  },
  PROJECT_PROPOSAL_LEAD_OVERRIDE: {
    title: 'Khoa chủ trì đã thực hiện quyết định vượt cấp (Lead Override)',
    content: 'Sau khi hết hạn SLA phối hợp liên khoa, Khoa chủ trì đã ghi nhận quyết định cuối cùng cho đề cương đồ án.',
    label: 'Thẩm định liên khoa',
    icon: 'gavel',
  },
  TEAM_LEADER_FORCED: {
    title: 'Khoa đã chỉ định Trưởng nhóm mới',
    content: 'Cán bộ bộ môn đã cập nhật vai trò Trưởng nhóm cho nhóm đồ án để bảo đảm điều phối thông suốt.',
    label: 'Nhóm đồ án',
    icon: 'manage_accounts',
  },
  TEAM_UNLOCKED_BY_DEPARTMENT: {
    title: 'Khoa đã mở khóa chỉnh sửa nhóm',
    content: 'Cán bộ bộ môn đã mở khóa tạm thời đội hình nhóm. Hãy kiểm tra và hoàn tất cập nhật thành viên.',
    label: 'Nhóm đồ án',
    icon: 'lock_open',
  },
  RUBRIC_APPROVAL_REQUESTED: {
    title: 'Có bộ tiêu chí Rubric chờ phê duyệt',
    content: 'Một bộ tiêu chí đánh giá (Rubric) vừa được gửi lên để Khoa rà soát và công bố cho học kỳ.',
    label: 'Bộ tiêu chí Rubric',
    icon: 'grading',
  },
  ACADEMIC_PROFILE_VERIFIED: {
    title: 'Hồ sơ học vụ đã được xác minh',
    content: 'Thông tin ngành học và hồ sơ học vụ của bạn đã được Cán bộ Khoa xác minh hợp lệ.',
    label: 'Hồ sơ học vụ',
    icon: 'verified',
  },
  STUDENT_QUALIFICATION_VERIFIED: {
    title: 'Điều kiện tham gia đồ án đã được xác nhận',
    content: 'Khoa đã xác minh điều kiện/chứng chỉ tham gia đồ án của bạn. Bạn có thể tiếp tục bước lập nhóm và đăng ký.',
    label: 'Điều kiện tham gia',
    icon: 'verified_user',
  },
  STUDENT_ACCOUNTS_IMPORTED_PENDING_VERIFICATION: {
    title: 'Có danh sách sinh viên mới chờ xác minh hồ sơ',
    content: 'Hệ thống vừa nhập lô tài khoản sinh viên mới ở trạng thái chờ xác minh hồ sơ học vụ.',
    label: 'Xác minh hồ sơ',
    icon: 'how_to_reg',
  },
  ACTION_ITEM_ASSIGNED: {
    title: 'Bạn được giao một đầu việc từ cuộc họp',
    content: 'Một đầu việc theo dõi từ biên bản cuộc họp đồ án vừa được gán cho bạn. Hãy mở lịch họp để xem chi tiết.',
    label: 'Đầu việc cuộc họp',
    icon: 'assignment_ind',
  },
  MENTOR_REFERENCE_NOTE_SAVED: {
    title: 'Cố vấn chuyên ngành đã gửi nhận xét định hướng',
    content: 'Cố vấn chuyên ngành vừa lưu nhận xét góp ý cho nhóm. GVHD chính và sinh viên có thể xem trong không gian đồ án.',
    label: 'Nhận xét chuyên ngành',
    icon: 'rate_review',
  },
  GATE_PASSED_MENTOR_NOTICE: {
    title: 'Đồ án hướng dẫn chuyên ngành đã vượt qua Chặng',
    content: 'Nhóm đồ án bạn đang cố vấn chuyên ngành vừa hoàn tất Chặng đánh giá. Mời xem nhận xét và lộ trình chặng tiếp theo.',
    label: 'Đánh giá Chặng',
    icon: 'fact_check',
  },
  REVIEW_GATE_ONLINE_SCHEDULED: {
    title: 'Đã có lịch Phiên đánh giá Chặng trực tuyến',
    content: 'Lịch Phiên đánh giá Chặng trực tuyến đã được công bố. Vui lòng kiểm tra thời gian và liên kết phòng họp.',
    label: 'Lịch đánh giá Chặng',
    icon: 'videocam',
  },
  REVIEW_GATE_ONLINE_SCHEDULE_CHANGED: {
    title: 'Lịch Phiên đánh giá Chặng trực tuyến đã thay đổi',
    content: 'Thời gian hoặc liên kết phòng họp của Phiên đánh giá Chặng trực tuyến vừa được điều chỉnh.',
    label: 'Lịch đánh giá Chặng',
    icon: 'event_repeat',
  },
  REVIEW_GATE_ONLINE_CANCELLED: {
    title: 'Phiên đánh giá Chặng trực tuyến đã được hủy',
    content: 'Một Phiên đánh giá Chặng trực tuyến đã được hủy. Vui lòng kiểm tra lịch cập nhật mới nhất từ Khoa.',
    label: 'Lịch đánh giá Chặng',
    icon: 'event_busy',
  },
  TASK_COMMENT_CREATED: {
    title: 'Có bình luận mới trên công việc',
    content: 'Một thành viên hoặc giảng viên vừa bình luận trên công việc của đồ án. Hãy mở chi tiết công việc để theo dõi.',
    label: 'Thảo luận công việc',
    icon: 'chat',
  },
  PROJECT_ACTION_ITEM_CREATED: {
    title: 'Bạn được giao một đầu việc mới',
    content: 'Một đầu việc theo dõi mới trong đồ án vừa được gán cho bạn. Hãy mở danh sách đầu việc để xử lý đúng hạn.',
    label: 'Đầu việc đồ án',
    icon: 'assignment_ind',
  },
  PROJECT_ACTION_ITEM_UPDATED: {
    title: 'Đầu việc đồ án vừa được cập nhật',
    content: 'Nội dung hoặc thời hạn của một đầu việc trong đồ án vừa được điều chỉnh.',
    label: 'Đầu việc đồ án',
    icon: 'edit_note',
  },
  PROJECT_ACTION_ITEM_STATUS_CHANGED: {
    title: 'Trạng thái đầu việc đồ án đã thay đổi',
    content: 'Một đầu việc theo dõi của đồ án vừa được cập nhật trạng thái xử lý.',
    label: 'Đầu việc đồ án',
    icon: 'task_alt',
  },
  EDUNEXT_SUBMISSION_REMINDER: {
    title: 'Nhắc nộp hồ sơ cuối kỳ lên cổng EduNext',
    content: 'Phiên bản bàn giao cuối đã được GVHD xác nhận. Trưởng nhóm hãy tải hồ sơ nộp lên cổng EduNext và lưu biên nhận đúng hạn.',
    label: 'Bàn giao cuối — EduNext',
    icon: 'upload_file',
  },
  STAGE_REVIEW_SESSION_PUBLISHED: {
    title: 'Khoa đã công bố lịch Phiên đánh giá Chặng',
    content: 'Lịch Phiên đánh giá Chặng cùng hình thức, phòng họp hoặc liên kết trực tuyến đã được công bố. Hãy kiểm tra và chuẩn bị đúng giờ.',
    label: 'Lịch đánh giá Chặng',
    icon: 'event_available',
  },
  FINAL_MENTOR_RETURNED: {
    title: 'Cố vấn chuyên ngành yêu cầu chỉnh sửa hồ sơ cuối kỳ',
    content: 'Cố vấn chuyên ngành đã trả lại hồ sơ bàn giao cuối để nhóm bổ sung trước khi gửi xác nhận lại.',
    label: 'Bàn giao cuối kỳ',
    icon: 'edit_note',
  },
  FINAL_MENTOR_APPROVED: {
    title: 'Cố vấn chuyên ngành đã duyệt hồ sơ cuối kỳ',
    content: 'Cố vấn chuyên ngành đã hoàn tất rà soát phần chuyên môn cho hồ sơ bàn giao cuối kỳ. Mời GVHD chính kiểm tra và xác nhận.',
    label: 'Bàn giao cuối kỳ',
    icon: 'verified',
  },
  TASK_READY_FOR_REVIEW: {
    title: 'Công việc đã sẵn sàng để kiểm duyệt',
    content: 'Một thành viên đã hoàn thành công việc và chuyển sang trạng thái chờ duyệt. Hãy kiểm tra kết quả bàn giao.',
    label: 'Kiểm duyệt công việc',
    icon: 'fact_check',
  },
  TASK_APPROVED: {
    title: 'Công việc đã được duyệt hoàn thành',
    content: 'Công việc của bạn đã được trưởng nhóm xác nhận đạt yêu cầu và chuyển sang Hoàn thành.',
    label: 'Kiểm duyệt công việc',
    icon: 'task_alt',
  },
  TASK_APPROVED_DONE: {
    title: 'Công việc đã được duyệt hoàn thành',
    content: 'Công việc của bạn đã được trưởng nhóm xác nhận đạt yêu cầu và chuyển sang Hoàn thành.',
    label: 'Kiểm duyệt công việc',
    icon: 'task_alt',
  },
  TASK_RETURNED: {
    title: 'Công việc được trả về chỉnh sửa',
    content: 'Một công việc vừa được trả về kèm góp ý chỉnh sửa. Hãy xem nhận xét và cập nhật lại sản phẩm.',
    label: 'Kiểm duyệt công việc',
    icon: 'assignment_return',
  },
  TASK_RETURNED_FOR_REVISION: {
    title: 'Công việc được trả về chỉnh sửa',
    content: 'Một công việc vừa được trả về kèm góp ý chỉnh sửa. Hãy xem nhận xét và cập nhật lại sản phẩm.',
    label: 'Kiểm duyệt công việc',
    icon: 'assignment_return',
  },
  TASK_HANDOFF_NUDGE: {
    title: 'Nhắc bàn giao chéo công việc quá 48 giờ',
    content: 'Một công việc liên ngành đang chờ bàn giao chéo quá 48 giờ. Nhóm cần phối hợp tháo gỡ để giữ tiến độ chung.',
    label: 'Phối hợp liên ngành',
    icon: 'swap_horiz',
  },
  TEAM_LEADER_TRANSFERRED_ON_WITHDRAWAL: {
    title: 'Quyền Trưởng nhóm đã được chuyển giao tự động',
    content: 'Do thay đổi nhân sự rút học, vai trò Trưởng nhóm đã được chuyển giao để bảo đảm điều phối đồ án liên tục.',
    label: 'Nhóm đồ án',
    icon: 'manage_accounts',
  },
  PEER_VOTING_OPENED: {
    title: 'Đợt Đánh giá chéo (Box Voting) đã mở',
    content: 'Đợt Đánh giá chéo đóng góp thành viên đã mở. Hãy vào phân bổ mức độ đóng góp trước khi hết hạn.',
    label: 'Đánh giá chéo',
    icon: 'how_to_vote',
  },
  PEER_VOTING_COMPLETED: {
    title: 'Đợt Đánh giá chéo (Box Voting) đã hoàn tất',
    content: 'Tất cả thành viên đã hoàn tất Đánh giá chéo và tỷ lệ đóng góp đã được tổng hợp.',
    label: 'Đánh giá chéo',
    icon: 'fact_check',
  },
  PEER_VOTING_OVERRIDE_CLOSED: {
    title: 'Đợt Đánh giá chéo đã được chốt đóng',
    content: 'Đợt Đánh giá chéo của nhóm đã được chốt đóng theo thẩm quyền điều phối. Hãy kiểm tra kết quả tổng hợp.',
    label: 'Đánh giá chéo',
    icon: 'gavel',
  },
  DOCUMENT_ANNOTATIONS_PUBLISHED: {
    title: 'Giảng viên đã gửi góp ý cần sửa trên tài liệu',
    content: 'Giảng viên vừa bôi đen và gửi danh sách các điểm cần chỉnh sửa trực tiếp trên tài liệu của nhóm. Hãy mở tài liệu để xem và khắc phục.',
    label: 'Góp ý trên tài liệu',
    icon: 'border_color',
  },
  DOCUMENT_ANNOTATIONS_RESOLVED: {
    title: 'Nhóm sinh viên đã khắc phục góp ý trên tài liệu',
    content: 'Nhóm đã đánh dấu khắc phục xong các điểm bắt buộc sửa trên tài liệu và chờ giảng viên kiểm tra xác nhận.',
    label: 'Góp ý trên tài liệu',
    icon: 'fact_check',
  },
  DOCUMENT_ANNOTATION_VERIFIED: {
    title: 'Giảng viên đã xác nhận sửa đạt góp ý trên tài liệu',
    content: 'Giảng viên đã kiểm tra và xác nhận đạt cho điểm góp ý trên tài liệu của nhóm.',
    label: 'Góp ý trên tài liệu',
    icon: 'verified',
  },
  DOCUMENT_ANNOTATION_REOPENED: {
    title: 'Giảng viên mở lại điểm góp ý cần chỉnh sửa tiếp',
    content: 'Giảng viên yêu cầu nhóm chỉnh sửa lại một điểm góp ý trên tài liệu. Hãy mở tài liệu để xem hướng dẫn chi tiết.',
    label: 'Góp ý trên tài liệu',
    icon: 'warning',
  },
  SUPERVISOR_BROADCAST_SENT: {
    title: 'Giảng viên giao mốc kiểm tra chung cho nhóm',
    content: 'Giảng viên vừa gửi yêu cầu mốc kiểm tra chung mới. Hãy kiểm tra thời hạn và phản hồi đúng tiến độ.',
    label: 'Mốc kiểm tra chung',
    icon: 'campaign',
  },
  SUPERVISOR_BROADCAST_RESPONDED: {
    title: 'Nhóm đã nộp phản hồi mốc kiểm tra chung',
    content: 'Một nhóm sinh viên vừa gửi phản hồi cho mốc kiểm tra chung và đang chờ giảng viên xác nhận.',
    label: 'Mốc kiểm tra chung',
    icon: 'assignment_turned_in',
  },
  SUPERVISOR_BROADCAST_VERIFIED: {
    title: 'Giảng viên đã đánh giá phản hồi mốc kiểm tra',
    content: 'Giảng viên đã cập nhật kết quả rà soát phản hồi mốc kiểm tra chung của nhóm.',
    label: 'Mốc kiểm tra chung',
    icon: 'fact_check',
  },
  WEEKLY_FOCUS_PINNED_BY_SUPERVISOR: {
    title: 'Giảng viên đã ghim công việc vào Trọng tâm tuần này',
    content: 'Giảng viên vừa ghim một công việc ưu tiên vào danh sách Trọng tâm tuần này trên TaskBoard của nhóm.',
    label: 'Trọng tâm tuần',
    icon: 'star',
  },
}

const gateDecisionLabels: Record<string, string> = {
  PASSED: 'Đạt',
  FAILED: 'Chưa đạt',
  REVISION_REQUIRED: 'Cần chỉnh sửa',
  PENDING: 'Đang chờ thẩm định',
  APPROVED: 'Đã phê duyệt',
  REJECTED: 'Chưa đạt yêu cầu',
}

function isSafeLocalizedBackendText(text: string | null | undefined): text is string {
  if (!text) return false
  const trimmed = text.trim()
  if (trimmed.length < 4 || trimmed.length > 800) return false
  if (!/[À-ỹ]/u.test(trimmed)) return false
  if (/\/internal\/|UNTRANSLATED|undefined|Review Gate|Defense Readiness|timeline/i.test(trimmed)) return false
  if (/^Meeting starts soon:|Your meeting is starting soon|Open AI-PMS\s*>|^Meeting:\s*|^Project:\s*|^Start:\s*|^Location:\s*/im.test(trimmed)) return false
  return true
}

function formatLegacyMeetingReminderContent(rawContent: string): string | null {
  if (!/Your meeting is starting soon|Open AI-PMS\s*>|^Start:\s*/im.test(rawContent)) return null
  const pick = (label: string) => rawContent.match(new RegExp(`^${label}:\\s*(.+)$`, 'im'))?.[1]?.trim()
  const meetingName = pick('Meeting')
  const project = pick('Project')
  const startRaw = pick('Start')
  const locationRaw = pick('Location')
  const joinUrl = rawContent.match(/^Join:\s*(https?:\/\/\S+)/im)?.[1]?.trim()

  const start = startRaw?.replace(/\(Vietnam,\s*UTC\+7\)/i, '(Việt Nam, UTC+7)')
  const location = locationRaw && /^online$/i.test(locationRaw) ? 'Trực tuyến' : locationRaw
  const hasVideoRoom = /join the video room/i.test(rawContent)

  const lines: string[] = [
    meetingName && start
      ? `Cuộc họp "${meetingName}" sắp bắt đầu lúc ${start}.`
      : meetingName
        ? `Cuộc họp "${meetingName}" sắp bắt đầu.`
        : 'Cuộc họp của bạn sắp bắt đầu.',
  ]
  if (project) lines.push(`• Đồ án: ${project}`)
  if (location) lines.push(`• Địa điểm: ${location}`)
  if (joinUrl) lines.push(`• Liên kết tham gia: ${joinUrl}`)
  else if (hasVideoRoom) lines.push('• Tham gia: Nhấn "Xem cuộc họp" bên dưới để vào phòng họp video AI-PMS.')
  return lines.join('\n')
}

function enrichCopy(
  base: { title: string; content: string; label: string; icon: string },
  item: NotificationItem,
) {
  let { title, content } = base
  const rawTitle = item.title?.trim() ?? ''
  const rawContent = item.content?.trim() ?? ''

  // Use clean contextual Vietnamese strings emitted by the localized backend writers
  if (isSafeLocalizedBackendText(rawTitle)) {
    title = rawTitle
  }
  if (isSafeLocalizedBackendText(rawContent)) {
    content = rawContent
  }

  // Enrich legacy English Review Gate records already stored in DB (e.g. "Review gate G3 updated" / "Gate decision: PASSED.")
  const gateMatch = rawTitle.match(/^Review gate\s+G?(\d+)\s+updated$/i)
  if (gateMatch && title === base.title) {
    title = `Hồ sơ Chặng ${gateMatch[1]} có cập nhật`
  }
  const decisionMatch = rawContent.match(/^Gate decision:\s*([A-Z_]+)\.?$/i)
  if (decisionMatch && content === base.content) {
    const verdict = gateDecisionLabels[decisionMatch[1].toUpperCase()]
    if (verdict) {
      content = `Kết quả thẩm định: ${verdict}. Hãy mở hồ sơ tiến trình để xem nhận xét và bước tiếp theo.`
    }
  }
  const meetingStartMatch = rawTitle.match(/^Meeting starts soon:\s*(.+)$/i)
  if (meetingStartMatch && title === base.title) {
    const meetingName = meetingStartMatch[1].trim()
    if (meetingName && !/\/internal\/|UNTRANSLATED|undefined/i.test(meetingName) && meetingName.length <= 140) {
      title = `Sắp đến giờ họp: ${meetingName}`
    }
  }
  if (item.notificationType === 'MEETING_START_REMINDER' && content === base.content) {
    const translated = formatLegacyMeetingReminderContent(rawContent)
    if (translated) content = translated
  }

  return { ...base, title, content }
}

export function notificationCopy(item: NotificationItem) {
  if (Object.hasOwn(copyByType, item.notificationType)) {
    return enrichCopy(copyByType[item.notificationType], item)
  }

  const type = /^[A-Z][A-Z0-9_]{0,79}$/.test(item.notificationType) ? item.notificationType : 'INVALID_NOTIFICATION_TYPE'
  console.warn('[notifications] Unsupported notification type:', type)
  return enrichCopy({
    title: 'Có cập nhật mới trên hệ thống',
    content: 'Hãy kiểm tra thông tin mới trong phạm vi bạn được cấp quyền.',
    label: 'Thông báo hệ thống',
    icon: 'notifications',
  }, item)
}

export function notificationTime(value: string) {
  const label = dateTimeLabel(value)
  return label === 'Chưa xác định' ? 'Thời gian chưa xác định' : label
}
