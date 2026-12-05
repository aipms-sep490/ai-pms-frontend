import { HttpError } from '../../services/http/http-client'
import { workflowErrorFromCode } from './execution-error-codes'
import { utcTimestamp } from '../projects/utils/collaboration-workspace'
export { utcTimestamp } from '../projects/utils/collaboration-workspace'
import type { BackendTaskStatus } from '../../types/backend'

export const milestoneLabels: Record<string, string> = { PLANNED: 'Chưa bắt đầu', IN_PROGRESS: 'Đang thực hiện', COMPLETED: 'Hoàn thành', CANCELLED: 'Đã hủy' }
export const priorityLabels: Record<string, string> = { LOW: 'Thấp', MEDIUM: 'Bình thường', HIGH: 'Cao', CRITICAL: 'Khẩn cấp' }
export const dependencyLabels: Record<string, string> = {
  FINISH_TO_START: 'Phải hoàn thành việc tiền đề trước khi bắt đầu',
  START_TO_START: 'Phải bắt đầu việc tiền đề trước khi bắt đầu',
  FINISH_TO_FINISH: 'Phải hoàn thành việc tiền đề trước khi hoàn tất',
  START_TO_FINISH: 'Phải bắt đầu việc tiền đề trước khi hoàn tất',
}
// Mirrors AIPMS.Domain/Tasks/TaskStateMachine.cs; BE validates every submitted transition.
export const taskTransitions: Record<string, BackendTaskStatus[]> = {
  TODO: ['IN_PROGRESS', 'BLOCKED', 'CANCELLED'], IN_PROGRESS: ['TODO', 'BLOCKED', 'IN_REVIEW', 'DONE', 'CANCELLED'],
  BLOCKED: ['IN_PROGRESS', 'TODO', 'CANCELLED'], IN_REVIEW: ['IN_PROGRESS', 'DONE', 'CANCELLED'],
  DONE: ['IN_PROGRESS', 'CANCELLED'], CANCELLED: ['TODO'],
}
const DETAIL_PRIORITY_CODES = new Set([
  'MILESTONE_OUTSIDE_EXECUTION_WINDOW',
  'TASK_OUTSIDE_EXECUTION_WINDOW',
  'TASK_OUTSIDE_MILESTONE',
  'PARENT_DATE_CONFLICT',
  'MILESTONE_DEPENDENCY_ORDER_VIOLATION',
])

const VIETNAMESE_CHAR_RE = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i

export function executionError(reason: unknown, action = 'tải dữ liệu'): string {
  if (reason instanceof HttpError) {
    if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    const code = reason.problem?.code
    if (reason.status === 403) {
      if (code === 'TASK_APPROVAL_MANAGER_REQUIRED') {
        const known403 = workflowErrorFromCode(code)
        if (known403) return known403.message
      }
      return 'Bạn chưa có quyền thực hiện thao tác này.'
    }
    if (reason.status === 404) return 'Không tìm thấy thông tin này. Có thể dữ liệu đã được xóa.'
    const detail = reason.problem?.detail?.trim()
    if (code && DETAIL_PRIORITY_CODES.has(code) && detail && VIETNAMESE_CHAR_RE.test(detail) && reason.status < 500) {
      return detail
    }
    const known = workflowErrorFromCode(code)
    if (known && reason.status < 500) return known.message
    if (reason.status === 409) return 'Thông tin đã thay đổi hoặc thao tác không còn phù hợp. Cập nhật dữ liệu rồi thử lại.'
    if (reason.status === 400 || reason.status === 422) return 'Thông tin chưa hợp lệ. Kiểm tra các trường đã nhập rồi thử lại.'
  }
  return `Chưa thể ${action}. Hãy thử lại.`
}
export function dateTimeLabel(value?: string | null) {
  if (!value) return 'Chưa xác định'
  const date = new Date(utcTimestamp(value))
  return Number.isNaN(date.getTime()) ? 'Chưa xác định' : date.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
}
export function localDateTime(value?: string | null): string {
  if (!value) return ''
  const timestamp = utcTimestamp(value)
  if (!Number.isFinite(timestamp)) return ''
  const date = new Date(timestamp + 7 * 3600000)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 16)
}
export function toUtcDateTime(value: string): string | null {
  if (!value) return null
  const date = new Date(`${value}+07:00`)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}
