import type { WorkspaceRole } from '../auth/utils/role-access'
import type { TourScript, TourStep } from './tour-types'
import { TOUR_ANCHOR } from './tour-anchors'

/** Steps shared by every role, anchored on the app shell so they work on any
 * page. Role scripts prepend a tailored welcome and primary-navigation step. */
const commonTail: readonly TourStep[] = [
  { id: 'quick-nav', target: TOUR_ANCHOR.quickNav, title: 'Tìm nhanh mọi chức năng', body: 'Nhấn nút này hoặc phím Ctrl + K để nhảy tới bất kỳ màn hình nào mà không phải tìm trong menu.', fallbackBody: 'Nút tìm nhanh không hiển thị tại đây. Dùng Ctrl + K để tìm chức năng.', placement: 'bottom' },
  { id: 'notifications', target: TOUR_ANCHOR.notifications, title: 'Thông báo học vụ', body: 'Nhắc hạn, kết quả thẩm định và cập nhật từ giảng viên sẽ hiện ở đây. Chấm đỏ là số mục chưa đọc.', fallbackBody: 'Thông báo học vụ nằm ở biểu tượng chuông trên thanh tiêu đề. Số đỏ là số mục chưa đọc.', placement: 'bottom' },
  { id: 'breadcrumb', target: TOUR_ANCHOR.breadcrumb, title: 'Bạn đang ở đâu', body: 'Dải đường dẫn luôn cho biết học kỳ, nhóm và màn hình hiện tại để bạn không bị lạc.', fallbackBody: 'Dải đường dẫn ngay dưới thanh tiêu đề cho biết học kỳ, nhóm và màn hình hiện tại.', placement: 'bottom' },
  { id: 'help', target: TOUR_ANCHOR.help, title: 'Mở lại hướng dẫn bất cứ lúc nào', body: 'Cần xem lại? Nhấn nút Hướng dẫn này để chạy lại toàn bộ các bước giới thiệu.', fallbackBody: 'Bạn có thể chạy lại hướng dẫn bằng nút Hướng dẫn trên thanh tiêu đề.', placement: 'bottom' },
]

const studentScript: TourScript = {
  role: 'student',
  label: 'Hướng dẫn sinh viên',
  steps: [
    { id: 'welcome', title: 'Chào mừng đến AI-PMS', body: 'Không gian quản lý đồ án 15 tuần của nhóm: từ lập nhóm, đăng ký đề tài, thực hiện 3 Chặng đánh giá đến bàn giao cuối lên EduNext và xem kết quả trên FAP.', placement: 'center' },
    { id: 'nav', target: TOUR_ANCHOR.sidebar, title: '8 mục điều hướng tinh gọn', body: 'Mọi màn hình chính của nhóm nằm gọn 1 cấp tại đây: Trang chủ, Nhóm & Đề tài, Công việc & Mốc, Báo cáo & Họp, Kho tài liệu, Đánh giá Chặng, Đánh giá chéo và Bàn giao cuối — EduNext.', fallbackBody: 'Thanh điều hướng bên trái hiển thị 8 màn hình chính theo tiến trình 15 tuần của đồ án.', placement: 'right' },
    { id: 'primary', target: TOUR_ANCHOR.sidebarPrimary, title: 'Bắt đầu từ Trang chủ đồ án', body: 'Xem tiến độ 15 tuần, cảnh báo rủi ro hành động và việc cần làm tiếp theo tại đây.', fallbackBody: 'Mục đầu tiên trong thanh điều hướng là Trang chủ đồ án.', placement: 'right' },
    ...commonTail,
    { id: 'profile', target: TOUR_ANCHOR.profile, title: 'Tài khoản của bạn', body: 'Mở hồ sơ học vụ cá nhân hoặc đăng xuất ở góc dưới thanh điều hướng.', fallbackBody: 'Hồ sơ học vụ và đăng xuất nằm ở cuối thanh điều hướng bên trái.', placement: 'right' },
  ],
}

const lecturerScript: TourScript = {
  role: 'lecturer',
  label: 'Hướng dẫn giảng viên',
  steps: [
    { id: 'welcome', title: 'Chào mừng Giảng viên', body: 'Hợp nhất toàn bộ công việc GVHD chính, Cố vấn chuyên ngành Marketing và Phản biện Chặng trong 4 màn hình gọn gàng.', placement: 'center' },
    { id: 'nav', target: TOUR_ANCHOR.sidebar, title: '4 mục không gian Giảng viên', body: 'Hộp thư hành động, Đồ án phụ trách (cả hướng dẫn chính và cố vấn), Phản biện Chặng (1–3) và Đề tài & Lịch bận cá nhân.', fallbackBody: 'Thanh điều hướng bên trái hiển thị 4 màn hình làm việc chính của giảng viên.', placement: 'right' },
    { id: 'primary', target: TOUR_ANCHOR.sidebarPrimary, title: 'Bắt đầu từ Hộp thư hành động', body: 'Lọc nhanh lời mời hướng dẫn, báo cáo chờ góp ý, hồ sơ chờ xác nhận cuối và phiên Phản biện Chặng.', fallbackBody: 'Mục đầu tiên là Hộp thư hành động của giảng viên.', placement: 'right' },
    ...commonTail,
    { id: 'profile', target: TOUR_ANCHOR.profile, title: 'Hồ sơ giảng viên', body: 'Cập nhật chuyên môn hướng dẫn và đăng xuất tại góc dưới.', fallbackBody: 'Hồ sơ chuyên môn và đăng xuất nằm ở cuối thanh điều hướng.', placement: 'right' },
  ],
}

