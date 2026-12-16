import { httpDelete, httpGet, httpGetBlob, httpPatch, httpPost } from '../http/http-client'

export type AnnotationTargetType = 'GATE_EVIDENCE' | 'DELIVERABLE_VERSION' | 'PROJECT_FILE'
export type AnnotationAnchorType = 'TEXT_HIGHLIGHT' | 'AREA_BOX'
export type AnnotationSeverity = 'MUST_FIX' | 'CLARIFY' | 'SUGGESTION'
export type AnnotationVisibility = 'DRAFT' | 'PUBLISHED'
export type AnnotationStatus = 'OPEN' | 'RESOLVED_BY_STUDENT' | 'VERIFIED' | 'REOPENED'

export interface AnnotationRectDto {
  x: number
  y: number
  w: number
  h: number
}

export interface DocumentAnnotationReplyDto {
  id: number
  annotationId: number
  authorUserId: number
  authorName: string
  body: string
  createdAt: string
}

export interface DocumentAnnotationDto {
  id: number
  projectId: number
  targetType: AnnotationTargetType | string
  targetId: number
  gateCode: string | null
  fileVersion: number
  fileSha256: string
  targetMajorId: number | null
  authorUserId: number
  authorName: string
  authorRole: string
  pageNumber: number
  anchorType: AnnotationAnchorType | string
  rects: AnnotationRectDto[]
  quoteText: string | null
  severity: AnnotationSeverity | string
  rubricCriterionId: number | null
  commentBody: string
  visibility: AnnotationVisibility | string
  status: AnnotationStatus | string
  resolutionNote: string | null
  resolvedBy: number | null
  resolvedByName: string | null
  resolvedAt: string | null
  verifiedBy: number | null
  verifiedByName: string | null
  verifiedAt: string | null
  linkedTaskId: number | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  concurrencyToken: string
  replies: DocumentAnnotationReplyDto[]
}

export interface DocumentAnnotationListDto {
  draftCount: number
  openCount: number
  resolvedCount: number
  verifiedCount: number
  reopenedCount: number
  items: DocumentAnnotationDto[]
  boundMilestoneId?: number | null
  boundMilestoneTitle?: string | null
}

export interface CreateDocumentAnnotationRequest {
  targetType: AnnotationTargetType
  targetId: number
  fileVersion: number
  pageNumber: number
  anchorType: AnnotationAnchorType
  rects: AnnotationRectDto[]
  commentBody: string
  quoteText?: string | null
  severity?: AnnotationSeverity
  gateCode?: string | null
  rubricCriterionId?: number | null
}

export interface PublishAnnotationBatchRequest {
  targetType: AnnotationTargetType
  targetId: number
  fileVersion: number
  autoCreateActionItems?: boolean
}

export interface PublishAnnotationBatchResultDto {
  publishedCount: number
  createdActionItemsCount: number
  items: DocumentAnnotationDto[]
}

export interface UpdateDocumentAnnotationRequest {
  concurrencyToken: string
  commentBody?: string | null
  severity?: AnnotationSeverity | null
  quoteText?: string | null
  rects?: AnnotationRectDto[] | null
  status?: AnnotationStatus | null
  resolutionNote?: string | null
}

export interface ConvertAnnotationToTaskRequest {
  milestoneId: number
  title?: string | null
  assigneeUserIds?: number[] | null
  priority?: string | null
  dueAt?: string | null
  pinWeeklyFocus?: boolean
  disciplines?: Array<{ majorId: number; role: 'PRIMARY' | 'SUPPORTING' }> | null
  labels?: string[] | null
  taskCategory?: string | null
  startAt?: string | null
}

export interface ConvertAnnotationToTaskResultDto {
  annotationId: number
  taskId: number
  taskCode: string
  pinnedToWeeklyFocus: boolean
  annotation: DocumentAnnotationDto
}

export interface RevisionChecklistDto {
  targetType: string
  targetId: number
  previousVersion: number
  totalItems: number
  resolvedOrVerifiedCount: number
  verifiedCount: number
  items: DocumentAnnotationDto[]
}

export interface DocumentAnnotationTargetSummaryDto {
  targetType: string
  targetId: number
  fileVersion: number
  displayName: string | null
  totalCount: number
  draftCount: number
  openCount: number
  mustFixOpenCount: number
  resolvedCount: number
  verifiedCount: number
  firstOpenAnnotationId: number | null
  firstAnnotationId: number | null
}

