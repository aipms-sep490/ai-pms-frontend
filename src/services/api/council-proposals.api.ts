import { httpDelete, httpGet, httpGetBlob, httpPost, httpPut } from '../http/http-client'

export interface LecturerAvailabilityBlockDto {
  id: number
  lecturerUserId: number
  academicSemesterId: number
  startAt: string
  endAt: string
  reason?: string | null
}

export interface CouncilProposalMemberDto {
  id: number
  lecturerUserId: number
  fullName: string
  departmentId: number
  majorId?: number | null
  roleCode: string
  majorCode?: string | null
  lecturerCode?: string | null
}

export interface CouncilProposalProjectDto {
  id: number
  projectId: number
  projectCode: string
  projectTitle: string
  slotOrder: number
  slotStartAt?: string | null
  slotEndAt?: string | null
  teamCode?: string | null
  projectMode?: string | null
  eligibilityBucket?: string | null
}

export interface CouncilProposalDto {
  id: number
  academicSemesterId: number
  leadDepartmentId: number
  councilCode: string
  name: string
  defenseRound: string
  scheduledStartAt?: string | null
  scheduledEndAt?: string | null
  roomId?: number | null
  roomCode?: string | null
  status: string
  concurrencyToken: string
  members: CouncilProposalMemberDto[]
  projects: CouncilProposalProjectDto[]
  planId?: number | null
  isLocked?: boolean
  lockReason?: string | null
}

export interface CouncilConflictItemDto {
  constraintCode: string
  proposalId: number
  councilCode: string
  message: string
  suggestion?: string | null
  targetType?: string | null
  targetId?: number | null
  severity?: string
}

export interface AutoSolveCouncilsResultDto {
  academicSemesterId: number
  overallStatus: 'CONFLICT_FREE' | 'HAS_CONFLICTS' | string
  proposalsEvaluated: number
  projectsScheduled: number
  conflicts: CouncilConflictItemDto[]
}

export interface UpdateCouncilProposalRequest {
  name?: string | null
  scheduledStartAt?: string | null
  scheduledEndAt?: string | null
  roomId?: number | null
  roomCode?: string | null
  concurrencyToken?: string | null
}

// ─── Extended V5-T12 Plan, Candidates, Validator, Solver, Atomic Edits & Versioned Export ───

export interface WorkingWindowDto {
  date: string
  startTime: string
  endTime: string
  breakStart?: string | null
  breakEnd?: string | null
}

export interface CouncilPlanCoverageDto {
  mandatoryTotal: number
  mandatoryScheduled: number
  mandatoryUnscheduled: number
  earlyDraftTotal: number
  earlyDraftScheduled: number
  pendingTotal: number
  excludedTotal: number
  availableRoomCount: number
  availableLecturerCount: number
}

export interface CouncilPlanNominationDto {
  id: number
  planId: number
  lecturerUserId: number
  fullName: string
  departmentId: number
  departmentCode: string
  majorId?: number | null
  majorCode?: string | null
  allowedRoles: string[]
  maxCouncils?: number | null
  status: string
  withdrawalReason?: string | null
  assignedCouncilCount: number
}

export interface CouncilPlanRoomDto {
  roomId: number
  roomCode: string
  building: string
  capacity: number
  status: string
}

export interface SecondDefenseRegistrationDto {
  id: number
  academicSemesterId: number
  projectId: number
  projectCode: string
  registrationStatus: string
  firstDefenseActualDate?: string | null
  firstCouncilMemberCount?: number | null
  schoolReferenceCode?: string | null
  schoolDeadlineDate?: string | null
  reason?: string | null
}

export interface CouncilExportVersionDto {
  id: number
  planId: number
  exportVersion: number
  defenseRound: string
  fileName: string
  contentSha256: string
  councilCount: number
  projectCount: number
  sourceDataVersion: number
  hasPostExportWarning: boolean
  postExportWarningNote?: string | null
  exportedBy: number
  exportedByName: string
  exportedAt: string
}

