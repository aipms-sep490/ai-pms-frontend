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
} from '../../types/backend'
import { env } from '../config/env'
import type { StudentJourneyState } from '../../features/auth/types/student-journey.types'
import { findCurrentTeamProject } from '../../features/projects/utils/project-resolution.utils'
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
import { useAuthSession } from '../../features/auth/context/useAuthSession'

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
  const refreshSequence = useRef(0)
  const profile = toJourneyProfile(workflowContext)
  const selectedSemester = workflowContext?.selectedSemester ?? null
  const currentSemesters = workflowContext?.currentSemesters
  const semesterId = selectedSemester?.id ?? null
  const sessionUserId = session?.user.id ?? null
  const isStudent = Boolean(session?.user.roles.some(role => role.toUpperCase() === 'STUDENT'))
  const hasAcademicProfileIssue = Boolean(
    workflowContext?.academic.issues.includes('ACADEMIC_PROFILE_NOT_VERIFIED')
    || workflowContext?.academic.issues.includes('STUDENT_PROFILE_INELIGIBLE'),
  )
  const hasWorkflowCurrentTeam = Boolean(workflowContext?.currentTeam)

  const refreshAllInternal = useCallback(async (silent = false) => {
    const requestId = ++refreshSequence.current
    if (!sessionUserId || !isStudent) {
      setPeriod(null)
      setTeam(null)
      setProject(null)
      setAssignments([])
      setTeamActions(null)
      setProjectActions(null)
      setJourneyState('NO_TEAM')
      setIsLoading(false)
      setError(null)
      return
    }

    if (!silent) setIsLoading(true)
    setError(null)
    try {
      // Newly created student accounts with PENDING/unverified academic profile cannot query
      // /api/v1/teams/current yet (BE returns 403 by design). Keep sidebar & always-visible
      // student routes usable instead of collapsing contextStatus to 'unavailable'.
      const skipTeamLookup = hasAcademicProfileIssue && !hasWorkflowCurrentTeam
      const safeCurrentTeam = async (targetSemesterId: number): Promise<TeamDto | null> => {
        if (skipTeamLookup) return null
        try {
          return await services.team.getCurrentTeam(targetSemesterId)
        } catch (err) {
          if (hasAcademicProfileIssue && err instanceof HttpError && err.status === 403) {
            return null
          }
          throw err
        }
      }

      // Global context owns identity, authorization and selected semester.
      let [nextPeriod, nextTeam] = semesterId
        ? await Promise.all([
            services.academic.getRegistrationPeriod(semesterId),
            safeCurrentTeam(semesterId),
          ])
        : [null, null]

      // When multiple semesters are active (selectedSemester === null) or the student's team
      // belongs to another active semester in currentSemesters, scan currentSemesters cleanly.
      if (!nextTeam && !skipTeamLookup && currentSemesters?.length) {
        for (const candidate of currentSemesters) {
          if (candidate.id === semesterId) continue
          const foundTeam = await services.team.getCurrentTeam(candidate.id).catch(() => null)
          if (foundTeam) {
            nextTeam = foundTeam
            nextPeriod = await services.academic.getRegistrationPeriod(candidate.id).catch(() => null)
            break
          }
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

      // Fallback when selectedSemester is null or demo/staging semester dates do not match today:
      // GET /api/v1/projects is server-scoped to projects visible to this student.
      if (!nextProject && typeof services.project?.getProjects === 'function') {
        const visibleProjects = await services.project.getProjects({ page: 1, pageSize: 20 }).catch(() => null)
        const summary = visibleProjects ? findCurrentTeamProject(visibleProjects.items) : null
        if (summary) {
          nextProject = await services.project.getProject(summary.id)
          if (!nextTeam && nextProject.teamId && typeof services.team?.getTeam === 'function') {
            nextTeam = await services.team.getTeam(nextProject.teamId).catch(() => null)
          }
          if (!nextPeriod && nextTeam?.academicSemesterId) {
            nextPeriod = await services.academic.getRegistrationPeriod(nextTeam.academicSemesterId).catch(() => null)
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
      setJourneyState(resolveStudentJourneyState(nextTeam, nextProject, nextAssignments, nextTeamActions))
    } catch (reason: unknown) {
      if (requestId !== refreshSequence.current) return
      setError(journeyErrorMessage(reason))
    } finally {
      if (requestId === refreshSequence.current) setIsLoading(false)
    }
  }, [currentSemesters, hasAcademicProfileIssue, hasWorkflowCurrentTeam, isStudent, semesterId, sessionUserId])

  const semester = selectedSemester
    ?? (team ? currentSemesters?.find(item => item.id === team.academicSemesterId) ?? null : null)

  const refreshAll = useCallback(() => refreshAllInternal(false), [refreshAllInternal])
  const refreshAllSilently = useCallback(() => refreshAllInternal(true), [refreshAllInternal])

  useEffect(() => {
    void refreshAll()
  }, [refreshAll])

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
        refreshAll,
        refreshAllSilently,
        setSimulatedJourneyState,
      }}
    >
      {children}
    </StudentJourneyContext.Provider>
  )
}
