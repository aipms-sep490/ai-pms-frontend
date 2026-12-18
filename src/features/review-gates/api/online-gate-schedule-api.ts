import { httpGet, httpPost, httpPut } from '../../../services/http/http-client'

export interface OnlineScheduleExclusion {
  date: string
  sessionPeriod?: 'MORNING' | 'AFTERNOON' | 'EVENING' | null
}

export interface ReviewGateOnlineReviewerDto {
  userId: number
  fullName: string
  sessionRole: string
}

export interface ReviewGateOnlinePreviewRequest {
  gateSequence: number
  startDate: string
  endDate: string
  singleMajorDurationMinutes?: number
  interdisciplinaryDurationMinutes?: number
  bufferMinutes?: number
  maxSessionsPerReviewerPerDay?: number
  maxConcurrentSessions?: number
  includeEveningSlots?: boolean
  includeNonWorkingDays?: boolean
  onlySubmittedPackages?: boolean
  respectGateWindow?: boolean
  invitePrimarySupervisor?: boolean
  projectIds?: number[] | null
  exclusions?: OnlineScheduleExclusion[] | null
}

export interface ReviewGateOnlineAllocationDto {
  projectId: number
  projectCode: string
  projectTitle: string
  teamName?: string | null
  gateInstanceId: number
  gateCode: string
  gateSequence: number
  isInterdisciplinary: boolean
  date: string
  slotNumber: number
  sessionPeriod: 'MORNING' | 'AFTERNOON' | 'EVENING' | string
  startAt: string
  endAt: string
  durationMinutes: number
  reviewers: ReviewGateOnlineReviewerDto[]
}

export interface ReviewerDailyLoadDto {
  date: string
  sessionCount: number
  morningCount: number
  afternoonCount: number
  eveningCount: number
}

export interface ReviewerWorkloadSummaryDto {
  reviewerId: number
  fullName: string
  totalSessions: number
  byDate: ReviewerDailyLoadDto[]
}

export interface OnlineScheduleConflictDto {
  projectId: number
  reason: string
  projectCode?: string | null
  projectTitle?: string | null
}

export interface ReviewGateOnlinePreviewDto {
  gateSequence: number
  gateCode: string
  scheduledCount: number
  unscheduledCount: number
  alreadyScheduledCount: number
  allocations: ReviewGateOnlineAllocationDto[]
  reviewerWorkloads: ReviewerWorkloadSummaryDto[]
  conflicts: OnlineScheduleConflictDto[]
  concurrencyToken: string
}

export interface ReviewGateOnlineApplyAllocation {
  projectId: number
  gateInstanceId: number
  date: string
  slotNumber: number
  startAt: string
  endAt: string
}

export interface ReviewGateOnlineApplyRequest {
  gateSequence: number
  allocations: ReviewGateOnlineApplyAllocation[]
  concurrencyToken: string
  invitePrimarySupervisor?: boolean
  respectGateWindow?: boolean
  maxSessionsPerReviewerPerDay?: number
  maxConcurrentSessions?: number
  includeEveningSlots?: boolean
  includeNonWorkingDays?: boolean
}

export interface ReviewGateOnlineScheduleDto {
  scriptId: number
  gateInstanceId: number
  gateCode: string
  gateSequence: number
  projectId: number
  projectCode: string
  projectTitle: string
  teamName?: string | null
  meetingId: number | null
  meetingStatus: string | null
  startAt: string
  endAt: string
  reviewers: ReviewGateOnlineReviewerDto[]
  publishedAt: string
  publishedBy: number | null
  concurrencyToken: string
  canReschedule: boolean
  canCancel: boolean
}

export interface ReviewGateOnlineChangeRequest {
  startAt: string
  endAt: string
  reason: string
  concurrencyToken: string
  respectGateWindow?: boolean
  includeEveningSlots?: boolean
  includeNonWorkingDays?: boolean
}

export interface ReviewGateOnlineCancelRequest {
  reason: string
  concurrencyToken: string
}

export const previewOnlineGateSchedule = (periodId: number, input: ReviewGateOnlinePreviewRequest) =>
  httpPost<ReviewGateOnlinePreviewDto>(`/project-periods/${periodId}/review-gates/online-schedule/preview`, input)

export const applyOnlineGateSchedule = (periodId: number, input: ReviewGateOnlineApplyRequest) =>
  httpPost<ReviewGateOnlineScheduleDto[]>(`/project-periods/${periodId}/review-gates/online-schedule/apply`, input)

