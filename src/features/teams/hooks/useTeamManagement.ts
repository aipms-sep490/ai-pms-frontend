import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useStudentJourney } from '../../../app/context'
import { env } from '../../../app/config/env'
import { services } from '../../../services/service-gateway'
import { HttpError } from '../../../services/http/http-client'
import { isActionAllowed, type PagedResult, type TeamInvitationCandidateDto, type TeamInvitationDto, type TeamLeaderChangeRequestDto } from '../../../types/backend'
import type { CreateTeamPayload, UpdateTeamPayload } from '../../../services/api/teams.api'

type TeamErrorKind = 'authentication' | 'forbidden' | 'not-found' | 'conflict' | 'validation' | 'system'

export interface TeamManagementError {
  kind: TeamErrorKind
  message: string
}

export class TeamManagementOperationError extends Error {
  readonly detail: TeamManagementError

  constructor(detail: TeamManagementError) {
    super(detail.message)
    this.name = 'TeamManagementOperationError'
    this.detail = detail
  }
}

const emptyPage = <T,>(page = 1, pageSize = 12): PagedResult<T> => ({
  items: [], page, pageSize, totalCount: 0, totalPages: 0,
})

const TEAM_CONFLICT_MESSAGES: Record<string, string> = {
  MEMBER_MAJOR_NOT_ALLOWED: 'Chuyên ngành của bạn không nằm trong danh sách chuyên ngành đã chọn. Nhóm bắt buộc phải bao gồm chuyên ngành của bạn.',
  INTERDISCIPLINARY_MAJORS_REQUIRED: 'Nhóm Liên ngành cần chọn tối thiểu 2 chuyên ngành khác nhau (bao gồm chuyên ngành của bạn).',
  PRIMARY_MAJOR_REQUIRED: 'Nhóm Đơn ngành cần chọn đúng 1 chuyên ngành chính phù hợp với chuyên ngành của bạn.',
  PROJECT_MODE_NOT_ALLOWED_BY_PERIOD: 'Đợt đăng ký hiện tại không hỗ trợ chế độ phạm vi đồ án bạn vừa chọn.',
  REGISTRATION_WINDOW_CLOSED: 'Đợt đăng ký nhóm đã đóng. Không thể tạo hoặc thay đổi thành viên nhóm lúc này.',
  STUDENT_ALREADY_IN_TEAM: 'Bạn đã thuộc một nhóm đang hoạt động trong học kỳ này.',
  INVALID_ACADEMIC_SCOPE: 'Phạm vi chuyên ngành hoặc bộ môn chủ trì chưa hợp lệ. Hãy kiểm tra lại lựa chọn chuyên ngành.',
  QUALIFICATION_REQUIRED: 'Hồ sơ đủ điều kiện làm đồ án của bạn chưa được xác minh cho học kỳ này.',
  QUALIFICATION_NOT_VERIFIED: 'Hồ sơ đủ điều kiện làm đồ án của bạn chưa được xác minh.',
  QUALIFICATION_EXPIRED: 'Xác nhận đủ điều kiện làm đồ án đã hết hạn.',
  MEMBER_QUOTA_EXCEEDED: 'Số lượng thành viên của chuyên ngành này đã đạt giới hạn cho phép.',
  TEAM_MAX_MEMBERS_EXCEEDED: 'Nhóm đã đạt số lượng thành viên tối đa theo quy định học kỳ.',
}

export function resolveTeamProblemMessage(reason: unknown): string | null {
  if (!(reason instanceof HttpError)) return null
  const code = reason.problem?.code?.trim().toUpperCase()
  if (code && Object.hasOwn(TEAM_CONFLICT_MESSAGES, code)) return TEAM_CONFLICT_MESSAGES[code]
  const detail = reason.problem?.detail?.trim() ?? ''
  for (const [key, message] of Object.entries(TEAM_CONFLICT_MESSAGES)) {
    if (detail.includes(key)) return message
  }
  if (/already exists|duplicate|team code/i.test(detail)) {
    return 'Mã nhóm đã tồn tại trong học kỳ này hoặc dữ liệu nhóm vừa thay đổi. Hãy đổi mã nhóm khác rồi thử lại.'
  }
  return null
}

