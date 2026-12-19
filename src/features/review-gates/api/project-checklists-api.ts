import { httpDelete, httpGet, httpPost, httpPut } from '../../../services/http/http-client'

export interface MasterChecklistItemDefinition {
  itemCode: string
  section: string
  trackScope: 'COMMON' | 'IT' | 'MKT' | 'INTEGRATION'
  majorId?: number | null
  conditionTag: string
  coreQuestion: string
  priority: 'Mandatory' | 'Recommended' | 'Conditional'
  weight: number
}

export type MasterChecklistItemInput = MasterChecklistItemDefinition

export interface UpdateMasterChecklistTemplateRequest {
  name: string
  concurrencyToken: string
  items: MasterChecklistItemInput[]
}

export interface WithdrawRosterMemberRequest {
  studentUserId: number
  reason: string
  replacementLeaderUserId?: number | null
}

export interface WithdrawRosterMemberResultDto {
  projectId: number
  studentUserId: number
  waivedGateRequirements: number
  waivedColdChecklistItems: number
  withdrawnAt: string
  newLeaderUserId?: number | null
}

export interface ExpandStudentRequirementsResultDto {
  projectId: number
  gateCode: string
  createdRequirementCount: number
  activeStudentCount: number
}

export interface MasterChecklistTemplateDto {
  id: number
  academicSemesterId: number
  trackCode: 'IT_ONLY' | 'MKT_ONLY' | 'IT_MKT'
  code: string
  name: string
  version: number
  status: 'DRAFT' | 'PUBLISHED' | 'RETIRED'
  leadDepartmentId: number
  items: MasterChecklistItemDefinition[]
  concurrencyToken: string
  createdAt: string
  publishedAt?: string | null
}

export interface CreateMasterChecklistTemplateRequest {
  academicSemesterId: number
  trackCode: 'IT_ONLY' | 'MKT_ONLY' | 'IT_MKT'
  code: string
  name: string
  leadDepartmentId: number
  items: MasterChecklistItemDefinition[]
}

export interface ChecklistItemReviewerEvaluationDto {
  reviewerUserId: number
  reviewerName?: string | null
  score: number
  notes?: string | null
  evaluatedAt: string
  updatedAt: string
}

export interface ChecklistReviewerDecisionDto {
  reviewerUserId: number
  reviewerName?: string | null
  recommendation: 'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED'
  updatedAt: string
}

export interface ProjectChecklistItemDto {
  id: number
  itemCode: string
  section: string
  trackScope: 'COMMON' | 'IT' | 'MKT' | 'INTEGRATION'
  majorId?: number | null
  conditionTag: string
  coreQuestion: string
  priority: 'Mandatory' | 'Recommended' | 'Conditional'
  weight: number
  isApplicable: boolean
  naReason?: string | null
  tailoredCheckpoints?: string | null
  tailoredEvidence?: string | null
  reviewerFocusPrompt?: string | null
  sourceRef?: string | null
  advisoryStatus?: string | null
  advisoryNotes?: string | null
  reviewerScore?: number | null
  reviewerNotes?: string | null
  reviewerBy?: number | null
  reviewerEvaluations?: ChecklistItemReviewerEvaluationDto[] | null
}

export interface ChecklistNormalizedScoreDto {
  totalApplicableWeight: number
  earnedWeightedScore: number
  normalizedScoreOutOf10: number | null
  ratingBand: string
  applicableCount: number
  scoredCount: number
  naCount: number
}

export interface ProjectGateChecklistDto {
  id: number
  projectId: number
  gateInstanceId: number
  gateCode: string
  templateId?: number | null
  version: number
  status: 'DRAFT' | 'PUBLISHED'
  advisorRecommendation: 'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED'
  reviewerRecommendation: 'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED'
  review3ConsensusStatus: 'PENDING_RECOMMENDATIONS' | 'AGREE' | 'DISAGREE'
  concurrencyToken: string
  scoreSummary?: ChecklistNormalizedScoreDto | null
  items: ProjectChecklistItemDto[]
  reviewerDecisions?: ChecklistReviewerDecisionDto[] | null
}

export interface ChecklistDiffPreviewDto {
  checklistId: number
  version: number
  status: string
  totalItems: number
  applicableItems: number
  naItems: number
  tailoredItems: number
  entries: Array<{
    itemCode: string
    section: string
    priority: string
    isApplicable: boolean
    naReason?: string | null
    coreQuestion: string
    tailoredCheckpoints?: string | null
    tailoredEvidence?: string | null
  }>
}

export interface PreDefenseDraftFileDto {
  id: number
  fileName: string
  contentType: string
  sizeBytes: number
  scanStatus?: string
  scanDetails?: string | null
}

export interface PreDefenseDraftItemDto {
  deliverableVersionId: number
  deliverableId: number
  title: string
  versionNumber: number
  versionStatus: string
  wasRequired: boolean
  files: PreDefenseDraftFileDto[]
}

export interface PreDefenseLockStatusDto {
  projectId: number
  projectStatus: string
  lockWorkflowStatus: 'OPEN' | 'PENDING_MENTOR_CHECK' | 'PENDING_SUPERVISOR_LOCK' | 'LOCKED'
  coldManifestSha256?: string | null
  lockedBySupervisorId?: number | null
  forceLockedBy?: number | null
  forceLockReason?: string | null
  lockRequestedBy?: number | null
  lockRequestedAt?: string | null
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
  manifestFileCount?: number | null
  submissionCycle?: number
  boxVotingStatus?: string | null
  mentorReviews?: Array<{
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
  }> | null
  edunextReceipt?: {
    submissionUrl?: string | null
    receiptCode?: string | null
    submittedAt?: string | null
  } | null
  externalPortals?: {
    flmUrl: string
    eduNextUrl: string
    fapUrl: string
    flmLabel?: string | null
    eduNextLabel?: string | null
    fapLabel?: string | null
  } | null
}

