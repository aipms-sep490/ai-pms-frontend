import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams, useLocation, useNavigate } from 'react-router-dom'
import { Avatar } from '../../../components/ui/Avatar'
import type { FilterChipItem } from '../../../components/ui/FilterChips'
import { Modal } from '../../../components/ui/Modal'
import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { ExIcon, ExPagination, ExState } from '../../execution/execution-ui'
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
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false)
  const [searchDraft, setSearchDraft] = useState(search)
  const [openQuickMenuTaskId, setOpenQuickMenuTaskId] = useState<number | null>(null)
  const dragActive = useRef(false)
  const dragResetTimerRef = useRef<number | null>(null)
  const draggingTaskIdRef = useRef<number | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const searchDebounceRef = useRef<number | null>(null)

  useEffect(() => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current)
      searchDebounceRef.current = null
    }
    setSearchDraft(search)
  }, [search])

  useEffect(() => () => {
    if (searchDebounceRef.current !== null) window.clearTimeout(searchDebounceRef.current)
  }, [])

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

  const cancelPendingSearch = () => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current)
      searchDebounceRef.current = null
    }
  }

  const setView = (nextView: TaskViewMode) => {
    cancelPendingSearch()
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('page')
      if (nextView === 'board') next.delete('view')
      else next.set('view', nextView)
      return next
    })
  }

  const openTaskDetail = (id: number) => {
    cancelPendingSearch()
    setOpenQuickMenuTaskId(null)
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('taskDetail', String(id))
      return next
    })
  }

  const closeTaskDetail = () => {
    cancelPendingSearch()
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('taskDetail')
      return next
    })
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
    cancelPendingSearch()
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('page')
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    })
  }

  function handleSearchInput(raw: string) {
    setSearchDraft(raw)
    cancelPendingSearch()
    searchDebounceRef.current = window.setTimeout(() => {
      const trimmed = raw.trim()
      setParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete('page')
        if (trimmed) next.set('search', trimmed)
        else next.delete('search')
        return next
      }, { replace: true })
      searchDebounceRef.current = null
    }, 120)
  }

  function clearAllFilters() {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current)
      searchDebounceRef.current = null
    }
    setSearchDraft('')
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
  const pageNonCancelledItems = pageItems.filter(item => item.status !== 'CANCELLED')
  const totalNonCancelledCount = canUseBoardSummary && summaryMap
    ? (summaryMap.TODO ?? 0) + (summaryMap.IN_PROGRESS ?? 0) + (summaryMap.BLOCKED ?? 0) + (summaryMap.IN_REVIEW ?? 0) + (summaryMap.DONE ?? 0)
    : (data ? pageNonCancelledItems.length : null)
  const inProgressCount = canUseBoardSummary && summaryMap
    ? (summaryMap.IN_PROGRESS ?? 0) + (summaryMap.IN_REVIEW ?? 0)
    : pageItems.filter(item => item.status === 'IN_PROGRESS' || item.status === 'IN_REVIEW').length
  const blockedCount = canUseBoardSummary && summaryMap
    ? (summaryMap.BLOCKED ?? 0)
    : pageItems.filter(item => item.status === 'BLOCKED').length
  const overdueCount = pageItems.filter(item => item.status !== 'BLOCKED' && isOverdue({ ...item, assignees: [] }, observedAt)).length
  const isPageScopedStats = Boolean(!canUseBoardSummary && data && data.totalPages > 1)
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
  const compactMajorLabel = (major: { majorCode?: string | null; majorName: string }) => {
    const code = (major.majorCode ?? '').trim().toUpperCase()
    const name = major.majorName.trim()
    if (code === 'SE' || code === 'IT' || code === 'CNTT' || /công nghệ thông tin|kỹ thuật phần mềm/i.test(name)) return 'CNTT'
    if (code === 'MKT' || code === 'DM' || /marketing/i.test(name)) return 'Marketing'
    return code || name
  }

  return (
    <div className="workspace-page workspace-flat workspace-page--wide execution-page space-y-2.5">
      {/* BAR 1: Linear-style Primary Header Bar (Title + Inline Stats + View Switcher + Governance & Primary CTA) */}
      <header className="ws-linear-bar" aria-label="Thanh tiêu đề công việc">
        <div className="ws-linear-bar__group">
          <h1 className="ws-h1">Công việc</h1>
          {project.code && <span className="ws-page-header__pill font-mono">{project.code}</span>}
          {view !== 'sprint' && (
            <span className="ws-page-header__pill" title={totalNonCancelledCount !== null ? `Đang thực hiện: ${inProgressCount}` : undefined}>
              {totalNonCancelledCount === null ? (
                <span>{initialLoading ? 'Đang tải…' : '—'}</span>
              ) : (
                <>
                  <span>
                    {doneCount}/{totalNonCancelledCount} xong{isPageScopedStats ? ' (trang này)' : ''}
                  </span>
                  {blockedCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-status-error-text">{blockedCount} bị chặn</span>
                    </>
                  )}
                  {!canUseBoardSummary && overdueCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-status-warning-text">{overdueCount} quá hạn</span>
                    </>
                  )}
                </>
              )}
            </span>
          )}
          {view !== 'sprint' && data && (
            <span className="hidden xl:inline text-xs text-ink-muted tabular-nums">
              Tổng số công việc: <strong className="text-ink">{data.totalCount}</strong>
            </span>
          )}
          {access.readOnly && (
            <span className="ws-page-header__pill">Bảng công việc chỉ xem</span>
          )}
        </div>

        <div className="ws-linear-bar__group">
          <div className="ws-toolbar__segments" role="group" aria-label="Cách hiển thị">
            <button type="button" className="ws-toolbar__segment" aria-pressed={view === 'board'} onClick={() => setView('board')}>
              <ExIcon name="view_kanban" />
              <span>Bảng Kanban</span>
            </button>
            <button type="button" className="ws-toolbar__segment" aria-pressed={view === 'list'} onClick={() => setView('list')}>
              <ExIcon name="format_list_bulleted" />
              <span>Danh sách</span>
            </button>
            <button type="button" className="ws-toolbar__segment" aria-pressed={view === 'status'} onClick={() => setView('status')}>
              <ExIcon name="view_agenda" />
              <span>Theo trạng thái</span>
            </button>
            {env.jiraSprintEnabled && (
              <button type="button" className="ws-toolbar__segment" aria-pressed={view === 'sprint'} onClick={() => setView('sprint')}>
                <ExIcon name="sprint" />
                <span>Kế hoạch Sprint</span>
              </button>
            )}
          </div>

          {showLeaderBar ? (
            <section aria-label="Điều phối công việc" className="ws-linear-bar__group">
              {view !== 'sprint' && (
                <button
                  type="button"
                  aria-pressed={status === 'BLOCKED'}
                  aria-label={status === 'BLOCKED' ? 'Hiện mọi trạng thái' : 'Lọc việc bị chặn'}
                  title={status === 'BLOCKED' ? 'Hiện mọi trạng thái' : 'Lọc việc bị chặn'}
                  className="ws-icon-btn ws-icon-btn--bordered"
                  onClick={() => updateParam('status', status === 'BLOCKED' ? '' : 'BLOCKED')}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">report_problem</span>
                </button>
              )}
              <Link
                className="ws-icon-btn ws-icon-btn--bordered"
                to={`${routeBase}/milestones`}
                aria-label="Quản lý mốc"
                title="Quản lý mốc"
              >
                <span className="material-symbols-outlined" aria-hidden="true">flag</span>
              </Link>
              {canCreate && (
                <button
                  ref={createRef}
                  type="button"
                  className="inline-flex h-8.5 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                  onClick={() => { setCreating(true); setCreated(false) }}
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                  <span>Tạo công việc</span>
                </button>
              )}
            </section>
          ) : canCreate ? (
            <button
              ref={createRef}
              type="button"
              className="inline-flex h-8.5 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
              onClick={() => { setCreating(true); setCreated(false) }}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
              <span>Tạo công việc</span>
            </button>
          ) : null}

          {view === 'board' && (
            <button
              type="button"
              className={`ws-icon-btn ws-icon-btn--bordered ${showCancelledColumn || status === 'CANCELLED' ? 'is-active' : ''}`}
              aria-pressed={showCancelledColumn || status === 'CANCELLED'}
              aria-label={showCancelledColumn || status === 'CANCELLED' ? 'Ẩn việc đã hủy' : `Hiện việc đã hủy (${cancelledCount})`}
              title={showCancelledColumn || status === 'CANCELLED' ? 'Ẩn cột việc đã hủy' : `Hiện cột việc đã hủy (${cancelledCount})`}
              onClick={() => setShowCancelledColumn(prev => !prev)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {showCancelledColumn || status === 'CANCELLED' ? 'visibility_off' : 'visibility'}
              </span>
            </button>
          )}
          <button
            type="button"
            className={`ws-icon-btn ws-icon-btn--bordered ${loading && data ? 'task-refresh-spinning' : ''}`}
            onClick={refreshAll}
            disabled={loading}
            aria-label="Cập nhật danh sách công việc"
            title="Cập nhật"
          >
            <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
          </button>
        </div>
      </header>

      {/* BAR 2: Single-Row Search + 1-Tap Major Pill + Scope + Single-Chevron Selects + Weekly Focus */}
      {view !== 'sprint' && (
        <div className="ws-linear-bar ws-linear-bar--filters" role="region" aria-label="Bộ lọc công việc">
          <div className="ws-linear-search">
            <span className="material-symbols-outlined ws-linear-search__icon" aria-hidden="true">search</span>
            <input
              type="search"
              aria-label="Tìm công việc"
              value={searchDraft}
              placeholder="Tìm theo tên công việc…"
              onChange={(e) => handleSearchInput(e.target.value)}
            />
          </div>

          {access.actor === 'student' && currentUserId && (
            <div className="ws-toolbar__segments" role="group" aria-label="Phạm vi công việc">
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={assigneeUserId === currentUserId}
                onClick={() => updateParam('assignee', String(currentUserId))}
              >
                Việc của tôi
              </button>
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={!assigneeUserId}
                onClick={() => updateParam('assignee', '')}
              >
                Cả nhóm
              </button>
            </div>
          )}

          {showMajorFilter && (
            <div className="ws-toolbar__segments" role="group" aria-label="Lọc theo chuyên ngành">
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={!majorId}
                onClick={() => updateParam('major', '')}
              >
                Tất cả
              </button>
              {project.majors.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ws-toolbar__segment"
                  aria-pressed={majorId === item.majorId}
                  onClick={() => updateParam('major', majorId === item.majorId ? '' : String(item.majorId))}
                >
                  {compactMajorLabel(item)}
                </button>
              ))}
            </div>
          )}

          <select
            aria-label="Trạng thái"
            className="ws-linear-select"
            value={status}
            onChange={(e) => updateParam('status', e.target.value)}
          >
            <option value="">Mọi trạng thái</option>
            {statuses.map(value => <option key={value} value={value}>{taskStatusLabel(value)}</option>)}
          </select>

          {members.length > 0 && (
            <select
              aria-label="Người phụ trách"
              className="ws-linear-select"
              value={String(assigneeUserId ?? '')}
              onChange={(e) => updateParam('assignee', e.target.value)}
            >
              <option value="">Mọi thành viên</option>
              {members.map(member => <option key={member.userId} value={member.userId}>{member.fullName}</option>)}
            </select>
          )}

          <div className="ws-toolbar__end">
            <button
              type="button"
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                focusOnly
                  ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                  : 'border-hairline bg-card text-ink-soft hover:border-primary hover:text-primary'
              }`}
              aria-pressed={focusOnly}
              onClick={() => updateParam('focus', focusOnly ? '' : 'true')}
              title="Lọc công việc Trọng tâm tuần"
            >
              <span className={`material-symbols-outlined text-[15px] ${focusOnly ? 'material-symbols-fill' : ''}`} aria-hidden="true">star</span>
              <span>Trọng tâm tuần ({weeklyFocus?.studentPinnedCount ?? 0}/{weeklyFocus?.studentLimit ?? 5})</span>
            </button>

            <button
              type="button"
              className="ws-icon-btn ws-icon-btn--bordered"
              aria-pressed={overdue}
              aria-label="Chỉ việc quá hạn"
              title="Chỉ việc quá hạn"
              onClick={() => updateParam('overdue', overdue ? '' : 'true')}
            >
              <span className="material-symbols-outlined" aria-hidden="true">schedule</span>
            </button>

            <button
              type="button"
              className="ws-icon-btn ws-icon-btn--bordered"
              aria-expanded={moreFiltersOpen}
              aria-label="Bộ lọc nâng cao (Mốc, Ưu tiên, Sắp xếp)"
              title="Mốc đồ án, Ưu tiên & Sắp xếp"
              onClick={() => setMoreFiltersOpen(prev => !prev)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">tune</span>
              {(advancedActiveCount > 0 || sortBy !== 'default') && (
                <span className="ws-icon-btn__badge" aria-hidden="true">
                  {advancedActiveCount + (sortBy !== 'default' ? 1 : 0)}
                </span>
              )}
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                className="ws-icon-btn ws-icon-btn--bordered"
                aria-label="Xóa bộ lọc"
                title="Xóa tất cả bộ lọc"
                onClick={clearAllFilters}
              >
                <span className="material-symbols-outlined" aria-hidden="true">filter_alt_off</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Optional compact drawer row when user clicks Tune icon */}
      {view !== 'sprint' && moreFiltersOpen && (
        <div className="ws-linear-bar ws-linear-bar--filters bg-canvas/70">
          <select aria-label="Mốc đồ án" className="ws-linear-select" value={String(milestoneId ?? '')} onChange={(e) => updateParam('milestone', e.target.value)}>
            <option value="">Tất cả mốc</option>
            {milestones.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
          <select aria-label="Mức ưu tiên" className="ws-linear-select" value={priority} onChange={(e) => updateParam('priority', e.target.value)}>
            <option value="">Mọi ưu tiên</option>
            {Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {showMajorFilter && (
            <select
              aria-label="Vai trò chuyên ngành"
              className="ws-linear-select"
              value={disciplineRole ?? ''}
              onChange={(e) => updateParam('role', e.target.value)}
            >
              <option value="">Mọi vai trò ngành</option>
              {disciplineRoles.map(role => (
                <option key={role} value={role}>{disciplineRoleLabels[role] ?? role}</option>
              ))}
            </select>
          )}
          <select aria-label="Sắp xếp" className="ws-linear-select" value={sortBy} onChange={(e) => setSortBy(e.target.value as TaskSortMode)}>
            <option value="default">Sắp xếp: Mặc định</option>
            <option value="due_asc">Hạn gần nhất</option>
            <option value="priority_desc">Ưu tiên cao nhất</option>
            <option value="updated_desc">Mới cập nhật</option>
          </select>
          {assigneeUserId && assigneeUserId !== currentUserId && activeMember && (
            <span className="ws-page-header__pill">
              Phụ trách: {activeMember.fullName}
            </span>
          )}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              {activeChips.map(chip => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => updateParam(chip.id, '')}
                  className="ws-page-header__pill border-primary/25 bg-primary-subtle text-primary cursor-pointer"
                  title={`Bỏ lọc ${chip.label}`}
                >
                  <span>{chip.label}: {chip.value}</span>
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">close</span>
                </button>
              ))}
            </div>
          )}
        </div>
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

      <section className="ws-section-flat task-board-panel" aria-label="Danh sách công việc">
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
                                                <span className={`material-symbols-outlined text-[15px] ${wf ? 'material-symbols-fill' : ''}`} aria-hidden="true">star</span>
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
    </div>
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
