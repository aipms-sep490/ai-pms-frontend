import { httpGet, httpPost } from '../http/http-client'

export interface StageReviewSessionDto {
  id: number
  gateInstanceId: number
  projectId: number
  gateCode: string
  sequence: number
  mode: 'ONLINE' | 'OFFLINE'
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
}

export const listStageReviewSessions = (projectId: number, signal?: AbortSignal) =>
  httpGet<StageReviewSessionDto[]>(`/projects/${projectId}/stage-review-sessions`, signal)

export const saveStageReviewSession = (projectId: number, input: SaveStageReviewSessionRequest) =>
  httpPost<StageReviewSessionDto>(`/projects/${projectId}/stage-review-sessions`, input)

export const publishStageReviewSession = (sessionId: number) =>
  httpPost<StageReviewSessionDto>(`/stage-review-sessions/${sessionId}/publish`, {})