export interface DocumentAnnotationSummaryDto {
  targets: DocumentAnnotationTargetSummaryDto[]
  items: DocumentAnnotationDto[]
}

export interface SignedPreviewTokenResponse {
  token: string
  expiresAtUtc: string
  streamUrl: string
  safePreviewUrl: string
  contentType: string
  fileName: string
  scanStatus: string
}

export function listDocumentAnnotations(
  projectId: number,
  params: {
    targetType: AnnotationTargetType
    targetId: number
    fileVersion: number
    visibility?: AnnotationVisibility
    status?: AnnotationStatus
  },
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams({
    targetType: params.targetType,
    targetId: String(params.targetId),
    fileVersion: String(params.fileVersion),
  })
  if (params.visibility) qs.set('visibility', params.visibility)
  if (params.status) qs.set('status', params.status)
  return httpGet<DocumentAnnotationListDto>(`/projects/${projectId}/document-annotations?${qs}`, signal)
}

export const createDocumentAnnotation = (projectId: number, body: CreateDocumentAnnotationRequest) =>
  httpPost<DocumentAnnotationDto, CreateDocumentAnnotationRequest>(
    `/projects/${projectId}/document-annotations`,
    body,
  )

export const publishDocumentAnnotationsBatch = (projectId: number, body: PublishAnnotationBatchRequest) =>
  httpPost<PublishAnnotationBatchResultDto, PublishAnnotationBatchRequest>(
    `/projects/${projectId}/document-annotations/publish-batch`,
    body,
  )

export const updateDocumentAnnotation = (
  projectId: number,
  annotationId: number,
  body: UpdateDocumentAnnotationRequest,
) =>
  httpPatch<DocumentAnnotationDto, UpdateDocumentAnnotationRequest>(
    `/projects/${projectId}/document-annotations/${annotationId}`,
    body,
  )

export const deleteDocumentAnnotation = (projectId: number, annotationId: number) =>
  httpDelete<void>(`/projects/${projectId}/document-annotations/${annotationId}`)

export const addDocumentAnnotationReply = (projectId: number, annotationId: number, body: string) =>
  httpPost<DocumentAnnotationReplyDto, { body: string }>(
    `/projects/${projectId}/document-annotations/${annotationId}/replies`,
    { body },
  )

export const convertDocumentAnnotationToTask = (
  projectId: number,
  annotationId: number,
  body: ConvertAnnotationToTaskRequest,
) =>
  httpPost<ConvertAnnotationToTaskResultDto, ConvertAnnotationToTaskRequest>(
    `/projects/${projectId}/document-annotations/${annotationId}/convert-to-task`,
    body,
  )

export function getDocumentRevisionChecklist(
  projectId: number,
  params: { targetType: AnnotationTargetType; targetId: number; previousVersion: number },
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams({
    targetType: params.targetType,
    targetId: String(params.targetId),
    previousVersion: String(params.previousVersion),
  })
  return httpGet<RevisionChecklistDto>(`/projects/${projectId}/document-annotations/revision-checklist?${qs}`, signal)
}

export function getDocumentAnnotationSummary(
  projectId: number,
  params?: {
    targetType?: AnnotationTargetType
    targetIds?: number[]
    includeItems?: boolean
  },
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams()
  if (params?.targetType) qs.set('targetType', params.targetType)
  if (params?.targetIds && params.targetIds.length > 0) qs.set('targetIds', params.targetIds.join(','))
  if (params?.includeItems) qs.set('includeItems', 'true')
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return httpGet<DocumentAnnotationSummaryDto>(`/projects/${projectId}/document-annotations/summary${suffix}`, signal)
}

export async function fetchFileStreamPdf(fileId: number, signal?: AbortSignal): Promise<Blob> {
  const tokenRes = await httpPost<SignedPreviewTokenResponse>(`/files/${fileId}/preview-token`, {}, signal)
  return httpGetBlob(`/files/${fileId}/stream-pdf?token=${encodeURIComponent(tokenRes.token)}`, { signal })
}

export async function fetchGateEvidenceStreamPdf(
  projectId: string | number,
  gateCode: string,
  requirementId: string | number,
  version: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const base = `/projects/${projectId}/review-gates/${encodeURIComponent(gateCode)}/requirements/${requirementId}/evidence/${version}`
  const tokenRes = await httpPost<SignedPreviewTokenResponse>(`${base}/preview-token`, {}, signal)
  return httpGetBlob(`${base}/stream-pdf?token=${encodeURIComponent(tokenRes.token)}`, { signal })
}