function classifyError(reason: unknown): TeamManagementError {
  if (reason instanceof HttpError || (typeof reason === 'object' && reason !== null && 'status' in reason)) {
    const response = reason as { status: number }
    if (response.status === 401) return { kind: 'authentication', message: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại để tiếp tục.' }
    if (response.status === 403) return { kind: 'forbidden', message: 'Bạn không có quyền thực hiện thao tác này trong phạm vi nhóm hiện tại.' }
    if (response.status === 404) return { kind: 'not-found', message: 'Dữ liệu nhóm hoặc lời mời không còn tồn tại hay không còn hiển thị.' }
    const specific = resolveTeamProblemMessage(reason)
    if (response.status === 409) return { kind: 'conflict', message: specific ?? 'Dữ liệu nhóm vừa thay đổi hoặc thao tác không còn hợp lệ. Đã tải lại trạng thái mới nhất.' }
    if (response.status === 400 || response.status === 422) return { kind: 'validation', message: specific ?? 'Thao tác chưa phù hợp với điều kiện hoặc trạng thái hiện tại của nhóm.' }
  }
  return { kind: 'system', message: 'Không thể kết nối hệ thống để hoàn tất thao tác. Vui lòng thử lại.' }
}

function mutationKey(action: string, id?: number): string {
  return id === undefined ? action : `${action}:${id}`
}

/**
 * Feature-local Team state orchestration. Global academic/auth state continues to be
 * owned by StudentJourneyProvider; this hook only refreshes it after a Team mutation.
 */
export function useTeamManagement() {
  const journey = useStudentJourney()
  const { team, project, assignments, profile, semester, workflowContext, teamActions, refreshAll, refreshAllSilently } = journey
  const [sentInvitations, setSentInvitations] = useState<TeamInvitationDto[]>([])
  const [sentInvitationError, setSentInvitationError] = useState<TeamManagementError | null>(null)
  const [receivedInvitations, setReceivedInvitations] = useState<TeamInvitationDto[]>([])
  const [candidates, setCandidates] = useState<PagedResult<TeamInvitationCandidateDto>>(emptyPage())
  const [leaderChangeRequests, setLeaderChangeRequests] = useState<TeamLeaderChangeRequestDto[]>([])
  const [candidateSearch, setCandidateSearchState] = useState('')
  const [candidateMajorId, setCandidateMajorIdState] = useState<number | null>(null)
  const [candidatePage, setCandidatePageState] = useState(1)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isLoadingInvitations, setIsLoadingInvitations] = useState(false)
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false)
  const [error, setError] = useState<TeamManagementError | null>(null)
  const [candidateError, setCandidateError] = useState<TeamManagementError | null>(null)
  const [pendingMutations, setPendingMutations] = useState<Set<string>>(() => new Set())
  const pendingMutationRef = useRef(new Set<string>())

  const currentUserId = profile?.id ?? 0
  const isLeader = Boolean(team?.members.some((member) => member.userId === currentUserId && member.isLeader))
  const rosterLocked = team?.eligibility.rosterLocked ?? false
  const actionAllowed = useCallback((code: string, mockFallback: boolean) => (
    env.isMockMode ? mockFallback : isActionAllowed(teamActions?.actions ?? workflowContext?.actions ?? [], code)
  ), [teamActions, workflowContext])

  const permissions = useMemo(() => ({
    canCreateTeam: actionAllowed('create_team', !team),
    canEditTeam: actionAllowed('edit_team', isLeader && !rosterLocked),
    canInvite: actionAllowed('invite_member', isLeader && !rosterLocked),
    canViewSentInvitations: actionAllowed('view_team_invitations', isLeader),
    canManageRoster: actionAllowed('remove_member', isLeader && !rosterLocked),
    canConfigureScope: actionAllowed('configure_academic_scope', isLeader && !rosterLocked),
    canRefreshEligibility: actionAllowed('refresh_eligibility', isLeader && !rosterLocked),
    canCreateProjectDraft: actionAllowed('create_project_draft', isLeader && Boolean(team?.eligibility.canRegister)),
    canLeave: actionAllowed('leave_team', !isLeader && !rosterLocked),
  }), [actionAllowed, isLeader, rosterLocked, team])

  const isMutationPending = useCallback((action: string, id?: number) => (
    pendingMutations.has(mutationKey(action, id))
  ), [pendingMutations])

  const isAcademicProfileUnverified = Boolean(
    workflowContext?.academic?.issues?.includes('ACADEMIC_PROFILE_NOT_VERIFIED'),
  )

  const refreshInvitations = useCallback(async () => {
    if (isAcademicProfileUnverified && !team) {
      setSentInvitations([])
      setSentInvitationError(null)
      setReceivedInvitations([])
      setError(null)
      setIsLoadingInvitations(false)
      return
    }
    setIsLoadingInvitations(true)
    const [sent, received] = await Promise.allSettled([
      team && permissions.canViewSentInvitations ? services.team.getInvitations(team.id) : Promise.resolve(emptyPage<TeamInvitationDto>()),
      services.team.getInvitations(),
    ])
    setSentInvitations(sent.status === 'fulfilled' ? sent.value.items : [])
    setSentInvitationError(sent.status === 'rejected' ? classifyError(sent.reason) : null)
    // The backend scopes this collection to the authenticated recipient. Do not re-authorize it in the browser.
    setReceivedInvitations(received.status === 'fulfilled' ? received.value.items : [])
    if (received.status === 'rejected') setError(classifyError(received.reason))
    setIsLoadingInvitations(false)
  }, [isAcademicProfileUnverified, permissions.canViewSentInvitations, team])

  const refreshLeaderChanges = useCallback(async () => {
    if (!team) {
      setLeaderChangeRequests([])
      return
    }
    try {
      const result = await services.team.getLeaderChangeRequests(team.id)
      setLeaderChangeRequests(result.items)
    } catch (reason) {
      setError(classifyError(reason))
    }
  }, [team])

  const refreshCandidates = useCallback(async () => {
    const trimmed = candidateSearch.trim()
    if (!team || !permissions.canInvite || trimmed.length < 2) {
      setCandidates(emptyPage(1))
      setCandidateError(null)
      setIsLoadingCandidates(false)
      return
    }
    setIsLoadingCandidates(true)
    try {
      const result = await services.team.getInvitationCandidates(team.id, {
        search: trimmed,
        ...(candidateMajorId != null ? { majorId: candidateMajorId } : {}),
        page: candidatePage,
        pageSize: 12,
      })
      setCandidates(result)
      setCandidateError(null)
    } catch (reason) {
      setCandidateError(classifyError(reason))
    } finally {
      setIsLoadingCandidates(false)
    }
  }, [candidateMajorId, candidatePage, candidateSearch, permissions.canInvite, team])

  useEffect(() => {
    void refreshInvitations()
    void refreshLeaderChanges()
  }, [refreshInvitations, refreshLeaderChanges])

  useEffect(() => {
    if (!team || !permissions.canInvite) return
    if (candidateSearch.trim().length < 2) {
      setCandidates(emptyPage(1))
      setCandidateError(null)
      setIsLoadingCandidates(false)
      return
    }
    const timer = window.setTimeout(() => void refreshCandidates(), 250)
    return () => window.clearTimeout(timer)
  }, [candidateSearch, refreshCandidates, team, permissions.canInvite])

  const setCandidateSearch = useCallback((value: string) => {
    setCandidateSearchState(value)
    setCandidatePageState(1)
  }, [])

  const setCandidateMajorId = useCallback((majorId: number | null) => {
    setCandidateMajorIdState(majorId)
    setCandidatePageState(1)
  }, [])

  const setCandidatePage = useCallback((page: number) => {
    setCandidatePageState(Math.max(1, page))
  }, [])

  const retryCandidates = useCallback(async () => {
    setCandidateError(null)
    await refreshCandidates()
  }, [refreshCandidates])

  const refreshAuthoritativeState = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await (refreshAllSilently ?? refreshAll)()
      await refreshInvitations()
      await refreshCandidates()
      await refreshLeaderChanges()
    } finally {
      setIsRefreshing(false)
    }
  }, [refreshAll, refreshAllSilently, refreshCandidates, refreshInvitations, refreshLeaderChanges])

  const retry = useCallback(async () => {
    setError(null)
    await refreshAuthoritativeState()
  }, [refreshAuthoritativeState])

  const runMutation = useCallback(async <T,>(key: string, operation: () => Promise<T>) => {
    if (pendingMutationRef.current.has(key)) return
    pendingMutationRef.current.add(key)
    setPendingMutations((current) => new Set(current).add(key))
    setError(null)
    try {
      await operation()
      await refreshAuthoritativeState()
    } catch (reason) {
      const classified = classifyError(reason)
      setError(classified)
      if (classified.kind === 'conflict') await refreshAuthoritativeState()
      throw new TeamManagementOperationError(classified)
    } finally {
      setPendingMutations((current) => {
        const next = new Set(current)
        next.delete(key)
        return next
      })
      pendingMutationRef.current.delete(key)
    }
  }, [refreshAuthoritativeState])

  const createTeam = useCallback(async (payload: Pick<CreateTeamPayload, 'code' | 'name' | 'description' | 'academicScope'>) => {
    if (!semester) throw new TeamManagementOperationError({ kind: 'system', message: 'Chưa xác định được học kỳ hiện tại.' })
    await runMutation(mutationKey('create'), () => services.team.createTeam({ ...payload, academicSemesterId: semester.id }))
  }, [runMutation, semester])

  const updateTeam = useCallback(async (payload: UpdateTeamPayload) => {
    if (!team) return
    await runMutation(mutationKey('update', team.id), () => services.team.updateTeam(team.id, payload))
  }, [runMutation, team])

  const inviteMember = useCallback(async (userId: number, message?: string) => {
    if (!team) return
    await runMutation(mutationKey('invite', userId), () => services.team.inviteMember(team.id, { invitedUserId: userId, message }))
  }, [runMutation, team])

  const acceptInvitation = useCallback(async (invitationId: number) => {
    await runMutation(mutationKey('accept', invitationId), () => services.team.acceptInvitation(invitationId))
  }, [runMutation])

  const rejectInvitation = useCallback(async (invitationId: number) => {
    await runMutation(mutationKey('reject', invitationId), () => services.team.rejectInvitation(invitationId))
  }, [runMutation])

  const cancelInvitation = useCallback(async (invitationId: number) => {
    await runMutation(mutationKey('cancel', invitationId), () => services.team.cancelInvitation(invitationId))
  }, [runMutation])

  const removeMember = useCallback(async (userId: number) => {
    if (!team) return
    await runMutation(mutationKey('remove', userId), () => services.team.removeMember(team.id, userId))
  }, [runMutation, team])

  const leaveTeam = useCallback(async () => {
    if (!team) return
    await runMutation(mutationKey('leave', team.id), () => services.team.leaveTeam(team.id))
  }, [runMutation, team])

  const transferLeader = useCallback(async (userId: number, message?: string) => {
    if (!team) return
    if (project) {
      await runMutation(
        mutationKey('leader-change-request', userId),
        () => services.team.requestLeaderChange(team.id, userId, message),
      )
      return
    }
    await runMutation(mutationKey('transfer', userId), () => services.team.transferLeader(team.id, userId))
  }, [project, runMutation, team])

  const refreshEligibility = useCallback(async () => {
    if (!team) return
    await runMutation(mutationKey('refresh-eligibility', team.id), () => services.team.refreshEligibility(team.id))
  }, [runMutation, team])

  const disbandTeam = useCallback(async () => {
    if (!team) return
    await runMutation(mutationKey('disband', team.id), () => services.team.disbandTeam(team.id))
  }, [runMutation, team])

  const cancelLeaderChange = useCallback(async (requestId: number) => {
    await runMutation(mutationKey('cancel-leader-change', requestId), () => services.team.cancelLeaderChangeRequest(requestId))
  }, [runMutation])

  return {
    ...journey,
    team,
    project,
    currentUserId,
    isLeader,
    rosterLocked,
    permissions,
    sentInvitations,
    sentInvitationError,
    receivedInvitations,
    candidates,
    leaderChangeRequests,
    requiresMentorApproval: Boolean(project),
    activeMentor: (assignments ?? []).find((assignment) => assignment.isPrimary && !assignment.endedAt) ?? null,
    candidateSearch,
    candidateMajorId,
    candidatePage,
    setCandidateSearch,
    setCandidateMajorId,
    setCandidatePage,
    retryCandidates,
    error,
    candidateError,
    isRefreshing,
    isLoadingInvitations,
    isLoadingCandidates,
    isMutationPending,
    retry,
    createTeam,
    updateTeam,
    inviteMember,
    acceptInvitation,
    rejectInvitation,
    cancelInvitation,
    removeMember,
    leaveTeam,
    disbandTeam,
    transferLeader,
    cancelLeaderChange,
    refreshEligibility,
  }
}
