import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { HttpError } from '../../../services/http/http-client'
import { getStudentDashboard, type StudentDashboard } from '../api/dashboard-api'
import { getStudentReviewTimeline } from '../../review-gates/api/review-gates-api'
import type { StudentReviewTimelineDto } from '../../review-gates/types/review-gates.types'
import { getTask, getTaskBoardSummary, type TaskBoardStatusCount } from '../../../services/api/tasks.api'
import type { FinalHandoverLockStatusDto } from '../../final-submission/final-submission-api'
import type { ProjectProgressAnalysis } from '../../ai/ai-api'
import type { TaskDto } from '../../../types/backend'
import { displayLabel } from '../../../components/ui/display-label'
import { getInitials } from '../../../components/ui/initials'
import { PageLoading } from '../../../components/ui/PageLoading'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { Modal } from '../../../components/ui/Modal'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { TodayScheduleReadinessCard } from './TodayScheduleReadinessCard'
import { ContributionFourWeekChart, type ContributionMajorRef } from './ContributionFourWeekChart'
import { RecentProjectFilesStrip } from './RecentProjectFilesStrip'
import type { HeroKpiMetrics } from './StudentJourneyHero'
import './student-home-v4.css'

export interface StudentDashboardSummaryProps {
  fusedWithJourney?: boolean
  semesterId?: number
  expectedProjectId?: number
  useExternalTimeline?: boolean
  externalTimeline?: StudentReviewTimelineDto | null
  externalTimelineLoaded?: boolean
  handoverStatus?: FinalHandoverLockStatusDto | null
  needsEdunextReceipt?: boolean
  canUpdateEdunextReceipt?: boolean
  riskAnalysis?: ProjectProgressAnalysis | null
  projectMajors?: ContributionMajorRef[] | null
  currentStudentName?: string | null
  refreshNonce?: number
  onRefreshExternal?: () => void
  onMetricsComputed?: (metrics: HeroKpiMetrics) => void
}

const EXECUTION_OR_HISTORY_STATUSES = new Set([
  'ACTIVE',
  'FINALSUBMISSION',
  'EVALUATION',
  'COMPLETED',
  'ARCHIVED',
])

const MAX_COLLAPSED_TASKS = 5
const MAX_COLLAPSED_MILESTONES = 3

export function computeActiveTaskProgressRatio(counts: TaskBoardStatusCount[] | null | undefined): number | null {
  if (!Array.isArray(counts) || counts.length === 0) return null
  const activeCounts = counts.filter((item) => (item.status ?? '').toUpperCase() !== 'CANCELLED')
  const totalActive = activeCounts.reduce((sum, item) => sum + Math.max(0, Number(item.count) || 0), 0)
  if (totalActive === 0) return null
  const doneActive = activeCounts
    .filter((item) => (item.status ?? '').toUpperCase() === 'DONE')
    .reduce((sum, item) => sum + Math.max(0, Number(item.count) || 0), 0)
  return Math.round((doneActive / totalActive) * 100)
}

function formatShortDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

