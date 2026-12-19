import { httpGet, httpPost, httpPut } from '../http/http-client'
import type { PagedResult } from '../../types/backend'
import type { CreateReport, ProgressReport, ReportContent, ReportDetail, ReportFeedback, ReportStatus, ReportType } from '../../features/reports/report-types'
import type { ProjectFile } from '../../features/files/project-files-api'
import type { WeeklyFocusComparisonDto } from './weekly-focus.api'

export { getReportingCycles } from '../../features/projects/api/project-governance-api'
export type { ReportingCycle } from '../../features/projects/api/project-governance-api'

export interface ReportFilters {
  reportType?: ReportType
  status?: ReportStatus
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

export function getProgressReports(projectId: number, filters: ReportFilters = {}, signal?: AbortSignal) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries({ page: 1, pageSize: 10, ...filters })) {
    if (value !== undefined && value !== '') query.set(key, String(value))
  }
  return httpGet<PagedResult<ProgressReport>>(`/projects/${projectId}/progress-reports?${query}`, signal)
}
export const getProgressReport = (id: number, signal?: AbortSignal) => httpGet<ReportDetail>(`/progress-reports/${id}`, signal)
export interface ProgressReportPrefill {
  progressReportPeriodId: number | null
  reportType: ReportType
  periodStart: string
  periodEnd: string
  suggested: {
    completedWork: string | null
    inProgressWork: string | null
    blockers: string | null
    risks: string | null
    nextActions: string | null
    summary: string | null
  }
  evidence: Array<{ type: string; id: number; title: string; status: string }>
  insufficientData: boolean
  weeklyFocusComparison?: WeeklyFocusComparisonDto | null
}
export const getProgressReportPrefill = (projectId: number, progressReportPeriodId?: number, signal?: AbortSignal) =>
  httpGet<ProgressReportPrefill>(`/projects/${projectId}/progress-reports/prefill${progressReportPeriodId ? `?progressReportPeriodId=${progressReportPeriodId}` : ''}`, signal)
export const createProgressReport = (projectId: number, body: CreateReport) => httpPost<ProgressReport>(`/projects/${projectId}/progress-reports`, body)
export const updateProgressReport = (id: number, body: ReportContent & { concurrencyToken: string; progressReportPeriodId?: number | null }) => httpPut<ProgressReport>(`/progress-reports/${id}`, body)
const reportTokenQuery = (concurrencyToken: string) => `?${new URLSearchParams({ concurrencyToken })}`
export const submitProgressReport = (id: number, concurrencyToken: string) => httpPost<ProgressReport>(`/progress-reports/${id}/submit${reportTokenQuery(concurrencyToken)}`)
export type ReportReviewConclusion = 'REVIEWED_OK' | 'NEEDS_EVIDENCE'
export const addProgressReportFeedback = (
  id: number,
  feedbackText: string,
  concurrencyToken: string,
  reviewConclusion?: ReportReviewConclusion,
) => httpPost<ReportFeedback>(
  `/progress-reports/${id}/feedback${reportTokenQuery(concurrencyToken)}`,
  reviewConclusion ? { feedbackText, reviewConclusion } : { feedbackText },
)

export interface ProgressReportEvidenceCandidate {
  fileId: number
  fileName: string
  contentType: string
  sizeBytes: number
  sourceType: 'TASK' | 'VERSION' | 'MEETING' | string
  sourceId: number
  sourceTitle: string
  sourceStatus?: string | null
  uploadedByName: string
  createdAt: string
  inReportWindow: boolean
}

export interface ProgressReportMeetingMinutes {
  meetingId: number
  title: string
  status: string
  startAt: string
  endAt?: string | null
  inReportWindow: boolean
  isLocked: boolean
  sourceLabel: string
  suggestedFileName: string
  summaryPreview: string
  fullMinutesText: string
  estimatedSizeBytes: number
  updatedAt: string
  includedInBundle?: boolean
}

export interface ProgressReportEvidenceResponse {
  reportId: number
  projectId: number
  periodStart: string
  periodEnd: string
  candidates: ProgressReportEvidenceCandidate[]
  attachedFiles: ProjectFile[]
  meetingMinutes?: ProgressReportMeetingMinutes[]
}