export interface CouncilPlanDetailDto {
  id: number
  academicSemesterId: number
  leadDepartmentId: number
  leadDepartmentCode: string
  defenseRound: string
  versionNumber: number
  status: string
  minutesPerProject: number
  roomSwitchBufferMinutes: number
  allowEarlyDraft: boolean
  workingWindows: WorkingWindowDto[]
  sourceDataVersion: number
  lastValidatedAt?: string | null
  concurrencyToken: string
  canEdit: boolean
  canNominate: boolean
  canExport: boolean
  exportBlockReasons: string[]
  coverage: CouncilPlanCoverageDto
  nominations: CouncilPlanNominationDto[]
  rooms: CouncilPlanRoomDto[]
  proposals: CouncilProposalDto[]
  exportVersions: CouncilExportVersionDto[]
}

export interface CouncilCandidateProjectDto {
  projectId: number
  projectCode: string
  projectTitle: string
  teamCode: string
  projectStatus: string
  defenseEligibility: string
  bucket: 'MANDATORY' | 'EARLY_DRAFT' | 'PENDING' | 'EXCLUDED' | string
  reason: string
  projectMode: string
  majorIds: number[]
  majorCodes: string[]
  studentCount: number
  historicalSupervisorUserIds: number[]
  assignedProposalId?: number | null
  assignedCouncilCode?: string | null
  secondDefense?: SecondDefenseRegistrationDto | null
}

export interface CouncilCandidatePageDto {
  page: number
  pageSize: number
  totalCount: number
  coverage: CouncilPlanCoverageDto
  items: CouncilCandidateProjectDto[]
}

export interface CouncilPlanValidationResultDto {
  planId: number
  overallStatus: 'CONFLICT_FREE' | 'HAS_CONFLICTS' | string
  canExport: boolean
  sourceDataVersion: number
  validatedAt: string
  coverage: CouncilPlanCoverageDto
  conflicts: CouncilConflictItemDto[]
}

export interface ProposedCouncilMemberInput {
  lecturerUserId: number
  fullName: string
  departmentId: number
  majorId?: number | null
  majorCode?: string | null
  roleCode: string
}

export interface ProposedCouncilProjectInput {
  projectId: number
  projectCode: string
  projectTitle: string
  slotOrder: number
  slotStartAt: string
  slotEndAt: string
}

export interface ProposedCouncilDto {
  existingProposalId?: number | null
  councilCode: string
  name: string
  roomId?: number | null
  roomCode?: string | null
  scheduledStartAt: string
  scheduledEndAt: string
  isLocked: boolean
  members: ProposedCouncilMemberInput[]
  projects: ProposedCouncilProjectInput[]
}

export interface ProjectAlternativeOptionDto {
  councilCode: string
  roomId?: number | null
  roomCode?: string | null
  slotStartAt: string
  slotEndAt: string
  members: ProposedCouncilMemberInput[]
  explanation: string
  score: number
}

export interface UnscheduledProjectReasonDto {
  projectId: number
  projectCode: string
  projectTitle: string
  reason: string
}

export interface AutoScheduleDiffItemDto {
  changeType: string
  councilCode: string
  summary: string
}

export interface AutoSchedulePreviewDto {
  previewId: string
  planId: number
  sourceFingerprint: string
  expiresAt: string
  timedOut: boolean
  elapsedMs: number
  totalCandidates: number
  scheduledCount: number
  proposedCouncils: ProposedCouncilDto[]
  diff: AutoScheduleDiffItemDto[]
  unscheduledProjects: UnscheduledProjectReasonDto[]
  alternativesByProject: Record<number, ProjectAlternativeOptionDto[]>
  conflicts: CouncilConflictItemDto[]
}

// ─── API Functions ───

export const listMyAvailabilityBlocks = (semesterId: number, signal?: AbortSignal) =>
  httpGet<LecturerAvailabilityBlockDto[]>(`/lecturer/availability-blocks?semesterId=${semesterId}`, signal)

export const addMyAvailabilityBlock = (input: {
  academicSemesterId: number
  startAt: string
  endAt: string
  reason?: string | null
}) => httpPost<LecturerAvailabilityBlockDto>('/lecturer/availability-blocks', input)

export const deleteMyAvailabilityBlock = (blockId: number) =>
  httpDelete<void>(`/lecturer/availability-blocks/${blockId}`)