export const listChecklistTemplates = (params?: { semesterId?: number; trackCode?: string }) => {
  const qs = new URLSearchParams()
  if (params?.semesterId) qs.set('semesterId', String(params.semesterId))
  if (params?.trackCode) qs.set('trackCode', params.trackCode)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return httpGet<MasterChecklistTemplateDto[]>(`/checklist-templates${suffix}`)
}

export const createChecklistTemplate = (body: CreateMasterChecklistTemplateRequest) =>
  httpPost<MasterChecklistTemplateDto>('/checklist-templates', body)

export const updateChecklistTemplate = (templateId: number, body: UpdateMasterChecklistTemplateRequest) =>
  httpPut<MasterChecklistTemplateDto>(`/checklist-templates/${templateId}`, body)

export const deleteChecklistTemplate = (templateId: number) =>
  httpDelete<void>(`/checklist-templates/${templateId}`)

export const publishChecklistTemplate = (templateId: number) =>
  httpPost<MasterChecklistTemplateDto>(`/checklist-templates/${templateId}/publish`, {})

export const withdrawProjectMember = (projectId: number, body: WithdrawRosterMemberRequest) =>
  httpPost<WithdrawRosterMemberResultDto>(`/projects/${projectId}/roster/withdraw-member`, body)

export const expandEachStudentRequirements = (projectId: number, gateCode: string) =>
  httpPost<ExpandStudentRequirementsResultDto>(
    `/projects/${projectId}/review-gates/${encodeURIComponent(gateCode)}/expand-student-requirements`,
    {},
  )

export const createProjectChecklistFromTemplate = (projectId: number, gateCode: string, templateId: number) =>
  httpPost<ProjectGateChecklistDto>(
    `/projects/${projectId}/review-gates/${encodeURIComponent(gateCode)}/checklist?templateId=${templateId}`,
    {},
  )

export const getProjectGateChecklist = (projectId: number, gateCode: string) =>
  httpGet<ProjectGateChecklistDto>(`/projects/${projectId}/review-gates/${encodeURIComponent(gateCode)}/checklist`)

export const tailorProjectChecklist = (
  projectId: number,
  checklistId: number,
  body: {
    concurrencyToken: string
    items: Array<{
      itemCode: string
      isApplicable: boolean
      naReason?: string | null
      tailoredCheckpoints?: string | null
      tailoredEvidence?: string | null
      reviewerFocusPrompt?: string | null
      sourceRef?: string | null
    }>
  },
) => httpPut<ProjectGateChecklistDto>(`/projects/${projectId}/checklists/${checklistId}/tailor`, body)

export const getChecklistDiffPreview = (projectId: number, checklistId: number) =>
  httpGet<ChecklistDiffPreviewDto>(`/projects/${projectId}/checklists/${checklistId}/diff`)

export const publishProjectChecklist = (projectId: number, checklistId: number) =>
  httpPost<ProjectGateChecklistDto>(`/projects/${projectId}/checklists/${checklistId}/publish`, {})

export const submitChecklistAdvisory = (
  projectId: number,
  checklistId: number,
  body: {
    items: Array<{ itemCode: string; status: string; notes?: string | null }>
    advisorRecommendation?: 'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED' | null
  },
) => httpPost<ProjectGateChecklistDto>(`/projects/${projectId}/checklists/${checklistId}/advisory`, body)

export const submitChecklistReviewerScore = (
  projectId: number,
  checklistId: number,
  body: {
    items: Array<{ itemCode: string; score: 0 | 0.5 | 1; notes?: string | null }>
    reviewerRecommendation?: 'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED' | null
  },
) => httpPost<ProjectGateChecklistDto>(`/projects/${projectId}/checklists/${checklistId}/reviewer-score`, body)

export const getPreDefenseLockStatus = (projectId: number) =>
  httpGet<PreDefenseLockStatusDto>(`/projects/${projectId}/final-submission/lock-status`)

export const requestFinalLock = (projectId: number, concurrencyToken?: string | null) =>
  httpPost<PreDefenseLockStatusDto>(
    `/projects/${projectId}/final-submission/request-lock`,
    concurrencyToken ? { concurrencyToken } : {},
  )

export const supervisorDecideFinalLock = (
  projectId: number,
  body: { decision: 'LOCK' | 'RETURN_TO_OPEN'; notes?: string; concurrencyToken?: string | null },
) => httpPost<PreDefenseLockStatusDto>(`/projects/${projectId}/final-submission/supervisor-lock`, body)

export const forceLockFinal = (projectId: number, reason: string, concurrencyToken?: string | null) =>
  httpPost<PreDefenseLockStatusDto>(`/projects/${projectId}/final-submission/force-lock`, {
    reason,
    ...(concurrencyToken ? { concurrencyToken } : {}),
  })

export const reopenFinalLock = (projectId: number, body: { reason: string; concurrencyToken?: string | null }) =>
  httpPost<PreDefenseLockStatusDto>(`/projects/${projectId}/final-submission/reopen`, body)
