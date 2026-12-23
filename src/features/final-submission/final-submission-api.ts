import { HttpError, httpGet, httpGetBlob, httpPatch, httpPost, httpPut } from '../../services/http/http-client'
import type { ExternalPortalsDto } from '../../services/api/external-portals.api'
import type { PreDefenseDraftItemDto } from '../review-gates/api/project-checklists-api'
import type { PagedResult } from '../../types/backend'

export interface MentorFinalReviewDto {
  reviewId: number
  reviewerUserId: number
  reviewerName: string
  majorId?: number | null
  majorCode?: string | null
  majorName?: string | null
  decision: 'PENDING' | 'APPROVED' | 'RETURNED'
  feedbackNotes?: string | null
  reviewedAt?: string | null
  concurrencyToken: string
}

export interface EdunextReceiptDto {
  submissionUrl?: string | null
  receiptCode?: string | null
  submittedAt?: string | null
}

export interface FinalHandoverLockStatusDto {
  projectId: number
  projectStatus: string
  lockWorkflowStatus: 'OPEN' | 'PENDING_MENTOR_CHECK' | 'PENDING_SUPERVISOR_LOCK' | 'LOCKED' | string
  lockRequestedBy?: number | null
  lockRequestedAt?: string | null
  lockedBySupervisorId?: number | null
  forceLockedBy?: number | null
  forceLockReason?: string | null
  coldManifestSha256?: string | null
  finalSubmissionId?: number | null
  coldPackageId?: number | null
  draftConcurrencyToken?: string | null
  blockers?: string[] | null
  hasG3Checklist?: boolean
  lastReturnReason?: string | null
  lastReturnedAt?: string | null
  draftNotes?: string | null
  draftItems?: PreDefenseDraftItemDto[] | null
  activeMemberCount?: number | null
  submissionCycle?: number
  boxVotingStatus?: string | null
  mentorReviews?: MentorFinalReviewDto[] | null
  edunextReceipt?: EdunextReceiptDto | null
  externalPortals?: ExternalPortalsDto | null
}

export interface FinalPeriod { id: number; name: string; status: string; startAt: string; endAt: string; canPrepareDraft: boolean; blockers: string[] }
export interface FinalDraftItem { deliverableVersionId: number; deliverableId: number; title: string; versionNumber: number; versionStatus: string; isEligible: boolean }
export interface FinalDraft {
  id: number; projectId: number; projectPeriodId: number; status: string; isLocked: boolean; notes: string | null
  concurrencyToken: string; canEdit: boolean; editBlockers: string[]; items: FinalDraftItem[]
  lockWorkflowStatus?: 'OPEN' | 'PENDING_MENTOR_CHECK' | 'PENDING_SUPERVISOR_LOCK' | 'LOCKED'
  submissionCycle?: number
  boxVotingStatus?: string | null
  mentorReviews?: MentorFinalReviewDto[]
  edunextReceipt?: EdunextReceiptDto | null
  lockRequestedBy?: number | null
  lockRequestedAt?: string | null
  lockedBySupervisorId?: number | null
  forceLockedBy?: number | null
  forceLockReason?: string | null
}
export interface FinalRequirements {
  projectId: number; concurrencyToken: string | null
  items: Array<{ deliverableId: number; title: string }>
  canManage?: boolean
}
export interface CreateRequiredDeliverableInput {
  title: string
  description?: string | null
  deliverableType?: string | null
  dueAt?: string | null
  markAsRequired?: boolean
}
export interface CreatedRequiredDeliverableResponse {
  deliverable: {
    id: number
    projectId: number
    milestoneId: number | null
    title: string
    description: string | null
    deliverableType: string | null
    dueAt: string | null
    status: string
    createdBy: number
    latestVersion: number
  }
  requirements: FinalRequirements
}
export interface FinalChecklist {
  projectId: number; projectPeriodId: number | null; deadline: string | null
  draftConcurrencyToken: string | null; requirementsConcurrencyToken: string | null
  canSubmit: boolean; blockers: string[]
  items: Array<{ deliverableId: number; title: string; selectedVersionId: number | null; selectedVersionNumber?: number | null; isComplete: boolean }>
}
export interface LockedFinalSubmission {
  id: number; projectId: number; projectPeriodId: number; status: string; isLocked: boolean
  submittedBy: number; submittedAt: string; deadline: string; notes: string | null
  items: Array<{ deliverableVersionId: number; deliverableId: number; title: string; versionNumber: number; statusAtSubmission: string; wasRequired: boolean; files: Array<{ id: number; fileName: string; contentType: string; sizeBytes: number; scanStatus?: string; scanDetails?: string | null }> }>
}

