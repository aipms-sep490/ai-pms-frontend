import { httpGet, httpPost } from '../http/http-client'

export interface StageReviewSessionDto {
  id: number
  gateInstanceId: number
  projectId: number
  gateCode: string
  sequence: number
  mode: 'ONLINE' | 'OFFLINE' | string
  scheduledStartAt: string
  scheduledEndAt: string
  roomId?: number | null
  roomCode?: string | null
  meetingUrl?: string | null
  status: string
  publishedAt?: string | null
  concurrencyToken: string
}

export interface SaveStageReviewSessionRequest {
  gateInstanceId: number
  mode: 'ONLINE' | 'OFFLINE'
  scheduledStartAt: string
  scheduledEndAt: string
  roomId?: number | null
  roomCode?: string | null
  meetingUrl?: string | null
  concurrencyToken?: string | null
}

export interface AutoSlotStageReviewsRequest {
  stageSequence?: number
  mode?: 'ONLINE' | 'OFFLINE'
  windowStartAt?: string | null
  slotMinutes?: number
  defaultMeetingUrl?: string | null
  defaultRoomId?: number | null
  defaultRoomCode?: string | null
}

export interface AutoSlotStageReviewsResultDto {
  projectPeriodId: number
  stageSequence: number
  scheduledCount: number
  skippedCount: number
  sessions: StageReviewSessionDto[]
  warnings: string[]
}

export const listStageReviewSessions = (projectId: number, signal?: AbortSignal) =>
  httpGet<StageReviewSessionDto[]>(`/projects/${projectId}/stage-review-sessions`, signal)

export const saveStageReviewSession = (projectId: number, input: SaveStageReviewSessionRequest) =>
  httpPost<StageReviewSessionDto>(`/projects/${projectId}/stage-review-sessions`, input)

export const publishStageReviewSession = (sessionId: number, concurrencyToken?: string | null) =>
  httpPost<StageReviewSessionDto>(
    `/stage-review-sessions/${sessionId}/publish`,
    concurrencyToken ? { concurrencyToken } : {},
  )

export const autoSlotStageReviews = (periodId: number, input: AutoSlotStageReviewsRequest = {}) =>
  httpPost<AutoSlotStageReviewsResultDto>(`/project-periods/${periodId}/stage-review-sessions/auto-slot`, input)
