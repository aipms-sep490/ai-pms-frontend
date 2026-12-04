import { httpDelete, httpGet, httpGetBlob, httpPost, httpPut } from '../http/http-client'
import type { PagedResult } from '../../types/backend'
import type { EvaluationAssignment, EvaluationDraft, EvaluationScheme, EvaluationScope, EvaluationScoreInput, EvaluationStage, EvaluatorRole, SchemeEvaluatorWeight, SchemePolicy } from '../../features/evaluations/evaluation-types'

/** Server-issued direct-assignment authority. `canScore` is authoritative for score mutations. */
export interface EvaluationAssignmentDetail {
  assignment: EvaluationAssignment
  canScore: boolean
  legacyReadOnly: boolean
  denialReason: string | null
  /** BE-09 projection, nullable while the contract is pending or for legacy assignments. */
  schemeIsDemo?: boolean | null
  schemeApprovalStatus?: string | null
  /** Required before FE may describe a rubric as officially approved. BE-09 plan must add this field. */
  schemeApprovalReference?: string | null
  /** Nullable until BE-09; never infer a legacy stage or component weight. */
  stage?: EvaluationStage | null
  componentStudentWeightPercent?: number | null
  completedEvaluators?: number | null
  requiredEvaluators?: number | null
}

/** Deliberately metadata-only evidence projection, scoped by the Backend to the assignment. */
/** One report file an evaluator may open while scoring. `reportType` labels the COLD report slot
 * (e.g. "Software Requirement") when the backend provides it. */
export interface EvidenceFile { evidenceItemId?: number; id: number; fileName: string; contentType: string; sizeBytes: number; reportType?: string | null; deliverableVersionId?: number | null; versionNumber?: number | null; sha256?: string | null; coldSubmissionId?: number | null }

/** Wire projection from staging; item id and fileId identify different resources. */
export interface EvaluationEvidenceItem {
  id: number
  title: string | null
  description: string | null
  sourceType: string | null
  sourceId: number | null
  fileId: number | null
  fileName: string | null
  contentType: string | null
  fileSizeBytes: number | null
  majorId: number | null
  studentId: number | null
  submittedAt: string | null
  downloadUrl: string | null
  deliverableVersionId: number | null
  versionNumber: number | null
  sha256: string | null
  coldSubmissionId: number | null
}

export interface EvaluationAssignmentEvidence {
  assignmentId: number
  projectId: number
  scope: EvaluationScope
  majorId: number | null
  studentId: number | null
  finalSubmissionId: number | null
  submittedAt: string | null
  itemCount: number
  isReadOnly: boolean
  items: EvaluationEvidenceItem[] | null
  stage?: EvaluationStage | null
  coldPackageId?: number | null
}

export function evaluationEvidenceFiles(evidence: EvaluationAssignmentEvidence | null): EvidenceFile[] {
  return (evidence?.items ?? []).flatMap(item => item.fileId == null ? [] : [{
    evidenceItemId: item.id, id: item.fileId, fileName: item.fileName ?? item.title ?? `Tệp #${item.fileId}`,
    contentType: item.contentType ?? 'application/octet-stream', sizeBytes: item.fileSizeBytes ?? 0,
    reportType: item.title, deliverableVersionId: item.deliverableVersionId,
    versionNumber: item.versionNumber, sha256: item.sha256, coldSubmissionId: item.coldSubmissionId,
  }])
}

export interface EligibleEvaluator {
  userId: number
  displayName: string
  departmentId: number
  departmentName: string
  evaluationTypes: Array<'SUPERVISOR' | 'LECTURER' | 'DISCIPLINE_MENTOR' | (string & {})>
}

export const getMyEvaluationAssignments = (page = 1, pageSize = 20, signal?: AbortSignal) => httpGet<PagedResult<EvaluationAssignment>>(`/evaluation-assignments/my?page=${page}&pageSize=${pageSize}`, signal)
export const getEvaluationAssignmentDetail = (assignmentId: number, signal?: AbortSignal) => httpGet<EvaluationAssignmentDetail>(`/evaluation-assignments/${assignmentId}`, signal)
export const getEvaluationAssignmentEvidence = (assignmentId: number, signal?: AbortSignal) => httpGet<EvaluationAssignmentEvidence>(`/evaluation-assignments/${assignmentId}/evidence`, signal)
/** Scoped download: the backend enforces that the evaluator only reaches files within their assignment. */
export const downloadEvaluationEvidenceFile = (assignmentId: number, fileId: number, signal?: AbortSignal) => httpGetBlob(`/evaluation-assignments/${assignmentId}/evidence/files/${fileId}`, { signal })

