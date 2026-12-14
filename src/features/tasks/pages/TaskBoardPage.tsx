import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams, useLocation, useNavigate } from 'react-router-dom'
import { Avatar } from '../../../components/ui/Avatar'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import type { FilterChipItem } from '../../../components/ui/FilterChips'
import { Modal } from '../../../components/ui/Modal'
import { StatTileRow } from '../../../components/ui/StatTileRow'
import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { ExecutionPage, ExIcon, ExPagination, ExState } from '../../execution/execution-ui'
import { executionError, priorityLabels, taskTransitions } from '../../execution/execution-utils'
import { services } from '../../../services/service-gateway'
import type { BackendTaskStatus, MilestoneDto, PagedResult, TaskDto } from '../../../types/backend'
import { dateLabel, isOverdue, taskStatusLabel, utcTimestamp } from '../../projects/utils/collaboration-workspace'
import { WorkspaceTaskForm } from '../../projects/components/WorkspaceTaskForm'
import { canUseProjectExecutionAction, isTaskApprovalManager } from '../../execution/execution-authority'
import { env } from '../../../app/config/env'
import { SprintBacklogPanel } from '../components/SprintBacklogPanel'
import { TaskDetailModal } from '../components/TaskDetailModal'
import { UndoableToast } from '../../../components/ui/ExecutionControls'
import { handoffFlagShortLabel } from '../../../services/api/project-labels.api'
import {
  getWeeklyFocus,
  pinWeeklyFocusTask,
  unpinWeeklyFocusTask,
  type WeeklyFocusTaskDto,
  type WeeklyFocusWeekDto,
} from '../../../services/api/weekly-focus.api'
import type { AssistantDraft } from '../../ai/academic-ai-api'
import { readActionDraft } from '../../ai/assistant-action-draft'
import './task-board.css'

const statuses: BackendTaskStatus[] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'DONE', 'CANCELLED']
const primaryBoardStatuses: BackendTaskStatus[] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'DONE']
const disciplineRoles = ['PRIMARY', 'SUPPORTING'] as const
const disciplineRoleLabels: Record<string, string> = { PRIMARY: 'Ngành chính', SUPPORTING: 'Ngành hỗ trợ' }
const priorityWeight: Record<string, number> = { CRITICAL: 4, URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 }
const positiveId = (value: string | null) => { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : undefined }

const BLOCKER_REASON_PRESETS = [
  'Đang chờ đầu ra từ thành viên hoặc ngành liên quan để tiếp tục.',
  'Cần làm rõ yêu cầu kỹ thuật hoặc phạm vi với giảng viên hướng dẫn.',
  'Đang gặp lỗi môi trường / tích hợp kỹ thuật cần hỗ trợ tháo gỡ.',
]

const TASK_DND_MIME = 'application/x-aipms-task'

type TaskViewMode = 'board' | 'list' | 'status' | 'sprint'
type TaskSortMode = 'default' | 'due_asc' | 'priority_desc' | 'updated_desc'
type ToastTone = 'info' | 'success' | 'error' | 'warning'
interface BoardToast {
  message: string
  tone: ToastTone
  action?: { label: string; onClick: () => void }
}

function blockedDropHint(source: BackendTaskStatus, target: BackendTaskStatus, canApproveDone = true): string {
  if (target === 'DONE' && !canApproveDone) {
    return 'Chuyển sang Chờ nghiệm thu để Trưởng nhóm duyệt'
  }
  if ((source === 'TODO' || source === 'BLOCKED') && (target === 'IN_REVIEW' || target === 'DONE')) {
    return source === 'TODO' ? 'Cần sang Đang làm trước' : 'Gỡ vướng mắc sang Đang làm trước'
  }
  if (source === 'IN_REVIEW' && (target === 'TODO' || target === 'BLOCKED')) {
    return 'Trả về Đang làm trước'
  }
  if (source === 'DONE') {
    return 'Chỉ mở lại sang Đang làm'
  }
  if (source === 'CANCELLED') {
    return 'Chỉ khôi phục về Chưa bắt đầu'
  }
  return 'Không thể chuyển trực tiếp'
}

