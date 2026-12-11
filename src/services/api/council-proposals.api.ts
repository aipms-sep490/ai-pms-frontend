import { httpDelete, httpGet, httpGetBlob, httpPost } from '../http/http-client'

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
}

export interface CouncilProposalProjectDto {
  id: number
  projectId: number
  projectCode: string
  projectTitle: string
  slotOrder: number
  slotStartAt?: string | null
  slotEndAt?: string | null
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
}

export interface AutoSolveCouncilsResultDto {
  academicSemesterId: number
  overallStatus: 'CONFLICT_FREE' | 'HAS_CONFLICTS' | string
  proposalsEvaluated: number
  projectsScheduled: number
  conflicts: Array<{ constraintCode: string; proposalId: number; councilCode: string; message: string }>
}

export const listMyAvailabilityBlocks = (semesterId: number, signal?: AbortSignal) =>
  httpGet<LecturerAvailabilityBlockDto[]>(`/lecturer/availability-blocks?semesterId=${semesterId}`, signal)

export const addMyAvailabilityBlock = (input: { academicSemesterId: number; startAt: string; endAt: string; reason?: string | null }) =>
  httpPost<LecturerAvailabilityBlockDto>('/lecturer/availability-blocks', input)

export const deleteMyAvailabilityBlock = (blockId: number) =>
  httpDelete<void>(`/lecturer/availability-blocks/${blockId}`)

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

export const nominateCouncilMember = (proposalId: number, input: { lecturerUserId: number; roleCode?: string; majorId?: number | null }) =>
  httpPost<CouncilProposalDto>(`/council-proposals/${proposalId}/members`, input)

export const assignCouncilProject = (proposalId: number, input: { projectId: number; slotOrder?: number }) =>
  httpPost<CouncilProposalDto>(`/council-proposals/${proposalId}/projects`, input)

export const autoSolveCouncilProposals = (input: {
  academicSemesterId: number
  defenseRound?: 'MAIN' | 'SECOND_DEFENSE'
  minutesPerProject?: number
  roomSwitchBufferMinutes?: number
}) => httpPost<AutoSolveCouncilsResultDto>('/council-proposals/auto-solve', input)

export const exportCouncilProposalsExcel = (semesterId: number) =>
  httpGetBlob(`/council-proposals/${semesterId}/export-excel`)