/**
 * The API is paged. Workspace guards must inspect the complete server-issued
 * assignment collection, rather than treating the first page as an authority
 * decision for a direct assignment URL.
 */
export async function getAllMyEvaluationAssignments(signal?: AbortSignal): Promise<EvaluationAssignment[]> {
  const pageSize = 100
  const first = await getMyEvaluationAssignments(1, pageSize, signal)
  const items = [...first.items]
  const pages = Math.ceil(first.totalCount / pageSize)
  for (let page = 2; page <= pages; page += 1) {
    const result = await getMyEvaluationAssignments(page, pageSize, signal)
    items.push(...result.items)
  }
  return items
}
export const getProjectEvaluationAssignments = (projectId: number, status?: 'ACTIVE' | 'REVOKED', signal?: AbortSignal, page = 1) => httpGet<PagedResult<EvaluationAssignment>>(`/projects/${projectId}/evaluation-assignments?page=${page}&pageSize=100${status ? `&status=${status}` : ''}`, signal)
export interface EvaluationTarget { componentId: number; scope: EvaluationScope; majorId: number | null; studentId: number | null }
export const getEvaluationSchemes = (projectId: number, signal?: AbortSignal) => httpGet<EvaluationScheme[]>(`/evaluation-schemes?projectId=${projectId}`, signal)
export interface EvaluationSchemeComponentInput {
  name: string
  scope: EvaluationScope
  majorId: number | null
  rubricId: number | null
  projectWeightPercent: number
  studentWeightPercent: number
  requiredEvaluators: number
  /** Preserve historical nulls; never silently backfill a stage while saving other fields. */
  stage?: EvaluationStage | null
  evaluatorWeights?: SchemeEvaluatorWeight[] | null
  targetScope?: 'PROJECT' | 'MAJOR' | 'STUDENT' | null
  isIntegration?: boolean
}
export interface SaveEvaluationSchemeInput {
  projectId: number
  projectPeriodId: number
  name: string
  passThreshold: number
  components: EvaluationSchemeComponentInput[]
  concurrencyToken?: string
  /** Omitted on update retains BE provenance; omitted on create defaults to DEMO. */
  policy?: SchemePolicy
}
export interface BulkApplyEvaluationSchemeInput {
  projectPeriodId: number
  trackCode: string
  name?: string | null
  passThreshold?: number | null
  policy?: SchemePolicy | null
  components?: EvaluationSchemeComponentInput[] | null
  sourceBlueprintId?: number | null
  sourceSchemeId?: number | null
  usePublishedBlueprint?: boolean
  autoPublish?: boolean
}
export interface BulkApplyProjectOutcome {
  projectId: number
  projectCode: string
  status: 'APPLIED' | 'SKIPPED' | 'FAILED' | string
  schemeId?: number | null
  reason?: string | null
}
export interface BulkApplyEvaluationSchemeResult {
  appliedCount: number
  skippedCount: number
  failedCount: number
  appliedProjectIds: number[]
  outcomes: BulkApplyProjectOutcome[]
}
export interface ReplaceEvaluatorResponse {
  revokedAssignment: EvaluationAssignment
  replacementAssignment: EvaluationAssignment
}
export const createEvaluationScheme = (body: SaveEvaluationSchemeInput) => httpPost<EvaluationScheme>('/evaluation-schemes', body)
export const bulkApplyEvaluationSchemes = (body: BulkApplyEvaluationSchemeInput) => httpPost<BulkApplyEvaluationSchemeResult>('/evaluation-schemes/bulk-apply', body)
export const updateEvaluationScheme = (id: number, body: SaveEvaluationSchemeInput) => httpPut<EvaluationScheme>(`/evaluation-schemes/${id}`, body)
export const publishEvaluationScheme = (id: number, concurrencyToken: string) => httpPost<EvaluationScheme>(`/evaluation-schemes/${id}/publish`, { concurrencyToken })
export const createEvaluationSchemeVersion = (id: number, concurrencyToken: string) => httpPost<EvaluationScheme>(`/evaluation-schemes/${id}/versions`, { concurrencyToken })
export const deleteEvaluationScheme = (id: number, concurrencyToken: string) => httpDelete(`/evaluation-schemes/${id}?concurrencyToken=${encodeURIComponent(concurrencyToken)}`)
export const getEligibleEvaluators = (projectId: number, periodId: number, target: EvaluationTarget & { replacingAssignmentId?: number | null }, page = 1, pageSize = 100, signal?: AbortSignal) => httpGet<PagedResult<EligibleEvaluator>>(`/projects/${projectId}/eligible-evaluators?${new URLSearchParams({ periodId: String(periodId), componentId: String(target.componentId), scope: target.scope, ...(target.majorId !== null ? { majorId: String(target.majorId) } : {}), ...(target.studentId !== null ? { studentId: String(target.studentId) } : {}), ...(target.replacingAssignmentId ? { replacingAssignmentId: String(target.replacingAssignmentId) } : {}), page: String(page), pageSize: String(pageSize) })}`, signal)
export const assignEvaluator = (projectId: number, body: { evaluatorId: number; projectPeriodId: number; evaluationType: EvaluatorRole } & EvaluationTarget) => httpPost<EvaluationAssignment>(`/projects/${projectId}/evaluation-assignments`, body)
export const revokeEvaluator = (assignmentId: number, concurrencyToken: string, reason: string) => httpPost<EvaluationAssignment>(`/evaluation-assignments/${assignmentId}/revoke`, { concurrencyToken, reason })
export const replaceEvaluator = (
  assignmentId: number,
  body: { replacementEvaluatorId: number; concurrencyToken: string; reason: string; updateCommitteeIfNeeded?: boolean },
) => httpPost<ReplaceEvaluatorResponse>(`/evaluation-assignments/${assignmentId}/replace`, body)
export const createEvaluationDraft = (assignmentId: number) => httpPost<EvaluationDraft>(`/evaluation-assignments/${assignmentId}/evaluation`)
export const getEvaluationDraft = (evaluationId: number, signal?: AbortSignal) => httpGet<EvaluationDraft>(`/evaluations/${evaluationId}`, signal)
export const getProjectEvaluations = (projectId: number, signal?: AbortSignal, page = 1) => httpGet<PagedResult<EvaluationDraft>>(`/projects/${projectId}/evaluations?page=${page}&pageSize=100`, signal)
export const saveEvaluationDraft = (evaluationId: number, body: { concurrencyToken: string; comments: string | null; scores: EvaluationScoreInput[] }) => httpPut<EvaluationDraft>(`/evaluations/${evaluationId}/draft`, body)
export const finalizeEvaluation = (evaluationId: number, concurrencyToken: string) => httpPost<EvaluationDraft>(`/evaluations/${evaluationId}/finalize`, { concurrencyToken })