export interface BundleProgressReportEvidenceRequest {
  fileIds: number[]
  bundleFileName?: string | null
  includeReportSummary?: boolean
  replacePreviousBundles?: boolean
  meetingIds?: number[]
}

export interface BundleProgressReportEvidenceResult {
  bundleFile: ProjectFile
  includedFileCount: number
  replacedPreviousCount: number
  warnings: string[]
}

export const getProgressReportEvidence = (id: number, signal?: AbortSignal) =>
  httpGet<ProgressReportEvidenceResponse>(`/progress-reports/${id}/evidence`, signal)

export const bundleProgressReportEvidence = (id: number, body: BundleProgressReportEvidenceRequest) =>
  httpPost<BundleProgressReportEvidenceResult, BundleProgressReportEvidenceRequest>(`/progress-reports/${id}/evidence/bundle`, body)

export type ReportingCycleCadence = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY'

export interface GenerateReportingCyclesRequest {
  cadence: ReportingCycleCadence
  latePolicy?: 'FLAG' | 'BLOCK'
  deadlineOffsetDays?: number
  dryRun?: boolean
  reportDayOfWeek?: number | null
  deadlineTimeVn?: string | null
  adjustForHolidayOrWeekend?: boolean | null
  saveAsTemplate?: boolean
  autoApplyOnActivation?: boolean
}

export interface GeneratedReportingCycleSlot {
  periodStart: string
  periodEnd: string
  deadline: string
  adjustedForHolidayOrWeekend: boolean
}

export interface ReportingCycleTemplate {
  id: number
  projectPeriodId: number
  departmentId: number
  cadence: ReportingCycleCadence
  reportDayOfWeek: number | null
  deadlineTimeVn: string
  latePolicy: 'FLAG' | 'BLOCK'
  deadlineOffsetDays: number
  adjustForHolidayOrWeekend: boolean
  autoApplyOnActivation: boolean
  isActive: boolean
  createdAt: string
  updatedAt: string
  concurrencyToken: string
}

export interface ReportingCycleTemplateView {
  hasExecutionPeriod: boolean
  projectPeriodId: number | null
  projectPeriodName: string | null
  periodStartAt: string | null
  periodEndAt: string | null
  departmentId: number
  configured: boolean
  template: ReportingCycleTemplate | null
  activeProjectCount: number
  projectsWithCyclesCount: number
}

export interface SaveReportingCycleTemplateRequest {
  cadence: ReportingCycleCadence
  reportDayOfWeek: number | null
  deadlineTimeVn: string
  latePolicy: 'FLAG' | 'BLOCK'
  deadlineOffsetDays: number
  adjustForHolidayOrWeekend: boolean
  autoApplyOnActivation: boolean
  isActive?: boolean
  applyToActiveProjects?: boolean
}

export interface GenerateReportingCyclesResult {
  projectPeriodId: number
  cadence: string
  latePolicy: string
  dryRun: boolean
  projectsProcessed: number
  cyclesCreated: number
  cyclesSkipped: number
  slots: GeneratedReportingCycleSlot[]
  savedTemplate?: ReportingCycleTemplate | null
}

export interface SaveReportingCycleTemplateResult {
  template: ReportingCycleTemplate
  appliedResult?: GenerateReportingCyclesResult | null
}

export const generateReportingCycles = (periodId: number, body: GenerateReportingCyclesRequest) =>
  httpPost<GenerateReportingCyclesResult>(`/project-periods/${periodId}/reporting-cycles/generate`, body)

export const getPeriodReportingCycleTemplate = (periodId: number, signal?: AbortSignal) =>
  httpGet<ReportingCycleTemplateView>(`/project-periods/${periodId}/reporting-cycle-template`, signal)

export const getProjectReportingCycleTemplate = (projectId: number, signal?: AbortSignal) =>
  httpGet<ReportingCycleTemplateView>(`/projects/${projectId}/reporting-cycle-template`, signal)

export const savePeriodReportingCycleTemplate = (periodId: number, body: SaveReportingCycleTemplateRequest) =>
  httpPut<SaveReportingCycleTemplateResult>(`/project-periods/${periodId}/reporting-cycle-template`, body)
