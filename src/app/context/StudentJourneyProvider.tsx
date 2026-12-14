import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react'
import { services } from '../../services/service-gateway'
import { HttpError } from '../../services/http/http-client'
import type {
  TeamDto,
  ProjectDto,
  UserAccountDto,
  ProjectPeriodDto,
  SupervisorAssignmentDto,
  TeamWorkflowActionsDto,
  ProjectWorkflowActionsDto,
  WorkflowSemesterDto,
} from '../../types/backend'
import { env } from '../config/env'
import type { StudentJourneyState } from '../../features/auth/types/student-journey.types'
import { findCurrentTeamProject } from '../../features/projects/utils/project-resolution.utils'
import { useAuthSession } from '../../features/auth/context/useAuthSession'
import { StudentJourneyContext } from './StudentJourneyContext'
import { resolveStudentJourneyState } from './resolve-student-journey-state'
import { useAcademicWorkflow } from './useAcademicWorkflow'

function journeyErrorMessage(reason: unknown): string {
  if (reason instanceof HttpError) {
    if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại để xem thông tin đồ án.'
    if (reason.status === 403) return 'Bạn chưa được phép xem thông tin nhóm hoặc đồ án. Hãy kiểm tra hồ sơ học vụ hoặc liên hệ cán bộ bộ môn.'
    if (reason.status === 404) return 'Không tìm thấy thông tin nhóm hoặc đồ án. Hãy tải lại dữ liệu.'
    if (reason.status === 409) return 'Thông tin nhóm hoặc đồ án đã thay đổi. Hãy tải lại dữ liệu trước khi tiếp tục.'
    if (reason.status === 429) return 'Bạn đã gửi quá nhiều yêu cầu. Hãy chờ một lúc rồi thử lại.'
    return 'Dịch vụ hiện chưa tải được thông tin đồ án. Hãy thử lại sau.'
  }
  return 'Chưa tải được thông tin đồ án. Hãy kiểm tra kết nối rồi thử lại.'
}

function isUnverifiedStudentForbidden(reason: unknown): boolean {
  if (!(reason instanceof HttpError) || reason.status !== 403) return false
  const code = (reason.problem?.code ?? '').trim().toUpperCase()
  // Strict allowlist on problem code: reject any scope/permission/role denial code even if detail text is generic.
  if (code && code !== 'ACADEMIC_PROFILE_NOT_VERIFIED' && code !== 'STUDENT_PROFILE_INELIGIBLE' && code !== 'FORBIDDEN') {
    return false
  }
  const detail = `${reason.problem?.detail ?? ''} ${reason.problem?.title ?? ''} ${reason.message ?? ''}`.toLowerCase()
  return (
    code === 'ACADEMIC_PROFILE_NOT_VERIFIED'
    || code === 'STUDENT_PROFILE_INELIGIBLE'
    || detail.includes('active student account is required')
    || detail.includes('academic profile')
    || detail.includes('not verified')
  )
}

function isNotFoundHttpError(reason: unknown): boolean {
  return reason instanceof HttpError && reason.status === 404
}

function toJourneyProfile(workflow: ReturnType<typeof useAcademicWorkflow>['workflowContext']): UserAccountDto | null {
  if (!workflow) return null
  return {
    id: workflow.user.id,
    departmentId: workflow.academic.department?.id ?? null,
    majorId: workflow.academic.major?.id ?? null,
    email: workflow.user.email,
    fullName: workflow.user.fullName,
    studentCode: workflow.user.studentCode ?? null,
    employeeCode: workflow.user.employeeCode ?? null,
    status: workflow.user.status,
    roles: workflow.user.effectiveRoles,
  }
}

interface JourneyScopeSnapshot {
  sessionUserId: number | null
  isStudent: boolean
  semesterId: number | null
  currentSemesters: readonly WorkflowSemesterDto[] | undefined
  isUnverifiedStudentProfile: boolean
}