export interface WorkbenchAssignmentSummary {
  assignmentId: number
  evaluationId: number | null
  scope: EvaluationScope | string
  stage: EvaluationStage | null
  componentName: string | null
  status: 'NOT_STARTED' | 'DRAFT' | 'FINALIZED' | string
  totalScore: number | null
  missingCriteriaCount: number
  evaluationConcurrencyToken: string | null
}

export interface ScoringWorkbenchRosterMember {
  studentId: number
  studentCode: string | null
  fullName: string
  majorId: number | null
  majorCode: string | null
  majorName: string | null
  isLeader: boolean
  contributionPercent: number
  individualProcessScore: number | null
  individualProcessComplete: boolean
  assignments: WorkbenchAssignmentSummary[]
}

export interface ProjectScoringWorkbench {
  projectId: number
  projectTitle: string
  projectStatus: string
  failingComponentThreshold: number
  roster: ScoringWorkbenchRosterMember[]
  projectLevelAssignments: WorkbenchAssignmentSummary[]
  calculationFormula?: string | null
}

export interface BatchFinalizeEvaluationsResponse {
  projectId: number
  finalizedCount: number
  evaluations: EvaluationDraft[]
}

export const getProjectScoringWorkbench = (projectId: number, signal?: AbortSignal) =>
  httpGet<ProjectScoringWorkbench>(`/projects/${projectId}/scoring-workbench`, signal)