const departmentScript: TourScript = {
  role: 'department',
  label: 'Hướng dẫn Cán bộ Khoa',
  steps: [
    { id: 'welcome', title: 'Chào mừng đến Bảng điều hành Khoa', body: 'Điều phối học kỳ, chuẩn bị đầu kỳ & cổng FLM/EduNext/FAP, quản lý sinh viên, duyệt đề tài, điều phối Phiên đánh giá Chặng và lập Đề xuất Hội đồng.', placement: 'center' },
    { id: 'nav', target: TOUR_ANCHOR.sidebar, title: '7 mục điều hành học vụ', body: 'Toàn bộ nghiệp vụ Khoa được gom phẳng thành 7 mục trực diện, hỗ trợ cả đơn ngành và liên ngành CNTT – Marketing.', fallbackBody: 'Thanh điều hướng bên trái hiển thị 7 màn hình điều hành học vụ của Khoa.', placement: 'right' },
    { id: 'primary', target: TOUR_ANCHOR.sidebarPrimary, title: 'Bảng điều hành Khoa', body: 'Theo dõi tổng quan đồ án đang chạy, hạn nộp sắp tới và đầu việc cần xử lý ngay.', fallbackBody: 'Mục đầu tiên trong thanh điều hướng là Bảng điều hành Khoa.', placement: 'right' },
    { id: 'notifications', target: TOUR_ANCHOR.notifications, title: 'Thông báo học vụ', body: 'Yêu cầu duyệt đề tài, hồ sơ liên khoa và cập nhật Chặng đánh giá hiển thị tại đây.', fallbackBody: 'Thông báo học vụ nằm ở biểu tượng chuông trên thanh tiêu đề.', placement: 'bottom' },
    { id: 'help', target: TOUR_ANCHOR.help, title: 'Mở lại hướng dẫn', body: 'Nhấn nút Hướng dẫn bất cứ lúc nào để xem lại các bước này.', fallbackBody: 'Bạn có thể chạy lại hướng dẫn bằng nút Hướng dẫn trên thanh tiêu đề.', placement: 'bottom' },
  ],
}

const adminScript: TourScript = {
  role: 'admin',
  label: 'Hướng dẫn Quản trị hệ thống',
  steps: [
    { id: 'welcome', title: 'Chào mừng đến Quản trị nền tảng', body: 'Tập trung vào 4 nhóm hạ tầng: Người dùng & Phân quyền, Tổ chức & Học kỳ, Nhật ký kiểm toán và Kho tri thức AI. Nghiệp vụ học vụ do Khoa đảm nhiệm.', placement: 'center' },
    { id: 'nav', target: TOUR_ANCHOR.sidebar, title: '4 mục Quản trị hệ thống', body: 'Quản lý tài khoản, cơ cấu đơn vị – học kỳ, lịch sử thao tác và dữ liệu tri thức cho Trợ lý AI.', fallbackBody: 'Thanh điều hướng bên trái hiển thị 4 màn hình quản trị nền tảng.', placement: 'right' },
    { id: 'primary', target: TOUR_ANCHOR.sidebarPrimary, title: 'Người dùng & Phân quyền', body: 'Bắt đầu từ quản lý tài khoản, vai trò và quyền truy cập hệ thống.', fallbackBody: 'Mục đầu tiên là Người dùng & Phân quyền.', placement: 'right' },
    { id: 'help', target: TOUR_ANCHOR.help, title: 'Mở lại hướng dẫn', body: 'Nhấn nút Hướng dẫn bất cứ lúc nào để xem lại các bước này.', fallbackBody: 'Bạn có thể chạy lại hướng dẫn bằng nút Hướng dẫn trên thanh tiêu đề.', placement: 'bottom' },
  ],
}

const scripts: Partial<Record<WorkspaceRole, TourScript>> = {
  student: studentScript,
  lecturer: lecturerScript,
  department: departmentScript,
  admin: adminScript,
}

/** Returns the tour script for a role, or null for roles without one (unknown). */
export function getTourScript(role: WorkspaceRole): TourScript | null {
  return scripts[role] ?? null
}
