import { httpDelete, httpGet, httpGetBlob, httpPost, httpPostForm, httpPut } from '../../services/http/http-client'
import type { PagedResult } from '../../types/backend'

export interface RubricCriterion {
  id: number; criterionId?: number; name: string; description: string | null; weightPercent: number; maxScore: number | null
  sortOrder: number; isRequired: boolean; children: RubricCriterion[]
  criterionCode?: string | null; learningOutcome?: string | null; evidenceGuidance?: string | null
  targetScope?: 'PROJECT' | 'MAJOR' | 'STUDENT' | null; isIntegration?: boolean
  /** Historical responses may omit the tree parent. */
  parentId?: number | null
  effectiveWeightPercent?: number | null
  levels?: RubricCriterionLevel[]
}
export interface RubricCriterionLevel { levelOrder: number; label: string; descriptor: string; scoreFrom: number | null; scoreTo: number | null }
export type RubricScope = 'COMMON' | 'MAJOR_SPECIFIC' | 'INDIVIDUAL'
export interface RubricApprovalItem {
  id: number
  departmentId: number | null
  scopeRole: 'LEAD' | 'PARTICIPATING' | string | null
  submittedBy: number
  submittedAt: string
  decidedBy: number | null
  decidedAt: string | null
  decision: string | null
  reason: string | null
  isSingleStaffSelfApproval: boolean
}
export interface RubricScopeFields {
  projectMode?: 'SINGLE_MAJOR' | 'INTERDISCIPLINARY' | null
  evaluationStage?: 'ON_GOING' | 'COLD' | 'DEFENSE' | null
  evaluationScope?: RubricScope | null
  majorId?: number | null
  participatingDepartmentId?: number | null
  effectiveFrom?: string | null
  effectiveTo?: string | null
}
export interface Rubric {
  id: number; departmentId: number | null; participatingDepartmentId?: number | null; academicSemesterId: number | null; code: string; name: string
  description: string | null; status: string; version: number; concurrencyToken: string; canEdit: boolean
  criteria: RubricCriterion[]
  /** Server configuration is required before FE can claim a draft is submittable. */
  requiredLevelCount?: number | null
  /** BE-08 advertises the approval workflow; absent keeps the current publish path. */
  canSubmitForApproval?: boolean
  approvalReference?: string | null
  canApprove?: boolean
  canReject?: boolean
  requiresApprovalReferenceForSelfApproval?: boolean
  approvals?: RubricApprovalItem[]
  previousVersion?: Rubric | null
  projectMode?: RubricScopeFields['projectMode']; evaluationStage?: RubricScopeFields['evaluationStage']
  evaluationScope?: RubricScopeFields['evaluationScope']; majorId?: number | null
  effectiveFrom?: string | null; effectiveTo?: string | null
}
export interface CriterionInput {
  name: string; description: string | null; weightPercent: number; maxScore: number | null
  sortOrder: number; isRequired: boolean; children: CriterionInput[]
  criterionCode?: string | null; learningOutcome?: string | null; evidenceGuidance?: string | null
  targetScope?: 'PROJECT' | 'MAJOR' | 'STUDENT' | null; isIntegration?: boolean
  effectiveWeightPercent?: number | null
  levels?: RubricCriterionLevel[]
}
export interface RubricDraft extends RubricScopeFields { name: string; description: string | null; criteria: CriterionInput[] }
export interface RubricWorkbookStagedRow {
  rowNumber: number
  code: string
  parentCode: string
  name: string
  description: string | null
  weightPercent: number
  maxScore: number | null
  sortOrder: number
  isRequired: boolean
  learningOutcome: string | null
  evidenceGuidance: string | null
  targetScope: 'PROJECT' | 'MAJOR' | 'STUDENT' | null
  isIntegration: boolean
  hasError: boolean
}
export interface RubricWorkbookPreview {
  draft: (RubricDraft & { concurrencyToken: string }) | null
  issues: Array<{ cell: string; message: string }>
  changes: string[]
  stagedRows?: RubricWorkbookStagedRow[]
}
export const downloadRubricWorkbook = (id: number) => httpGetBlob(`/v1/rubrics/${id}/workbook`)
export const previewRubricWorkbook = (id: number, file: File) => {
  const body = new FormData(); body.append('file', file)
  return httpPostForm<RubricWorkbookPreview>(`/v1/rubrics/${id}/workbook/preview`, body)
}
export const cloneRubricCriterion = (id: number, criterionId: number, concurrencyToken: string) =>
  httpPost<Rubric>(`/v1/rubrics/${id}/criteria/${criterionId}/clone`, { concurrencyToken })

export interface ListRubricsFilters {
  academicSemesterId?: number
  departmentId?: number
  projectMode?: string
}

export const listRubrics = (
  page = 1,
  status?: string,
  pageSize = 10,
  filters?: ListRubricsFilters,
) => {
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (status) query.set('status', status)
  if (filters?.academicSemesterId != null) query.set('academicSemesterId', String(filters.academicSemesterId))
  if (filters?.departmentId != null) query.set('departmentId', String(filters.departmentId))
  if (filters?.projectMode) query.set('projectMode', filters.projectMode)
  return httpGet<PagedResult<Rubric>>(`/v1/rubrics?${query}`)
}
export const getRubric = (id: number) => httpGet<Rubric>(`/v1/rubrics/${id}`)
export const createRubric = (draft: RubricDraft & { departmentId: number; academicSemesterId: number; code: string }) => httpPost<Rubric>('/v1/rubrics', draft)
export const updateRubric = (id: number, draft: RubricDraft, concurrencyToken: string) => httpPut<Rubric>(`/v1/rubrics/${id}`, { ...draft, concurrencyToken })
export const publishRubric = (id: number, concurrencyToken: string) => httpPost<Rubric>(`/v1/rubrics/${id}/publish`, { concurrencyToken })
export const retireRubric = (id: number, concurrencyToken: string) => httpPost<Rubric>(`/v1/rubrics/${id}/retire`, { concurrencyToken })
export const cloneRubric = (id: number, code: string, concurrencyToken: string) => httpPost<Rubric>(`/v1/rubrics/${id}/versions`, { code, concurrencyToken })
export const deleteRubric = (id: number, concurrencyToken: string) => httpDelete(`/v1/rubrics/${id}?concurrencyToken=${encodeURIComponent(concurrencyToken)}`)
/** BE-08 routes; actor authority and four-eyes rule are enforced by the server. */
export const submitRubricForApproval = (id: number, concurrencyToken: string) => httpPost<Rubric>(`/v1/rubrics/${id}/submit-for-approval`, { concurrencyToken })
export const approveRubric = (id: number, concurrencyToken: string, approvalReference: string | null) => httpPost<Rubric>(`/v1/rubrics/${id}/approve`, { concurrencyToken, approvalReference })
export const rejectRubric = (id: number, concurrencyToken: string, reason: string) => httpPost<Rubric>(`/v1/rubrics/${id}/reject`, { concurrencyToken, reason })