export function TaskBoardPage() {
  const access = useExecutionAccess()
  const { project, team, teamLoadError, retryTeam, currentUserId, routeBase } = access
  const location = useLocation()
  const navigate = useNavigate()
  const [assistantDraft, setAssistantDraft] = useState<(AssistantDraft & { draftKey: string; projectId: number }) | undefined>()
  const canCreate = canUseProjectExecutionAction(access, 'create_task')
  const canApproveDone = isTaskApprovalManager(access)
  const [params, setParams] = useSearchParams()
  const page = positiveId(params.get('page')) ?? 1
  const assigneeUserId = positiveId(params.get('assignee'))
  const milestoneId = positiveId(params.get('milestone'))
  const status = statuses.includes(params.get('status') as BackendTaskStatus) ? params.get('status')! : ''
  const priority = Object.hasOwn(priorityLabels, params.get('priority') ?? '') ? params.get('priority')! : ''
  const search = params.get('search') ?? ''
  const overdue = params.get('overdue') === 'true'
  const focusOnly = params.get('focus') === 'true'
  const [weeklyFocus, setWeeklyFocus] = useState<WeeklyFocusWeekDto | null>(null)
  const [focusBusyIds, setFocusBusyIds] = useState<Set<number>>(() => new Set())
  const showMajorFilter = env.taskMajorFilterEnabled && (project.majors?.length ?? 0) > 1
  const majorId = showMajorFilter ? positiveId(params.get('major')) : undefined
  const disciplineRole = showMajorFilter && disciplineRoles.includes(params.get('role') as (typeof disciplineRoles)[number])
    ? (params.get('role') as 'PRIMARY' | 'SUPPORTING') : undefined
  const modalTaskId = positiveId(params.get('taskDetail'))
  const rawView = params.get('view')
  const view: TaskViewMode = rawView === 'list' || rawView === 'status' || (rawView === 'sprint' && env.jiraSprintEnabled) ? rawView : 'board'
  const effectivePageSize = view === 'board' ? 100 : 12
  const [sortBy, setSortBy] = useState<TaskSortMode>('default')
  const [showCancelledColumn, setShowCancelledColumn] = useState(false)
  const [openQuickMenuTaskId, setOpenQuickMenuTaskId] = useState<number | null>(null)
  const dragActive = useRef(false)
  const dragResetTimerRef = useRef<number | null>(null)
  const draggingTaskIdRef = useRef<number | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const clearDragActiveSoon = () => {
    if (dragResetTimerRef.current !== null) {
      window.clearTimeout(dragResetTimerRef.current)
      dragResetTimerRef.current = null
    }
    dragResetTimerRef.current = window.setTimeout(() => {
      dragActive.current = false
      dragResetTimerRef.current = null
    }, 0)
  }

  const setView = (nextView: TaskViewMode) => {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (nextView === 'board') next.delete('view')
    else next.set('view', nextView)
    setParams(next)
  }

  const openTaskDetail = (id: number) => {
    setOpenQuickMenuTaskId(null)
    const next = new URLSearchParams(params)
    next.set('taskDetail', String(id))
    setParams(next)
  }

  const closeTaskDetail = () => {
    const next = new URLSearchParams(params)
    next.delete('taskDetail')
    setParams(next)
  }

  const [creating, setCreating] = useState(false)
  const [undoDeletedTask, setUndoDeletedTask] = useState<{ id: number; title: string } | null>(null)
  useEffect(() => {
    const incoming = readActionDraft(location.state?.assistantDraft, project.id, 'TASK')
    if (canCreate && incoming) {
      setAssistantDraft({ ...incoming, draftKey: location.key, projectId: project.id })
      setCreating(true)
      navigate(location.pathname + location.search, { replace: true, state: null })
      return
    }
    const deleted = (location.state as { deletedTask?: { id?: number; title?: string } } | null)?.deletedTask
    if (deleted && typeof deleted.id === 'number' && typeof deleted.title === 'string') {
      setUndoDeletedTask({ id: deleted.id, title: deleted.title })
      navigate(location.pathname + location.search, { replace: true, state: null })
    }
  }, [location, navigate, project.id, canCreate])
  const [created, setCreated] = useState(false)
  useEffect(() => {
    if (created) {
      const timer = window.setTimeout(() => setCreated(false), 4000)
      return () => window.clearTimeout(timer)
    }
  }, [created])
  const createRef = useRef<HTMLButtonElement>(null)
  const restoreCreateFocus = useRef(false)
  const [revision, setRevision] = useState(0)
  const [summaryRevision, setSummaryRevision] = useState(0)
  const [milestoneRevision, setMilestoneRevision] = useState(0)
  const [data, setData] = useState<PagedResult<TaskDto> | null>(null)
  const loadedProjectIdRef = useRef<number | null>(null)
  const [boardSummary, setBoardSummary] = useState<Array<{ status: string; count: number }> | null>(null)
  const [observedAt, setObservedAt] = useState(() => Date.now())
  const [milestones, setMilestones] = useState<MilestoneDto[]>([])
  const [milestoneError, setMilestoneError] = useState('')
  const [milestoneLoading, setMilestoneLoading] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [draggingTaskId, setDraggingTaskId] = useState<number | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<BackendTaskStatus | null>(null)
  const [toast, setToast] = useState<BoardToast | null>(null)
  const [pendingTransition, setPendingTransition] = useState<{ task: TaskDto; targetStatus: BackendTaskStatus } | null>(null)
  const [transitionReason, setTransitionReason] = useState('')
  const [transitionError, setTransitionError] = useState('')
  const savingTaskIdsRef = useRef<Set<number>>(new Set())
  const [savingTaskIds, setSavingTaskIds] = useState<Set<number>>(() => new Set())
  const savingModalStatus = Boolean(pendingTransition && savingTaskIds.has(pendingTransition.task.id))

  const showToast = (nextToast: BoardToast, durationMs = 3500) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
    setToast(nextToast)
    if (durationMs > 0) {
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null)
        toastTimerRef.current = null
      }, durationMs)
    }
  }

  const dismissToast = () => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
    setToast(null)
  }

  useEffect(() => {
    const handleWindowDragEnd = () => {
      draggingTaskIdRef.current = null
      setDraggingTaskId(null)
      setDragOverColumn(null)
      clearDragActiveSoon()
    }
    window.addEventListener('dragend', handleWindowDragEnd)
    return () => {
      window.removeEventListener('dragend', handleWindowDragEnd)
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
      if (dragResetTimerRef.current !== null) window.clearTimeout(dragResetTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (openQuickMenuTaskId === null) return
    const handleOutside = (event: MouseEvent) => {
      if (!(event.target as HTMLElement | null)?.closest('[data-quick-move-root]')) {
        setOpenQuickMenuTaskId(null)
      }
    }
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenQuickMenuTaskId(null)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [openQuickMenuTaskId])

  const updateSummaryOptimistically = (
    prev: Array<{ status: string; count: number }> | null,
    fromStatus: string,
    toStatus: string,
  ) => {
    if (!prev) return prev
    const counts = new Map(prev.map(row => [row.status, row.count]))
    counts.set(fromStatus, Math.max(0, (counts.get(fromStatus) ?? 0) - 1))
    counts.set(toStatus, (counts.get(toStatus) ?? 0) + 1)
    return Array.from(counts.entries()).map(([s, count]) => ({ status: s, count }))
  }

  const performTaskStatusTransition = async (currentTask: TaskDto, targetStatus: BackendTaskStatus, reason: string | null) => {
    const token = currentTask.concurrencyToken
    if (!token || savingTaskIdsRef.current.has(currentTask.id)) return

    savingTaskIdsRef.current.add(currentTask.id)
    setSavingTaskIds(new Set(savingTaskIdsRef.current))
    const previousTask = currentTask
    const previousSummary = boardSummary

    // Optimistically move card immediately so Kanban never flashes or reloads state.
    setData(prev => prev
      ? { ...prev, items: prev.items.map(t => (t.id === currentTask.id ? { ...t, status: targetStatus } : t)) }
      : prev)
    setBoardSummary(prev => updateSummaryOptimistically(prev, currentTask.status, targetStatus))
    showToast({ message: 'Đang cập nhật trạng thái công việc…', tone: 'info' }, 0)

    try {
      const updated = await services.task.updateTaskStatus(currentTask.id, {
        newStatus: targetStatus,
        reason,
        concurrencyToken: token,
      })
      setData(prev => prev
        ? {
            ...prev,
            items: prev.items.map(t => (t.id === currentTask.id
              ? { ...t, ...(updated ?? {}), status: updated?.status ?? targetStatus }
              : t)),
          }
        : prev)
      setPendingTransition(null)
      setTransitionReason('')
      setTransitionError('')
      setSummaryRevision(v => v + 1)
      showToast({
        message: `Đã chuyển "${currentTask.title}" sang "${taskStatusLabel(targetStatus)}".`,
        tone: 'success',
      }, 3200)
    } catch (err) {
      // Roll back optimistic move cleanly when server rejects the transition.
      setData(prev => prev
        ? { ...prev, items: prev.items.map(t => (t.id === currentTask.id ? previousTask : t)) }
        : prev)
      setBoardSummary(previousSummary)
      const msg = executionError(err, 'cập nhật trạng thái')
      setTransitionError(msg)
      showToast({ message: msg, tone: 'error' }, 5000)
    } finally {
      savingTaskIdsRef.current.delete(currentTask.id)
      setSavingTaskIds(new Set(savingTaskIdsRef.current))
    }
  }

  const initiateStatusTransition = (currentTask: TaskDto, targetStatus: BackendTaskStatus) => {
    setOpenQuickMenuTaskId(null)
    if (access.readOnly || savingTaskIdsRef.current.has(currentTask.id)) return
    const token = currentTask.concurrencyToken
    if (!token || currentTask.status === targetStatus) return

    if (targetStatus === 'DONE' && !canApproveDone) {
      const canSubmitForReview = currentTask.status === 'IN_PROGRESS'
      showToast({
        message: 'Chỉ Trưởng nhóm hoặc GVHD Chính mới được xác nhận hoàn thành (DONE). Hãy chuyển sang "Chờ nghiệm thu".',
        tone: 'warning',
        action: canSubmitForReview
          ? {
              label: 'Chuyển sang Chờ nghiệm thu',
              onClick: () => {
                dismissToast()
                void performTaskStatusTransition(currentTask, 'IN_REVIEW', null)
              },
            }
          : undefined,
      }, 5000)
      return
    }

    const allowed = taskTransitions[currentTask.status] ?? []
    if (!allowed.includes(targetStatus)) {
      const needsInProgressFirst =
        (currentTask.status === 'TODO' || currentTask.status === 'BLOCKED') &&
        (targetStatus === 'IN_REVIEW' || targetStatus === 'DONE')
      showToast({
        message: needsInProgressFirst
          ? `Công việc cần chuyển sang "Đang làm" trước khi sang "${taskStatusLabel(targetStatus)}".`
          : `Không thể chuyển trực tiếp từ "${taskStatusLabel(currentTask.status)}" sang "${taskStatusLabel(targetStatus)}".`,
        tone: 'warning',
        action: needsInProgressFirst
          ? {
              label: 'Chuyển sang Đang làm',
              onClick: () => {
                dismissToast()
                void performTaskStatusTransition(currentTask, 'IN_PROGRESS', null)
              },
            }
          : undefined,
      }, 5000)
      return
    }

    if (targetStatus === 'BLOCKED' || currentTask.status === 'DONE' || currentTask.status === 'CANCELLED') {
      setPendingTransition({ task: currentTask, targetStatus })
      setTransitionReason('')
      setTransitionError('')
      return
    }

    void performTaskStatusTransition(currentTask, targetStatus, null)
  }

  const handleDropOnColumn = (targetStatus: BackendTaskStatus, event?: React.DragEvent) => {
    setDragOverColumn(null)
    const transferredRaw = event?.dataTransfer?.getData?.(TASK_DND_MIME) || event?.dataTransfer?.getData?.('text/plain')
    const transferredId = transferredRaw ? Number(transferredRaw) : NaN
    const resolvedTaskId = draggingTaskIdRef.current ?? (Number.isSafeInteger(transferredId) && transferredId > 0 ? transferredId : null)
    draggingTaskIdRef.current = null
    setDraggingTaskId(null)
    // Optimistic column moves unmount the dragged <li> before native dragend fires,
    // so reset dragActive here to prevent card clicks from staying locked until reload.
    clearDragActiveSoon()
    if (access.readOnly || !resolvedTaskId || !data) return
    const currentTask = data.items.find(t => t.id === resolvedTaskId)
    if (!currentTask) return
    initiateStatusTransition(currentTask, targetStatus)
  }

  useEffect(() => {
    const controller = new AbortController()
    if (loadedProjectIdRef.current !== null && loadedProjectIdRef.current !== project.id) {
      setData(null)
    }
    setLoading(true)
    setError('')
    services.task.getProjectTasks(project.id, {
      page,
      pageSize: effectivePageSize,
      search: search.trim() || undefined,
      assigneeUserId,
      milestoneId,
      status: status || undefined,
      priority: priority || undefined,
      isOverdue: overdue || undefined,
      majorId,
      disciplineRole,
    }, controller.signal)
      .then(next => {
        if (!controller.signal.aborted) {
          setData(next)
          loadedProjectIdRef.current = project.id
          setObservedAt(Date.now())
        }
      })
      .catch(reason => { if (!controller.signal.aborted) setError(executionError(reason, 'tải công việc')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [project.id, page, effectivePageSize, search, assigneeUserId, milestoneId, status, priority, overdue, majorId, disciplineRole, revision])

  useEffect(() => {
    const controller = new AbortController()
    services.task.getTaskBoardSummary(project.id, { milestoneId }, controller.signal)
      .then(summary => { if (!controller.signal.aborted) setBoardSummary(summary) })
      .catch(() => { if (!controller.signal.aborted) setBoardSummary(null) })
    return () => controller.abort()
  }, [project.id, milestoneId, revision, summaryRevision])

  useEffect(() => {
    const controller = new AbortController()
    setMilestoneError('')
    setMilestoneLoading(true)
    services.milestone.getProjectMilestones(project.id, controller.signal)
      .then(items => { if (!controller.signal.aborted) setMilestones(items) })
      .catch(reason => { if (!controller.signal.aborted) setMilestoneError(executionError(reason, 'tải mốc đồ án')) })
      .finally(() => { if (!controller.signal.aborted) setMilestoneLoading(false) })
    return () => controller.abort()
  }, [project.id, milestoneRevision])

  const members = useMemo(() => team?.members ?? [], [team])
  const milestoneTitleById = useMemo(() => new Map(milestones.map(m => [m.id, m.title])), [milestones])
  const eligibleMilestones = milestones.filter(item => !['COMPLETED', 'CANCELLED'].includes(item.status))
  const refresh = () => setRevision(value => value + 1)
  const refreshAll = () => { setRevision(v => v + 1); setMilestoneRevision(v => v + 1) }

  useEffect(() => {
    const onQuickTaskCreated = (event: Event) => {
      const detail = (event as CustomEvent<{ projectId?: number }>).detail
      if (!detail?.projectId || detail.projectId === project.id) {
        setRevision(value => value + 1)
      }
    }
    window.addEventListener('aipms:task-created', onQuickTaskCreated)
    return () => window.removeEventListener('aipms:task-created', onQuickTaskCreated)
  }, [project.id])

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }

  function clearAllFilters() {
    const next = new URLSearchParams()
    if (view !== 'board') next.set('view', view)
    setSortBy('default')
    setParams(next)
  }

  const closeCreate = () => { restoreCreateFocus.current = true; setCreating(false); setAssistantDraft(undefined) }
  useEffect(() => {
    if (!creating && restoreCreateFocus.current) { createRef.current?.focus(); restoreCreateFocus.current = false }
  }, [creating])

  useEffect(() => {
    const controller = new AbortController()
    void getWeeklyFocus(project.id, undefined, controller.signal)
      .then(res => { if (!controller.signal.aborted) setWeeklyFocus(res) })
      .catch(() => { /* optional weekly focus summary */ })
    return () => controller.abort()
  }, [project.id, revision])

  const weeklyFocusMap = useMemo(() => {
    const map = new Map<number, WeeklyFocusTaskDto>()
    for (const item of weeklyFocus?.items ?? []) map.set(item.taskId, item)
    return map
  }, [weeklyFocus])

  async function toggleWeeklyFocus(task: TaskDto) {
    if (focusBusyIds.has(task.id) || access.readOnly || task.status === 'CANCELLED') return
    const existing = weeklyFocusMap.get(task.id)
    const isSupervisorPinned = existing && existing.pinnedByRole !== 'STUDENT'
    if (existing && isSupervisorPinned && access.actor === 'student') {
      showToast({ message: 'Sinh viên không thể tự bỏ sao việc do GVHD/Cố vấn ghim.', tone: 'warning' })
      return
    }
    setFocusBusyIds(prev => new Set(prev).add(task.id))
    const snapshot = weeklyFocus
    try {
      if (existing) {
        if (weeklyFocus) {
          setWeeklyFocus({
            ...weeklyFocus,
            items: weeklyFocus.items.filter(i => i.taskId !== task.id),
            totalCount: Math.max(0, weeklyFocus.totalCount - 1),
            studentPinnedCount: existing.pinnedByRole === 'STUDENT' ? Math.max(0, weeklyFocus.studentPinnedCount - 1) : weeklyFocus.studentPinnedCount,
            supervisorPinnedCount: existing.pinnedByRole !== 'STUDENT' ? Math.max(0, weeklyFocus.supervisorPinnedCount - 1) : weeklyFocus.supervisorPinnedCount,
          })
        }
        await unpinWeeklyFocusTask(project.id, task.id, weeklyFocus?.weekStartDate)
        showToast({ message: `Đã bỏ sao Trọng tâm tuần: ${task.title}`, tone: 'info' })
      } else {
        const pinned = await pinWeeklyFocusTask(project.id, { taskId: task.id, weekStartDate: weeklyFocus?.weekStartDate })
        const updated = await getWeeklyFocus(project.id, { weekStartDate: pinned.weekStartDate })
        setWeeklyFocus(updated)
        showToast({ message: `Đã gắn ★ Trọng tâm tuần: ${task.title}`, tone: 'success' })
      }
    } catch (err) {
      setWeeklyFocus(snapshot)
      showToast({ message: executionError(err, 'Không thể cập nhật Trọng tâm tuần.'), tone: 'error' }, 5000)
    } finally {
      setFocusBusyIds(prev => {
        const next = new Set(prev)
        next.delete(task.id)
        return next
      })
    }
  }

  const sortedItems = useMemo(() => {
    const rawItems = data?.items ?? []
    const items = focusOnly ? rawItems.filter(item => weeklyFocusMap.has(item.id)) : rawItems
    if (sortBy === 'default') return items
    return [...items].sort((a, b) => {
      if (sortBy === 'due_asc') return utcTimestamp(a.dueAt) - utcTimestamp(b.dueAt) || a.id - b.id
      if (sortBy === 'priority_desc') return (priorityWeight[b.priority ?? ''] ?? 0) - (priorityWeight[a.priority ?? ''] ?? 0) || utcTimestamp(a.dueAt) - utcTimestamp(b.dueAt)
      if (sortBy === 'updated_desc') return utcTimestamp(b.updatedAt) - utcTimestamp(a.updatedAt) || b.id - a.id
      return 0
    })
  }, [data, sortBy, focusOnly, weeklyFocusMap])

  const activeChips = useMemo<FilterChipItem[]>(() => {
    const chips: FilterChipItem[] = []
    if (search.trim()) chips.push({ id: 'search', label: 'Từ khóa', value: search.trim() })
    if (status) chips.push({ id: 'status', label: 'Trạng thái', value: taskStatusLabel(status) })
    if (assigneeUserId) {
      const m = members.find(item => item.userId === assigneeUserId)
      chips.push({ id: 'assignee', label: 'Phụ trách', value: m?.fullName ?? 'Đã chọn' })
    }
    if (milestoneId) {
      const ms = milestones.find(item => item.id === milestoneId)
      chips.push({ id: 'milestone', label: 'Mốc', value: ms?.title ?? `#${milestoneId}` })
    }
    if (priority) chips.push({ id: 'priority', label: 'Ưu tiên', value: priorityLabels[priority] ?? priority })
    if (overdue) chips.push({ id: 'overdue', label: 'Hạn', value: 'Chỉ việc quá hạn' })
    if (focusOnly) chips.push({ id: 'focus', label: 'Trọng tâm', value: '★ Trọng tâm tuần này' })
    if (majorId) {
      const mj = project.majors.find(item => item.majorId === majorId)
      chips.push({ id: 'major', label: 'Ngành', value: mj?.majorName ?? `#${majorId}` })
    }
    if (disciplineRole) chips.push({ id: 'role', label: 'Vai trò ngành', value: disciplineRoleLabels[disciplineRole] ?? disciplineRole })
    return chips
  }, [search, status, assigneeUserId, members, milestoneId, milestones, priority, overdue, focusOnly, majorId, project.majors, disciplineRole])

  const advancedActiveCount = Number(Boolean(milestoneId)) + Number(Boolean(priority)) + (showMajorFilter ? Number(Boolean(majorId)) + Number(Boolean(disciplineRole)) : 0)
  const hasActiveFilters = activeChips.length > 0 || sortBy !== 'default'
  const activeMember = members.find(member => member.userId === assigneeUserId)
  const currentTeamMember = members.find(member => member.userId === currentUserId)
  const memberLockedMajorId = access.actor === 'student' && !access.canManageStructure
    ? ((currentTeamMember as (typeof currentTeamMember & { majorId?: number | null }) | undefined)?.majorId ?? null)
    : null
  const pageItems = data?.items ?? []
  const summaryMap = useMemo(() => {
    if (!boardSummary) return null
    const map: Record<string, number> = {}
    for (const row of boardSummary) map[row.status] = row.count
    return map
  }, [boardSummary])
  const canUseBoardSummary = Boolean(
    summaryMap && !search.trim() && !status && !priority && !assigneeUserId && !overdue && !majorId && !disciplineRole
  )
  const totalNonCancelledCount = canUseBoardSummary && summaryMap
    ? (summaryMap.TODO ?? 0) + (summaryMap.IN_PROGRESS ?? 0) + (summaryMap.BLOCKED ?? 0) + (summaryMap.IN_REVIEW ?? 0) + (summaryMap.DONE ?? 0)
    : (data?.totalCount ?? null)
  const inProgressCount = canUseBoardSummary && summaryMap
    ? (summaryMap.IN_PROGRESS ?? 0) + (summaryMap.IN_REVIEW ?? 0)
    : pageItems.filter(item => item.status === 'IN_PROGRESS' || item.status === 'IN_REVIEW').length
  const blockedOrOverdueCount = canUseBoardSummary && summaryMap
    ? (summaryMap.BLOCKED ?? 0)
    : pageItems.filter(item => item.status === 'BLOCKED' || isOverdue({ ...item, assignees: [] }, observedAt)).length
  const doneCount = canUseBoardSummary && summaryMap
    ? (summaryMap.DONE ?? 0)
    : pageItems.filter(item => item.status === 'DONE').length
  const cancelledCount = canUseBoardSummary && summaryMap
    ? (summaryMap.CANCELLED ?? 0)
    : pageItems.filter(item => item.status === 'CANCELLED').length

  const visibleBoardStatuses = useMemo<BackendTaskStatus[]>(() => (
    showCancelledColumn || status === 'CANCELLED' ? statuses : primaryBoardStatuses
  ), [showCancelledColumn, status])

  const draggingTask = useMemo(
    () => (draggingTaskId && data ? data.items.find(t => t.id === draggingTaskId) ?? null : null),
    [draggingTaskId, data],
  )
  const allowedDropTargets = useMemo<Set<BackendTaskStatus>>(() => {
    if (!draggingTask) return new Set()
    const raw = taskTransitions[draggingTask.status] ?? []
    return new Set(canApproveDone ? raw : raw.filter(next => next !== 'DONE'))
  }, [draggingTask, canApproveDone])

  const initialLoading = loading && !data
  const trimmedTransitionReason = transitionReason.trim()
  const blockerReasonRemaining = pendingTransition?.targetStatus === 'BLOCKED'
    ? Math.max(0, 15 - trimmedTransitionReason.length)
    : 0

  const showLeaderBar = !access.readOnly && access.canManageStructure

  return (
    <ExecutionPage
      title="Công việc"
      eyebrow={project.code}
      description="Xem ai đang phụ trách, việc nào cần xử lý và hạn hoàn thành."
      action={
        <>
          <button
            type="button"
            className={`ex-button ex-button-icon ${loading && data ? 'task-refresh-spinning' : ''}`}
            onClick={refreshAll}
            disabled={loading}
            aria-label="Cập nhật danh sách công việc"
            title="Cập nhật"
          >
            <ExIcon name="refresh" />
          </button>
          {canCreate && !showLeaderBar && (
            <button ref={createRef} className="ex-button ex-button-primary" onClick={() => { setCreating(true); setCreated(false) }}>
              <ExIcon name="add" />Tạo công việc
            </button>
          )}
        </>
      }
    >
      {showLeaderBar && (
        <section
          aria-label="Thanh điều phối Trưởng nhóm (Leader Bar)"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-subtle/50 px-4 py-2.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-white">
              <ExIcon name="admin_panel_settings" />
              Leader Bar
            </span>
            <span className="text-xs font-medium text-ink-soft">
              Điều phối cấu trúc Sprint, mốc tiến độ và xử lý vướng mắc của nhóm.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canCreate && (
              <button
                ref={createRef}
                type="button"
                className="ex-button ex-button-primary"
                onClick={() => { setCreating(true); setCreated(false) }}
              >
                <ExIcon name="add" />Tạo công việc
              </button>
            )}
            {env.jiraSprintEnabled && (
              <button
                type="button"
                aria-pressed={view === 'sprint'}
                className="ex-button"
                onClick={() => setView(view === 'sprint' ? 'board' : 'sprint')}
              >
                <ExIcon name="sprint" />{view === 'sprint' ? 'Về bảng Kanban' : 'Quản lý Sprint'}
              </button>
            )}
            <Link className="ex-button" to={`${routeBase}/milestones`}>
              <ExIcon name="flag" />Quản lý mốc
            </Link>
            {view !== 'sprint' && (
              <button
                type="button"
                aria-pressed={status === 'BLOCKED'}
                className="ex-button"
                onClick={() => updateParam('status', status === 'BLOCKED' ? '' : 'BLOCKED')}
              >
                <ExIcon name="report_problem" />{status === 'BLOCKED' ? 'Hiện mọi trạng thái' : 'Lọc việc bị chặn'}
              </button>
            )}
          </div>
        </section>
      )}
      {created && (
        <div className="ex-notice flex items-center justify-between" role="status">
          <span>Đã tạo công việc.</span>
          <button type="button" className="text-xs font-semibold underline ml-3" onClick={() => setCreated(false)} aria-label="Đóng thông báo">Đóng</button>
        </div>
      )}
      {!team && <ExState message={teamLoadError ?? 'Chưa tải được danh sách thành viên nhóm. Bạn vẫn xem được công việc nhưng chưa giao được người phụ trách.'} retry={retryTeam} />}

      {creating && (
        <Modal open drawer title="Tạo công việc mới" description="Phân công đầu việc, mốc thời gian và mức ưu tiên cho nhóm." onClose={closeCreate}>
          {milestoneLoading ? (
            <ExState loading />
          ) : milestoneError ? (
            <ExState message={milestoneError} retry={refreshAll} />
          ) : eligibleMilestones.length ? (
            <WorkspaceTaskForm
              key={`${project.id}:${assistantDraft?.draftKey ?? 'manual'}`}
              initialDraft={assistantDraft?.projectId === project.id ? assistantDraft : undefined}
              project={project}
              members={members}
              milestones={eligibleMilestones}
              lockedMajorId={memberLockedMajorId}
              onCancel={closeCreate}
              onCreated={() => { closeCreate(); setCreated(true); refresh() }}
            />
          ) : (
            <ExState
              title="Cần có mốc đồ án đang thực hiện"
              message="Tạo một mốc trước khi thêm công việc cho nhóm."
              action={<Link className="ex-button" to={`${routeBase}/milestones`}>Quản lý mốc đồ án</Link>}
            />
          )}
        </Modal>
      )}

      {view !== 'sprint' && (
        <div className="mb-5">
          <StatTileRow
            tiles={[
              { icon: 'assignment', label: 'Tổng công việc', value: totalNonCancelledCount, caption: canUseBoardSummary ? 'Tổng việc hiệu lực (không tính đã hủy)' : 'Toàn bộ phạm vi bộ lọc hiện tại', hero: true },
              { icon: 'pending_actions', label: 'Đang thực hiện', value: data || canUseBoardSummary ? inProgressCount : null, caption: canUseBoardSummary ? 'Đang làm và chờ kiểm tra toàn bảng' : 'Đang làm và chờ kiểm tra trên trang này', tone: 'info' },
              { icon: 'warning', label: 'Quá hạn / Bị chặn', value: data || canUseBoardSummary ? blockedOrOverdueCount : null, caption: canUseBoardSummary ? 'Công việc đang bị chặn toàn bảng' : 'Cần ưu tiên tháo gỡ trên trang này', tone: blockedOrOverdueCount > 0 ? 'danger' : 'neutral' },
              { icon: 'task_alt', label: 'Hoàn tất', value: data || canUseBoardSummary ? doneCount : null, caption: canUseBoardSummary ? 'Hoàn thành trên toàn bảng' : 'Hoàn thành trên trang hiện tại', tone: 'success' },
            ]}
          />
        </div>
      )}

      <section className="ex-panel task-board-panel" aria-label="Danh sách công việc">
        <div className="ex-toolbar task-board-top-strip">
          <div className="flex flex-wrap items-center gap-2.5">
            {view !== 'sprint' && access.actor === 'student' && currentUserId && (
              <div className="ex-tabs" role="group" aria-label="Phạm vi công việc">
                <button type="button" aria-pressed={assigneeUserId === currentUserId} onClick={() => updateParam('assignee', String(currentUserId))}>Việc của tôi (My Focus)</button>
                <button type="button" aria-pressed={!assigneeUserId} onClick={() => updateParam('assignee', '')}>Cả nhóm</button>
              </div>
            )}
            <div className="ex-tabs" role="group" aria-label="Cách hiển thị">
              <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}><ExIcon name="view_kanban" />Bảng Kanban</button>
              <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}><ExIcon name="format_list_bulleted" />Danh sách</button>
              <button type="button" aria-pressed={view === 'status'} onClick={() => setView('status')}><ExIcon name="view_agenda" />Theo trạng thái</button>
              {env.jiraSprintEnabled && <button type="button" aria-pressed={view === 'sprint'} onClick={() => setView('sprint')}><ExIcon name="sprint" />Kế hoạch Sprint</button>}
            </div>
            {view !== 'sprint' && assigneeUserId && assigneeUserId !== currentUserId && (
              <span className="text-xs font-medium text-ink-soft inline-flex items-center gap-1.5">
                <span>{activeMember?.fullName ?? 'Thành viên đã chọn'}</span>
                <button type="button" className="ex-text-button text-xs underline" onClick={() => updateParam('assignee', '')}>Bỏ lọc</button>
              </span>
            )}
          </div>
          {view !== 'sprint' && data && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted tabular-nums">
              {data.items.length > 0 && (() => {
                const pageDoneCount = data.items.filter(t => t.status === 'DONE').length
                return (
                <div className="inline-flex items-center gap-1.5" aria-label="Tổng quan tiến trình công việc">
                  <span>{view === 'board' && data.totalPages <= 1 ? 'Tiến độ:' : 'Tiến độ trang:'}</span>
                  <div className="flex h-1.5 w-14 overflow-hidden rounded-full bg-hairline">
                    <div style={{ width: `${(pageDoneCount / data.items.length) * 100}%` }} className="bg-primary transition-all" />
                    <div style={{ width: `${(data.items.filter(t => t.status === 'IN_REVIEW').length / data.items.length) * 100}%` }} className="bg-status-warning-text transition-all" />
                    <div style={{ width: `${(data.items.filter(t => t.status === 'BLOCKED').length / data.items.length) * 100}%` }} className="bg-status-error-text transition-all" />
                  </div>
                  <span className="rounded-full bg-primary-subtle px-2 py-0.5 font-bold text-primary">
                    {pageDoneCount}/{data.items.length} ({Math.round((pageDoneCount / data.items.length) * 100)}%)
                  </span>
                </div>
                )
              })()}
              {data.items.length > 0 && <span className="text-hairline" aria-hidden="true">|</span>}
              <span>
                Tổng số công việc: <strong className="text-ink">{data.totalCount}</strong>
              </span>
            </div>
          )}
        </div>

        {view !== 'sprint' && (
          <FilterToolbar
            embedded
            className="ft-bar--compact"
            search={search}
            onSearchChange={(val) => updateParam('search', val.trim())}
            searchLabel="Tìm công việc"
            searchPlaceholder="Tìm theo tên công việc…"
            controls={
              <>
                <select aria-label="Trạng thái" value={status} onChange={(e) => updateParam('status', e.target.value)}>
                  <option value="">Mọi trạng thái</option>
                  {statuses.map(value => <option key={value} value={value}>{taskStatusLabel(value)}</option>)}
                </select>
                {members.length > 0 && (
                  <select aria-label="Người phụ trách" value={String(assigneeUserId ?? '')} onChange={(e) => updateParam('assignee', e.target.value)}>
                    <option value="">Mọi thành viên</option>
                    {members.map(member => <option key={member.userId} value={member.userId}>{member.fullName}</option>)}
                  </select>
                )}
                <button
                  type="button"
                  className={`ft-btn ${overdue ? 'is-active' : ''}`}
                  aria-pressed={overdue}
                  onClick={() => updateParam('overdue', overdue ? '' : 'true')}
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">schedule</span>
                  <span>Quá hạn</span>
                </button>
                <button
                  type="button"
                  className={`ft-btn ${focusOnly ? 'is-active' : ''}`}
                  aria-pressed={focusOnly}
                  onClick={() => updateParam('focus', focusOnly ? '' : 'true')}
                >
                  <span aria-hidden="true">★</span>
                  <span>Trọng tâm tuần này ({weeklyFocus?.studentPinnedCount ?? 0}/{weeklyFocus?.studentLimit ?? 5})</span>
                </button>
              </>
            }
            sort={{
              value: sortBy,
              onChange: (value) => setSortBy(value as TaskSortMode),
              options: [
                { value: 'default', label: 'Mặc định' },
                { value: 'due_asc', label: 'Hạn gần nhất' },
                { value: 'priority_desc', label: 'Ưu tiên cao nhất' },
                { value: 'updated_desc', label: 'Mới cập nhật' },
              ],
            }}
            advancedControls={
              <>
                <label>Mốc đồ án
                  <select aria-label="Mốc đồ án" value={String(milestoneId ?? '')} onChange={(e) => updateParam('milestone', e.target.value)}>
                    <option value="">Tất cả mốc</option>
                    {milestones.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                  </select>
                </label>
                <label>Mức ưu tiên
                  <select aria-label="Mức ưu tiên" value={priority} onChange={(e) => updateParam('priority', e.target.value)}>
                    <option value="">Mọi ưu tiên</option>
                    {Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                {showMajorFilter && (
                  <>
                    <label>Ngành
                      <select aria-label="Ngành" value={String(majorId ?? '')} onChange={(e) => updateParam('major', e.target.value)}>
                        <option value="">Tất cả ngành</option>
                        {project.majors.map(item => <option key={item.id} value={item.majorId}>{item.majorName}</option>)}
                      </select>
                    </label>
                    <label>Vai trò ngành
                      <select aria-label="Vai trò ngành" value={disciplineRole ?? ''} onChange={(e) => updateParam('role', e.target.value)}>
                        <option value="">Tất cả vai trò</option>
                        {disciplineRoles.map(value => <option key={value} value={value}>{disciplineRoleLabels[value]}</option>)}
                      </select>
                    </label>
                  </>
                )}
              </>
            }
            advancedActiveCount={advancedActiveCount}
            activeChips={activeChips}
            onRemoveChip={(chipId) => updateParam(chipId, '')}
            hasActiveFilters={hasActiveFilters}
            onClearAll={clearAllFilters}
            resultSummary={hasActiveFilters && data ? `Hiển thị ${sortedItems.length} / ${data.totalCount} công việc` : undefined}
            pagination={data && (view !== 'board' || data.totalPages > 1) ? { page, pages: Math.max(1, data.totalPages), total: data.totalCount, pageSize: data.pageSize, busy: loading, onPage: (nextPage) => { const next = new URLSearchParams(params); next.set('page', String(nextPage)); setParams(next) } } : undefined}
          />
        )}

        {view === 'sprint' ? (
          <SprintBacklogPanel projectId={project.id} routeBase={routeBase} canManage={!access.readOnly && access.canManageStructure} />
        ) : initialLoading ? (
          <ExState loading />
        ) : error && !data ? (
          <ExState message={error} retry={refreshAll} />
        ) : data && (
          <>
            {error && <ExState message={error} retry={refreshAll} />}
            {!sortedItems.length ? (
              <ExState
                title="Không có công việc phù hợp"
                message="Thử đổi bộ lọc hoặc tạo công việc mới cho nhóm."
                action={hasActiveFilters ? <button type="button" className="ex-button" onClick={clearAllFilters}>Xóa bộ lọc</button> : undefined}
              />
            ) : (
              <>
                {view === 'board' ? (
                  <>
                    <div className="task-board-meta-strip">
                      <p className="text-xs text-ink-muted">
                        {access.readOnly
                          ? 'Bảng công việc chỉ xem; nhấn vào thẻ để xem chi tiết.'
                          : 'Kéo thẻ giữa các cột hoặc bấm nút ⋯ trên thẻ để chuyển trạng thái nhanh.'}
                        {data.totalPages > 1 ? ` Đang hiển thị trang ${page}/${data.totalPages} (${data.items.length}/${data.totalCount} việc).` : ''}
                      </p>
                      <button
                        type="button"
                        className={`task-board-cancelled-toggle ${showCancelledColumn || status === 'CANCELLED' ? 'is-active' : ''}`}
                        aria-pressed={showCancelledColumn || status === 'CANCELLED'}
                        onClick={() => setShowCancelledColumn(prev => !prev)}
                      >
                        <ExIcon name={showCancelledColumn || status === 'CANCELLED' ? 'visibility_off' : 'visibility'} />
                        <span>{showCancelledColumn || status === 'CANCELLED' ? 'Ẩn việc đã hủy' : `Hiện việc đã hủy (${cancelledCount})`}</span>
                      </button>
                    </div>
                    <section
                      className={`task-board-scroll ${visibleBoardStatuses.length === 6 ? 'task-board-scroll--6' : 'task-board-scroll--5'} ${draggingTask ? 'is-board-dragging' : ''}`}
                      aria-label="Bảng Kanban công việc"
                      tabIndex={0}
                    >
                      {visibleBoardStatuses.map(value => {
                        const colTasks = sortedItems.filter(task => task.status === value)
                        const isSourceCol = Boolean(draggingTask && draggingTask.status === value)
                        const isAllowedTarget = Boolean(draggingTask && !isSourceCol && allowedDropTargets.has(value))
                        const isBlockedTarget = Boolean(draggingTask && !isSourceCol && !allowedDropTargets.has(value))
                        const isOver = dragOverColumn === value && !isSourceCol
                        const columnClasses = [
                          'task-board-column',
                          value === 'IN_PROGRESS' ? 'task-board-column--in-progress' : '',
                          isAllowedTarget ? 'is-drop-allowed' : '',
                          isBlockedTarget ? 'is-drop-blocked' : '',
                          isOver && isAllowedTarget ? 'is-drag-over' : '',
                          isOver && isBlockedTarget ? 'is-drag-over-blocked' : '',
                        ].filter(Boolean).join(' ')

                        return (
                          <section
                            data-status={value}
                            className={columnClasses}
                            key={value}
                            aria-label={taskStatusLabel(value)}
                            onDragOver={e => {
                              e.preventDefault()
                              if (e.dataTransfer) e.dataTransfer.dropEffect = isBlockedTarget ? 'none' : 'move'
                              if (dragOverColumn !== value) setDragOverColumn(value)
                            }}
                            onDragLeave={e => {
                              if (e.currentTarget.contains(e.relatedTarget as Node)) return
                              if (dragOverColumn === value) setDragOverColumn(null)
                            }}
                            onDrop={e => {
                              e.preventDefault()
                              handleDropOnColumn(value, e)
                            }}
                          >
                            <header className="task-board-column-head">
                              <h2>
                                <span className={`task-board-status-dot task-board-status-dot--${value}`} aria-hidden="true" />
                                <span className="task-board-column-title">{taskStatusLabel(value)}</span>
                              </h2>
                              <span className="task-board-column-count" aria-label={`${colTasks.length} công việc`}>
                                {colTasks.length}
                              </span>
                            </header>

                            {isBlockedTarget && draggingTask && (
                              <p className="task-board-drop-hint task-board-drop-hint--blocked">
                                {blockedDropHint(draggingTask.status as BackendTaskStatus, value, canApproveDone)}
                              </p>
                            )}

                            {isOver && isAllowedTarget && (
                              <div className="task-board-dropzone-cue" aria-hidden="true">
                                {value === 'BLOCKED'
                                  ? 'Thả vào đây để ghi nhận vướng mắc…'
                                  : `Thả để chuyển sang "${taskStatusLabel(value)}"`}
                              </div>
                            )}

                            <ul className="task-board-list">
                              {colTasks.map(task => {
                                const taskSaving = savingTaskIds.has(task.id)
                                const canDrag = !taskSaving && !access.readOnly
                                const taskOverdue = task.status !== 'DONE' && task.status !== 'CANCELLED' && isOverdue({ ...task, assignees: [] }, observedAt)
                                const milestoneTitle = milestoneTitleById.get(task.milestoneId)
                                const rawNextTransitions = taskTransitions[task.status] ?? []
                                const nextTransitions = canApproveDone
                                  ? rawNextTransitions
                                  : rawNextTransitions.filter(nextStatus => nextStatus !== 'DONE')
                                const isMenuOpen = openQuickMenuTaskId === task.id

                                return (
                                  <li
                                    key={task.id}
                                    draggable={canDrag}
                                    onDragStart={e => {
                                      if (!canDrag) { e.preventDefault(); return }
                                      if (dragResetTimerRef.current !== null) {
                                        window.clearTimeout(dragResetTimerRef.current)
                                        dragResetTimerRef.current = null
                                      }
                                      e.dataTransfer?.setData?.(TASK_DND_MIME, String(task.id))
                                      e.dataTransfer?.setData?.('text/plain', String(task.id))
                                      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
                                      dragActive.current = true
                                      draggingTaskIdRef.current = task.id
                                      setOpenQuickMenuTaskId(null)
                                      setDraggingTaskId(task.id)
                                    }}
                                    onDragEnd={() => {
                                      draggingTaskIdRef.current = null
                                      setDraggingTaskId(null)
                                      setDragOverColumn(null)
                                      clearDragActiveSoon()
                                    }}
                                    className={[
                                      'task-board-item',
                                      draggingTaskId === task.id ? 'is-card-dragging' : '',
                                      taskSaving ? 'is-card-saving' : '',
                                    ].filter(Boolean).join(' ')}
                                  >
                                    <div
                                      className={[
                                        'task-board-card',
                                        `task-board-card--${task.status}`,
                                        taskOverdue ? 'is-overdue-card' : '',
                                        task.priority === 'CRITICAL' ? 'is-critical-card' : '',
                                      ].filter(Boolean).join(' ')}
                                      onClick={e => {
                                        if ((e.target as HTMLElement).closest('button, a, [data-quick-move-root]')) return
                                        if (!dragActive.current) openTaskDetail(task.id)
                                      }}
                                    >
                                      <div className="task-board-card-top">
                                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                          <span className={`task-priority-pill task-priority-pill--${task.priority ?? 'NONE'}`}>
                                            {priorityLabels[task.priority ?? ''] ?? 'Chưa có ưu tiên'}
                                          </span>
                                          {(() => {
                                            const wf = weeklyFocusMap.get(task.id)
                                            const isSupPin = Boolean(wf && wf.pinnedByRole !== 'STUDENT')
                                            const lockedForStudent = isSupPin && access.actor === 'student'
                                            if (task.status === 'CANCELLED' && !wf) return null
                                            return (
                                              <button
                                                type="button"
                                                disabled={focusBusyIds.has(task.id) || access.readOnly || lockedForStudent}
                                                onClick={e => {
                                                  e.stopPropagation()
                                                  void toggleWeeklyFocus(task)
                                                }}
                                                aria-pressed={Boolean(wf)}
                                                aria-label={wf ? `Bỏ sao Trọng tâm tuần cho ${task.title}` : `Gắn sao Trọng tâm tuần cho ${task.title}`}
                                                title={
                                                  isSupPin
                                                    ? `★ GVHD ghim${wf?.note ? `: ${wf.note}` : ''}${lockedForStudent ? ' (không thể tự gỡ)' : ''}`
                                                    : wf
                                                      ? '★ Trọng tâm tuần này (bấm để bỏ)'
                                                      : 'Gắn vào ★ Trọng tâm tuần này'
                                                }
                                                className={[
                                                  'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold transition-colors',
                                                  isSupPin
                                                    ? 'border border-status-warning-border bg-status-warning-bg text-status-warning-text'
                                                    : wf
                                                      ? 'bg-status-warning-bg text-status-warning-text'
                                                      : 'text-ink-muted hover:bg-canvas hover:text-status-warning-text',
                                                  lockedForStudent ? 'cursor-not-allowed opacity-90' : '',
                                                ].join(' ')}
                                              >
                                                <span aria-hidden="true">{wf ? '★' : '☆'}</span>
                                                {isSupPin && <span>GVHD ghim</span>}
                                              </button>
                                            )
                                          })()}
                                        </div>
                                        {taskSaving ? (
                                          <span className="task-card-sync-pill" aria-label="Đang lưu">Đang lưu…</span>
                                        ) : !access.readOnly && nextTransitions.length > 0 ? (
                                          <div className="task-quick-move" data-quick-move-root>
                                            <button
                                              type="button"
                                              className="task-quick-move-trigger"
                                              aria-label={`Chuyển trạng thái ${task.title}`}
                                              aria-expanded={isMenuOpen}
                                              aria-haspopup="menu"
                                              title="Chuyển trạng thái nhanh"
                                              draggable={false}
                                              onClick={e => {
                                                e.stopPropagation()
                                                setOpenQuickMenuTaskId(isMenuOpen ? null : task.id)
                                              }}
                                            >
                                              <ExIcon name="more_horiz" />
                                            </button>
                                            {isMenuOpen && (
                                              <div className="task-quick-move-menu" role="menu" aria-label={`Chuyển trạng thái cho ${task.title}`}>
                                                <p className="task-quick-move-heading">Chuyển sang</p>
                                                {nextTransitions.map(nextStatus => (
                                                  <button
                                                    key={nextStatus}
                                                    type="button"
                                                    role="menuitem"
                                                    className="task-quick-move-item"
                                                    onClick={e => {
                                                      e.stopPropagation()
                                                      initiateStatusTransition(task, nextStatus)
                                                    }}
                                                  >
                                                    <span className={`task-board-status-dot task-board-status-dot--${nextStatus}`} aria-hidden="true" />
                                                    <span>{taskStatusLabel(nextStatus)}</span>
                                                  </button>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                        ) : null}
                                      </div>

                                      <Link
                                        className="task-board-card-title"
                                        to={`${routeBase}/tasks/${task.id}`}
                                        state={{ taskListSearch: params.toString() }}
                                        draggable={false}
                                        onDragStart={e => e.preventDefault()}
                                        onClick={e => {
                                          if (e.metaKey || e.ctrlKey || e.shiftKey) return
                                          e.preventDefault()
                                          e.stopPropagation()
                                          if (!dragActive.current) openTaskDetail(task.id)
                                        }}
                                      >
                                        <strong>{task.title}</strong>
                                      </Link>

                                      {milestoneTitle && (
                                        <p className="task-board-card-milestone" title={milestoneTitle}>
                                          <span className="material-symbols-outlined text-[13px] shrink-0" aria-hidden="true">flag</span>
                                          <span className="truncate">{milestoneTitle}</span>
                                        </p>
                                      )}

                                      {(task.storyPoints != null || (task.labels?.length ?? 0) > 0 || handoffFlagShortLabel(task.handoffFlag) || task.taskCategory) && (
                                        <span className="task-card-chips">
                                          {handoffFlagShortLabel(task.handoffFlag) && (
                                            <span className="inline-flex items-center rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-bold text-status-warning-text">
                                              {handoffFlagShortLabel(task.handoffFlag)}
                                            </span>
                                          )}
                                          {task.taskCategory && <span className="sprint-label-chip">{task.taskCategory}</span>}
                                          {task.storyPoints != null && <span className="sprint-point-badge" aria-label={`${task.storyPoints} điểm`}>{task.storyPoints}</span>}
                                          {(task.labels ?? []).map(label => <span key={label} className="sprint-label-chip">{label}</span>)}
                                        </span>
                                      )}

                                      <div className="task-board-card-footer">
                                        <span className="task-card-assignees flex items-center gap-1.5 min-w-0">
                                          {task.assignees.length > 0 ? (
                                            <>
                                              <span className="flex items-center -space-x-1 shrink-0">
                                                {task.assignees.slice(0, 3).map(person => (
                                                  <Avatar key={person.userId} name={person.userFullName} title={person.userFullName} size="xs" shape="circle" />
                                                ))}
                                              </span>
                                              {task.assignees.length === 1 && (
                                                <span className="truncate text-xs text-ink-soft">{task.assignees[0].userFullName}</span>
                                              )}
                                            </>
                                          ) : (
                                            <span className="text-xs text-ink-muted italic">Chưa phân công</span>
                                          )}
                                        </span>
                                        <span className={`task-board-card-due ${taskOverdue ? 'is-overdue' : ''}`}>
                                          {taskOverdue && <span className="material-symbols-outlined text-[13px]" aria-hidden="true">schedule</span>}
                                          <span>{dateLabel(task.dueAt)}</span>
                                        </span>
                                      </div>
                                      <span className="sr-only">{task.assignees.map(person => person.userFullName).join(', ') || 'Chưa phân công'}</span>
                                    </div>
                                  </li>
                                )
                              })}
                            </ul>

                            {!colTasks.length && !(isOver && isAllowedTarget) && (
                              <p className="task-board-empty">Không có việc trong cột này.</p>
                            )}

                            {value === 'TODO' && canCreate && !access.readOnly && (
                              <button
                                type="button"
                                className="task-board-quick-add"
                                onClick={() => { setCreating(true); setCreated(false) }}
                              >
                                <ExIcon name="add" />
                                <span>Thêm công việc</span>
                              </button>
                            )}
                          </section>
                        )
                      })}
                    </section>
                  </>
                ) : (
                  <>
                    <div className="ex-task-list-heading" aria-hidden="true"><span>Công việc / mốc đồ án</span><span>Người phụ trách</span><span>Trạng thái</span><span>Hạn hoàn thành</span></div>
                    {view === 'list' ? (
                      <ul>{sortedItems.map(task => <TaskRow key={task.id} task={task} observedAt={observedAt} routeBase={routeBase} milestones={milestones} listSearch={params.toString()} onSelect={openTaskDetail} />)}</ul>
                    ) : (
                      statuses.filter(value => sortedItems.some(task => task.status === value)).map(value => (
                        <div key={value}>
                          <h2 className="ex-group-heading">{taskStatusLabel(value)} <span className="ex-muted">· {sortedItems.filter(task => task.status === value).length} việc</span></h2>
                          <ul>{sortedItems.filter(task => task.status === value).map(task => <TaskRow key={task.id} task={task} observedAt={observedAt} routeBase={routeBase} milestones={milestones} listSearch={params.toString()} onSelect={openTaskDetail} />)}</ul>
                        </div>
                      ))
                    )}
                  </>
                )}
              </>
            )}
            {data.totalPages > 1 && (
              <ExPagination page={page} pages={data.totalPages} total={data.totalCount} onPage={nextPage => { const next = new URLSearchParams(params); next.set('page', String(nextPage)); setParams(next) }} />
            )}
          </>
        )}
      </section>

      {toast && (
        <div className={`task-board-toast task-board-toast--${toast.tone}`} role="status" aria-live="polite">
          <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
            {toast.tone === 'success' ? 'check_circle' : toast.tone === 'error' ? 'error' : toast.tone === 'warning' ? 'info' : 'sync'}
          </span>
          <span className="task-board-toast-msg">{toast.message}</span>
          {toast.action && (
            <button type="button" className="task-board-toast-action" onClick={toast.action.onClick}>
              {toast.action.label}
            </button>
          )}
          <button type="button" className="task-board-toast-close" aria-label="Đóng thông báo" onClick={dismissToast}>
            <ExIcon name="close" />
          </button>
        </div>
      )}

      {undoDeletedTask && (
        <UndoableToast
          key={`undo-${undoDeletedTask.id}`}
          message={`Đã xóa "${undoDeletedTask.title}".`}
          durationMs={5000}
          onExpire={() => setUndoDeletedTask(null)}
          onUndo={async () => {
            const target = undoDeletedTask
            setUndoDeletedTask(null)
            try {
              await services.task.restoreTask(target.id)
              refresh()
              showToast({ message: `Đã khôi phục công việc "${target.title}".`, tone: 'success' }, 3500)
            } catch (err) {
              showToast({ message: executionError(err, 'khôi phục công việc'), tone: 'error' }, 5000)
            }
          }}
        />
      )}

      {modalTaskId && (
        <TaskDetailModal
          key={`${project.id}:${modalTaskId}`}
          taskId={modalTaskId}
          onClose={closeTaskDetail}
          onTaskUpdated={refresh}
          onTaskDeleted={(deleted) => setUndoDeletedTask(deleted)}
        />
      )}
      {pendingTransition && (
        <Modal
          open
          busy={savingModalStatus}
          title={`Chuyển "${pendingTransition.task.title}" sang ${taskStatusLabel(pendingTransition.targetStatus)}`}
          description={pendingTransition.targetStatus === 'BLOCKED'
            ? 'Trạng thái Đang vướng mắc yêu cầu nêu rõ lý do tối thiểu 15 ký tự để nhóm và giảng viên nắm được điểm nghẽn.'
            : 'Vui lòng nêu lý do mở lại hoặc thay đổi trạng thái công việc đã đóng để lưu lịch sử kiểm toán.'}
          onClose={() => { setPendingTransition(null); setTransitionReason(''); setTransitionError('') }}
        >
          <form
            className="space-y-3"
            onSubmit={e => {
              e.preventDefault()
              if (pendingTransition.targetStatus === 'BLOCKED' && trimmedTransitionReason.length < 15) {
                setTransitionError('Cần nhập lý do vướng mắc tối thiểu 15 ký tự.')
                return
              }
              if (!trimmedTransitionReason) {
                setTransitionError('Vui lòng nhập lý do thay đổi trạng thái.')
                return
              }
              setTransitionError('')
              void performTaskStatusTransition(pendingTransition.task, pendingTransition.targetStatus, trimmedTransitionReason)
            }}
          >
            {pendingTransition.targetStatus === 'BLOCKED' && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-ink-muted">Gợi ý nhanh (chọn để điền sẵn):</p>
                <div className="flex flex-wrap gap-1.5">
                  {BLOCKER_REASON_PRESETS.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      disabled={savingModalStatus}
                      onClick={() => { setTransitionReason(preset); setTransitionError('') }}
                      className="rounded-full border border-hairline bg-canvas px-2.5 py-1 text-left text-xs text-ink-soft transition-colors hover:border-primary hover:bg-primary-subtle hover:text-primary"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <label className="block text-sm font-medium text-ink">
              <span className="flex items-center justify-between gap-2">
                <span>Lý do thay đổi *</span>
                {pendingTransition.targetStatus === 'BLOCKED' && (
                  <span className={`text-xs font-semibold tabular-nums ${blockerReasonRemaining === 0 ? 'text-status-success-text' : 'text-ink-muted'}`}>
                    {trimmedTransitionReason.length}/15 ký tự
                  </span>
                )}
              </span>
              <textarea
                autoFocus
                rows={3}
                maxLength={1000}
                value={transitionReason}
                disabled={savingModalStatus}
                onChange={e => { setTransitionReason(e.target.value); if (transitionError) setTransitionError('') }}
                onKeyDown={e => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.currentTarget.form?.requestSubmit()
                  }
                }}
                placeholder={pendingTransition.targetStatus === 'BLOCKED' ? 'Mô tả cụ thể vướng mắc (tối thiểu 15 ký tự)...' : 'Nhập lý do thay đổi trạng thái...'}
                className="mt-1 w-full rounded-lg border border-hairline bg-card p-2.5 text-sm text-ink"
              />
            </label>
            {transitionError && <p role="alert" className="ex-notice ex-notice-error">{transitionError}</p>}
            <div className="ex-form-footer">
              <button type="button" className="ex-button" disabled={savingModalStatus} onClick={() => { setPendingTransition(null); setTransitionReason(''); setTransitionError('') }}>Hủy</button>
              <button type="submit" className="ex-button ex-button-primary" disabled={savingModalStatus || (pendingTransition.targetStatus === 'BLOCKED' && trimmedTransitionReason.length < 15)}>
                {savingModalStatus ? 'Đang lưu…' : 'Xác nhận chuyển'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </ExecutionPage>
  )
}

function TaskRow({ task, observedAt, routeBase, milestones, listSearch, onSelect }: {
  task: TaskDto; observedAt: number; routeBase: string; milestones: MilestoneDto[]; listSearch: string; onSelect?: (id: number) => void
}) {
  const overdue = isOverdue({ ...task, assignees: [] }, observedAt)
  return (
    <li>
      <Link
        className="ex-task-row"
        to={`${routeBase}/tasks/${task.id}`}
        state={{ taskListSearch: listSearch }}
        onClick={e => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return
          if (onSelect) {
            e.preventDefault()
            onSelect(task.id)
          }
        }}
      >
        <span className="ex-task-title">
          <ExIcon name={task.status === 'DONE' ? 'check_circle' : task.status === 'BLOCKED' ? 'pause_circle' : 'radio_button_unchecked'} />
          <div>
            <strong>{task.title}</strong>
            <small>{milestones.find(item => item.id === task.milestoneId)?.title || 'Công việc của đồ án'} · Ưu tiên {priorityLabels[task.priority ?? '']?.toLowerCase() ?? 'chưa chọn'}</small>
          </div>
        </span>
        <span className="ex-task-assignee flex items-center gap-2">
          {task.assignees.length > 0 ? (
            <>
              <span className="flex items-center -space-x-1 shrink-0">
                {task.assignees.slice(0, 2).map(person => (
                  <Avatar key={person.userId} name={person.userFullName} title={person.userFullName} size="xs" shape="circle" />
                ))}
              </span>
              <span className="truncate">{task.assignees.map(person => person.userFullName).join(', ')}</span>
            </>
          ) : (
            <span className="text-ink-muted italic">Chưa phân công</span>
          )}
        </span>
        <span className="ex-task-status">
          <span className={`ex-badge ex-badge-${task.status}`}>{taskStatusLabel(task.status)}</span>
        </span>
        <span className={`ex-task-date ${overdue ? 'is-overdue' : ''}`}>
          {dateLabel(task.dueAt)}
          {overdue && <small>Quá hạn</small>}
        </span>
      </Link>
    </li>
  )
}
