import { httpGet, httpPost } from '../http/http-client'

export type BroadcastTargetStatus = 'UNREAD' | 'ACKNOWLEDGED' | 'SUBMITTED' | 'VERIFIED' | 'NEEDS_REVISION'

export interface CreateSupervisorBroadcastRequest {
  projectIds: number[]
  title: string
  instructions: string
  requireAttachment?: boolean
  dueAt?: string | null
}

export interface VerifyBroadcastTargetRequest {
  decision: 'VERIFIED' | 'NEEDS_REVISION'
  note?: string | null
  concurrencyToken: string
}

export interface AcknowledgeBroadcastRequest {
  createTask?: boolean
  pinWeeklyFocus?: boolean
  milestoneId?: number | null
}

export interface RespondBroadcastRequest {
  responseNote: string
  evidenceFileId?: number | null
  concurrencyToken: string
}

export interface SupervisorBroadcastTargetDto {
  id: number
  broadcastId: number
  projectId: number
  projectCode: string
  projectTitle: string
  teamName: string
  status: BroadcastTargetStatus | string
  acknowledgedBy: number | null
  acknowledgedAt: string | null
  responseNote: string | null
  evidenceFileId: number | null
  evidenceFileName: string | null
  linkedTaskId: number | null
  respondedBy: number | null
  respondedByName: string | null
  respondedAt: string | null
  reviewerNote: string | null
  verifiedBy: number | null
  verifiedAt: string | null
  lastRemindedAt: string | null
  concurrencyToken: string
}

export interface SupervisorBroadcastDto {
  id: number
  lecturerUserId: number
  lecturerName: string
  senderRole: 'PRIMARY' | 'DISCIPLINE_MENTOR' | string
  title: string
  instructions: string
  requireAttachment: boolean
  dueAt: string | null
  createdAt: string
  totalTargets: number
  unreadCount: number
  acknowledgedCount: number
  submittedCount: number
  verifiedCount: number
  needsRevisionCount: number
  overdueCount: number
  targets: SupervisorBroadcastTargetDto[]
}

export interface ProjectBroadcastItemDto {
  targetId: number
  broadcastId: number
  projectId: number
  lecturerUserId: number
  lecturerName: string
  senderRole: 'PRIMARY' | 'DISCIPLINE_MENTOR' | string
  title: string
  instructions: string
  requireAttachment: boolean
  dueAt: string | null
  createdAt: string
  status: BroadcastTargetStatus | string
  responseNote: string | null
  evidenceFileId: number | null
  evidenceFileName: string | null
  linkedTaskId: number | null
  reviewerNote: string | null
  acknowledgedAt: string | null
  respondedAt: string | null
  verifiedAt: string | null
  concurrencyToken: string
}

export const createSupervisorBroadcast = (body: CreateSupervisorBroadcastRequest) =>
  httpPost<SupervisorBroadcastDto, CreateSupervisorBroadcastRequest>('/lecturer/broadcasts', body)

export const getLecturerBroadcasts = (signal?: AbortSignal) =>
  httpGet<SupervisorBroadcastDto[]>('/lecturer/broadcasts', signal)

export const verifyBroadcastTarget = (broadcastId: number, targetId: number, body: VerifyBroadcastTargetRequest) =>
  httpPost<SupervisorBroadcastTargetDto, VerifyBroadcastTargetRequest>(
    `/lecturer/broadcasts/${broadcastId}/targets/${targetId}/verify`,
    body,
  )

export const remindBroadcastTarget = (broadcastId: number, targetId: number) =>
  httpPost<SupervisorBroadcastTargetDto, Record<string, never>>(
    `/lecturer/broadcasts/${broadcastId}/targets/${targetId}/remind`,
    {},
  )

export const getProjectBroadcasts = (projectId: number, signal?: AbortSignal) =>
  httpGet<ProjectBroadcastItemDto[]>(`/projects/${projectId}/broadcasts`, signal)

export const acknowledgeProjectBroadcast = (projectId: number, targetId: number, body?: AcknowledgeBroadcastRequest) =>
  httpPost<ProjectBroadcastItemDto, AcknowledgeBroadcastRequest>(
    `/projects/${projectId}/broadcasts/${targetId}/acknowledge`,
    body ?? {},
  )

export const respondProjectBroadcast = (projectId: number, targetId: number, body: RespondBroadcastRequest) =>
  httpPost<ProjectBroadcastItemDto, RespondBroadcastRequest>(
    `/projects/${projectId}/broadcasts/${targetId}/respond`,
    body,
  )
