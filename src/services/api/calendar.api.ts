import { httpGet, httpGetBlob } from '../http/http-client'

export interface BackendCalendarItem {
  sourceType: 'TASK' | 'MILESTONE' | 'MEETING' | 'DELIVERABLE' | 'FINAL_SUBMISSION' | 'EVALUATION_ASSIGNMENT' | 'PROGRESS_REPORT' | 'REVIEW_GATE' | 'STAGE_REVIEW_SESSION' | 'DEFENSE_SESSION' | 'CHECKPOINT'
  sourceId: number
  projectId: number
  code?: string | null
  projectCode?: string | null
  projectTitle?: string | null
  title: string
  startAt?: string | null
  endAt?: string | null
  dueAt?: string | null
  status: string
  deepLink?: string | null
}

export interface BackendCalendarPage { items: BackendCalendarItem[]; nextCursor?: string | null; hasMore: boolean; complete: boolean }
export interface BackendCalendarQuery { from: string; to: string; pageSize: number; cursor?: string }

/** Scoped server calendar. Callers must not use it for an actor whose backend scope is known to be broad. */
export function getScopedCalendar(query: BackendCalendarQuery, signal?: AbortSignal): Promise<BackendCalendarPage> {
  const params = new URLSearchParams({ from: query.from, to: query.to, pageSize: String(query.pageSize) })
  if (query.cursor) params.set('cursor', query.cursor)
  return httpGet<BackendCalendarPage>(`/calendar?${params.toString()}`, signal)
}

/** Export personal/scoped calendar in standard iCalendar (.ics) format. */
export function exportCalendarIcs(params?: { from?: string; to?: string; sourceType?: string }): Promise<Blob> {
  const qs = new URLSearchParams()
  if (params?.from) qs.set('from', params.from)
  if (params?.to) qs.set('to', params.to)
  if (params?.sourceType && params.sourceType !== 'ALL') qs.set('sourceType', params.sourceType)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return httpGetBlob(`/calendar/export.ics${suffix}`)
}