export const batchFinalizeEvaluations = (
  projectId: number,
  items: Array<{ evaluationId: number; concurrencyToken: string }>,
) => httpPost<BatchFinalizeEvaluationsResponse>(`/projects/${projectId}/evaluations/batch-finalize`, { items })

export interface GateIndividualProcessScoreItem {
  id: number
  gateInstanceId: number
  gateNumber: number
  studentId: number
  supervisorAssignmentId: number
  score: number | null
  gateWeightPercent: number
  mentorReferenceNotes: string | null
  comments: string | null
  status: 'DRAFT' | 'FINALIZED' | string
  concurrencyToken: string
  updatedAt: string
  finalizedAt: string | null
}

export interface StudentIndividualProcessSummary {
  studentId: number
  studentName: string
  majorId: number | null
  cumulativeScore: number | null
  isComplete: boolean
  gateScores: GateIndividualProcessScoreItem[]
}

export interface IndividualProcessGateStatus {
  gateInstanceId: number
  gateNumber: number
  gateCode: string
  status: string
}

export interface ProjectIndividualProcessScores {
  projectId: number
  viewerRole: string
  canEdit: boolean
  gateWeights: Array<{ gateNumber: number; weightPercent: number }>
  students: StudentIndividualProcessSummary[]
  gateStatuses?: IndividualProcessGateStatus[] | null
}

export const getProjectIndividualProcessScores = (projectId: number, signal?: AbortSignal) =>
  httpGet<ProjectIndividualProcessScores>(`/projects/${projectId}/individual-process-scores`, signal)

export const saveIndividualProcessScore = (
  projectId: number,
  gateInstanceId: number,
  studentId: number,
  body: { score: number; comments?: string | null; mentorReferenceNotes?: string | null; concurrencyToken?: string | null },
) => httpPut<GateIndividualProcessScoreItem>(`/projects/${projectId}/gates/${gateInstanceId}/individual-process-scores/${studentId}`, body)

export const finalizeIndividualProcessScore = (
  projectId: number,
  gateInstanceId: number,
  studentId: number,
  concurrencyToken: string,
) => httpPost<GateIndividualProcessScoreItem>(`/projects/${projectId}/gates/${gateInstanceId}/individual-process-scores/${studentId}/finalize`, { concurrencyToken })

export const saveIndividualProcessMentorNote = (
  projectId: number,
  gateInstanceId: number,
  studentId: number,
  body: { mentorReferenceNotes: string; concurrencyToken?: string | null },
) => httpPut<GateIndividualProcessScoreItem>(`/projects/${projectId}/gates/${gateInstanceId}/individual-process-scores/${studentId}/mentor-note`, body)

export const batchSaveIndividualProcessScores = (
  projectId: number,
  gateInstanceId: number,
  items: Array<{ studentId: number; score: number; comments?: string | null; mentorReferenceNotes?: string | null; concurrencyToken?: string | null }>,
) => httpPut<GateIndividualProcessScoreItem[]>(`/projects/${projectId}/gates/${gateInstanceId}/individual-process-scores/batch`, { items })

export const batchFinalizeIndividualProcessScores = (
  projectId: number,
  gateInstanceId: number,
  studentIds?: number[] | null,
) => httpPost<GateIndividualProcessScoreItem[]>(`/projects/${projectId}/gates/${gateInstanceId}/individual-process-scores/batch-finalize`, { studentIds: studentIds ?? null })

export const reopenIndividualProcessScore = (
  projectId: number,
  gateInstanceId: number,
  studentId: number,
  body: { reason: string; concurrencyToken: string },
) => httpPost<GateIndividualProcessScoreItem>(`/projects/${projectId}/gates/${gateInstanceId}/individual-process-scores/${studentId}/reopen`, body)