const root = (projectId: number) => `/v1/projects/${projectId}`

async function optional<T>(request: Promise<T>): Promise<T | null> {
  try { return await request } catch (reason) { if (reason instanceof HttpError && reason.status === 404) return null; throw reason }
}

export const getFinalPeriods = (projectId: number, page = 1) => httpGet<PagedResult<FinalPeriod>>(`${root(projectId)}/final-submission-periods?page=${page}&pageSize=100`)

export const getFinalHandoverLockStatus = (projectId: number, signal?: AbortSignal) =>
  httpGet<FinalHandoverLockStatusDto>(`${root(projectId)}/final-submission/lock-status`, signal)

export const mentorReviewFinalSubmission = (
  projectId: number,
  input: { decision: 'APPROVE_MENTOR_CHECK' | 'RETURN_TO_OPEN'; notes?: string | null; concurrencyToken?: string | null },
) => httpPost<FinalHandoverLockStatusDto>(`${root(projectId)}/final-submission/mentor-review`, input)

export const saveEdunextReceipt = (
  projectId: number,
  input: { submissionUrl?: string | null; receiptCode?: string | null },
) => httpPatch<EdunextReceiptDto>(`${root(projectId)}/final-submission/edunext-receipt`, input)
export const getFinalDraft = (projectId: number) => optional(httpGet<FinalDraft>(`${root(projectId)}/final-submission-draft`))
export const createFinalDraft = (projectId: number, body: { projectPeriodId: number; notes: string | null; deliverableVersionIds: number[] }) => httpPost<FinalDraft>(`${root(projectId)}/final-submission-draft`, body)
export const updateFinalDraft = (projectId: number, body: { projectPeriodId: number; notes: string | null; deliverableVersionIds: number[]; concurrencyToken: string }) => httpPut<FinalDraft>(`${root(projectId)}/final-submission-draft`, body)
export const getFinalRequirements = (projectId: number) => httpGet<FinalRequirements>(`${root(projectId)}/final-submission/requirements`)
export const configureFinalRequirements = (projectId: number, deliverableIds: number[], concurrencyToken: string | null) => httpPut<FinalRequirements>(`${root(projectId)}/final-submission/requirements`, { deliverableIds, concurrencyToken })
export const createRequiredDeliverable = (projectId: number, body: CreateRequiredDeliverableInput) => httpPost<CreatedRequiredDeliverableResponse>(`${root(projectId)}/final-submission/requirements/deliverables`, body)
export const getFinalChecklist = (projectId: number) => httpGet<FinalChecklist>(`${root(projectId)}/final-submission/checklist`)
export const getLockedFinalSubmission = (projectId: number) => optional(httpGet<LockedFinalSubmission>(`${root(projectId)}/final-submission`))
export const downloadLockedFile = (projectId: number, fileId: number) => httpGetBlob(`${root(projectId)}/final-submission/files/${fileId}/download`)
export const downloadLockedBundle = (projectId: number) => httpGetBlob(`${root(projectId)}/final-submission/download-bundle`)
export const submitFinalSubmission = (projectId: number, draftConcurrencyToken: string, requirementsConcurrencyToken: string) => httpPost<LockedFinalSubmission>(`${root(projectId)}/final-submission`, { draftConcurrencyToken, requirementsConcurrencyToken })
