import { httpGet, httpGetBlob, httpPatch, httpPost, httpPostForm, httpPut } from '../http/http-client'

export interface ExternalResultDto {
  projectId: number
  provider: string
  connectionStatus: 'NOT_CONNECTED' | 'SYNCED' | string
  fapPortalUrl: string
  lastSyncedAt: string | null
  message: string
}

export interface ExternalPortalsDto {
  flmUrl: string
  eduNextUrl: string
  fapUrl: string
  flmLabel?: string | null
  eduNextLabel?: string | null
  fapLabel?: string | null
}

export interface ExternalPortalConfigDto {
  id: number
  organizationId: number
  academicSemesterId: number
  departmentId?: number | null
  majorId?: number | null
  portalType: 'FLM' | 'EDUNEXT' | 'FAP' | string
  url: string
  label?: string | null
  updatedBy: number
  updatedAt: string
  concurrencyToken: string
}

export interface UpsertExternalPortalRequest {
  academicSemesterId: number
  departmentId?: number | null
  majorId?: number | null
  portalType: 'FLM' | 'EDUNEXT' | 'FAP'
  url: string
  label?: string | null
  concurrencyToken?: string | null
}

export interface ReferenceRubricCriterionDto {
  id: number
  name: string
  description?: string | null
  weightPercent: number
  maxScore: number
  sortOrder: number
  isIntegration?: boolean | null
  is_integration?: boolean | null
}

export interface ReferenceRubricDto {
  id: number
  code?: string | null
  name: string
  description?: string | null
  evaluationStage?: string | null
  departmentId: number
  majorId?: number | null
  status: string
  criteria: ReferenceRubricCriterionDto[]
}

export interface CompleteDefenseResultDto {
  projectId: number
  previousStatus: string
  newStatus: string
  completedAt: string
  reason?: string | null
}

export interface BatchCompleteDefenseResultDto {
  projectPeriodId: number
  completedCount: number
  skippedCount: number
  completedProjectIds: number[]
}

export interface DefenseEligibilityDto {
  projectId: number
  defenseEligibility: string
  defenseEligibilityNote?: string | null
  defenseEligibilityUpdatedAt?: string | null
}

export interface AssignOrphanStudentRequest {
  studentUserId: number
  reason: string
}

export interface AssignOrphanStudentResultDto {
  teamId: number
  studentUserId: number
  activeMemberCount: number
  assignedAt: string
}

export interface V52StudentImportRow {
  rowNumber: number
  studentCode: string
  fullName: string
  email: string
  phone: string | null
  curriculumCode: string | null
  classCode?: string | null
  specializationCode?: string | null
}

export interface V52StudentImportPreview {
  majorId: number
  majorName: string
  departmentName: string
  rows: Array<{ account: V52StudentImportRow; errors: string[] }>
  canCommit: boolean
}

export interface V52StudentImportCommitResult {
  created: number
  updated?: number
  profilesMarkedVerified?: boolean
  initialCredentials?: Array<{ studentCode: string; fullName: string; email: string; initialPassword: string }> | null
}

export const getProjectExternalPortals = (projectId: number, signal?: AbortSignal) =>
  httpGet<ExternalPortalsDto>(`/projects/${projectId}/external-portals`, signal)

export const upsertExternalPortal = (input: UpsertExternalPortalRequest) =>
  httpPut<ExternalPortalConfigDto>('/departments/academic-setup/external-portals', input)

export const getReferenceRubrics = (projectId: number, signal?: AbortSignal) =>
  httpGet<ReferenceRubricDto[]>(`/rubrics/reference?projectId=${projectId}`, signal)

export const completeProjectDefense = (projectId: number, reason?: string | null) =>
  httpPost<CompleteDefenseResultDto>(`/projects/${projectId}/complete-defense`, { reason: reason ?? null })

export const batchCompletePeriodDefense = (periodId: number, reason?: string | null) =>
  httpPost<BatchCompleteDefenseResultDto>(`/project-periods/${periodId}/projects/complete-defense`, {
    reason: reason ?? null,
  })

export const updateDefenseEligibility = (
  projectId: number,
  eligibility: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'SECOND_DEFENSE' | 'PENDING',
  note?: string | null,
) =>
  httpPatch<DefenseEligibilityDto>(`/projects/${projectId}/defense-eligibility`, {
    eligibility,
    note: note ?? null,
  })

export const assignOrphanStudent = (teamId: number, input: AssignOrphanStudentRequest) =>
  httpPost<AssignOrphanStudentResultDto>(`/departments/teams/${teamId}/assign-orphan-student`, input)

export const previewDepartmentStudentImport = (
  file: File,
  majorId: number,
  upsertExisting = false,
  signal?: AbortSignal,
) => {
  const form = new FormData()
  form.append('file', file)
  form.append('majorId', String(majorId))
  if (upsertExisting) form.append('upsertExisting', 'true')
  return httpPostForm<V52StudentImportPreview>('/users/student-import/preview', form, { signal })
}

export const commitDepartmentStudentImport = (input: {
  majorId: number
  rows: V52StudentImportRow[]
  markProfilesVerified?: boolean
  upsertExisting?: boolean
  requireGoogleSso?: boolean
  officialRosterReference?: string | null
}) =>
  httpPost<V52StudentImportCommitResult>('/users/student-import/commit', {
    majorId: input.majorId,
    rows: input.rows,
    ...(input.markProfilesVerified !== undefined ? { markProfilesVerified: input.markProfilesVerified } : {}),
    ...(input.upsertExisting !== undefined ? { upsertExisting: input.upsertExisting } : {}),
    ...(input.requireGoogleSso !== undefined ? { requireGoogleSso: input.requireGoogleSso } : {}),
    ...(input.officialRosterReference ? { officialRosterReference: input.officialRosterReference } : {}),
  })

export const exportDepartmentInterdisciplinaryRoster = (
  filters: { semesterId: number; departmentId?: number; majorId?: number },
  signal?: AbortSignal,
) => {
  const query = new URLSearchParams({ semesterId: String(filters.semesterId), format: 'xlsx' })
  if (filters.departmentId) query.set('departmentId', String(filters.departmentId))
  if (filters.majorId) query.set('majorId', String(filters.majorId))
  return httpGetBlob(`/teams/export?${query.toString()}`, { signal })
}
