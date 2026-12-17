import { formatMeetingTime } from '../../meetings/meeting-utils'
import './lecturer-workspace.css'
import { displayLabel } from '../../../components/ui/display-label'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Avatar } from '../../../components/ui/Avatar'
import { Button } from '../../../components/ui/Button'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { ListLoading } from '../../../components/ui/ListLoading'
import { Modal } from '../../../components/ui/Modal'
import { Pagination } from '../../../components/ui/Pagination'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { WorkspaceTabs } from '../../../components/ui/WorkspaceTabs'
import { WorkspaceEmptyState } from '../../../components/ui/WorkspaceState'
import { classifyMajorDiscipline, isInterdisciplinaryMajors } from '../../../shared/discipline-filter'
import { useSupervisorInbox } from '../hooks/useSupervisorInbox'
import { useSupervisorProjectSummaries, type SupervisorProjectResource } from '../hooks/useSupervisorProjectSummaries'
import { projectStatusLabel } from '../../projects/utils/project-status'
import { getLecturerBroadcasts, type SupervisorBroadcastDto, type SupervisorBroadcastTargetDto } from '../../../services/api/supervisor-broadcasts.api'
import { CreateBroadcastModal, type BroadcastCandidateProject } from '../components/CreateBroadcastModal'
import { LecturerBroadcastsTab } from '../components/LecturerBroadcastsTab'

type WorkspaceTab = 'projects' | 'broadcasts' | 'requests' | 'leader-changes'
type ProjectStatusFilter = 'ALL' | 'ACTIVE' | 'FINALSUBMISSION' | 'DRAFT' | 'COMPLETED' | 'OTHER'
type ProjectRoleFilter = 'ALL' | 'PRIMARY' | 'MENTOR' | 'CO'
type ProjectSort = 'default' | 'attention' | 'title'
type RequestStatusFilter = 'ALL' | 'PENDING' | 'ACCEPTED' | 'REJECTED'
type RequestRoleFilter = 'ALL' | 'PRIMARY' | 'MENTOR'
type RequestSort = 'pending-first' | 'newest' | 'oldest'

function requestRoleMeta(
  request: { assignmentType?: string | null; majorId?: number | null },
  majorNames: Map<number, string>,
) {
  if (request.assignmentType === 'DISCIPLINE_MENTOR') {
    const majorLabel = request.majorId != null ? majorNames.get(request.majorId) : undefined
    return {
      isMentor: true,
      badgeLabel: majorLabel ? `Cố vấn chuyên ngành · ${majorLabel}` : 'Cố vấn chuyên ngành',
      modalAcceptTitle: majorLabel ? `Nhận làm Cố vấn chuyên ngành (${majorLabel})?` : 'Nhận làm Cố vấn chuyên ngành?',
      modalRejectTitle: majorLabel ? `Từ chối lời mời Cố vấn chuyên ngành (${majorLabel})?` : 'Từ chối lời mời Cố vấn chuyên ngành?',
    }
  }
  return {
    isMentor: false,
    badgeLabel: 'GVHD chính',
    modalAcceptTitle: 'Nhận làm GVHD chính?',
    modalRejectTitle: 'Từ chối lời mời GVHD chính?',
  }
}

type PendingDecision =
  | { kind: 'supervision'; requestId: number; decision: 'accept' | 'reject'; title: string; subtitle: string }
  | { kind: 'leader-change'; requestId: number; decision: 'approve' | 'reject'; title: string; subtitle: string }