export function StudentJourneyProvider({ children }: { children: ReactNode }) {
  const { workflowContext } = useAcademicWorkflow()
  const { session } = useAuthSession()
  const [journeyState, setJourneyState] = useState<StudentJourneyState>('TEAM_FORMING')
  const [period, setPeriod] = useState<ProjectPeriodDto | null>(null)
  const [team, setTeam] = useState<TeamDto | null>(null)
  const [project, setProject] = useState<ProjectDto | null>(null)
  const [assignments, setAssignments] = useState<SupervisorAssignmentDto[]>([])
  const [teamActions, setTeamActions] = useState<TeamWorkflowActionsDto | null>(null)
  const [projectActions, setProjectActions] = useState<ProjectWorkflowActionsDto | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [profileVerificationBlocked, setProfileVerificationBlocked] = useState<boolean>(false)

  const refreshSequence = useRef(0)
  const lastScopeKeyRef = useRef<string | null>(null)

  const profile = toJourneyProfile(workflowContext)
  const selectedSemester = workflowContext?.selectedSemester ?? null
  const currentSemesters = workflowContext?.currentSemesters
  const semesterId = selectedSemester?.id ?? null
  const sessionUserId = session?.user.id ?? null
  const isStudent = Boolean(session?.user.roles.some(role => role.toUpperCase() === 'STUDENT'))

  const workflowMatchesSession =
    workflowContext?.user?.id != null
    && sessionUserId != null
    && Number(workflowContext.user.id) === Number(sessionUserId)
  const academicIssues = workflowContext?.academic?.issues ?? []
  // Backend WorkflowContextReader.cs:48-53 emits ACADEMIC_PROFILE_NOT_VERIFIED independently of
  // hasEligibleStudentProfile (which only checks active Dept+Major). TeamRepository.GetStudentAsync
  // rejects unverified students with 403 ("An active student account is required.") even when
  // hasEligibleStudentProfile is true. Verified students never carry ACADEMIC_PROFILE_NOT_VERIFIED.
  const isUnverifiedStudentProfile = Boolean(
    workflowMatchesSession
    && academicIssues.includes('ACADEMIC_PROFILE_NOT_VERIFIED'),
  )

  const scopeRef = useRef<JourneyScopeSnapshot>({
    sessionUserId,
    isStudent,
    semesterId,
    currentSemesters,
    isUnverifiedStudentProfile,
  })
  scopeRef.current = {
    sessionUserId,
    isStudent,
    semesterId,
    currentSemesters,
    isUnverifiedStudentProfile,
  }

  const clearJourneySnapshot = useCallback((nextBlocked = false) => {
    setPeriod(null)
    setTeam(null)
    setProject(null)
    setAssignments([])
    setTeamActions(null)
    setProjectActions(null)
    setProfileVerificationBlocked(nextBlocked)
    setJourneyState('NO_TEAM')
  }, [])

  const refreshAllInternal = useCallback(async (silent = false) => {
    const requestId = ++refreshSequence.current
    const scope = scopeRef.current
    const candidateIdsKey = (scope.currentSemesters ?? []).map(item => item.id).sort((a, b) => a - b).join(',')
    const scopeKey = `${scope.sessionUserId ?? 'anon'}:${scope.semesterId ?? `multi:${candidateIdsKey}`}:${scope.isStudent ? '1' : '0'}`
    const scopeChanged = lastScopeKeyRef.current !== null && lastScopeKeyRef.current !== scopeKey
    lastScopeKeyRef.current = scopeKey

    if (!scope.sessionUserId || !scope.isStudent) {
      clearJourneySnapshot(false)
      setIsLoading(false)
      setError(null)
      return
    }

    if (scopeChanged) {
      clearJourneySnapshot(false)
    }
    if (!silent) setIsLoading(true)
    setError(null)

    try {
      let blockedByProfileVerification = false
      let nextPeriod: ProjectPeriodDto | null = null
      let nextTeam: TeamDto | null = null

      if (scope.semesterId !== null) {
        const [periodOutcome, teamOutcome] = await Promise.all([
          services.academic.getRegistrationPeriod(scope.semesterId)
            .then((value) => ({ ok: true as const, value }))
            .catch((reason: unknown) => {
              if (scope.isUnverifiedStudentProfile && isUnverifiedStudentForbidden(reason)) {
                blockedByProfileVerification = true
                return { ok: true as const, value: null }
              }
              return { ok: false as const, reason }
            }),
          services.team.getCurrentTeam(scope.semesterId)
            .then((value) => ({ ok: true as const, value }))
            .catch((reason: unknown) => {
              if (scope.isUnverifiedStudentProfile && isUnverifiedStudentForbidden(reason)) {
                blockedByProfileVerification = true
                return { ok: true as const, value: null }
              }
              return { ok: false as const, reason }
            }),
        ])

        if (!teamOutcome.ok) throw teamOutcome.reason
        if (!periodOutcome.ok) throw periodOutcome.reason

        nextPeriod = periodOutcome.value
        nextTeam = teamOutcome.value

        // Short-circuit immediately when academic profile verification blocked team/period lookup:
        // never scan other semesters or attach projects from another semester.
        if (blockedByProfileVerification) {
          if (requestId !== refreshSequence.current) return
          clearJourneySnapshot(true)
          return
        }
      } else if (scope.currentSemesters?.length) {
        for (const candidate of scope.currentSemesters) {
          try {
            const foundTeam = await services.team.getCurrentTeam(candidate.id)
            if (foundTeam) {
              nextTeam = foundTeam
              nextPeriod = await services.academic.getRegistrationPeriod(candidate.id).catch((reason: unknown) => {
                if (isNotFoundHttpError(reason)) return null
                throw reason
              })
              break
            }
          } catch (reason: unknown) {
            if (isNotFoundHttpError(reason)) {
              continue
            }
            if (scope.isUnverifiedStudentProfile && isUnverifiedStudentForbidden(reason)) {
              blockedByProfileVerification = true
              break
            }
            // Fail closed immediately on any non-404 error (401/403/5xx/network) so an earlier
            // denied/failed semester can never be masked by a later candidate or project fallback.
            throw reason
          }
        }

        if (blockedByProfileVerification) {
          if (requestId !== refreshSequence.current) return
          clearJourneySnapshot(true)
          return
        }
      }

      let nextProject: ProjectDto | null = null
      if (nextTeam && typeof services.project?.getProjects === 'function') {
        const projects = await services.project.getProjects({ teamId: nextTeam.id })
        const summary = findCurrentTeamProject(projects.items)
        if (summary) {
          nextProject = await services.project.getProject(summary.id)
        }
      }

      // Only run cross-semester server-scoped project fallback when no single semester was selected
      // (multi-active-semester staging scenario) and profile verification is not blocking.
      if (!nextProject && scope.semesterId === null && typeof services.project?.getProjects === 'function') {
        const visibleProjects = await services.project.getProjects({ page: 1, pageSize: 20 })
        const summary = visibleProjects ? findCurrentTeamProject(visibleProjects.items) : null
        if (summary) {
          nextProject = await services.project.getProject(summary.id)
          if (!nextTeam && nextProject.teamId && typeof services.team?.getTeam === 'function') {
            nextTeam = await services.team.getTeam(nextProject.teamId).catch((reason: unknown) => {
              if (isNotFoundHttpError(reason)) return null
              throw reason
            })
          }
          if (!nextPeriod && nextTeam?.academicSemesterId) {
            nextPeriod = await services.academic.getRegistrationPeriod(nextTeam.academicSemesterId).catch((reason: unknown) => {
              if (isNotFoundHttpError(reason)) return null
              throw reason
            })
          }
        }
      }

      const [nextAssignments, nextTeamActions, nextProjectActions] = await Promise.all([
        nextProject && typeof services.supervisor?.getAssignments === 'function'
          ? services.supervisor.getAssignments(nextProject.id).then(r => r.items).catch(() => [] as SupervisorAssignmentDto[])
          : Promise.resolve<SupervisorAssignmentDto[]>([]),
        !env.isMockMode && nextTeam && typeof services.workflow?.getTeamActions === 'function'
          ? services.workflow.getTeamActions(nextTeam.id).catch(() => null)
          : Promise.resolve<TeamWorkflowActionsDto | null>(null),
        !env.isMockMode && nextProject && typeof services.workflow?.getProjectActions === 'function'
          ? services.workflow.getProjectActions(nextProject.id).catch(() => null)
          : Promise.resolve<ProjectWorkflowActionsDto | null>(null),
      ])

      if (requestId !== refreshSequence.current) return
      setPeriod(nextPeriod)
      setTeam(nextTeam)
      setProject(nextProject)
      setAssignments(nextAssignments)
      setTeamActions(nextTeamActions)
      setProjectActions(nextProjectActions)
      setProfileVerificationBlocked(false)
      setJourneyState(resolveStudentJourneyState(nextTeam, nextProject, nextAssignments, nextTeamActions))
    } catch (reason: unknown) {
      if (requestId !== refreshSequence.current) return
      clearJourneySnapshot(false)
      setError(journeyErrorMessage(reason))
    } finally {
      if (requestId === refreshSequence.current) setIsLoading(false)
    }
  }, [clearJourneySnapshot])

  const semester = selectedSemester
    ?? (team ? currentSemesters?.find(item => item.id === team.academicSemesterId) ?? null : null)

  const refreshAll = useCallback(() => refreshAllInternal(false), [refreshAllInternal])
  const refreshAllSilently = useCallback(() => refreshAllInternal(true), [refreshAllInternal])

  useEffect(() => {
    void refreshAll()
  }, [refreshAll, sessionUserId, isStudent, semesterId, currentSemesters, isUnverifiedStudentProfile])

  const setSimulatedJourneyState = (state: StudentJourneyState) => {
    setJourneyState(state)
  }

  return (
    <StudentJourneyContext.Provider
      value={{
        journeyState,
        profile,
        semester,
        period,
        team,
        project,
        assignments,
        workflowContext,
        teamActions,
        projectActions,
        isLoading,
        error,
        profileVerificationBlocked,
        refreshAll,
        refreshAllSilently,
        setSimulatedJourneyState,
      }}
    >
      {children}
    </StudentJourneyContext.Provider>
  )
}