function isExecutionStatus(status?: string | null): boolean {
  const normalized = (status ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  return EXECUTION_OR_HISTORY_STATUSES.has(normalized)
}

export function StudentDashboardSummary({
  fusedWithJourney = false,
  semesterId,
  expectedProjectId,
  useExternalTimeline = false,
  externalTimeline,
  externalTimelineLoaded = false,
  handoverStatus = null,
  needsEdunextReceipt = false,
  canUpdateEdunextReceipt = true,
  riskAnalysis = null,
  projectMajors = null,
  currentStudentName = null,
  refreshNonce = 0,
  onRefreshExternal,
  onMetricsComputed,
}: StudentDashboardSummaryProps = {}) {
  const prefersReducedMotion = useReducedMotion()
  const [data, setData] = useState<StudentDashboard | null>(null)
  const [internalTimeline, setInternalTimeline] = useState<StudentReviewTimelineDto | null>(null)
  const [activeTaskRatio, setActiveTaskRatio] = useState<number | null>(null)
  const [taskTab, setTaskTab] = useState<'urgent' | 'upcoming' | 'all'>('urgent')
  const [showAllQueue, setShowAllQueue] = useState(false)
  const [localRefreshSeq, setLocalRefreshSeq] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [previewTaskStub, setPreviewTaskStub] = useState<{
    id: number
    title: string
    status: string
    dueAtUtc: string
    isOverdue: boolean
    href: string
  } | null>(null)
  const [previewRetrySeq, setPreviewRetrySeq] = useState(0)
  const [previewTaskDetail, setPreviewTaskDetail] = useState<{
    requestKey: string
    status: 'ready' | 'error'
    detail: TaskDto | null
  } | null>(null)

  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const dashboard = await getStudentDashboard(semesterId)
      if (!mountedRef.current) return
      setData(dashboard)
      setError(null)

      const dashboardProjectId = dashboard.project?.id ?? 0
      const canQueryExecution = dashboardProjectId > 0 && isExecutionStatus(dashboard.project?.status)
      if (!useExternalTimeline && canQueryExecution) {
        let resolvedTimeline: StudentReviewTimelineDto | null = null
        try {
          resolvedTimeline = await getStudentReviewTimeline(String(dashboardProjectId))
          if (!mountedRef.current) return
          setInternalTimeline(resolvedTimeline)
        } catch {
          if (!mountedRef.current) return
          setInternalTimeline(null)
        }

        if (resolvedTimeline?.taskProgress == null) {
          try {
            const counts = await getTaskBoardSummary(dashboardProjectId)
            if (!mountedRef.current) return
            setActiveTaskRatio(computeActiveTaskProgressRatio(counts))
          } catch {
            if (!mountedRef.current) return
            setActiveTaskRatio(null)
          }
        } else {
          setActiveTaskRatio(null)
        }
      } else if (!canQueryExecution) {
        setInternalTimeline(null)
        setActiveTaskRatio(null)
      }
    } catch (reason) {
      if (!mountedRef.current) return
      setError(
        reason instanceof HttpError && reason.status === 403
          ? 'Bạn không có quyền xem tổng quan cá nhân.'
          : 'Không thể tải chỉ số cá nhân.',
      )
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }, [semesterId, useExternalTimeline])

  useEffect(() => {
    void load()
  }, [load])

  const combinedRefreshNonce = refreshNonce + localRefreshSeq

  const handleCoordinatedRefresh = () => {
    setLocalRefreshSeq((seq) => seq + 1)
    onRefreshExternal?.()
    void load()
  }

  const dashboardProject = data?.project ?? null
  const dashboardProjectId = dashboardProject?.id ?? 0
  const projectMatchesJourney =
    !expectedProjectId || dashboardProjectId === 0 || dashboardProjectId === expectedProjectId

  const effectiveExternalTimeline = projectMatchesJourney ? (externalTimeline ?? null) : null
  const effectiveHandoverStatus = projectMatchesJourney ? handoverStatus : null
  const effectiveRiskAnalysis = projectMatchesJourney ? riskAnalysis : null
  const effectiveNeedsEdunext = projectMatchesJourney && needsEdunextReceipt

  useEffect(() => {
    if (!useExternalTimeline || !dashboardProjectId || !externalTimelineLoaded || !projectMatchesJourney) return
    if (!isExecutionStatus(dashboardProject?.status)) return
    if (effectiveExternalTimeline?.taskProgress != null) return
    const controller = new AbortController()
    void getTaskBoardSummary(dashboardProjectId, undefined, controller.signal)
      .then((counts) => {
        if (!controller.signal.aborted) setActiveTaskRatio(computeActiveTaskProgressRatio(counts))
      })
      .catch(() => {
        if (!controller.signal.aborted) setActiveTaskRatio(null)
      })
    return () => controller.abort()
  }, [
    useExternalTimeline,
    dashboardProjectId,
    dashboardProject?.status,
    externalTimelineLoaded,
    effectiveExternalTimeline?.taskProgress,
    projectMatchesJourney,
    combinedRefreshNonce,
  ])

  const previewRequestKey = previewTaskStub ? `${previewTaskStub.id}:${previewRetrySeq}` : ''

  // Fetch task details on demand only when student clicks quick-preview eye icon
  useEffect(() => {
    if (!previewTaskStub) return
    const controller = new AbortController()
    const targetId = previewTaskStub.id
    const currentKey = previewRequestKey
    void getTask(targetId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setPreviewTaskDetail({ requestKey: currentKey, status: 'ready', detail: res })
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setPreviewTaskDetail({ requestKey: currentKey, status: 'error', detail: null })
      })
    return () => controller.abort()
  }, [previewTaskStub, previewRequestKey])

  const timeline = useExternalTimeline ? effectiveExternalTimeline : internalTimeline
  const analysis = dashboardProject?.analysis ?? null

  // Prefer timeline.taskProgress (excludes CANCELLED tasks, matching /project/stages) or active non-CANCELLED task board ratio
  const taskProgress =
    timeline?.taskProgress != null
      ? timeline.taskProgress
      : activeTaskRatio != null
        ? activeTaskRatio
        : analysis?.progressSummary?.progressPercentage ?? null
  const academicProgress = timeline?.academicProgress ?? null

  const allRequirements = useMemo(
    () => timeline?.gates?.flatMap((g) => g.requirements ?? []) ?? [],
    [timeline],
  )
  const acceptedRequirements = useMemo(
    () => allRequirements.filter((r) => r.verificationStatus === 'ACCEPTED').length,
    [allRequirements],
  )
  const totalRequirements = allRequirements.length

  const isCurrentGatePassed = useMemo(() => {
    const gates = timeline?.gates ?? []
    if (gates.length === 0) return false
    const code = (timeline?.currentGateCode ?? '').trim().toUpperCase()
    if (code) {
      return gates.some((g) => g.code.toUpperCase() === code && g.status === 'PASSED')
    }
    return gates.every((g) => g.status === 'PASSED')
  }, [timeline])

  const lastReportedMetricsKeyRef = useRef<string>('')
  useEffect(() => {
    if (!onMetricsComputed || loading || !data || !projectMatchesJourney || !dashboardProjectId) return
    const nextMetrics: HeroKpiMetrics = {
      taskProgress,
      academicProgress,
      currentGateCode: timeline?.currentGateCode ?? null,
      isCurrentGatePassed,
      acceptedRequirements,
      totalRequirements,
    }
    const signature = `${dashboardProjectId}:${JSON.stringify(nextMetrics)}`
    if (lastReportedMetricsKeyRef.current !== signature) {
      lastReportedMetricsKeyRef.current = signature
      onMetricsComputed(nextMetrics)
    }
  }, [
    onMetricsComputed,
    loading,
    data,
    projectMatchesJourney,
    dashboardProjectId,
    taskProgress,
    academicProgress,
    timeline?.currentGateCode,
    isCurrentGatePassed,
    acceptedRequirements,
    totalRequirements,
  ])

  const resolvedMajors = useMemo<ContributionMajorRef[] | null>(() => {
    if (projectMatchesJourney && projectMajors && projectMajors.length > 0) return projectMajors
    if (dashboardProject?.majors && dashboardProject.majors.length > 0) {
      return dashboardProject.majors.map((m) => ({
        majorId: m.id,
        majorCode: m.code,
        majorName: m.name,
      }))
    }
    return null
  }, [projectMatchesJourney, projectMajors, dashboardProject?.majors])

  if (loading) {
    return (
      <div className="ui-tactile-card py-6">
        <PageLoading label="Đang tải tổng quan tiến độ đồ án…" />
      </div>
    )
  }

  if (error || !data) {
    return (
      <section role="alert" className="sh-notice-bar border border-status-error-border bg-status-error-bg text-status-error-text">
        <div className="min-w-0">
          <p className="font-semibold">Chưa tải được tổng quan cá nhân</p>
          <p className="mt-0.5 text-sm">{error ?? 'Không có dữ liệu trả về.'}</p>
        </div>
        <button
          type="button"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-status-error-border bg-card px-3 text-sm font-semibold text-status-error-text hover:bg-status-error-bg"
          onClick={handleCoordinatedRefresh}
        >
          Tải lại
        </button>
      </section>
    )
  }

  const hasExecutionWorkspace = dashboardProjectId > 0 && isExecutionStatus(dashboardProject?.status)

  // Pre-activation states (NO_TEAM, TEAM_FORMING, PROPOSAL/REVIEW, SUPERVISOR_PENDING):
  // Hide execution-only panels (/project/reports, /project/contributions, /project/files) that redirect away.
  if (!hasExecutionWorkspace) {
    const normalizedPreStatus = (dashboardProject?.status ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
    const preGuidance = (() => {
      if (normalizedPreStatus === 'REVISIONREQUIRED') {
        return {
          title: 'Đề cương đang chờ chỉnh sửa & nộp lại',
          desc: 'Đọc kỹ nhận xét thẩm định của Bộ môn và cập nhật lại hồ sơ đề cương trước khi hết hạn.',
          links: [
            { to: '/project/edit', label: 'Chỉnh sửa đề cương', icon: 'edit_note' },
            { to: '/project/status', label: 'Xem nhận xét thẩm định', icon: 'visibility' },
          ],
        }
      }
      if (normalizedPreStatus === 'SUPERVISORPENDING' || normalizedPreStatus === 'APPROVED') {
        return {
          title: 'Hoàn tất phân công GVHD & kích hoạt đồ án',
          desc: 'Không gian công việc, lịch họp, đóng góp và kho tệp sẽ mở ngay khi đồ án chuyển sang trạng thái Đang thực hiện.',
          links: [
            { to: '/project/supervisor', label: 'Chọn GVHD & Mentor', icon: 'school' },
            { to: '/team', label: 'Thông tin nhóm đồ án', icon: 'groups' },
          ],
        }
      }
      if (normalizedPreStatus === 'SUBMITTED' || normalizedPreStatus === 'UNDERREVIEW' || normalizedPreStatus === 'DRAFT') {
        return {
          title: 'Hồ sơ đề cương đang trong quy trình đăng ký',
          desc: 'Theo dõi trạng thái thẩm định của Khoa / Bộ môn; các công cụ thực thi sẽ tự động kích hoạt sau khi duyệt.',
          links: [
            { to: '/project/status', label: 'Xem tiến trình thẩm định', icon: 'fact_check' },
            { to: '/team', label: 'Quản lý nhóm đồ án', icon: 'groups' },
          ],
        }
      }
      return {
        title: 'Chuẩn bị thành lập nhóm & đăng ký đồ án',
        desc: 'Hoàn tất hồ sơ nhóm đủ điều kiện và tham khảo danh mục đề tài trước khi đăng ký đề cương học kỳ này.',
        links: [
          { to: '/team', label: 'Quản lý nhóm & lời mời', icon: 'groups' },
          { to: '/topics', label: 'Danh mục đề tài tham khảo', icon: 'menu_book' },
          { to: '/project/periods', label: 'Kỳ đăng ký đồ án', icon: 'event_note' },
        ],
      }
    })()

    return (
      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="ui-tactile-card sh-preactive-card"
        aria-label="Hướng dẫn giai đoạn chuẩn bị đồ án"
      >
        <div className="sh-preactive-card__copy">
          <h2 className="sh-card__title">{preGuidance.title}</h2>
          <p className="sh-preactive-card__desc">{preGuidance.desc}</p>
        </div>
        <div className="sh-preactive-card__links">
          {preGuidance.links.map((item) => (
            <Link key={item.to} to={item.to} className="sh-preactive-link">
              <span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
              <span className="material-symbols-outlined sh-preactive-link__arrow" aria-hidden="true">arrow_forward</span>
            </Link>
          ))}
        </div>
      </motion.section>
    )
  }

  const taskDeadlines = data.taskDeadlines ?? []
  const urgentTaskList = taskDeadlines.filter((t) => t.isOverdue || t.status === 'BLOCKED')
  const upcomingTaskList = taskDeadlines.filter((t) => !t.isOverdue && t.status !== 'BLOCKED')

  const milestoneItems = (data.milestoneDeadlines ?? []).map((item, idx) => ({
    id: item.id,
    code: `Mốc ${idx + 1}`,
    title: item.title,
    date: item.dueDate,
    overdue: item.isOverdue,
    href: dashboardProject?.status === 'FINAL_SUBMISSION' ? '/project/final-submission' : `/project/milestones/${item.id}`,
  }))
  const overdueMilestones = milestoneItems.filter((item) => item.overdue)

  const urgentItemsCount = urgentTaskList.length + overdueMilestones.length + (effectiveNeedsEdunext ? 1 : 0)
  const effectiveTaskTab =
    taskTab === 'urgent' && urgentItemsCount === 0 && (upcomingTaskList.length > 0 || milestoneItems.length > 0)
      ? 'upcoming'
      : taskTab

  const visibleTasks =
    effectiveTaskTab === 'urgent'
      ? urgentTaskList
      : effectiveTaskTab === 'upcoming'
        ? upcomingTaskList
        : taskDeadlines

  const visibleMilestones =
    effectiveTaskTab === 'urgent'
      ? overdueMilestones
      : effectiveTaskTab === 'upcoming'
        ? milestoneItems.filter((item) => !item.overdue)
        : milestoneItems

  const displayedTasks = showAllQueue ? visibleTasks : visibleTasks.slice(0, MAX_COLLAPSED_TASKS)
  const displayedMilestones = showAllQueue ? visibleMilestones : visibleMilestones.slice(0, MAX_COLLAPSED_MILESTONES)
  const hiddenCount =
    (visibleTasks.length - displayedTasks.length) + (visibleMilestones.length - displayedMilestones.length)
  const canExpandQueue = visibleTasks.length > MAX_COLLAPSED_TASKS || visibleMilestones.length > MAX_COLLAPSED_MILESTONES

  const showPinnedEdunext = Boolean(effectiveNeedsEdunext && (effectiveTaskTab === 'urgent' || effectiveTaskTab === 'all'))
  const totalAttentionCount =
    taskDeadlines.length + milestoneItems.length + (effectiveNeedsEdunext ? 1 : 0)
  const totalOverdueCount =
    taskDeadlines.filter((t) => t.isOverdue).length + overdueMilestones.length

  const boardDestination = dashboardProject?.status === 'ACTIVE'
    ? { to: '/project/tasks', label: 'Mở bảng công việc', icon: 'open_in_new' }
    : dashboardProject?.status === 'FINAL_SUBMISSION'
      ? { to: '/project/final-submission', label: 'Mở bàn giao cuối kỳ', icon: 'open_in_new' }
      : null

  const studentInitials = currentStudentName ? getInitials(currentStudentName) : null
  const hasVisibleQueueItems = showPinnedEdunext || visibleTasks.length > 0 || visibleMilestones.length > 0
  const currentPreviewFetch = previewTaskDetail?.requestKey === previewRequestKey ? previewTaskDetail : null

  return (
    <section className="sh-summary-root" aria-label="Tổng quan tiến độ đồ án sinh viên">
      {/* Middle Asymmetric 60% / 40% Workbench (20px gap) */}
      <div className="sh-workbench-6040">
        {/* Left 60%: Việc cần xử lý ưu tiên */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.02, ease: [0.22, 1, 0.36, 1] }}
          className="ui-tactile-card sh-card"
          aria-labelledby="priority-queue-heading"
        >
          <div className="sh-card__head">
            <div className="sh-card__head-group">
              <h2 id="priority-queue-heading" className="sh-card__title">
                Việc cần xử lý ưu tiên
              </h2>
              <span
                className={`sh-count-pill ${
                  totalOverdueCount > 0 || effectiveNeedsEdunext ? 'sh-count-pill--danger' : ''
                }`}
              >
                {totalAttentionCount} mục
                {totalOverdueCount > 0 ? ` · ${totalOverdueCount} quá hạn` : ''}
              </span>
            </div>

            <div className="ui-icon-group">
              <IconActionButton
                icon="refresh"
                label="Tải lại"
                size="sm"
                onClick={handleCoordinatedRefresh}
              />
              {boardDestination && (
                <IconActionButton
                  icon={boardDestination.icon}
                  label={boardDestination.label}
                  to={boardDestination.to}
                  tone="primary"
                  size="sm"
                />
              )}
            </div>
          </div>

          <div className="sh-priority-toolbar">
            <div className="sh-segments" role="tablist" aria-label="Lọc việc cần xử lý ưu tiên">
              {([
                ['urgent', `Khẩn (${urgentItemsCount})`],
                ['upcoming', `Sắp hạn (${upcomingTaskList.length + milestoneItems.length - overdueMilestones.length})`],
                ['all', `Tất cả (${totalAttentionCount})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTaskTab === key}
                  onClick={() => {
                    setTaskTab(key)
                    setShowAllQueue(false)
                  }}
                  className="sh-segment"
                >
                  {label}
                </button>
              ))}
            </div>

            {milestoneItems.length > 0 && (
              <Link to="/project/milestones" className="sh-inline-link">
                <span>Tất cả mốc</span>
                <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
              </Link>
            )}
          </div>

          <div className="sh-priority-list">
            {showPinnedEdunext && (
              <Link to="/project/final-handover" className="sh-priority-pin">
                <span className="sh-priority-pin__main">
                  <span className="sh-priority-pin__badge">
                    {canUpdateEdunextReceipt ? 'Bắt buộc' : 'Cần Trưởng nhóm'}
                  </span>
                  <span className="sh-priority-pin__copy">
                    <span className="sh-priority-pin__title">
                      {canUpdateEdunextReceipt
                        ? 'Ghi nhận mã biên nhận nộp bài trên cổng EduNext'
                        : 'Nhắc Trưởng nhóm cập nhật mã biên nhận EduNext'}
                    </span>
                    <span className="sh-priority-pin__sub">
                      {canUpdateEdunextReceipt
                        ? 'Bước cuối cùng để đủ điều kiện bảo vệ đồ án'
                        : 'Chỉ Trưởng nhóm có quyền ghi nhận biên nhận · Xem trạng thái bàn giao'}
                    </span>
                  </span>
                </span>
                <span className="material-symbols-outlined sh-priority-pin__arrow" aria-hidden="true">
                  arrow_forward
                </span>
              </Link>
            )}

            {!hasVisibleQueueItems ? (
              <div className="ui-empty-calm">
                <span className="material-symbols-outlined text-status-success-text" aria-hidden="true">
                  check_circle
                </span>
                <span>
                  {effectiveTaskTab === 'urgent'
                    ? 'Không có công việc quá hạn hoặc đang vướng mắc.'
                    : 'Chưa có công việc sắp đến hạn.'}
                </span>
              </div>
            ) : (
              <>
                <ul className="sh-queue-ul">
                  {displayedTasks.map((task) => {
                    const taskHref =
                      dashboardProject?.status === 'FINAL_SUBMISSION'
                        ? '/project/final-submission'
                        : `/project/tasks/${task.id}`
                    const isBlocked = task.status === 'BLOCKED'
                    const markerClass = task.isOverdue
                      ? 'sh-task-row__marker--danger'
                      : isBlocked
                        ? 'sh-task-row__marker--warning'
                        : ''
                    const markerIcon = task.isOverdue
                      ? 'schedule'
                      : isBlocked
                        ? 'warning'
                        : 'check_box_outline_blank'
                    const formattedDue = formatShortDate(task.dueAtUtc)

                    return (
                      <li key={`task-${task.id}`} className="sh-task-row">
                        <div className="sh-task-row__left">
                          <span className={`sh-task-row__marker ${markerClass}`} aria-hidden="true">
                            <span className="material-symbols-outlined">{markerIcon}</span>
                          </span>

                          {studentInitials && (
                            <span
                              className="ui-avatar-dot"
                              title={currentStudentName ?? undefined}
                              aria-hidden="true"
                            >
                              {studentInitials}
                            </span>
                          )}

                          <div className="sh-task-row__content">
                            <div className="sh-task-row__headline">
                              <span className="ui-code-pill">TASK-{task.id}</span>
                              <Link to={taskHref} className="sh-task-row__title" title={task.title}>
                                {task.title}
                              </Link>
                            </div>

                            <div className="sh-task-row__meta">
                              {task.isOverdue ? (
                                <span className="sh-task-row__due--overdue">
                                  Quá hạn {formattedDue}
                                </span>
                              ) : isBlocked ? (
                                <span className="sh-task-row__due--warning">
                                  Đang vướng mắc · Hạn {formattedDue}
                                </span>
                              ) : (
                                <span>Hạn {formattedDue}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="ui-icon-group">
                          <IconActionButton
                            icon="visibility"
                            label={`Xem nhanh ${task.title}`}
                            size="sm"
                            onClick={() =>
                              setPreviewTaskStub({
                                id: task.id,
                                title: task.title,
                                status: task.status,
                                dueAtUtc: task.dueAtUtc,
                                isOverdue: task.isOverdue,
                                href: taskHref,
                              })
                            }
                          />
                          <IconActionButton
                            icon="arrow_forward"
                            label={`Mở ${task.title}`}
                            to={taskHref}
                            tone="primary"
                            size="sm"
                          />
                        </div>
                      </li>
                    )
                  })}

                  {displayedMilestones.map((item) => (
                    <li key={`milestone-${item.id}`} className="sh-task-row">
                      <div className="sh-task-row__left">
                        <span
                          className={`sh-task-row__marker ${
                            item.overdue ? 'sh-task-row__marker--danger' : 'sh-task-row__marker--primary'
                          }`}
                          aria-hidden="true"
                        >
                          <span className="material-symbols-outlined">flag</span>
                        </span>

                        <div className="sh-task-row__content">
                          <div className="sh-task-row__headline">
                            <span className="ui-code-pill">{item.code}</span>
                            <Link to={item.href} className="sh-task-row__title" title={item.title}>
                              {item.title}
                            </Link>
                          </div>

                          <div className="sh-task-row__meta">
                            <span className={item.overdue ? 'sh-task-row__due--overdue' : ''}>
                              {item.overdue ? `Trễ ${formatShortDate(item.date)}` : `Hạn ${formatShortDate(item.date)}`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="ui-icon-group">
                        <IconActionButton
                          icon="arrow_forward"
                          label={`Mở ${item.title}`}
                          to={item.href}
                          tone="primary"
                          size="sm"
                        />
                      </div>
                    </li>
                  ))}
                </ul>

                {canExpandQueue && (
                  <div className="sh-queue-footer">
                    <button
                      type="button"
                      className="sh-queue-toggle"
                      onClick={() => setShowAllQueue((prev) => !prev)}
                    >
                      <span>
                        {showAllQueue
                          ? 'Thu gọn danh sách'
                          : `Xem thêm ${hiddenCount} mục còn lại`}
                      </span>
                      <span className="material-symbols-outlined" aria-hidden="true">
                        {showAllQueue ? 'expand_less' : 'expand_more'}
                      </span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </motion.section>

        {/* Right 40%: 2 Stacked Tactile Cards (Schedule & Readiness + 4-Week Contribution Chart) */}
        <div className="sh-workbench-right">
          <TodayScheduleReadinessCard
            projectId={dashboardProjectId}
            projectStatus={dashboardProject?.status}
            reviewTimeline={timeline}
            handoverStatus={effectiveHandoverStatus}
            taskProgress={taskProgress}
            weeklyReportsLast14Days={analysis?.healthPulseSignals?.weeklyReportsLast14Days ?? null}
            needsEdunextReceipt={effectiveNeedsEdunext}
            canUpdateEdunextReceipt={canUpdateEdunextReceipt}
            refreshNonce={combinedRefreshNonce}
          />

          <ContributionFourWeekChart
            projectId={dashboardProjectId}
            projectMajors={resolvedMajors}
            contributionDataStatus={data.contributionDataStatus}
            riskAnalysis={effectiveRiskAnalysis}
            projectCode={dashboardProject?.code}
            showProjectCode={!fusedWithJourney}
            refreshNonce={combinedRefreshNonce}
          />
        </div>
      </div>

      {/* Bottom Row: Craft-style Recent Project Files Strip */}
      <RecentProjectFilesStrip projectId={dashboardProjectId} refreshNonce={combinedRefreshNonce} />

      {/* Lightweight Task Quick-Preview Modal */}
      {previewTaskStub && (
        <Modal
          open
          title={previewTaskStub.title}
          description={`Mã công việc: TASK-${previewTaskStub.id}`}
          onClose={() => setPreviewTaskStub(null)}
          footer={
            <div className="flex w-full items-center justify-end gap-2">
              <button
                type="button"
                className="inline-flex h-9 items-center rounded-lg border border-hairline bg-card px-3.5 text-sm font-semibold text-ink hover:bg-canvas"
                onClick={() => setPreviewTaskStub(null)}
              >
                Đóng
              </button>
              <Link
                to={previewTaskStub.href}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-white hover:bg-primary-hover"
              >
                <span>Mở chi tiết</span>
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  arrow_forward
                </span>
              </Link>
            </div>
          }
        >
          <div className="sh-task-preview">
            <div className="sh-task-preview__meta">
              <StatusBadge
                tone={
                  previewTaskStub.isOverdue
                    ? 'danger'
                    : previewTaskStub.status === 'BLOCKED'
                      ? 'warning'
                      : 'info'
                }
                label={displayLabel(
                  (currentPreviewFetch?.status === 'ready' ? currentPreviewFetch.detail?.status : null)
                  ?? previewTaskStub.status,
                )}
              />
              <span className="text-sm text-ink-muted tabular-nums">
                {previewTaskStub.isOverdue ? 'Quá hạn' : 'Hạn hoàn thành'}: {formatShortDate(previewTaskStub.dueAtUtc)}
              </span>
            </div>

            {!currentPreviewFetch ? (
              <p className="text-sm text-ink-muted">Đang tải chi tiết công việc…</p>
            ) : currentPreviewFetch.status === 'error' ? (
              <div role="alert" className="sh-notice-bar border border-status-error-border bg-status-error-bg text-status-error-text">
                <span>Không thể tải chi tiết công việc.</span>
                <button
                  type="button"
                  className="inline-flex h-8 items-center rounded-md border border-status-error-border bg-card px-2.5 text-xs font-semibold text-status-error-text"
                  onClick={() => setPreviewRetrySeq((seq) => seq + 1)}
                >
                  Thử lại
                </button>
              </div>
            ) : currentPreviewFetch.detail?.description ? (
              <p className="sh-task-preview__desc">{currentPreviewFetch.detail.description}</p>
            ) : (
              <p className="text-sm text-ink-muted">Chưa có mô tả chi tiết cho công việc này.</p>
            )}

            {currentPreviewFetch?.status === 'ready'
              && currentPreviewFetch.detail?.assignees
              && currentPreviewFetch.detail.assignees.length > 0 && (
              <p className="text-sm text-ink-soft">
                Phụ trách: <strong>{currentPreviewFetch.detail.assignees.map((a) => a.userFullName).join(', ')}</strong>
              </p>
            )}
          </div>
        </Modal>
      )}
    </section>
  )
}