export const getOrCreateCouncilPlan = (
  semesterId: number,
  defenseRound: 'MAIN' | 'SECOND_DEFENSE' = 'MAIN',
  leadDepartmentId?: number | null,
  signal?: AbortSignal,
) => {
  const qs = new URLSearchParams({ semesterId: String(semesterId), defenseRound })
  if (leadDepartmentId) qs.set('leadDepartmentId', String(leadDepartmentId))
  return httpGet<CouncilPlanDetailDto>(`/council-plans/active?${qs.toString()}`, signal)
}

export const updateCouncilPlan = (
  planId: number,
  input: {
    academicSemesterId: number
    defenseRound: 'MAIN' | 'SECOND_DEFENSE'
    minutesPerProject: number
    roomSwitchBufferMinutes: number
    allowEarlyDraft: boolean
    workingWindows?: WorkingWindowDto[] | null
    concurrencyToken?: string | null
  },
) => httpPut<CouncilPlanDetailDto>(`/council-plans/${planId}`, input)

export const nominatePlanLecturer = (
  planId: number,
  input: { lecturerUserId: number; allowedRoles?: string[]; majorId?: number | null; maxCouncils?: number | null },
) => httpPost<CouncilPlanDetailDto>(`/council-plans/${planId}/nominations`, input)

export const withdrawPlanLecturer = (planId: number, lecturerUserId: number, reason?: string | null) =>
  httpDelete<CouncilPlanDetailDto>(
    `/council-plans/${planId}/nominations/${lecturerUserId}${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`,
  )

export const setCouncilPlanRooms = (planId: number, roomIds: number[], concurrencyToken?: string | null) =>
  httpPut<CouncilPlanDetailDto>(`/council-plans/${planId}/rooms`, { roomIds, concurrencyToken })

export const upsertSecondDefenseRegistration = (input: {
  academicSemesterId: number
  projectId: number
  registrationStatus: 'PENDING' | 'CONFIRMED' | 'REJECTED'
  firstDefenseActualDate?: string | null
  firstCouncilMemberCount?: number | null
  schoolReferenceCode?: string | null
  schoolDeadlineDate?: string | null
  reason?: string | null
}) => httpPut<SecondDefenseRegistrationDto>('/council-plans/second-defense-registrations', input)

export const listCouncilPlanCandidates = (
  planId: number,
  params: { page?: number; pageSize?: number; search?: string; bucket?: string; majorId?: number | null },
  signal?: AbortSignal,
) => {
  const qs = new URLSearchParams()
  if (params.page) qs.set('page', String(params.page))
  if (params.pageSize) qs.set('pageSize', String(params.pageSize))
  if (params.search?.trim()) qs.set('search', params.search.trim())
  if (params.bucket && params.bucket !== 'ALL') qs.set('bucket', params.bucket)
  if (params.majorId) qs.set('majorId', String(params.majorId))
  return httpGet<CouncilCandidatePageDto>(`/council-plans/${planId}/candidates?${qs.toString()}`, signal)
}

export const validateCouncilPlan = (planId: number) =>
  httpPost<CouncilPlanValidationResultDto>(`/council-plans/${planId}/validate`, {})

export const previewAutoSchedule = (
  planId: number,
  input?: { maxSearchMilliseconds?: number; includeEarlyDraft?: boolean },
) => httpPost<AutoSchedulePreviewDto>(`/council-plans/${planId}/auto-schedule/preview`, input ?? {})

export const applyAutoSchedule = (
  planId: number,
  input: {
    sourceFingerprint: string
    planConcurrencyToken: string
    proposedCouncils: ProposedCouncilDto[]
    allowPartialApply?: boolean
    idempotencyKey?: string | null
  },
) => httpPost<CouncilPlanDetailDto>(`/council-plans/${planId}/auto-schedule/apply`, input)

export const moveProjectBetweenCouncils = (
  planId: number,
  input: {
    sourceProposalId: number
    targetProposalId: number
    projectId: number
    targetSlotOrder?: number | null
    sourceConcurrencyToken?: string | null
    targetConcurrencyToken?: string | null
    planConcurrencyToken?: string | null
  },
) => httpPost<CouncilPlanDetailDto>(`/council-plans/${planId}/move-project`, input)

export const replaceOrSwapCouncilMember = (
  proposalId: number,
  input: {
    replaceLecturerUserId?: number | null
    newLecturerUserId?: number | null
    newRoleCode?: string | null
    swapWithLecturerUserId?: number | null
    concurrencyToken?: string | null
  },
) => httpPost<CouncilProposalDto>(`/council-proposals/${proposalId}/members/replace-or-swap`, input)

