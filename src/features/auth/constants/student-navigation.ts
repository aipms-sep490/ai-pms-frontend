import type { StudentNavigationStep } from '../types/student-journey.types'

export const studentNavigation: readonly StudentNavigationStep[] = [
  {
    state: 'NO_TEAM',
    label: 'Chưa có nhóm',
    route: '/team/create',
    availability: 'available',
    action: 'Tạo hoặc tham gia nhóm',
  },
  {
    state: 'TEAM_FORMING',
    label: 'Đang lập nhóm',
    route: '/team',
    availability: 'available',
    action: 'Mời thành viên',
  },
  {
    state: 'TEAM_ELIGIBLE',
    label: 'Đủ điều kiện đăng ký',
    route: '/project/register',
    availability: 'available',
    action: 'Đăng ký đồ án',
  },
  {
    state: 'PROJECT_PENDING',
    label: 'Chờ duyệt đề tài',
    route: '/project/status',
    availability: 'available',
    action: 'Xem trạng thái',
  },
  {
    state: 'REVISION_REQUIRED',
    label: 'Cần chỉnh sửa đề tài',
    route: '/project/edit',
    availability: 'available',
    action: 'Cập nhật & nộp lại',
  },
  {
    state: 'PROJECT_REJECTED',
    label: 'Đề tài chưa được duyệt',
    route: '/project/status',
    availability: 'available',
    action: 'Xem kết quả thẩm định',
  },
  {
    state: 'SUPERVISOR_PENDING',
    label: 'Chờ phân công GVHD',
    route: '/project/supervisor',
    availability: 'available',
    action: 'Đăng ký GVHD',
  },
  {
    state: 'ACTIVE',
    label: 'Đang thực hiện đồ án',
    route: '/project/stages',
    availability: 'available',
    action: 'Mở tiến độ thực hiện',
  },
  {
    state: 'FINAL_SUBMISSION',
    label: 'Bàn giao cuối kỳ',
    route: '/project/final-submission',
    availability: 'available',
    action: 'Hoàn tất hồ sơ nộp',
  },
  {
    state: 'COMPLETED',
    label: 'Đã hoàn tất đồ án',
    route: '/project/result',
    availability: 'available',
    action: 'Xem kết quả',
  },
]
