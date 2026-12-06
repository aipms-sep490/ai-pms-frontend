import { useCallback, useEffect, useState } from 'react'
import { Link, Outlet, useParams } from 'react-router-dom'
import { PageLoading } from '../../../components/ui/PageLoading'
import { getMeeting } from '../../../services/api/meetings.api'
import { HttpError } from '../../../services/http/http-client'
import type { ProjectDto } from '../../../types/backend'
import { useAuthSession } from '../../auth/context/useAuthSession'
import { ExecutionAccessProvider } from '../../execution/context/ExecutionAccessProvider'
import { ExState } from '../../execution/execution-ui'

/**
 * Lightweight ExecutionAccessProvider for Gate Reviewers (and Department Staff)
 * entering a scheduled Online Review Gate meeting / LiveKit video room without
 * requiring primary-supervisor authority on the project.
 */
export function ReviewerMeetingRoute() {
  const { projectId, meetingId } = useParams()
  const { session } = useAuthSession()
  const pid = Number(projectId)
  const mid = Number(meetingId)
  const [project, setProject] = useState<ProjectDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!Number.isInteger(pid) || pid < 1 || !Number.isInteger(mid) || mid < 1) {
      setError('Đường dẫn cuộc họp thẩm định không hợp lệ.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const meeting = await getMeeting(mid)
      if (meeting.projectId !== pid) {
        setError('Cuộc họp không khớp với đồ án đang mở.')
        setProject(null)
        return
      }
      const syntheticProject: ProjectDto = {
        id: pid,
        code: `PRJ-${pid}`,
        title: meeting.title,
        status: 'Active',
        teamId: 0,
      } as ProjectDto
      setProject(syntheticProject)
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 401) {
        setError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
      } else if (reason instanceof HttpError && reason.status === 403) {
        setError('Bạn không có quyền truy cập phòng họp thẩm định này.')
      } else {
        setError('Không thể tải thông tin phòng họp thẩm định. Vui lòng thử lại.')
      }
      setProject(null)
    } finally {
      setLoading(false)
    }
  }, [pid, mid])

  useEffect(() => {
    void load()
  }, [load])

  if (loading) return <PageLoading label="Đang tải phòng họp thẩm định trực tuyến…" />
  if (error || !project) {
    return (
      <ExState
        title="Không thể mở phòng họp thẩm định"
        message={error ?? 'Không xác nhận được quyền truy cập cuộc họp.'}
        action={<Link className="ex-button" to="/review/gate-assignments">Về hàng đợi thẩm định</Link>}
      />
    )
  }

  return (
    <ExecutionAccessProvider
      value={{
        project,
        currentUserId: session?.user.id,
        actor: 'reviewer',
        canManageStructure: true,
        readOnly: false,
        routeBase: `/review/projects/${pid}`,
      }}
    >
      <Outlet />
    </ExecutionAccessProvider>
  )
}