function formatVnDate(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function statusTone(normalized?: string): 'success' | 'info' | 'warning' | 'neutral' {
  if (normalized === 'ACTIVE') return 'success'
  if (normalized === 'FINALSUBMISSION') return 'info'
  if (normalized === 'SUPERVISORPENDING' || normalized === 'UNDERREVIEW') return 'warning'
  return 'neutral'
}

export function LecturerWorkspacePage() {
  const inbox = useSupervisorInbox()
  const projectSummaries = useSupervisorProjectSummaries(inbox.assignments, inbox.projects ?? {})
  const assignedProjects = useMemo(
    () => [...new Set(inbox.assignments.map(item => item.projectId))]
      .map(projectId => inbox.assignments.filter(item => item.projectId === projectId)),
    [inbox.assignments],
  )
  const leaderChangeRequests = inbox.leaderChangeRequests ?? []

  const [searchParams, setSearchParams] = useSearchParams()
  const initialUrlTab = searchParams.get('tab') === 'broadcasts'
    ? 'broadcasts'
    : searchParams.get('tab') === 'requests'
      ? 'requests'
      : searchParams.get('tab') === 'leader-changes'
        ? 'leader-changes'
        : searchParams.get('role')
          ? 'projects'
          : null
  const highlightBroadcastId = Number(searchParams.get('broadcastId') ?? 0) || null
  const urlRoleParam = (searchParams.get('role') ?? '').trim().toUpperCase()
  const initialRoleFilter: ProjectRoleFilter = urlRoleParam === 'MENTOR'
    ? 'MENTOR'
    : urlRoleParam === 'PRIMARY'
      ? 'PRIMARY'
      : urlRoleParam === 'CO'
        ? 'CO'
        : 'ALL'

  const [tabOverride, setTabOverride] = useState<WorkspaceTab | null>(initialUrlTab)
  const defaultTab: WorkspaceTab = assignedProjects.length > 0 || urlRoleParam === 'MENTOR' ? 'projects' : 'requests'
  const activeTab = tabOverride ?? defaultTab

  const [broadcasts, setBroadcasts] = useState<SupervisorBroadcastDto[]>([])
  const [broadcastsLoading, setBroadcastsLoading] = useState(false)
  const [broadcastModalOpen, setBroadcastModalOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setBroadcastsLoading(true)
    void getLecturerBroadcasts(controller.signal)
      .then(list => { if (!controller.signal.aborted) setBroadcasts(list) })
      .catch(() => { /* optional broadcasts tab */ })
      .finally(() => { if (!controller.signal.aborted) setBroadcastsLoading(false) })
    return () => controller.abort()
  }, [])

  const activeBroadcastCandidates = useMemo<BroadcastCandidateProject[]>(() => {
    const rows: BroadcastCandidateProject[] = []
    for (const group of assignedProjects) {
      const activeGroup = group.filter(a => !a.endedAt)
      if (activeGroup.length === 0) continue
      const primary = activeGroup.find(a => a.isPrimary) ?? activeGroup[0]
      const project = inbox.projects?.[primary.projectId]
      const normalized = project?.status?.replaceAll('_', '').toUpperCase() ?? ''
      if (!project || normalized !== 'ACTIVE') continue
      const team = inbox.teams?.[project.teamId]
      rows.push({
        projectId: project.id,
        code: project.code ?? `PRJ-${project.id}`,
        title: project.title ?? '',
        teamName: team?.name ?? `Nhóm #${project.teamId}`,
        isPrimary: activeGroup.some(a => a.isPrimary || a.assignmentType === 'PRIMARY'),
        isMentor: activeGroup.some(a => a.assignmentType === 'DISCIPLINE_MENTOR'),
      })
    }
    return rows
  }, [assignedProjects, inbox.projects, inbox.teams])

  const handleBroadcastTargetUpdated = (broadcastId: number, updated: SupervisorBroadcastTargetDto) => {
    setBroadcasts(prev => prev.map(bc => {
      if (bc.id !== broadcastId) return bc
      const targets = bc.targets.map(t => (t.id === updated.id ? updated : t))
      return {
        ...bc,
        targets,
        unreadCount: targets.filter(t => t.status === 'UNREAD').length,
        acknowledgedCount: targets.filter(t => t.status === 'ACKNOWLEDGED').length,
        submittedCount: targets.filter(t => t.status === 'SUBMITTED').length,
        verifiedCount: targets.filter(t => t.status === 'VERIFIED').length,
        needsRevisionCount: targets.filter(t => t.status === 'NEEDS_REVISION').length,
      }
    }))
  }

  const [projectSearch, setProjectSearch] = useState('')
  const [projectStatus, setProjectStatus] = useState<ProjectStatusFilter>('ALL')
  const [projectRole, setProjectRole] = useState<ProjectRoleFilter>(initialRoleFilter)
  const [projectSort, setProjectSort] = useState<ProjectSort>('default')

  useEffect(() => {
    setProjectRole(initialRoleFilter)
  }, [initialRoleFilter])

  const updateProjectRole = (nextRole: ProjectRoleFilter) => {
    setProjectRole(nextRole)
    const next = new URLSearchParams(searchParams)
    if (nextRole === 'ALL') next.delete('role')
    else next.set('role', nextRole.toLowerCase())
    setSearchParams(next, { replace: true })
  }

  const [requestSearch, setRequestSearch] = useState('')
  const [requestStatus, setRequestStatus] = useState<RequestStatusFilter>('ALL')
  const [requestRole, setRequestRole] = useState<RequestRoleFilter>('ALL')
  const [requestSort, setRequestSort] = useState<RequestSort>('pending-first')

  const [pendingDecision, setPendingDecision] = useState<PendingDecision | null>(null)
  const [decisionNote, setDecisionNote] = useState('')
  const [detailTarget, setDetailTarget] = useState<{ projectId: number; requestId?: number } | null>(null)

  const pendingRequestCount = useMemo(
    () => inbox.requests.filter((r) => r.status === 'PENDING').length,
    [inbox.requests],
  )

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase()
    const list = assignedProjects.filter((assignments) => {
      const primary = assignments.find(item => item.isPrimary && !item.endedAt) ?? assignments.find(item => !item.endedAt) ?? assignments[0]
      const project = inbox.projects?.[primary.projectId]
      const team = project ? inbox.teams?.[project.teamId] : null
      const normalized = project?.status?.replaceAll('_', '').toUpperCase() ?? ''

      if (projectStatus === 'ACTIVE' && normalized !== 'ACTIVE') return false
      if (projectStatus === 'FINALSUBMISSION' && normalized !== 'FINALSUBMISSION') return false
      if (projectStatus === 'DRAFT' && !['DRAFT', 'SUBMITTED', 'UNDERREVIEW', 'REVISIONREQUIRED', 'SUPERVISORPENDING'].includes(normalized)) return false
      if (projectStatus === 'COMPLETED' && normalized !== 'COMPLETED' && normalized !== 'ARCHIVED') return false
      if (projectStatus === 'OTHER' && ['ACTIVE', 'FINALSUBMISSION', 'DRAFT', 'COMPLETED', 'ARCHIVED'].includes(normalized)) return false

      if (projectRole === 'PRIMARY' && !assignments.some(a => a.isPrimary)) return false
      if (projectRole === 'MENTOR' && !assignments.some(a => a.assignmentType === 'DISCIPLINE_MENTOR')) return false
      if (projectRole === 'CO' && !assignments.some(a => !a.isPrimary && a.assignmentType !== 'DISCIPLINE_MENTOR')) return false

      if (!q) return true
      return (project?.title ?? '').toLowerCase().includes(q)
        || (project?.code ?? '').toLowerCase().includes(q)
        || (team?.name ?? project?.teamName ?? '').toLowerCase().includes(q)
    })

    if (projectSort === 'title') {
      return [...list].sort((a, b) => {
        const pa = inbox.projects?.[a[0].projectId]?.title ?? ''
        const pb = inbox.projects?.[b[0].projectId]?.title ?? ''
        return pa.localeCompare(pb, 'vi')
      })
    }
    if (projectSort === 'attention') {
      return [...list].sort((a, b) => {
        const sa = projectSummaries[a[0].projectId]?.attention
        const sb = projectSummaries[b[0].projectId]?.attention
        const ca = sa?.state === 'ready' ? sa.data.overdue + sa.data.blocked : -1
        const cb = sb?.state === 'ready' ? sb.data.overdue + sb.data.blocked : -1
        return cb - ca
      })
    }
    return list
  }, [assignedProjects, inbox.projects, inbox.teams, projectRole, projectSearch, projectSort, projectStatus, projectSummaries])

  const projectStatusCounts = useMemo(() => {
    const counts = { ALL: assignedProjects.length, ACTIVE: 0, FINALSUBMISSION: 0, DRAFT: 0, COMPLETED: 0 }
    for (const assignments of assignedProjects) {
      const primary = assignments.find(item => item.isPrimary && !item.endedAt) ?? assignments.find(item => !item.endedAt) ?? assignments[0]
      const normalized = inbox.projects?.[primary.projectId]?.status?.replaceAll('_', '').toUpperCase() ?? ''
      if (normalized === 'ACTIVE') counts.ACTIVE += 1
      else if (normalized === 'FINALSUBMISSION') counts.FINALSUBMISSION += 1
      else if (['DRAFT', 'SUBMITTED', 'UNDERREVIEW', 'REVISIONREQUIRED', 'SUPERVISORPENDING'].includes(normalized)) counts.DRAFT += 1
      else if (normalized === 'COMPLETED' || normalized === 'ARCHIVED') counts.COMPLETED += 1
    }
    return counts
  }, [assignedProjects, inbox.projects])

  const filteredRequests = useMemo(() => {
    const q = requestSearch.trim().toLowerCase()
    return [...inbox.requests]
      .filter((req) => {
        if (requestStatus !== 'ALL') {
          if (requestStatus === 'ACCEPTED' && req.status !== 'ACCEPTED' && req.status !== 'APPROVED') return false
          if (requestStatus !== 'ACCEPTED' && req.status !== requestStatus) return false
        }
        const isMentor = req.assignmentType === 'DISCIPLINE_MENTOR'
        if (requestRole === 'PRIMARY' && isMentor) return false
        if (requestRole === 'MENTOR' && !isMentor) return false
        if (!q) return true
        const project = inbox.projects?.[req.projectId]
        const team = project ? inbox.teams?.[project.teamId] : null
        const majorNames = new Map((project?.majors ?? []).map((major) => [major.majorId, major.majorName]))
        const roleLabel = requestRoleMeta(req, majorNames).badgeLabel.toLowerCase()
        return (project?.title ?? '').toLowerCase().includes(q)
          || (project?.code ?? '').toLowerCase().includes(q)
          || (team?.name ?? '').toLowerCase().includes(q)
          || (req.requestMessage ?? '').toLowerCase().includes(q)
          || roleLabel.includes(q)
      })
      .sort((a, b) => {
        if (requestSort === 'pending-first') {
          const pendingDiff = Number(b.status === 'PENDING') - Number(a.status === 'PENDING')
          if (pendingDiff !== 0) return pendingDiff
        }
        const ta = Date.parse(a.requestedAt ?? '') || 0
        const tb = Date.parse(b.requestedAt ?? '') || 0
        return requestSort === 'oldest' ? ta - tb : tb - ta
      })
  }, [inbox.projects, inbox.requests, inbox.teams, requestRole, requestSearch, requestSort, requestStatus])

  const projectPager = useClientPagination(filteredProjects, 10)
  const requestPager = useClientPagination(filteredRequests, 10)
  const leaderChangePager = useClientPagination(leaderChangeRequests, 10)

  const requestCounts = useMemo(() => {
    const c = { ALL: inbox.requests.length, PENDING: 0, ACCEPTED: 0, REJECTED: 0 }
    for (const r of inbox.requests) {
      if (r.status === 'PENDING') c.PENDING += 1
      else if (r.status === 'ACCEPTED' || r.status === 'APPROVED') c.ACCEPTED += 1
      else if (r.status === 'REJECTED') c.REJECTED += 1
    }
    return c
  }, [inbox.requests])

  const openSupervisionDecision = (requestId: number, decision: 'accept' | 'reject') => {
    const request = inbox.requests.find((item) => item.id === requestId)
    if (!request) return
    const project = inbox.projects?.[request.projectId]
    const majorNames = new Map((project?.majors ?? []).map((major) => [major.majorId, major.majorName]))
    const role = requestRoleMeta(request, majorNames)
    setDecisionNote('')
    setPendingDecision({
      kind: 'supervision',
      requestId,
      decision,
      title: decision === 'accept' ? role.modalAcceptTitle : role.modalRejectTitle,
      subtitle: `${role.badgeLabel}${project?.title ? ` — ${project.title}` : ''}`,
    })
  }

  const openLeaderDecision = (requestId: number, decision: 'approve' | 'reject') => {
    const request = leaderChangeRequests.find((item) => item.id === requestId)
    const team = request ? inbox.teams?.[request.teamId] : null
    setDecisionNote('')
    setPendingDecision({
      kind: 'leader-change',
      requestId,
      decision,
      title: decision === 'approve' ? 'Chấp thuận thay đổi trưởng nhóm?' : 'Từ chối thay đổi trưởng nhóm?',
      subtitle: team ? `Nhóm ${team.name} — quyết định áp dụng ngay cho đề nghị đang xử lý.` : 'Quyết định này áp dụng cho đề nghị đang được xử lý.',
    })
  }

  const confirmDecision = async () => {
    if (!pendingDecision) return
    const note = decisionNote.trim() || undefined
    if (pendingDecision.kind === 'supervision') {
      const request = inbox.requests.find((item) => item.id === pendingDecision.requestId)
      if (!request) return
      const ok = await inbox.respond(request, pendingDecision.decision, note)
      if (ok !== false) setPendingDecision(null)
    } else {
      await inbox.respondToLeaderChange(pendingDecision.requestId, pendingDecision.decision, note)
      setPendingDecision(null)
    }
  }

  const decisionBusy = inbox.acceptPending !== null || inbox.rejectPending !== null

  const projectActiveChips = [
    ...(projectSearch.trim() ? [{ id: 'search', label: 'Từ khóa', value: projectSearch.trim() }] : []),
    ...(projectStatus !== 'ALL' ? [{ id: 'status', label: 'Trạng thái', value: ({ ACTIVE: 'Đang thực hiện', FINALSUBMISSION: 'Bàn giao cuối kỳ', DRAFT: 'Bản nháp', COMPLETED: 'Đã hoàn thành', OTHER: 'Giai đoạn khác' })[projectStatus] }] : []),
    ...(projectRole !== 'ALL' ? [{ id: 'role', label: 'Vai trò', value: ({ PRIMARY: 'GVHD chính', MENTOR: 'Cố vấn chuyên ngành', CO: 'Đồng hướng dẫn' })[projectRole] }] : []),
  ]

  const requestActiveChips = [
    ...(requestSearch.trim() ? [{ id: 'search', label: 'Từ khóa', value: requestSearch.trim() }] : []),
    ...(requestStatus !== 'ALL' ? [{ id: 'status', label: 'Trạng thái', value: displayLabel(requestStatus) }] : []),
    ...(requestRole !== 'ALL' ? [{ id: 'role', label: 'Vai trò mời', value: requestRole === 'PRIMARY' ? 'GVHD chính' : 'Cố vấn chuyên ngành' }] : []),
  ]

  if (inbox.error?.kind === 'authentication') return <p className="p-6"><Link to="/login">Đăng nhập lại để tiếp tục.</Link></p>

  return (
    <div className="workspace-page workspace-flat workspace-page--wide lecturer-workspace space-y-5">
      {/* Sunlit Light-Mode Studio Command Hero */}
      <header className="ui-command-hero px-5 py-5 sm:px-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="ui-code-pill">Giảng viên</span>
              <span>Hướng dẫn chính · Cố vấn chuyên ngành</span>
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-ink">Đồ án phụ trách</h1>
            <p className="text-sm text-ink-soft">
              Theo dõi tiến độ nhóm được phân công, giao mốc kiểm tra chung và xử lý yêu cầu hướng dẫn.
            </p>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between xl:justify-end">
            <div
              className="grid grid-cols-2 divide-y divide-hairline sm:flex sm:items-stretch sm:divide-x sm:divide-y-0"
              role="list"
              aria-label="Chỉ số đồ án phụ trách"
            >
              <div className="min-w-0 py-1.5 pr-4 sm:py-0 sm:pr-5" role="listitem">
                <span className="block font-heading text-2xl font-bold tabular-nums text-primary">{assignedProjects.length}</span>
                <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Đồ án được phân công</span>
                <span className="mt-0.5 block text-xs text-ink-muted">Phạm vi hướng dẫn</span>
              </div>
              <div className="min-w-0 py-1.5 pl-4 sm:px-5 sm:py-0" role="listitem">
                <span className="block font-heading text-2xl font-bold tabular-nums text-status-success-text">{projectStatusCounts.ACTIVE}</span>
                <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Đang thực hiện</span>
                <span className="mt-0.5 block text-xs text-ink-muted">{projectStatusCounts.FINALSUBMISSION} bàn giao · {projectStatusCounts.COMPLETED} hoàn thành</span>
              </div>
              <div className="min-w-0 py-1.5 pr-4 sm:px-5 sm:py-0" role="listitem">
                <span className={`block font-heading text-2xl font-bold tabular-nums ${pendingRequestCount > 0 ? 'text-status-warning-text' : 'text-ink'}`}>{pendingRequestCount}</span>
                <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Yêu cầu chờ phản hồi</span>
                <span className="mt-0.5 block text-xs text-ink-muted">{inbox.requests.length} tổng yêu cầu</span>
              </div>
              <div className="min-w-0 py-1.5 pl-4 sm:py-0 sm:pl-5" role="listitem">
                <span className={`block font-heading text-2xl font-bold tabular-nums ${leaderChangeRequests.length > 0 ? 'text-status-warning-text' : 'text-ink'}`}>{leaderChangeRequests.length}</span>
                <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Đổi trưởng nhóm</span>
                <span className="mt-0.5 block text-xs text-ink-muted">{leaderChangeRequests.length > 0 ? 'Cần phê duyệt' : 'Không tồn đọng'}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button size="sm" icon="campaign" onClick={() => setBroadcastModalOpen(true)}>
                Giao mốc kiểm tra chung
              </Button>
              <IconActionButton icon="event_busy" label="Lịch bận cá nhân" to="/lecturer/availability" bordered />
              <IconActionButton icon="fact_check" label="Phản biện Chặng" to="/lecturer/stage-reviews" tone="primary" bordered />
              <IconActionButton icon="refresh" label="Làm mới" loading={inbox.loading} onClick={() => void inbox.refresh()} bordered />
            </div>
          </div>
        </div>
      </header>

      {inbox.error ? <section role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{inbox.error.message}</section> : null}

      <WorkspaceTabs
        ariaLabel="Khu vực làm việc giảng viên"
        activeId={activeTab}
        onChange={(id) => setTabOverride(id)}
        tabs={[
          { id: 'projects' as const, label: 'Đồ án đang hướng dẫn', icon: 'folder_managed', count: assignedProjects.length },
          { id: 'broadcasts' as const, label: 'Mốc đã giao', icon: 'campaign', count: broadcasts.length > 0 ? broadcasts.length : null },
          { id: 'requests' as const, label: 'Yêu cầu hướng dẫn', icon: 'mail', count: pendingRequestCount > 0 ? pendingRequestCount : null, badgeTone: pendingRequestCount > 0 ? 'warning' : 'default' },
          { id: 'leader-changes' as const, label: 'Đề nghị đổi trưởng nhóm', icon: 'manage_accounts', count: leaderChangeRequests.length > 0 ? leaderChangeRequests.length : null, badgeTone: leaderChangeRequests.length > 0 ? 'warning' : 'default' },
        ]}
      />

      {activeTab === 'broadcasts' && (
        <LecturerBroadcastsTab
          broadcasts={broadcasts}
          loading={broadcastsLoading}
          highlightBroadcastId={highlightBroadcastId}
          onOpenCreate={() => setBroadcastModalOpen(true)}
          onTargetUpdated={handleBroadcastTargetUpdated}
        />
      )}

      {activeTab === 'projects' && (
        <section className="lecturer-projects space-y-4" aria-labelledby="assigned-projects">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="assigned-projects" className="text-lg font-bold text-ink">Đồ án đang hướng dẫn</h2>
              <p className="mt-1 text-sm text-ink-muted">Chọn công việc, báo cáo hoặc cuộc họp để tiếp tục hướng dẫn nhóm.</p>
            </div>
          </div>

          {(pendingRequestCount > 0 || leaderChangeRequests.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-status-warning-text">
              <div className="flex items-center gap-2 font-medium">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">notifications_active</span>
                <span>
                  {pendingRequestCount > 0 && `Bạn có ${pendingRequestCount} yêu cầu hướng dẫn đang chờ phản hồi. `}
                  {leaderChangeRequests.length > 0 && `Có ${leaderChangeRequests.length} đề nghị đổi trưởng nhóm cần xem xét.`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pendingRequestCount > 0 && (
                  <Button size="sm" variant="secondary" onClick={() => setTabOverride('requests')}>
                    Xem yêu cầu hướng dẫn
                  </Button>
                )}
                {leaderChangeRequests.length > 0 && (
                  <Button size="sm" variant="secondary" onClick={() => setTabOverride('leader-changes')}>
                    Xem đổi trưởng nhóm
                  </Button>
                )}
              </div>
            </div>
          )}

          {assignedProjects.length > 0 && (
            <FilterToolbar
              search={projectSearch}
              onSearchChange={setProjectSearch}
              searchPlaceholder="Tìm theo mã, tên đồ án hoặc tên nhóm…"
              searchLabel="Tìm đồ án đang hướng dẫn"
              activeTab={projectStatus}
              onTabChange={(value) => setProjectStatus(value as ProjectStatusFilter)}
              tabsLabel="Lọc theo trạng thái đồ án"
              tabs={[
                { value: 'ALL', label: 'Tất cả', count: projectStatusCounts.ALL },
                { value: 'ACTIVE', label: 'Đang thực hiện', count: projectStatusCounts.ACTIVE },
                { value: 'FINALSUBMISSION', label: 'Bàn giao cuối kỳ', count: projectStatusCounts.FINALSUBMISSION },
                { value: 'DRAFT', label: 'Bản nháp', count: projectStatusCounts.DRAFT },
                { value: 'COMPLETED', label: 'Hoàn thành / Lưu trữ', count: projectStatusCounts.COMPLETED },
              ]}
              controls={
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="ws-toolbar__segments" role="group" aria-label="Lọc nhanh theo vai trò phụ trách">
                    {([
                      ['ALL', 'Tất cả vai trò'],
                      ['PRIMARY', 'GVHD chính'],
                      ['MENTOR', 'Cố vấn chuyên ngành'],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className="ws-toolbar__segment"
                        aria-pressed={projectRole === value}
                        onClick={() => updateProjectRole(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="ft-select-wrap">
                    <span className="sr-only">Vai trò hướng dẫn</span>
                    <select aria-label="Vai trò hướng dẫn" value={projectRole} onChange={(e) => updateProjectRole(e.target.value as ProjectRoleFilter)} className="ft-select">
                      <option value="ALL">Mọi vai trò</option>
                      <option value="PRIMARY">GVHD chính</option>
                      <option value="MENTOR">Cố vấn chuyên ngành</option>
                      <option value="CO">Đồng hướng dẫn</option>
                    </select>
                  </label>
                </div>
              }
              sort={{
                value: projectSort,
                onChange: (value) => setProjectSort(value as ProjectSort),
                options: [
                  { value: 'default', label: 'Mặc định' },
                  { value: 'attention', label: 'Cần lưu ý nhất' },
                  { value: 'title', label: 'Tên đồ án A–Z' },
                ],
              }}
              activeChips={projectActiveChips}
              onRemoveChip={(id) => {
                if (id === 'search') setProjectSearch('')
                if (id === 'status') setProjectStatus('ALL')
                if (id === 'role') updateProjectRole('ALL')
              }}
              onClearAll={() => { setProjectSearch(''); setProjectStatus('ALL'); updateProjectRole('ALL'); setProjectSort('default') }}
              hasActiveFilters={projectActiveChips.length > 0}
              resultSummary={projectActiveChips.length > 0 ? `Hiển thị ${filteredProjects.length} / ${assignedProjects.length} đồ án` : undefined}
              pagination={projectPager.showPagination ? { page: projectPager.page, pages: projectPager.pages, total: projectPager.total, pageSize: projectPager.pageSize, onPage: projectPager.setPage } : undefined}
            />
          )}

          {inbox.loading ? <div className="mt-4"><ListLoading label="Đang tải đồ án được phân công…" /></div> : null}
          {!inbox.loading && inbox.assignments.length === 0 ? <p className="mt-4 text-sm text-ink-muted">Chưa được phân công đồ án.</p> : null}
          {!inbox.loading && assignedProjects.length > 0 && filteredProjects.length === 0 ? (
            <WorkspaceEmptyState
              title="Không có đồ án khớp bộ lọc"
              message="Thử đổi từ khóa hoặc xóa bộ lọc để xem toàn bộ đồ án được phân công."
              action={<Button variant="secondary" onClick={() => { setProjectSearch(''); setProjectStatus('ALL'); updateProjectRole('ALL') }}>Xóa bộ lọc</Button>}
            />
          ) : null}

          <ul className="lecturer-project-list">{projectPager.paginatedItems.map((assignments) => {
            const assignment = assignments.find(item => item.isPrimary && !item.endedAt) ?? assignments.find(item => !item.endedAt) ?? assignments[0]
            const project = inbox.projects?.[assignment.projectId]
            const team = project ? inbox.teams?.[project.teamId] : null
            const normalizedStatus = project?.status?.replaceAll('_', '').toUpperCase()
            const isOpenableStage = normalizedStatus === 'ACTIVE' || normalizedStatus === 'FINALSUBMISSION' || normalizedStatus === 'COMPLETED' || normalizedStatus === 'ARCHIVED'
            const canOpen = assignments.some(item => item.isPrimary && !item.endedAt) && isOpenableStage
            const mentorAssignments = assignments.filter(item => item.assignmentType === 'DISCIPLINE_MENTOR' && !item.endedAt && isOpenableStage && item.majorId)
            const assignedDateFormatted = formatVnDate(assignment.assignedAt)
            const endedDateFormatted = assignment.endedAt ? formatVnDate(assignment.endedAt) : ''
            const hasCntt = (project?.majors ?? []).some(m => classifyMajorDiscipline(m) === 'CNTT')
            const hasMkt = (project?.majors ?? []).some(m => classifyMajorDiscipline(m) === 'MKT')
            const isInterdisciplinary = isInterdisciplinaryMajors(project?.majors) || (hasCntt && hasMkt)
            return <li key={assignment.projectId} className="lecturer-project">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    {project?.code && <span className="ui-code-pill">{project.code}</span>}
                    {assignments.map(item => {
                      const mentorMajorName = item.assignmentType === 'DISCIPLINE_MENTOR' && item.majorId
                        ? project?.majors?.find(major => major.majorId === item.majorId)?.majorName
                        : undefined
                      return <span key={item.id} className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${item.isPrimary ? 'border-primary/20 bg-primary-subtle text-primary' : 'border-tag-se/25 bg-tag-se-bg text-tag-se'}`}>
                        {item.isPrimary ? 'Hướng dẫn chính' : item.assignmentType === 'DISCIPLINE_MENTOR' ? (mentorMajorName ? `Hướng dẫn chuyên ngành · ${mentorMajorName}` : 'Hướng dẫn chuyên ngành') : 'Đồng hướng dẫn'}{item.endedAt ? ' · Đã kết thúc' : ''}
                      </span>
                    })}
                    {hasCntt && (
                      <span className="inline-flex items-center rounded-full border border-tag-se/25 bg-tag-se-bg px-2 py-0.5 text-xs font-semibold text-tag-se">
                        CNTT
                      </span>
                    )}
                    {hasMkt && (
                      <span className="inline-flex items-center rounded-full border border-tag-mkt/25 bg-tag-mkt-bg px-2 py-0.5 text-xs font-semibold text-tag-mkt">
                        Marketing
                      </span>
                    )}
                    {isInterdisciplinary && (
                      <span className="inline-flex items-center rounded-full border border-tag-qa/25 bg-tag-qa-bg px-2 py-0.5 text-xs font-semibold text-tag-qa">
                        Tích hợp
                      </span>
                    )}
                  </div>
                  <h3 className="break-words font-semibold text-ink text-lg">{project?.title ?? 'Đồ án được phân công'}</h3>
                  <p className="mt-1 text-xs text-ink-muted">Nhóm sinh viên: <strong className="text-ink-soft">{team?.name ?? project?.teamName ?? 'Chưa tải được nhóm'}</strong>{team?.members ? ` · ${team.members.length} thành viên` : ''}</p>
                </div>
                <StatusBadge
                  tone={statusTone(normalizedStatus)}
                  label={normalizedStatus === 'ACTIVE' ? 'Đang thực hiện' : project?.status ? projectStatusLabel(project.status) : 'Chưa rõ'}
                />
              </div>
              <p className="mt-3 text-xs text-ink-muted">
                {assignments.length > 1 ? `${assignments.length} phạm vi hướng dẫn · ` : 'Phân công: '}{assignedDateFormatted}{endedDateFormatted && assignments.every(item => item.endedAt) ? ` · Kết thúc: ${endedDateFormatted}` : ''}
              </p>
              {team?.members && team.members.length > 0 ? <details className="lecturer-roster">
                <summary>Thành viên nhóm được phân công</summary>
                <ul>{team.members.map(member => <li key={member.userId}>
                  <Avatar name={member.fullName} toneSeed={member.userId} size="xs" shape="circle" />
                  <span>{member.fullName}</span>{member.isLeader ? <span className="lecturer-roster-leader">Trưởng nhóm</span> : null}
                </li>)}</ul>
              </details> : null}
              {canOpen ? <ProjectSignals summary={projectSummaries[assignment.projectId]} /> : (
                <div className="mt-4 space-y-2.5">
                  {project?.description ? (
                    <p className="line-clamp-2 text-xs leading-relaxed text-ink-soft">{project.description}</p>
                  ) : null}
                  <p className="text-xs leading-relaxed text-ink-muted">
                    {mentorAssignments.length
                      ? 'Phân công đang hoạt động trong phạm vi chuyên ngành.'
                      : !project
                        ? 'Chưa tải được trạng thái đồ án. Hãy tải lại để kiểm tra trước khi mở.'
                        : assignments.every(item => item.endedAt)
                          ? 'Phân công hướng dẫn đã kết thúc.'
                          : normalizedStatus === 'SUPERVISORPENDING'
                            ? 'Đề cương đã được phê duyệt — đang chờ nhóm hoàn tất Cam kết làm việc để mở không gian thực hiện.'
                            : 'Đồ án đang ở giai đoạn thẩm định hoặc chưa bước vào giai đoạn thực hiện.'}
                  </p>
                </div>
              )}
              {!canOpen && project ? (
                <div className="lecturer-project-actions">
                  <Button size="sm" variant="secondary" icon="description" onClick={() => setDetailTarget({ projectId: project.id })}>
                    Xem chi tiết đề cương
                  </Button>
                </div>
              ) : null}
              {(canOpen || mentorAssignments.length > 0) && (
                <nav className="lecturer-project-actions" aria-label={`Chức năng đồ án ${project?.code ?? assignment.projectId}`}>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {canOpen && (
                      <Link className="lecturer-action lecturer-action-primary" to={`/supervisor/projects/${assignment.projectId}/workspace`}>
                        <span>Tổng quan đồ án</span>
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
                      </Link>
                    )}
                    {mentorAssignments.map((item) => (
                      <Link
                        key={item.id}
                        className={`lecturer-action ${canOpen ? '' : 'lecturer-action-primary'}`}
                        to={`/mentor/projects/${assignment.projectId}/majors/${item.majorId}/workspace`}
                      >
                        Mở hướng dẫn chuyên ngành{mentorAssignments.length > 1 ? ` · ${project?.majors?.find(major => major.majorId === item.majorId)?.majorName ?? 'Chưa tải được tên ngành'}` : ''}
                      </Link>
                    ))}
                  </div>
                  {canOpen && (
                    <div className="ui-icon-group ml-auto">
                      <IconActionButton icon="view_kanban" label="Công việc" to={`/supervisor/projects/${assignment.projectId}/tasks`} tone="primary" bordered size="sm" />
                      <IconActionButton icon="fact_check" label="Đánh giá Chặng" to={`/supervisor/projects/${assignment.projectId}/review-gates`} tone="primary" bordered size="sm" />
                      <IconActionButton icon="description" label="Báo cáo tiến độ" to={`/supervisor/projects/${assignment.projectId}/reports`} tone="primary" bordered size="sm" />
                      <IconActionButton icon="videocam" label="Lịch họp" to={`/supervisor/projects/${assignment.projectId}/meetings`} tone="primary" bordered size="sm" />
                      <IconActionButton icon="inventory_2" label="Hạng mục cần nộp" to={`/supervisor/projects/${assignment.projectId}/deliverables`} tone="primary" bordered size="sm" />
                    </div>
                  )}
                </nav>
              )}
            </li>
          })}</ul>
          {projectPager.showPagination && (
            <Pagination
              page={projectPager.page}
              pages={projectPager.pages}
              total={projectPager.total}
              pageSize={projectPager.pageSize}
              onPage={projectPager.setPage}
              onPageSizeChange={projectPager.setPageSize}
            />
          )}
        </section>
      )}

      {activeTab === 'requests' && (
        <section className="lecturer-requests space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">Yêu cầu hướng dẫn</h2>
              <p className="mt-1 text-sm text-ink-muted">Xem thông tin nhóm, chuyên ngành và xác nhận nhận hướng dẫn hoặc từ chối.</p>
            </div>
          </div>

          {inbox.requests.length > 0 && (
            <FilterToolbar
              embedded
              search={requestSearch}
              onSearchChange={setRequestSearch}
              searchPlaceholder="Tìm theo tên đề tài, nhóm hoặc lời nhắn…"
              searchLabel="Tìm yêu cầu hướng dẫn"
              activeTab={requestStatus}
              onTabChange={(value) => setRequestStatus(value as RequestStatusFilter)}
              tabsLabel="Lọc trạng thái yêu cầu hướng dẫn"
              tabs={[
                { value: 'ALL', label: 'Tất cả', count: requestCounts.ALL },
                { value: 'PENDING', label: 'Chờ xử lý', count: requestCounts.PENDING },
                { value: 'ACCEPTED', label: 'Đã chấp nhận', count: requestCounts.ACCEPTED },
                { value: 'REJECTED', label: 'Đã từ chối', count: requestCounts.REJECTED },
              ]}
              controls={
                <label className="ft-select-wrap">
                  <span className="sr-only">Vai trò lời mời</span>
                  <select aria-label="Vai trò lời mời" value={requestRole} onChange={(e) => setRequestRole(e.target.value as RequestRoleFilter)} className="ft-select">
                    <option value="ALL">Mọi vai trò</option>
                    <option value="PRIMARY">GVHD chính</option>
                    <option value="MENTOR">Cố vấn chuyên ngành</option>
                  </select>
                </label>
              }
              sort={{
                value: requestSort,
                onChange: (value) => setRequestSort(value as RequestSort),
                options: [
                  { value: 'pending-first', label: 'Chờ xử lý trước' },
                  { value: 'newest', label: 'Mới nhất' },
                  { value: 'oldest', label: 'Cũ nhất' },
                ],
              }}
              activeChips={requestActiveChips}
              onRemoveChip={(id) => { if (id === 'search') setRequestSearch(''); if (id === 'status') setRequestStatus('ALL'); if (id === 'role') setRequestRole('ALL') }}
              onClearAll={() => { setRequestSearch(''); setRequestStatus('ALL'); setRequestRole('ALL'); setRequestSort('pending-first') }}
              hasActiveFilters={requestActiveChips.length > 0 || requestSort !== 'pending-first'}
              resultSummary={requestActiveChips.length > 0 ? `Hiển thị ${filteredRequests.length} / ${inbox.requests.length} yêu cầu` : undefined}
              pagination={requestPager.showPagination ? { page: requestPager.page, pages: requestPager.pages, total: requestPager.total, pageSize: requestPager.pageSize, onPage: requestPager.setPage } : undefined}
            />
          )}

          {inbox.loading ? <div className="mt-3"><ListLoading label="Đang tải yêu cầu…" /></div> : null}
          {!inbox.loading && inbox.requests.length === 0 ? <p className="mt-3 text-sm text-ink-muted">Chưa có yêu cầu hướng dẫn.</p> : null}
          {!inbox.loading && inbox.requests.length > 0 && filteredRequests.length === 0 ? (
            <WorkspaceEmptyState
              title="Không tìm thấy yêu cầu phù hợp"
              message="Thử bỏ bộ lọc để xem toàn bộ yêu cầu hướng dẫn."
              action={<Button variant="secondary" onClick={() => { setRequestSearch(''); setRequestStatus('ALL'); setRequestRole('ALL'); setRequestSort('pending-first') }}>Xóa bộ lọc</Button>}
            />
          ) : null}

          <ul className="divide-y divide-hairline">{requestPager.paginatedItems.map((request) => {
            const project = inbox.projects?.[request.projectId]
            const team = project ? inbox.teams?.[project.teamId] : null
            const majorNames = new Map((project?.majors ?? []).map((major) => [major.majorId, major.majorName]))
            const role = requestRoleMeta(request, majorNames)
            const isPending = request.status === 'PENDING'
            return <li key={request.id} className="lecturer-request text-sm">
              <details open={isPending} className="group">
                <summary className="lecturer-request-summary">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                      <span className="material-symbols-outlined text-primary text-base shrink-0" aria-hidden="true">mail</span>
                      <span
                        className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-bold ${
                          role.isMentor
                            ? 'border-tag-se/25 bg-tag-se-bg text-tag-se'
                            : 'border-primary/25 bg-primary-subtle text-primary'
                        }`}
                      >
                        {role.badgeLabel}
                      </span>
                      <strong className="min-w-0 truncate text-ink">{project?.title ?? 'Đồ án gửi lời mời'}{project?.code ? ` · ${project.code}` : ''}</strong>
                    </div>
                    <span className="shrink-0">
                      <StatusBadge
                        tone={isPending ? 'warning' : request.status === 'REJECTED' ? 'danger' : 'success'}
                        label={displayLabel(request.status)}
                      />
                    </span>
                  </div>
                </summary>
                <p className="mt-2.5 text-xs text-ink-muted">
                  Vai trò được mời: <strong className="text-ink-soft">{role.badgeLabel}</strong> · Ngày gửi: {formatVnDate(request.requestedAt)}
                  {project?.status ? <> · Trạng thái đồ án: <strong className="text-ink-soft">{projectStatusLabel(project.status)}</strong></> : null}
                </p>
                {(project || team) && (
                  <div className="mt-3 space-y-3 rounded-xl border border-hairline bg-canvas/55 p-4">
                    {project && (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {project.academicScope?.projectMode && (
                              <span className="rounded-full border border-primary/20 bg-primary-subtle px-2 py-0.5 font-semibold text-primary">
                                {project.academicScope.projectMode === 'INTERDISCIPLINARY' ? 'Liên ngành' : 'Đơn ngành'}
                              </span>
                            )}
                            <span className="rounded-full border border-hairline bg-card px-2 py-0.5 font-medium text-ink-soft">
                              {project.proposalSource === 'PUBLISHED_TOPIC'
                                ? `Đề tài đã công bố${project.selectedTopic ? ` · ${project.selectedTopic.code}` : ''}`
                                : 'Đề xuất của sinh viên'}
                            </span>
                            {(project.majors ?? []).map((major) => (
                              <span key={major.majorId} className="rounded-md border border-hairline bg-card px-2 py-0.5 text-ink-muted">
                                {major.majorCode || major.majorName}
                              </span>
                            ))}
                          </div>
                          <Button size="sm" variant="secondary" icon="description" onClick={() => setDetailTarget({ projectId: project.id, requestId: request.id })}>
                            Xem chi tiết đề cương
                          </Button>
                        </div>
                        <div className="space-y-1 border-t border-hairline pt-2.5">
                          <p className="text-xs font-semibold text-ink-muted">Mô tả dự án</p>
                          <p className="whitespace-pre-line text-xs leading-relaxed text-ink-soft">
                            {project.description?.trim() || 'Nhóm chưa nhập mô tả ngắn. Bấm "Xem chi tiết đề cương" để xem bối cảnh, mục tiêu và sản phẩm kỳ vọng.'}
                          </p>
                        </div>
                        {project.objectives?.trim() && (
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-ink-muted">Mục tiêu chính</p>
                            <p className="line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-ink-muted">{project.objectives}</p>
                          </div>
                        )}
                        {(project.tags ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {project.tags.slice(0, 8).map((tag) => (
                              <span key={`${tag.tagType}-${tag.name}`} className="rounded-full border border-hairline bg-card px-2 py-0.5 text-xs text-ink-muted">
                                {tag.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                    {team && (
                      <div className={`lecturer-team ${project ? 'border-t border-hairline pt-3' : ''}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-xs text-ink">{team.name} · {team.code}</strong>
                          <span className="text-xs text-ink-muted">{team.members.length} thành viên</span>
                        </div>
                        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                          {team.members.map((member) => (
                            <li key={member.userId} className="flex items-center gap-2 text-xs text-ink-soft">
                              <Avatar name={member.fullName} toneSeed={member.userId} size="xs" shape="circle" />
                              <span>
                                <span className="font-semibold text-ink">{member.fullName}</span>
                                {member.isLeader ? ' · Trưởng nhóm' : ''}{member.majorId ? ` · ${majorNames.get(member.majorId) ?? 'Chưa tải được tên chuyên ngành'}` : ''}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
                {request.requestMessage ? (
                  <p className="mt-3 rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs leading-relaxed text-ink-soft">
                    <strong className="text-ink">Lời nhắn của nhóm:</strong> {request.requestMessage}
                  </p>
                ) : null}
                {request.responseMessage ? (
                  <p className="mt-2 rounded-lg border border-status-success-border bg-status-success-bg/50 px-3 py-2 text-xs leading-relaxed text-ink-soft">
                    <strong className="text-ink">Phản hồi của bạn:</strong> {request.responseMessage}
                  </p>
                ) : null}
                {isPending ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button disabled={decisionBusy} onClick={() => openSupervisionDecision(request.id, 'accept')}>Nhận hướng dẫn</Button>
                    <Button variant="danger" disabled={decisionBusy} onClick={() => openSupervisionDecision(request.id, 'reject')}>Từ chối</Button>
                  </div>
                ) : null}
              </details>
            </li>
          })}</ul>
          {requestPager.showPagination && (
            <Pagination
              page={requestPager.page}
              pages={requestPager.pages}
              total={requestPager.total}
              pageSize={requestPager.pageSize}
              onPage={requestPager.setPage}
              onPageSizeChange={requestPager.setPageSize}
            />
          )}
        </section>
      )}

      {activeTab === 'leader-changes' && (
        <section className="lecturer-requests space-y-4">
          <div>
            <h2 className="text-lg font-bold text-ink">Đề nghị đổi trưởng nhóm</h2>
            <p className="mt-1 text-xs text-ink-muted">Xem xét đề nghị từ các nhóm bạn đang hướng dẫn. Thành viên kế nhiệm phải đủ điều kiện tại thời điểm phê duyệt.</p>
          </div>
          {leaderChangeRequests.length === 0 ? <p className="mt-3 text-sm text-ink-muted">Chưa có đề nghị đổi trưởng nhóm cần xử lý.</p> : null}
          <ul className="divide-y divide-hairline">
            {leaderChangePager.paginatedItems.map((request) => {
              const team = inbox.teams?.[request.teamId]
              const current = team?.members.find((member) => member.userId === request.currentLeaderUserId)
              const target = team?.members.find((member) => member.userId === request.newLeaderUserId)
              return (
                <li key={request.id} className="py-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-ink">{team?.name ?? 'Nhóm sinh viên'}</strong>
                    <StatusBadge tone="warning" label={displayLabel(request.status)} />
                  </div>
                  <div className="mt-3 grid items-stretch gap-3 sm:grid-cols-2">
                    <div className="flex h-full items-center gap-2.5 rounded-lg border border-hairline bg-canvas/50 p-3">
                      <Avatar name={current?.fullName ?? 'TN'} toneSeed={request.currentLeaderUserId} size="sm" shape="circle" />
                      <div>
                        <span className="block text-xs text-ink-muted">Trưởng nhóm hiện tại</span>
                        <b className="text-ink">{current?.fullName ?? 'Trưởng nhóm hiện tại'}</b>
                      </div>
                    </div>
                    <div className="flex h-full items-center gap-2.5 rounded-lg border border-hairline bg-canvas/50 p-3">
                      <Avatar name={target?.fullName ?? 'TN'} toneSeed={request.newLeaderUserId} size="sm" shape="circle" />
                      <div>
                        <span className="block text-xs text-ink-muted">Trưởng nhóm đề xuất</span>
                        <b className="text-ink">{target?.fullName ?? 'Thành viên được đề xuất'}</b>
                        {target?.qualificationStatus ? <span className="text-xs text-ink-muted"> · {displayLabel(target.qualificationStatus)}</span> : null}
                      </div>
                    </div>
                  </div>
                  {request.requestMessage ? <p className="mt-3 rounded-md border border-hairline bg-canvas p-2.5 text-xs leading-relaxed text-ink-muted">Lý do: {request.requestMessage}</p> : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button disabled={decisionBusy} onClick={() => openLeaderDecision(request.id, 'approve')}>Chấp thuận đổi trưởng nhóm</Button>
                    <Button variant="danger" disabled={decisionBusy} onClick={() => openLeaderDecision(request.id, 'reject')}>Từ chối</Button>
                  </div>
                </li>
              )
            })}
          </ul>
          {leaderChangePager.showPagination && (
            <Pagination
              page={leaderChangePager.page}
              pages={leaderChangePager.pages}
              total={leaderChangePager.total}
              pageSize={leaderChangePager.pageSize}
              onPage={leaderChangePager.setPage}
              onPageSizeChange={leaderChangePager.setPageSize}
            />
          )}
        </section>
      )}

      {detailTarget && (() => {
        const detailProject = inbox.projects?.[detailTarget.projectId]
        const detailTeam = detailProject ? inbox.teams?.[detailProject.teamId] : null
        const detailRequest = detailTarget.requestId ? inbox.requests.find((r) => r.id === detailTarget.requestId) : undefined
        const detailMajors = detailProject?.majors ?? []
        const detailMajorNames = new Map(detailMajors.map((m) => [m.majorId, m.majorName]))
        const detailRequirements = detailProject?.academicScope?.requirements ?? []
        const detailTags = (type: string) => (detailProject?.tags ?? [])
          .filter((tag) => tag.tagType.toUpperCase() === type)
          .map((tag) => tag.name)
        const domainTags = detailTags('DOMAIN')
        const tagGroups = [
          { label: 'Công nghệ', items: detailTags('TECHNOLOGY') },
          { label: 'Từ khóa', items: detailTags('KEYWORD') },
        ].filter((group) => group.items.length > 0)
        const scopeLabel = detailRequirements.length > 0
          ? `${detailTeam?.members.length ? `${detailTeam.members.length} thành viên · ` : ''}${detailMajors.length || detailRequirements.length} chuyên ngành`
          : (detailMajors.map((m) => `${m.majorCode} — ${m.majorName}`).join(' · ') || 'Chưa cập nhật')
        if (!detailProject) return null
        return (
          <Modal
            open
            className="max-w-3xl"
            title={detailProject.title}
            description={`${detailProject.code ?? 'Đề cương'} · ${projectStatusLabel(detailProject.status)}`}
            onClose={() => setDetailTarget(null)}
          >
            <div className="space-y-4 text-sm">
              <div className="rounded-xl border border-hairline bg-canvas/60 p-4 text-xs">
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  <div>
                    <span className="block font-semibold text-ink-muted">Nhóm sinh viên</span>
                    <p className="mt-1 font-semibold text-ink">{detailTeam ? `${detailTeam.name} (${detailTeam.code})` : detailProject.teamName || '—'}</p>
                  </div>
                  <div>
                    <span className="block font-semibold text-ink-muted">Hình thức &amp; Nguồn đề tài</span>
                    <p className="mt-1 font-semibold text-ink">
                      {detailProject.academicScope?.projectMode === 'INTERDISCIPLINARY' ? 'Liên ngành' : 'Đơn ngành'} ·{' '}
                      {detailProject.proposalSource === 'PUBLISHED_TOPIC'
                        ? `Đề tài đã công bố${detailProject.selectedTopic ? ` (${detailProject.selectedTopic.code})` : ''}`
                        : 'Đề xuất của sinh viên'}
                    </p>
                  </div>
                  <div>
                    <span className="block font-semibold text-ink-muted">Lĩnh vực</span>
                    <p className={`mt-1 ${domainTags.length > 0 ? 'font-medium text-ink' : 'text-ink-muted'}`}>
                      {domainTags.join(', ') || 'Chưa cập nhật'}
                    </p>
                  </div>
                  <div>
                    <span className="block font-semibold text-ink-muted">
                      {detailRequirements.length > 0 ? 'Quy mô thực hiện' : 'Ngành tham gia'}
                    </span>
                    <p className="mt-1 font-medium text-ink">{scopeLabel}</p>
                  </div>
                </div>
                {tagGroups.length > 0 && (
                  <div className={`mt-3.5 grid gap-x-6 gap-y-3 border-t border-hairline pt-3.5 ${tagGroups.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                    {tagGroups.map((group) => (
                      <div key={group.label}>
                        <span className="block font-semibold text-ink-muted">{group.label}</span>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {group.items.map((item) => (
                            <span key={item} className="rounded-md border border-hairline bg-card px-2 py-0.5 text-xs font-medium text-ink-soft">
                              {item}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {(detailProject.academicScope?.requirements ?? []).length > 0 && (
                <section className="rounded-xl border border-hairline bg-canvas/60 p-4">
                  <h3 className="text-xs font-semibold text-ink-muted">Phân bổ vai trò &amp; sĩ số theo chuyên ngành</h3>
                  <ul className="mt-2.5 divide-y divide-hairline rounded-lg border border-hairline bg-card px-3.5">
                    {(detailProject.academicScope?.requirements ?? []).map((req) => (
                      <li key={req.majorId} className="py-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-ink">{detailMajorNames.get(req.majorId) ?? 'Chuyên ngành tham gia'}</strong>
                          <span className="rounded-md bg-canvas px-2 py-0.5 font-medium text-ink-muted">
                            {req.minMembers}–{req.maxMembers} thành viên
                          </span>
                        </div>
                        {req.responsibility ? (
                          <p className="mt-1 text-ink-soft">Trách nhiệm: {req.responsibility}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <div className="space-y-3">
                <section className="rounded-xl border border-hairline bg-card p-4">
                  <h3 className="text-xs font-semibold text-primary">Mô tả dự án</h3>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-soft">
                    {detailProject.description?.trim() || 'Nhóm chưa cập nhật mô tả ngắn.'}
                  </p>
                </section>
                <section className="rounded-xl border border-hairline bg-card p-4">
                  <h3 className="text-xs font-semibold text-ink-muted">Bối cảnh và vấn đề cần giải quyết</h3>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-soft">
                    {detailProject.problemStatement?.trim() || 'Nhóm chưa cập nhật bối cảnh và vấn đề.'}
                  </p>
                </section>
                <div className="grid gap-3 sm:grid-cols-2">
                  <section className="rounded-xl border border-hairline bg-card p-4">
                    <h3 className="text-xs font-semibold text-ink-muted">Mục tiêu đề tài</h3>
                    <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-soft">
                      {detailProject.objectives?.trim() || 'Nhóm chưa cập nhật mục tiêu.'}
                    </p>
                  </section>
                  <section className="rounded-xl border border-hairline bg-card p-4">
                    <h3 className="text-xs font-semibold text-ink-muted">Sản phẩm kỳ vọng</h3>
                    <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-soft">
                      {detailProject.expectedOutput?.trim() || 'Nhóm chưa cập nhật sản phẩm kỳ vọng.'}
                    </p>
                  </section>
                </div>
              </div>

              {detailTeam && detailTeam.members.length > 0 && (
                <section className="rounded-xl border border-hairline bg-canvas/60 p-4">
                  <h3 className="text-xs font-semibold text-ink-muted">Thành viên nhóm ({detailTeam.members.length})</h3>
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                    {detailTeam.members.map((member) => (
                      <li key={member.userId} className="flex items-center gap-2 text-xs text-ink-soft">
                        <Avatar name={member.fullName} toneSeed={member.userId} size="xs" shape="circle" />
                        <span>
                          <strong className="text-ink">{member.fullName}</strong>
                          {member.isLeader ? ' · Trưởng nhóm' : ''}
                          {member.majorId && detailMajorNames.get(member.majorId) ? ` · ${detailMajorNames.get(member.majorId)}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {detailRequest?.requestMessage && (
                <p className="rounded-lg border border-hairline border-l-4 border-l-primary bg-canvas/60 px-3.5 py-2.5 text-xs text-ink-soft">
                  <strong className="text-ink">Lời nhắn của nhóm:</strong> {detailRequest.requestMessage}
                </p>
              )}

              <div className="app-modal__actions">
                <button type="button" className="app-modal__button" onClick={() => setDetailTarget(null)}>Đóng</button>
                {detailRequest && detailRequest.status === 'PENDING' && (
                  <>
                    <button
                      type="button"
                      className="app-modal__button app-modal__button--danger"
                      disabled={decisionBusy}
                      onClick={() => { setDetailTarget(null); openSupervisionDecision(detailRequest.id, 'reject') }}
                    >
                      Từ chối
                    </button>
                    <button
                      type="button"
                      className="app-modal__button app-modal__button--primary"
                      disabled={decisionBusy}
                      onClick={() => { setDetailTarget(null); openSupervisionDecision(detailRequest.id, 'accept') }}
                    >
                      Nhận hướng dẫn
                    </button>
                  </>
                )}
              </div>
            </div>
          </Modal>
        )
      })()}

      {pendingDecision && (
        <Modal
          open
          busy={decisionBusy}
          title={pendingDecision.title}
          description={pendingDecision.subtitle}
          onClose={() => setPendingDecision(null)}
        >
          <div className="space-y-4">
            {pendingDecision.kind === 'supervision' && (() => {
              const req = inbox.requests.find((r) => r.id === pendingDecision.requestId)
              const proj = req ? inbox.projects?.[req.projectId] : undefined
              if (!proj?.description?.trim()) return null
              return (
                <div className="rounded-lg border border-hairline bg-canvas/70 p-3 text-xs text-ink-soft">
                  <span className="block font-semibold text-ink-muted">Mô tả dự án</span>
                  <p className="mt-1 line-clamp-4 whitespace-pre-line leading-relaxed">{proj.description}</p>
                </div>
              )
            })()}
            <label className="block text-xs font-semibold text-ink-soft">
              Phản hồi (tùy chọn)
              <textarea
                rows={3}
                value={decisionNote}
                disabled={decisionBusy}
                placeholder={pendingDecision.decision === 'reject' ? 'Nêu ngắn gọn lý do để nhóm nắm rõ…' : 'Lời nhắn gửi tới nhóm sinh viên (không bắt buộc)…'}
                onChange={(event) => setDecisionNote(event.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-line-strong bg-card p-3 text-sm font-normal text-ink focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20"
              />
            </label>
            <div className="app-modal__actions">
              <button type="button" className="app-modal__button" disabled={decisionBusy} onClick={() => setPendingDecision(null)}>Hủy</button>
              <button
                type="button"
                className={`app-modal__button ${pendingDecision.decision === 'reject' ? 'app-modal__button--danger' : 'app-modal__button--primary'}`}
                disabled={decisionBusy}
                onClick={() => void confirmDecision()}
              >
                {pendingDecision.kind === 'supervision'
                  ? (pendingDecision.decision === 'accept' ? 'Nhận hướng dẫn' : 'Từ chối yêu cầu')
                  : (pendingDecision.decision === 'approve' ? 'Chấp thuận thay đổi' : 'Từ chối đề nghị')}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {broadcastModalOpen && (
        <CreateBroadcastModal
          open={broadcastModalOpen}
          candidates={activeBroadcastCandidates}
          onClose={() => setBroadcastModalOpen(false)}
          onCreated={(created) => {
            setBroadcasts(prev => [created, ...prev])
            setBroadcastModalOpen(false)
            setTabOverride('broadcasts')
          }}
        />
      )}
    </div>
  )
}

function ProjectSignals({ summary }: { summary?: ReturnType<typeof useSupervisorProjectSummaries>[number] }) {
  if (!summary) return <p role="status" className="mt-4 text-xs text-ink-muted">Đang tải tiến độ và lịch theo dữ liệu hệ thống…</p>
  return <dl className="lecturer-signals">
    <Signal label="Tiến độ" resource={summary.progress} render={data => `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(data.percentage)}% · ${data.doneTasks}/${data.totalTasks} việc`} />
    <Signal label="Cần lưu ý" resource={summary.attention} render={data => `${data.overdue} quá hạn · ${data.blocked} vướng mắc`} />
    <Signal label="Lịch họp sắp tới" resource={summary.meetings} render={data => data.nextAt ? formatMeetingTime(data.nextAt) : 'Chưa có lịch họp sắp tới'} />
    <Signal label="Báo cáo tiến độ" resource={summary.reports} render={data => `${data.count} báo cáo`} />
  </dl>
}

function Signal<T>({ label, resource, render }: { label: string; resource: SupervisorProjectResource<T>; render: (data: T) => string }) {
  return <div className="lecturer-signal"><dt className="text-ink-muted">{label}</dt><dd className="mt-1 break-words font-semibold text-ink">{resource.state === 'loading' ? 'Đang tải…' : resource.state === 'error' ? resource.message : render(resource.data)}</dd></div>
}