export const listOnlineGateSchedules = (periodId: number, gateSequence?: number, signal?: AbortSignal) => {
  const qs = gateSequence ? `?gateSequence=${encodeURIComponent(String(gateSequence))}` : ''
  return httpGet<ReviewGateOnlineScheduleDto[]>(`/project-periods/${periodId}/review-gates/online-schedule${qs}`, signal)
}

export const changeOnlineGateSchedule = (periodId: number, gateInstanceId: number, input: ReviewGateOnlineChangeRequest) =>
  httpPut<ReviewGateOnlineScheduleDto>(`/project-periods/${periodId}/review-gates/online-schedule/${gateInstanceId}`, input)

export const cancelOnlineGateSchedule = (periodId: number, gateInstanceId: number, input: ReviewGateOnlineCancelRequest) =>
  httpPost<void>(`/project-periods/${periodId}/review-gates/online-schedule/${gateInstanceId}/cancel`, input)

export function formatOnlineConflictReason(reason: string): string {
  switch (reason) {
    case 'PROJECT_NOT_ACTIVE':
      return 'Đồ án không ở trạng thái Đang thực hiện'
    case 'REVIEW_GATE_1_NOT_PASSED':
      return 'Chưa đạt Chặng 1 — chưa đủ điều kiện mở lịch Chặng 2'
    case 'REVIEW_GATE_2_NOT_PASSED':
      return 'Chưa đạt Chặng 2 — chưa đủ điều kiện mở lịch Chặng 3'
    case 'REVIEW_GATE_1_CLOSED':
    case 'REVIEW_GATE_2_CLOSED':
    case 'REVIEW_GATE_3_CLOSED':
      return 'Phiên đánh giá Chặng đã kết thúc hoặc đã chốt'
    case 'REVIEW_GATE_1_NOT_FOUND':
    case 'REVIEW_GATE_2_NOT_FOUND':
    case 'REVIEW_GATE_3_NOT_FOUND':
      return 'Đồ án chưa được khởi tạo Chặng đánh giá này'
    case 'REVIEW_GATE_PACKAGE_NOT_SUBMITTED':
      return 'Nhóm sinh viên chưa bấm Gửi hồ sơ thẩm định'
    case 'REVIEW_GATE_1_WINDOW_REQUIRED':
    case 'REVIEW_GATE_2_WINDOW_REQUIRED':
    case 'REVIEW_GATE_3_WINDOW_REQUIRED':
      return 'Chặng chưa cấu hình khung thời gian hợp lệ (bỏ chọn "Ràng buộc trong khung thời gian Chặng" nếu muốn xếp linh hoạt)'
    case 'REVIEW_GATE_1_OUTSIDE_WINDOW':
    case 'REVIEW_GATE_2_OUTSIDE_WINDOW':
    case 'REVIEW_GATE_3_OUTSIDE_WINDOW':
      return 'Khoảng ngày đã chọn nằm ngoài khung thời gian của Chặng (hãy mở rộng ngày hoặc bỏ chọn "Ràng buộc trong khung thời gian Chặng")'
    case 'REVIEW_GATE_REVIEWERS_REQUIRED':
      return 'Chưa phân công đủ 2 giảng viên phản biện đang hoạt động'
    case 'SUPERVISOR_CONFLICT_OF_INTEREST':
      return 'Xung đột lợi ích: Giảng viên hướng dẫn không được phản biện nhóm mình'
    case 'INTERDISCIPLINARY_REVIEWERS_REQUIRED':
      return 'Đồ án liên ngành cần 2 giảng viên phản biện thuộc 2 chuyên ngành/khoa khác nhau'
    case 'NO_CONFLICT_FREE_SLOT':
      return 'Không còn khung giờ trống không trùng lịch giảng viên/nhóm trong khoảng ngày đã chọn'
    default:
      return reason
  }
}

export function formatSessionRoleShort(role?: string | null): string {
  switch ((role ?? '').toUpperCase()) {
    case 'CHAIR':
      return 'Chủ tọa'
    case 'SECRETARY':
      return 'Thư ký'
    default:
      return 'Phản biện'
  }
}

export function formatSessionPeriodLabel(period?: string | null): string {
  switch ((period ?? '').toUpperCase()) {
    case 'MORNING':
      return 'Sáng'
    case 'AFTERNOON':
      return 'Chiều'
    case 'EVENING':
      return 'Tối'
    default:
      return period ?? '—'
  }
}
