import { httpDelete, httpGet, httpPost } from '../../../services/http/http-client'

export interface PinnedResource {
  id: number
  projectId: number
  resourceType: 'FIGMA' | 'DRIVE' | 'DOC' | 'REPO_LINK' | 'OTHER'
  title: string
  url: string
  createdBy: number
  createdAt: string
}

export interface SpecVersionDto {
  id: number
  deliverableId: number
  versionNumber: number
  status: string
  submissionNote: string | null
  changelog: string | null
  submittedBy: number
  submittedAt: string
}

export interface SpecVersionCompareDto {
  deliverableId: number
  fromVersion: SpecVersionDto
  toVersion: SpecVersionDto
  addedFiles: string[]
  removedFiles: string[]
  unchangedFiles: string[]
}

export type HubChannelScope = 'GENERAL' | 'IT' | 'MKT'

export interface HubChannelMessage {
  id: number
  conversationId: number
  channelScope: string
  sequence: number
  senderId: number
  body: string
  createdAt: string
}

export interface HubChannelDto {
  conversationId: number
  projectId: number
  channelScope: string
  messages: HubChannelMessage[]
}

export interface ChatConvertedTaskDto {
  taskId: number
  milestoneId: number
  sourceMessageId: number
  title: string
  status: string
  alreadyExisted: boolean
}

export interface ChatConvertedDecisionDto {
  decisionId: number
  meetingId: number
  sourceMessageId: number
  content: string
  alreadyExisted: boolean
}

export interface AnchoredComment {
  id: number
  projectId: number
  gateInstanceId: number | null
  evidenceId: number | null
  anchorRef: string
  severity: 'INFO' | 'WARNING' | 'CRITICAL'
  status: 'OPEN' | 'RESOLVED'
  content: string
  createdBy: number
  resolvedBy: number | null
  createdAt: string
  resolvedAt: string | null
}

export interface EvidenceRubricLinkDto {
  id: number
  projectId: number
  evidenceId: number
  rubricCriterionId: number
  createdBy: number
  createdAt: string
}

export interface ProjectAuditTimelineEntry {
  id: number
  actorUserId: number | null
  action: string
  entityType: string
  entityId: string | null
  outcome: string
  occurredAt: string
}

export interface MemberWeeklyActivity {
  userId: number
  fullName: string
  majorId: number | null
  weeklyCounts: number[]
  totalActions: number
  lastActivityAt: string | null
  daysSinceLastActivity: number | null
  isSilentMember: boolean
}

export interface InternalContributionHeatmap {
  projectId: number
  weeks: number
  generatedAtUtc: string
  members: MemberWeeklyActivity[]
  silentMemberIds: number[]
}

export interface ProjectHealthPulse {
  projectId: number
  status: 'GREEN' | 'YELLOW' | 'RED' | 'INSUFFICIENT_DATA'
  summary: string
  signals: {
    evidenceReadyPercent: number | null
    totalMandatoryGateRequirements: number
    blockedOver48hCount: number
    weeklyReportsLast14Days: number
    interdisciplinaryBalanceRatio: number | null
  }
  evaluatedAtUtc: string
}

export const createSpecVersion = (projectId: number, deliverableId: number, body: { submissionNote?: string | null; changelog?: string | null }) =>
  httpPost<SpecVersionDto>(`/projects/${projectId}/hub/deliverables/${deliverableId}/versions`, body)
export const compareSpecVersions = (projectId: number, deliverableId: number, fromVersion: number, toVersion: number, signal?: AbortSignal) =>
  httpGet<SpecVersionCompareDto>(`/projects/${projectId}/hub/deliverables/${deliverableId}/compare?fromVersion=${fromVersion}&toVersion=${toVersion}`, signal)

export const listPinnedResources = (projectId: number, signal?: AbortSignal) =>
  httpGet<PinnedResource[]>(`/projects/${projectId}/hub/pinned-resources`, signal)
export const addPinnedResource = (projectId: number, body: { resourceType: string; title: string; url: string }) =>
  httpPost<PinnedResource>(`/projects/${projectId}/hub/pinned-resources`, body)
export const deletePinnedResource = (projectId: number, resourceId: number) =>
  httpDelete(`/projects/${projectId}/hub/pinned-resources/${resourceId}`)

export const getHubChannel = (projectId: number, channelScope: HubChannelScope, signal?: AbortSignal) =>
  httpGet<HubChannelDto>(`/projects/${projectId}/hub/channels/${encodeURIComponent(channelScope)}`, signal)
export const postHubChannelMessage = (projectId: number, channelScope: HubChannelScope, body: { body: string }) =>
  httpPost<HubChannelMessage>(`/projects/${projectId}/hub/channels/${encodeURIComponent(channelScope)}/messages`, body)
export const convertHubMessageToTask = (projectId: number, messageId: number, body: { milestoneId?: number | null; title?: string | null } = {}) =>
  httpPost<ChatConvertedTaskDto>(`/projects/${projectId}/hub/chat/messages/${messageId}/to-task`, body)
export const convertHubMessageToDecision = (projectId: number, messageId: number, body: { meetingId?: number | null; content?: string | null } = {}) =>
  httpPost<ChatConvertedDecisionDto>(`/projects/${projectId}/hub/chat/messages/${messageId}/to-decision`, body)

export const listAnchoredComments = (projectId: number, gateCode: string, signal?: AbortSignal) =>
  httpGet<AnchoredComment[]>(`/projects/${projectId}/hub/gates/${encodeURIComponent(gateCode)}/anchored-comments`, signal)
export const createAnchoredComment = (
  projectId: number,
  gateCode: string,
  body: { evidenceId?: number | null; anchorRef: string; severity: 'INFO' | 'WARNING' | 'CRITICAL'; content: string },
) => httpPost<AnchoredComment>(`/projects/${projectId}/hub/gates/${encodeURIComponent(gateCode)}/anchored-comments`, body)
export const resolveAnchoredComment = (projectId: number, gateCode: string, commentId: number) =>
  httpPost<AnchoredComment>(`/projects/${projectId}/hub/gates/${encodeURIComponent(gateCode)}/anchored-comments/${commentId}/resolve`, {})

export const getInternalHeatmap = (projectId: number, weeks = 4, signal?: AbortSignal) =>
  httpGet<InternalContributionHeatmap>(`/projects/${projectId}/hub/contribution-heatmap?weeks=${weeks}`, signal)
export const linkEvidenceToRubric = (projectId: number, body: { evidenceId: number; rubricCriterionId: number }) =>
  httpPost<EvidenceRubricLinkDto>(`/projects/${projectId}/hub/evidence-rubric-links`, body)
export const listEvidenceRubricLinks = (projectId: number, signal?: AbortSignal) =>
  httpGet<EvidenceRubricLinkDto[]>(`/projects/${projectId}/hub/evidence-rubric-links`, signal)
export const getProjectHealthPulse = (projectId: number, signal?: AbortSignal) =>
  httpGet<ProjectHealthPulse>(`/projects/${projectId}/hub/health-pulse`, signal)
export const getProjectAuditTimeline = (projectId: number, limit = 50, signal?: AbortSignal) =>
  httpGet<ProjectAuditTimelineEntry[]>(`/projects/${projectId}/hub/audit-timeline?limit=${limit}`, signal)
