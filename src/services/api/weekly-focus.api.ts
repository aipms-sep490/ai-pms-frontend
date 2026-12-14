import { httpDelete, httpGet, httpPost } from '../http/http-client'

export type WeeklyFocusRole = 'STUDENT' | 'PRIMARY' | 'DISCIPLINE_MENTOR'

export interface WeeklyFocusTaskDto {
  id: number
  projectId: number
  progressReportPeriodId: number | null
  weekStartDate: string
  taskId: number
  taskCode: string | null
  title: string
  status: string
  priority: string | null
  dueAt: string | null
  evidenceCount: number
  pinnedBy: number
  pinnedByName: string
  pinnedByRole: WeeklyFocusRole | string
  note: string | null
  createdAt: string
}

export interface WeeklyFocusWeekDto {
  projectId: number
  weekStartDate: string
  progressReportPeriodId: number | null
  totalCount: number
  completedCount: number
  studentPinnedCount: number
  supervisorPinnedCount: number
  studentLimit: number
  totalLimit: number
  items: WeeklyFocusTaskDto[]
}

export interface PinWeeklyFocusRequest {
  taskId: number
  weekStartDate?: string | null
  progressReportPeriodId?: number | null
  note?: string | null
}

export interface WeeklyFocusComparisonItemDto {
  taskId: number
  taskCode: string | null
  title: string
  statusAtSnapshot: string
  isCompleted: boolean
  evidenceCount: number
  pinnedByRole: WeeklyFocusRole | string
  pinnedByName: string
  pinNote: string | null
}

export interface WeeklyFocusComparisonDto {
  weekStartDate: string
  totalCommitted: number
  completedCount: number
  carryOverCount: number
  items: WeeklyFocusComparisonItemDto[]
}

export function getWeeklyFocus(
  projectId: number,
  options?: { weekStartDate?: string; progressReportPeriodId?: number },
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams()
  if (options?.weekStartDate) qs.set('weekStartDate', options.weekStartDate)
  if (options?.progressReportPeriodId) qs.set('progressReportPeriodId', String(options.progressReportPeriodId))
  const suffix = qs.toString() ? `?${qs}` : ''
  return httpGet<WeeklyFocusWeekDto>(`/projects/${projectId}/weekly-focus${suffix}`, signal)
}

export function pinWeeklyFocusTask(projectId: number, request: PinWeeklyFocusRequest) {
  return httpPost<WeeklyFocusTaskDto, PinWeeklyFocusRequest>(`/projects/${projectId}/weekly-focus`, request)
}

export function unpinWeeklyFocusTask(projectId: number, taskId: number, weekStartDate?: string) {
  const suffix = weekStartDate ? `?weekStartDate=${encodeURIComponent(weekStartDate)}` : ''
  return httpDelete<void>(`/projects/${projectId}/weekly-focus/${taskId}${suffix}`)
}
