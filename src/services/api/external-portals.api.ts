import { httpGet, httpPatch, httpPost, httpPut } from '../http/http-client'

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

export interface UpsertExternalPortalRequest {
  academicSemesterId: number
  departmentId?: number | null
  majorId?: number | null
  portalType: 'FLM' | 'EDUNEXT' | 'FAP'
  url: string
  label?: string | null
}

export interface ReferenceRubricCriterionDto {
  id: number
  name: string
  description?: string | null
  weightPercent: number
  maxScore: number
  sortOrder: number
}

export interface ReferenceRubricDto {
  id: number
  name: string
  description?: string | null
  departmentId: number
  majorId?: number | null
  status: string
  criteria: ReferenceRubricCriterionDto[]
}

export const getProjectExternalPortals = (projectId: number, signal?: AbortSignal) =>
  httpGet<ExternalPortalsDto>(`/projects/${projectId}/external-portals`, signal)

export const upsertExternalPortal = (input: UpsertExternalPortalRequest) =>
  httpPut<ExternalPortalsDto>('/departments/academic-setup/external-portals', input)

export const getReferenceRubrics = (projectId: number, signal?: AbortSignal) =>
  httpGet<ReferenceRubricDto[]>(`/rubrics/reference?projectId=${projectId}`, signal)

export const completeProjectDefense = (projectId: number, reason?: string | null) =>
  httpPost<{ projectId: number; previousStatus: string; newStatus: string; completedAt: string }>(
    `/projects/${projectId}/complete-defense`,
    { reason: reason ?? null },
  )

export const batchCompletePeriodDefense = (periodId: number, reason?: string | null) =>
  httpPost<{ projectPeriodId: number; completedCount: number; skippedCount: number; completedProjectIds: number[] }>(
    `/project-periods/${periodId}/projects/complete-defense`,
    { reason: reason ?? null },
  )

export const updateDefenseEligibility = (
  projectId: number,
  eligibility: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'SECOND_DEFENSE' | 'PENDING',
  note?: string | null,
) =>
  httpPatch<{ projectId: number; defenseEligibility: string; defenseEligibilityNote?: string | null }>(
    `/projects/${projectId}/defense-eligibility`,
    { eligibility, note: note ?? null },
  )
