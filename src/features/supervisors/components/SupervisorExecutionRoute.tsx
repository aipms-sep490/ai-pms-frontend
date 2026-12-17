import { ProjectSectionNavigation } from '../../execution/ProjectSectionNavigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
import { useAuthSession } from '../../auth/context/useAuthSession'
import { ExecutionAccessProvider } from '../../execution/context/ExecutionAccessProvider'
import { HttpError } from '../../../services/http/http-client'
import { services } from '../../../services/service-gateway'
import type { BackendProjectStatus, ProjectDto, SupervisorAssignmentDto, TeamDto } from '../../../types/backend'
import { PageLoading } from '../../../components/ui/PageLoading'
import { ExState } from '../../execution/execution-ui'
import { loadOwnSupervisorAssignments } from '../utils/loadOwnSupervisorAssignments'
import { useProjectExecutionCapabilities } from '../../execution/hooks/useProjectExecutionCapabilities'

type AccessLoad = { project: ProjectDto; assignment: SupervisorAssignmentDto } | null
const isActive = (status: string) => status.replaceAll('_', '').toUpperCase() === 'ACTIVE'
const readableStatuses: ReadonlySet<BackendProjectStatus> = new Set(['Active', 'FinalSubmission', 'Completed', 'Archived'])
const isReadable = (status: string) => [...readableStatuses].some(value => value.toUpperCase() === status.replaceAll('_', '').toUpperCase())

function mapSupervisorSubpathToMentorSubpath(pathname: string): string {
  const match = pathname.match(/^\/supervisor\/projects\/\d+(?:\/(.*))?$/)
  const raw = (match?.[1] ?? 'workspace').replace(/^\/+|\/+$/g, '')
  if (!raw) return 'workspace'
  if (raw === 'meetings/new') return 'meetings'
  const firstSegment = raw.split('/')[0]
  const supportedMentorSegments = new Set([
    'workspace',
    'tasks',
    'milestones',
    'gantt',
    'deliverables',
    'files',
    'contributions',
    'peer-contribution',
    'reports',
    'meetings',
    'evidence',
    'review-gates',
    'rubrics',
    'final-submission',
  ])
  return supportedMentorSegments.has(firstSegment) ? raw : 'workspace'
}

/** Verifies the current, unended primary assignment before exposing supervisor execution routes; auto-routes active discipline mentors to their scoped mentor route. */
export function SupervisorExecutionRoute() {
  const { projectId } = useParams()
  const location = useLocation()
  const { session } = useAuthSession()
  const id = Number(projectId)
  const [data, setData] = useState<AccessLoad>(null)
  const [mentorAssignments, setMentorAssignments] = useState<SupervisorAssignmentDto[]>([])
  const [team, setTeam] = useState<TeamDto | undefined>()
  const [teamLoadError, setTeamLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [accessProblem, setAccessProblem] = useState<string | null>(null)
  const loadGenRef = useRef(0)
  const executionCapabilities = useProjectExecutionCapabilities(data?.project.id)

  const loadTeam = useCallback(async (teamId: number, gen?: number) => {
    setTeamLoadError(null)
    try {
      const nextTeam = await services.team.getTeam(teamId)
      if (gen !== undefined && gen !== loadGenRef.current) return
      setTeam(nextTeam)
    } catch {
      if (gen !== undefined && gen !== loadGenRef.current) return
      setTeam(undefined)
      setTeamLoadError('Chưa tải được danh sách thành viên nhóm. Bạn vẫn xem được công việc nhưng chưa giao được người phụ trách.')
    }
  }, [])

  const load = useCallback(async () => {
    const gen = ++loadGenRef.current
    if (!Number.isInteger(id) || id < 1) { setLoading(false); setError('Đường dẫn đồ án không hợp lệ.'); return }
    setLoading(true); setError(null); setAccessProblem(null); setData(null); setMentorAssignments([]); setTeam(undefined)
    try {
      const [project, assignments] = await Promise.all([
        services.project.getProject(id),
        loadOwnSupervisorAssignments({ status: 'ACTIVE' }),
      ])
      if (gen !== loadGenRef.current) return
      if (project.id !== id) { setData(null); setAccessProblem('Dữ liệu đồ án không khớp đường dẫn đang mở.'); return }
      const assignment = assignments.find((item) => item.projectId === id && item.isPrimary && !item.endedAt)
      if (!assignment) {
        const activeMentorAssignments = assignments
          .filter(
            (item) =>
              item.projectId === id &&
              item.assignmentType === 'DISCIPLINE_MENTOR' &&
              !item.endedAt &&
              Number.isSafeInteger(item.majorId) &&
              (item.majorId ?? 0) > 0,
          )
          .sort((a, b) => (a.majorId ?? 0) - (b.majorId ?? 0))
        if (activeMentorAssignments.length > 0 && isReadable(project.status)) {
          setMentorAssignments(activeMentorAssignments)
          return
        }
        setData(null)
        setAccessProblem(
          activeMentorAssignments.length > 0 && !isReadable(project.status)
            ? 'Đồ án chưa ở giai đoạn cho phép truy cập khu vực thực hiện.'
            : 'Không có phân công hướng dẫn đang hiệu lực cho đồ án này.',
        )
        return
      }
      if (!isReadable(project.status)) { setData(null); setAccessProblem('Đồ án chưa ở giai đoạn cho phép truy cập khu vực thực hiện.'); return }
      setData({ project, assignment }); await loadTeam(project.teamId, gen)
    } catch (reason) {
      if (gen !== loadGenRef.current) return
      if (reason instanceof HttpError && reason.status === 401) setError('Phiên đăng nhập đã hết hạn.')
      else if (reason instanceof HttpError && reason.status === 403) setError('Bạn không có quyền truy cập đồ án này.')
      else setError('Chưa tải được đồ án được phân công. Hãy thử lại.')
    } finally {
      if (gen === loadGenRef.current) setLoading(false)
    }
  }, [id, loadTeam])

  useEffect(() => {
    void load()
    return () => { loadGenRef.current += 1 }
  }, [load])
  if (loading) return <PageLoading />
  if (error) return <ExState message={error} retry={() => void load()} />
  const scopedMentorAssignments = mentorAssignments.filter((item) => item.projectId === id)
  if (scopedMentorAssignments.length > 0) {
    const requestedMajorId = Number(new URLSearchParams(location.search).get('majorId'))
    const matchedMentor =
      scopedMentorAssignments.find((item) => item.majorId === requestedMajorId) ?? scopedMentorAssignments[0]
    if (matchedMentor?.majorId) {
      const subpath = mapSupervisorSubpathToMentorSubpath(location.pathname)
      return (
        <Navigate
          to={{
            pathname: `/mentor/projects/${id}/majors/${matchedMentor.majorId}/${subpath}`,
            search: location.search,
            hash: location.hash,
          }}
          replace
          state={location.state}
        />
      )
    }
  }
  if (!data) return <ExState title="Không thể mở khu vực thực hiện" message={accessProblem ?? 'Không xác nhận được quyền truy cập đồ án này.'} action={<Link className="ex-button" to="/supervisor/workspace">Về danh sách đồ án</Link>} />
  return <ExecutionAccessProvider value={{ project: data.project, team, teamLoadError, retryTeam: () => void loadTeam(data.project.teamId), supervisor: data.assignment, currentUserId: session?.user.id, actor: 'supervisor', canManageStructure: isActive(data.project.status), readOnly: !isActive(data.project.status), executionCapabilities, routeBase: `/supervisor/projects/${id}` }}><ProjectSectionNavigation /><Outlet /></ExecutionAccessProvider>
}
