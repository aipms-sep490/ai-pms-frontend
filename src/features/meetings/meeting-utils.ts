import { HttpError } from '../../services/http/http-client'
import { executionError } from '../execution/execution-utils'
import { workflowErrorFromCode } from '../execution/execution-error-codes'
import type { ExecutionAccess } from '../execution/context/ExecutionAccessContext'
import type { MeetingDetail } from './meeting-types'

// FE writes UTC instants. SQL datetime2 drops DateTime.Kind, so zone-less API values are read as UTC.
export function meetingDate(value: string): Date {
  return new Date(/[zZ]$|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`)
}
export function validCalendarDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
export function formatMeetingTime(value: string): string {
  const date = meetingDate(value)
  if (Number.isNaN(date.getTime())) return 'Chưa rõ thời gian'
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  return `${get('hour')}:${get('minute')} · ${get('day')}/${get('month')}/${get('year')}`
}
export function toMeetingInput(value: string | null): string {
  if (!value) return ''
  const date = meetingDate(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date)
  const part = (name: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === name)?.value
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}
export function toMeetingUtc(value: string): string {
  return new Date(`${value}:00+07:00`).toISOString()
}
export function safeMeetingUrl(value: string | null): string | null {
  if (!value?.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}
export function canManageMeeting(access: ExecutionAccess, meeting: MeetingDetail): boolean {
  // SupervisorExecutionRoute verifies the current primary assignment and marks
  // completed projects read-only. The endpoint rechecks state and authority.
  return !access.readOnly && (access.actor === 'supervisor' || access.actor === 'reviewer' || access.canManageStructure || access.currentUserId === meeting.createdBy)
}
export function meetingError(reason: unknown): string {
  if (reason instanceof HttpError) {
    if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    if (reason.status === 403) return 'Bạn không còn quyền thực hiện thao tác này. Tải lại để kiểm tra phân công hiện tại.'
    if (reason.status === 404) return 'Không tìm thấy cuộc họp hoặc người tham gia. Vui lòng tải lại.'
    if (reason.status < 500 && workflowErrorFromCode(reason.problem?.code)) {
      return executionError(reason, 'thực hiện thao tác')
    }
    if (reason.status === 409) return 'Cuộc họp hoặc danh sách người tham gia đã thay đổi. Tải lại dữ liệu rồi kiểm tra trước khi thao tác tiếp.'
    if (reason.status === 400 || reason.status === 422) return 'Thông tin chưa hợp lệ. Kiểm tra tiêu đề, thời gian, người tham gia và trạng thái đồ án.'
  }
  return 'Không xác nhận được kết quả từ máy chủ. Kiểm tra kết nối và tải lại trước khi thực hiện tiếp.'
}
export function mustRefreshAfterError(reason: unknown): boolean {
  return !(reason instanceof HttpError && [400, 422].includes(reason.status))
}

export function meetingVenue(meeting: Pick<MeetingDetail, 'location' | 'onlineUrl' | 'videoChannel' | 'meetingDeliveryMode'>): string {
  if (meeting.location) return meeting.meetingDeliveryMode === 'HYBRID' ? meeting.location + ' · Kết hợp trực tuyến' : meeting.location
  if (meeting.videoChannel === 'IN_APP_VIDEO') return 'Phòng họp trực tuyến AIPMS'
  if (meeting.meetingDeliveryMode === 'REMOTE' || meeting.onlineUrl) return 'Họp trực tuyến'
  return 'Chưa xác định địa điểm'
}

export function extractTaskId(description: string | null | undefined): number | null {
  if (!description) return null
  const match = description.match(/(?:\[Task\s*#|<!--taskId:)(\d+)(?:\]|-->)/i)
  return match ? Number(match[1]) : null
}

export function displayDescription(description: string | null | undefined): string {
  if (!description) return ''
  return description.replace(/(?:\[Task\s*#|<!--taskId:)(\d+)(?:\]|-->)\s*/gi, '').trim()
}

export function isPastVietnamDateTime(value: string | null | undefined, nowEpoch = Date.now()): boolean {
  if (!value) return false
  const epoch = /[zZ]$|[+-]\d{2}:\d{2}$/.test(value)
    ? Date.parse(value)
    : Date.parse(`${value}:00+07:00`)
  return !Number.isNaN(epoch) && epoch <= nowEpoch
}