export const reorderCouncilProjects = (
  proposalId: number,
  orderedProjectIds: number[],
  concurrencyToken?: string | null,
) => httpPut<CouncilProposalDto>(`/council-proposals/${proposalId}/projects/reorder`, { orderedProjectIds, concurrencyToken })

export const toggleCouncilLock = (
  proposalId: number,
  input: { isLocked: boolean; reason?: string | null; concurrencyToken?: string | null },
) => httpPut<CouncilProposalDto>(`/council-proposals/${proposalId}/lock`, input)

export const createCouncilPlanExport = (planId: number, idempotencyKey?: string | null) =>
  httpPost<CouncilExportVersionDto>(`/council-plans/${planId}/exports`, { idempotencyKey })

export const listCouncilPlanExports = (planId: number, signal?: AbortSignal) =>
  httpGet<CouncilExportVersionDto[]>(`/council-plans/${planId}/exports`, signal)

export const downloadCouncilPlanExport = (planId: number, exportVersionId: number) =>
  httpGetBlob(`/council-plans/${planId}/exports/${exportVersionId}/download`)

export const createCouncilPlanRevision = (planId: number, reason?: string | null) =>
  httpPost<CouncilPlanDetailDto>(`/council-plans/${planId}/revisions`, { reason })

// ─── Legacy V5.2 endpoints (retained for compatibility) ───

export const listCouncilProposals = (semesterId: number, defenseRound?: string, signal?: AbortSignal) =>
  httpGet<CouncilProposalDto[]>(
    `/council-proposals?semesterId=${semesterId}${defenseRound ? `&defenseRound=${encodeURIComponent(defenseRound)}` : ''}`,
    signal,
  )

export const createCouncilProposal = (input: {
  academicSemesterId: number
  councilCode: string
  name: string
  defenseRound?: 'MAIN' | 'SECOND_DEFENSE'
  scheduledStartAt?: string | null
  scheduledEndAt?: string | null
  roomId?: number | null
  roomCode?: string | null
}) => httpPost<CouncilProposalDto>('/council-proposals', input)

export const updateCouncilProposal = (proposalId: number, input: UpdateCouncilProposalRequest) =>
  httpPut<CouncilProposalDto>(`/council-proposals/${proposalId}`, input)

export const nominateCouncilMember = (
  proposalId: number,
  input: { lecturerUserId: number; roleCode?: string; majorId?: number | null; concurrencyToken?: string | null },
) => httpPost<CouncilProposalDto>(`/council-proposals/${proposalId}/members`, input)

export const removeCouncilMember = (
  proposalId: number,
  lecturerUserId: number,
  concurrencyToken?: string | null,
) =>
  httpDelete<CouncilProposalDto>(
    `/council-proposals/${proposalId}/members/${lecturerUserId}${concurrencyToken ? `?concurrencyToken=${encodeURIComponent(concurrencyToken)}` : ''}`,
  )

export const assignCouncilProject = (
  proposalId: number,
  input: { projectId: number; slotOrder?: number; concurrencyToken?: string | null },
) => httpPost<CouncilProposalDto>(`/council-proposals/${proposalId}/projects`, input)

export const removeCouncilProject = (
  proposalId: number,
  projectId: number,
  concurrencyToken?: string | null,
) =>
  httpDelete<CouncilProposalDto>(
    `/council-proposals/${proposalId}/projects/${projectId}${concurrencyToken ? `?concurrencyToken=${encodeURIComponent(concurrencyToken)}` : ''}`,
  )

export const autoSolveCouncilProposals = (input: {
  academicSemesterId: number
  defenseRound?: 'MAIN' | 'SECOND_DEFENSE'
  minutesPerProject?: number
  roomSwitchBufferMinutes?: number
}) => httpPost<AutoSolveCouncilsResultDto>('/council-proposals/auto-solve', input)

export const exportCouncilProposalsExcel = (semesterId: number, defenseRound: 'MAIN' | 'SECOND_DEFENSE' = 'MAIN') =>
  httpGetBlob(`/council-proposals/${semesterId}/export-excel?defenseRound=${encodeURIComponent(defenseRound)}`)
