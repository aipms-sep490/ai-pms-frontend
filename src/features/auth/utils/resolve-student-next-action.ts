import { env } from '../../../app/config/env'
import type { StudentJourneyState } from '../types/student-journey.types'
import { studentNavigation } from '../constants/student-navigation'

export interface StudentNextActionInput {
  journeyState: StudentJourneyState
  /** The Project status is backend data. It only refines the eligible-team CTA for an existing draft. */
  projectStatus?: string | null
  hasActivePrimarySupervisor?: boolean
}

export interface StudentNextAction {
  label: string
  route: string
  detail: string
}

const details: Record<StudentJourneyState, Omit<StudentNextAction, 'route'>> = {
  NO_TEAM: { label: 'Tạo hoặc tham gia nhóm', detail: 'Tạo nhóm hoặc phản hồi lời mời đang chờ.' },
  TEAM_FORMING: { label: 'Hoàn thiện nhóm', detail: 'Chọn chuyên ngành, mời thành viên và kiểm tra điều kiện của nhóm.' },
  TEAM_ELIGIBLE: { label: 'Soạn đề cương', detail: 'Nhóm đã sẵn sàng để mở hoặc tiếp tục bản đăng ký.' },
  PROJECT_PENDING: { label: 'Theo dõi thẩm định', detail: 'Xem trạng thái và phản hồi mới nhất từ Bộ môn.' },
  REVISION_REQUIRED: { label: 'Xử lý yêu cầu sửa', detail: 'Đọc phản hồi, cập nhật đề cương và nộp lại khi đủ điều kiện.' },
  PROJECT_REJECTED: { label: 'Xem kết quả thẩm định', detail: 'Đề cương chưa được chấp thuận. Xem kết quả và lịch sử thẩm định.' },
  SUPERVISOR_PENDING: { label: 'Chọn giảng viên', detail: 'Tìm và gửi yêu cầu tới giảng viên phù hợp.' },
  ACTIVE: { label: 'Mở tiến trình Chặng 1–3', detail: 'Theo dõi các Chặng đánh giá, công việc và báo cáo của đồ án đang thực hiện.' },
  FINAL_SUBMISSION: { label: 'Hoàn thiện bàn giao', detail: 'Kiểm tra hồ sơ và sản phẩm trước khi nộp bản cuối.' },
  COMPLETED: { label: 'Xem kết quả đồ án', detail: 'Kết quả đã được công bố và sẵn sàng để xem.' },
}

/**
 * The sole client-side next-action resolver. It interprets data already loaded
 * from Backend; it neither changes Project state nor grants an action.
 */
export function resolveStudentNextAction({ journeyState, projectStatus, hasActivePrimarySupervisor }: StudentNextActionInput): StudentNextAction {
  const configured = studentNavigation.find((step) => step.state === journeyState)
  if (!configured) throw new Error(`No student destination is configured for ${journeyState}.`)

  const isDraft = projectStatus?.replaceAll('_', '').toUpperCase() === 'DRAFT'
  if (journeyState === 'TEAM_ELIGIBLE' && isDraft) {
    return { label: 'Tiếp tục bản nháp', route: '/project/edit', detail: 'Cập nhật bản nháp hiện có trước khi nộp.' }
  }
  if (journeyState === 'SUPERVISOR_PENDING' && hasActivePrimarySupervisor) {
    return env.workingAgreementEnabled
      ? {
          label: 'Ký Cam kết nhóm',
          route: '/project/agreement',
          detail: 'Tất cả thành viên cần xác nhận Cam kết nhóm để kích hoạt đồ án sang Đang thực hiện.',
        }
      : {
          label: 'Mở tiến trình Chặng 1–3',
          route: '/project/stages',
          detail: 'Đồ án đã xác nhận GVHD chính và đang chờ kích hoạt sang Đang thực hiện.',
        }
  }

  return { ...details[journeyState], route: configured.route }
}
