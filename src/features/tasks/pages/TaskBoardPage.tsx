import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams, useLocation, useNavigate } from 'react-router-dom'
import { Avatar } from '../../../components/ui/Avatar'
import type { FilterChipItem } from '../../../components/ui/FilterChips'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { InstantTooltip } from '../../../components/ui/InstantTooltip'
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
import { humanizeDisciplineTag } from '../../../utils/projectDisplayTitle'
import { humanizeTaskChip, resolveTaskDisplayIdentity, safeOwnString } from '../task-display-utils'
import './task-board.css'

const primaryBoardStatuses: BackendTaskStatus[] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'DONE']
const statuses: BackendTaskStatus[] = [...primaryBoardStatuses, 'CANCELLED']
const disciplineRoles = ['PRIMARY', 'SUPPORTING'] as const
const disciplineRoleLabels: Record<string, string> = { PRIMARY: 'Ngành chính', SUPPORTING: 'Ngành phối hợp' }
const priorityWeight: Record<string, number> = { CRITICAL: 4, URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 }
const COLUMN_DEFAULT_LIMIT = 12
const positiveId = (value: string | null) => { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : undefined }

const BLOCKER_REASON_PRESETS = [
  'Đang chờ đầu ra từ thành viên hoặc ngành liên quan để tiếp tục.',
  'Cần làm rõ yêu cầu kỹ thuật hoặc phạm vi với giảng viên hướng dẫn.',
  'Đang gặp lỗi môi trường / tích hợp kỹ thuật cần hỗ trợ tháo gỡ.',
]

const TASK_DND_MIME = 'application/x-aipms-task'
const COLUMN_DND_MIME = 'application/x-aipms-board-column'

function columnOrderStorageKey(projectId: number): string {
  return `aipms.taskboard.colOrder.${projectId}`
}

function normalizeColumnOrder(raw: unknown): BackendTaskStatus[] {
  if (!Array.isArray(raw)) return [...statuses]
  const seen = new Set<BackendTaskStatus>()
  const valid: BackendTaskStatus[] = []
  for (const entry of raw) {
    if (typeof entry === 'string' && statuses.includes(entry as BackendTaskStatus)) {
      const col = entry as BackendTaskStatus
      if (!seen.has(col)) {
        seen.add(col)
        valid.push(col)
      }
    }
  }
  for (const fallback of statuses) {
    if (!seen.has(fallback)) valid.push(fallback)
  }
  return valid
}

function readStoredColumnOrder(projectId: number): BackendTaskStatus[] {
  try {
    const stored = window.localStorage.getItem(columnOrderStorageKey(projectId))
    if (!stored) return [...statuses]
    return normalizeColumnOrder(JSON.parse(stored))
  } catch {
    return [...statuses]
  }
}

function writeStoredColumnOrder(projectId: number, order: BackendTaskStatus[]): void {
  try {
    const isDefault = order.length === statuses.length && order.every((col, idx) => col === statuses[idx])
    if (isDefault) {
      window.localStorage.removeItem(columnOrderStorageKey(projectId))
    } else {
      window.localStorage.setItem(columnOrderStorageKey(projectId), JSON.stringify(order))
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function moveColumnInOrder(
  order: BackendTaskStatus[],
  source: BackendTaskStatus,
  target: BackendTaskStatus,
): BackendTaskStatus[] {
  if (source === target) return order
  const fromIndex = order.indexOf(source)
  const toIndex = order.indexOf(target)
  if (fromIndex === -1 || toIndex === -1) return order
  const next = [...order]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}

function hasDataTransferMime(event: React.DragEvent | undefined, mime: string): boolean {
  const types = event?.dataTransfer?.types
  return Boolean(types && Array.from(types).includes(mime))
}

type TaskViewMode = 'board' | 'list' | 'status' | 'sprint'
type TaskSortMode = 'default' | 'due_asc' | 'priority_desc' | 'updated_desc'
type ToastTone = 'info' | 'success' | 'error' | 'warning'
interface BoardToast {
  message: string
  tone: ToastTone
  action?: { label: string; onClick: () => void }
}

const SORT_LABELS: Record<TaskSortMode, string> = {
  default: 'Mặc định',
  due_asc: 'Hạn gần nhất',
  priority_desc: 'Ưu tiên cao nhất',
  updated_desc: 'Mới cập nhật',
}

function compactPriorityDisplay(priority?: string | null): { code: string; label: string; shortLabel: string } | null {
  const normalized = (priority ?? '').trim().toUpperCase()
  if (!normalized) return null
  if (normalized === 'CRITICAL' || normalized === 'URGENT') return { code: 'CRITICAL', label: 'Khẩn cấp', shortLabel: 'Khẩn' }
  if (normalized === 'HIGH') return { code: 'HIGH', label: 'Cao', shortLabel: 'Cao' }
  if (normalized === 'MEDIUM') return { code: 'MEDIUM', label: 'Bình thường', shortLabel: 'Bình thường' }
  if (normalized === 'LOW') return { code: 'LOW', label: 'Thấp', shortLabel: 'Thấp' }
  const fallback = safeOwnString(priorityLabels, normalized) ?? normalized
  return { code: 'NONE', label: fallback, shortLabel: fallback }
}

function collectTaskChips(task: TaskDto): Array<{ key: string; label: string; tone: 'se' | 'mkt' | 'integration' | 'neutral' }> {
  const seen = new Set<string>()
  const result: Array<{ key: string; label: string; tone: 'se' | 'mkt' | 'integration' | 'neutral' }> = []
  const pushRaw = (raw?: string | null) => {
    const cleaned = (raw ?? '').trim()
    if (!cleaned) return
    const chip = humanizeTaskChip(cleaned)
    const dedupeKey = chip.label.toLowerCase()
    if (seen.has(dedupeKey)) return
    seen.add(dedupeKey)
    result.push({ key: `${cleaned}:${dedupeKey}`, ...chip })
  }
  pushRaw(task.taskCategory)
  for (const label of task.labels ?? []) pushRaw(label)
  return result
}

function githubStatusIcon(status: string): string {
  switch (status) {
    case 'TODO': return 'radio_button_unchecked'
    case 'IN_PROGRESS': return 'timelapse'
    case 'BLOCKED': return 'error_outline'
    case 'IN_REVIEW': return 'pending'
    case 'DONE': return 'check_circle'
    case 'CANCELLED': return 'cancel'
    default: return 'radio_button_unchecked'
  }
}

function readOnlyLockReason(projectStatus: string | null | undefined, actor: string): string {
  const normalized = (projectStatus ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  if (normalized === 'FINALSUBMISSION') {
    return 'Đồ án đang ở giai đoạn Bàn giao cuối kỳ nên hệ thống khóa thay đổi trạng thái công việc để bảo toàn dữ liệu đánh giá. Bạn vẫn có thể kéo thả sắp xếp lại thứ tự cột trên bảng.'
  }
  if (normalized === 'COMPLETED' || normalized === 'ARCHIVED') {
    return 'Đồ án đã hoàn tất hoặc lưu trữ — trạng thái công việc ở chế độ chỉ xem; bạn vẫn có thể sắp xếp lại thứ tự cột.'
  }
  if (actor !== 'student') {
    return 'Tài khoản hiện tại chỉ có quyền xem trạng thái công việc của đồ án này; bạn vẫn có thể sắp xếp lại thứ tự cột.'
  }
  return 'Bảng công việc đang ở chế độ chỉ xem — không thể kéo thả thay đổi trạng thái công việc, nhưng vẫn có thể sắp xếp lại thứ tự cột.'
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
  const filterPopoverId = useId()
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
  const [columnOrder, setColumnOrder] = useState<BackendTaskStatus[]>(() => readStoredColumnOrder(project.id))
  const [draggingColumn, setDraggingColumn] = useState<BackendTaskStatus | null>(null)
  const [dragOverColumnOrder, setDragOverColumnOrder] = useState<BackendTaskStatus | null>(null)
  const [columnAnnouncement, setColumnAnnouncement] = useState('')
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false)
  const [expandedColumns, setExpandedColumns] = useState<Partial<Record<BackendTaskStatus, boolean>>>({})
  const [searchDraft, setSearchDraft] = useState(search)
  const [openQuickMenuTaskId, setOpenQuickMenuTaskId] = useState<number | null>(null)
  const [openColReorderMenu, setOpenColReorderMenu] = useState<BackendTaskStatus | null>(null)
  const filterAnchorRef = useRef<HTMLDivElement | null>(null)
  const filterTriggerRef = useRef<HTMLButtonElement | null>(null)
  const filterPopoverRef = useRef<HTMLDivElement | null>(null)
  const colGripRefs = useRef<Partial<Record<BackendTaskStatus, HTMLButtonElement | null>>>({})
  const columnOrderProjectRef = useRef<number>(project.id)
  const draggingColumnRef = useRef<BackendTaskStatus | null>(null)
  const dragActive = useRef(false)
  const dragResetTimerRef = useRef<number | null>(null)
  const draggingTaskIdRef = useRef<number | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const searchDebounceRef = useRef<number | null>(null)

  const resetAllDragState = () => {
    draggingTaskIdRef.current = null
    draggingColumnRef.current = null
    setDraggingTaskId(null)
    setDraggingColumn(null)
    setDragOverColumn(null)
    setDragOverColumnOrder(null)
    clearDragActiveSoon()
  }

  useEffect(() => {
    setExpandedColumns({})
    setOpenColReorderMenu(null)
    if (columnOrderProjectRef.current !== project.id) {
      columnOrderProjectRef.current = project.id
      setColumnOrder(readStoredColumnOrder(project.id))
    }
    draggingTaskIdRef.current = null
    draggingColumnRef.current = null
    setDraggingTaskId(null)
    setDraggingColumn(null)
    setDragOverColumn(null)
    setDragOverColumnOrder(null)
  }, [project.id])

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

  const closeFilterPopover = (restoreFocus = false) => {
    setFilterPopoverOpen(false)
    if (restoreFocus) {
      window.requestAnimationFrame(() => filterTriggerRef.current?.focus())
    }
  }

  useEffect(() => {
    if (!filterPopoverOpen) return
    const popover = filterPopoverRef.current
    const focusables = () => Array.from(
      popover?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    ).filter(el => el.offsetParent !== null || el === document.activeElement)

    const initialTargets = focusables()
    ;(initialTargets[0] ?? popover)?.focus()

    const handleOutside = (event: MouseEvent) => {
      if (!filterAnchorRef.current?.contains(event.target as Node)) {
        setFilterPopoverOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeFilterPopover(true)
        return
      }
      if (event.key === 'Tab' && popover) {
        const items = focusables()
        if (!items.length) {
          event.preventDefault()
          popover.focus()
          return
        }
        const first = items[0]
        const last = items[items.length - 1]
        const active = document.activeElement as HTMLElement | null
        if (!active || !popover.contains(active)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        } else if (event.shiftKey && active === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && active === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [filterPopoverOpen])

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
    setFilterPopoverOpen(false)
    setOpenColReorderMenu(null)
    setOpenQuickMenuTaskId(null)
    resetAllDragState()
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
    setOpenColReorderMenu(null)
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
    const handleGlobalDragCleanup = () => {
      draggingTaskIdRef.current = null
      draggingColumnRef.current = null
      setDraggingTaskId(null)
      setDraggingColumn(null)
      setDragOverColumn(null)
      setDragOverColumnOrder(null)
      clearDragActiveSoon()
    }
    window.addEventListener('dragend', handleGlobalDragCleanup)
    window.addEventListener('drop', handleGlobalDragCleanup)
    window.addEventListener('blur', handleGlobalDragCleanup)
    return () => {
      window.removeEventListener('dragend', handleGlobalDragCleanup)
      window.removeEventListener('drop', handleGlobalDragCleanup)
      window.removeEventListener('blur', handleGlobalDragCleanup)
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
      if (dragResetTimerRef.current !== null) window.clearTimeout(dragResetTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (openColReorderMenu === null) return
    const handleOutside = (event: MouseEvent) => {
      if (!(event.target as HTMLElement | null)?.closest('[data-col-reorder-root]')) {
        setOpenColReorderMenu(null)
      }
    }
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const colToFocus = openColReorderMenu
        setOpenColReorderMenu(null)
        window.requestAnimationFrame(() => colGripRefs.current[colToFocus]?.focus())
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [openColReorderMenu])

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
    // Keep target lane expanded if the moved task would otherwise fall below the 12-card cap.
    setExpandedColumns(prev => (prev[targetStatus] ? prev : { ...prev, [targetStatus]: true }))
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

  const resolveDraggedColumn = (event?: React.DragEvent): BackendTaskStatus | null => {
    const localCol = draggingColumnRef.current
    if (!localCol || !visibleBoardStatuses.includes(localCol)) return null
    const types = event?.dataTransfer?.types
    if (types && !Array.from(types).includes(COLUMN_DND_MIME)) return null
    return localCol
  }

  const reorderColumns = (sourceCol: BackendTaskStatus, targetCol: BackendTaskStatus) => {
    if (!visibleBoardStatuses.includes(sourceCol) || !visibleBoardStatuses.includes(targetCol)) return
    const next = moveColumnInOrder(columnOrder, sourceCol, targetCol)
    if (next === columnOrder) return
    setColumnOrder(next)
    writeStoredColumnOrder(project.id, next)
    const nextVisible = showCancelledColumn || status === 'CANCELLED'
      ? next
      : next.filter(col => col !== 'CANCELLED')
    const pos = nextVisible.indexOf(sourceCol) + 1
    if (pos > 0) {
      setColumnAnnouncement(`Đã chuyển cột ${taskStatusLabel(sourceCol)} sang vị trí ${pos}/${nextVisible.length}.`)
    }
  }

  const resetColumnOrder = (focusTarget: 'toolbar' | 'popover' | BackendTaskStatus = 'toolbar') => {
    const defaultOrder = [...statuses]
    setColumnOrder(defaultOrder)
    writeStoredColumnOrder(project.id, defaultOrder)
    setColumnAnnouncement('Đã đặt lại thứ tự cột mặc định.')
    showToast({ message: 'Đã đặt lại thứ tự cột mặc định.', tone: 'info' }, 2600)
    window.requestAnimationFrame(() => {
      if (focusTarget === 'toolbar') {
        filterTriggerRef.current?.focus()
      } else if (focusTarget === 'popover') {
        const popover = filterPopoverRef.current
        const firstEnabled = popover?.querySelector<HTMLElement>('button:not([disabled])')
        ;(firstEnabled ?? popover)?.focus()
      } else {
        colGripRefs.current[focusTarget]?.focus()
      }
    })
  }

  const handleColumnDrop = (sourceCol: BackendTaskStatus, targetCol: BackendTaskStatus) => {
    draggingColumnRef.current = null
    setDraggingColumn(null)
    setDragOverColumnOrder(null)
    if (sourceCol === targetCol) return
    reorderColumns(sourceCol, targetCol)
  }

  const handleDropOnColumn = (targetStatus: BackendTaskStatus, event?: React.DragEvent) => {
    setDragOverColumn(null)
    if (hasDataTransferMime(event, COLUMN_DND_MIME) && !hasDataTransferMime(event, TASK_DND_MIME)) {
      return
    }
    const transferredRaw = event?.dataTransfer?.getData?.(TASK_DND_MIME) || event?.dataTransfer?.getData?.('text/plain')
    const transferredId = transferredRaw ? Number(transferredRaw) : NaN
    const resolvedTaskId = draggingTaskIdRef.current ?? (Number.isSafeInteger(transferredId) && transferredId > 0 ? transferredId : null)
    draggingTaskIdRef.current = null
    setDraggingTaskId(null)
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
    cancelPendingSearch()
    setSearchDraft('')
    setShowCancelledColumn(false)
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
      const label = assigneeUserId === currentUserId ? 'Việc của tôi' : (m?.fullName ?? 'Đã chọn')
      chips.push({ id: 'assignee', label: 'Phụ trách', value: label })
    }
    if (milestoneId) {
      const ms = milestones.find(item => item.id === milestoneId)
      chips.push({ id: 'milestone', label: 'Mốc', value: ms?.title ?? `#${milestoneId}` })
    }
    if (priority) chips.push({ id: 'priority', label: 'Ưu tiên', value: priorityLabels[priority] ?? priority })
    if (overdue) chips.push({ id: 'overdue', label: 'Hạn', value: 'Chỉ việc quá hạn' })
    if (focusOnly) chips.push({ id: 'focus', label: 'Trọng tâm', value: 'Trọng tâm tuần này' })
    if (majorId) {
      const mj = project.majors.find(item => item.majorId === majorId)
      chips.push({ id: 'major', label: 'Chuyên ngành', value: mj ? compactMajorLabel(mj) : `#${majorId}` })
    }
    if (disciplineRole) chips.push({ id: 'role', label: 'Vai trò ngành', value: disciplineRoleLabels[disciplineRole] ?? disciplineRole })
    if (sortBy !== 'default') chips.push({ id: 'sort', label: 'Sắp xếp', value: SORT_LABELS[sortBy] })
    if (view === 'board' && showCancelledColumn && status !== 'CANCELLED') {
      chips.push({ id: 'cancelled', label: 'Hiển thị', value: 'Cột Đã hủy' })
    }
    return chips
  }, [search, status, assigneeUserId, currentUserId, members, milestoneId, milestones, priority, overdue, focusOnly, majorId, project.majors, disciplineRole, sortBy, view, showCancelledColumn])

  const popoverActiveCount =
    Number(Boolean(status)) +
    Number(Boolean(assigneeUserId)) +
    Number(Boolean(milestoneId)) +
    Number(Boolean(priority)) +
    Number(overdue) +
    Number(focusOnly) +
    (showMajorFilter ? Number(Boolean(majorId)) + Number(Boolean(disciplineRole)) : 0) +
    Number(sortBy !== 'default') +
    Number(view === 'board' && showCancelledColumn && status !== 'CANCELLED')

  const hasActiveFilters = activeChips.length > 0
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
    summaryMap && !search.trim() && !status && !priority && !assigneeUserId && !overdue && !focusOnly && !majorId && !disciplineRole
  )
  const activeScopedItems = focusOnly ? sortedItems : pageItems
  const pageNonCancelledItems = activeScopedItems.filter(item => item.status !== 'CANCELLED')
  const totalNonCancelledCount = canUseBoardSummary && summaryMap
    ? (summaryMap.TODO ?? 0) + (summaryMap.IN_PROGRESS ?? 0) + (summaryMap.BLOCKED ?? 0) + (summaryMap.IN_REVIEW ?? 0) + (summaryMap.DONE ?? 0)
    : (data ? pageNonCancelledItems.length : null)
  const inProgressCount = canUseBoardSummary && summaryMap
    ? (summaryMap.IN_PROGRESS ?? 0) + (summaryMap.IN_REVIEW ?? 0)
    : activeScopedItems.filter(item => item.status === 'IN_PROGRESS' || item.status === 'IN_REVIEW').length
  const blockedCount = canUseBoardSummary && summaryMap
    ? (summaryMap.BLOCKED ?? 0)
    : activeScopedItems.filter(item => item.status === 'BLOCKED').length
  const overdueCount = activeScopedItems.filter(item => item.status !== 'BLOCKED' && isOverdue({ ...item, assignees: [] }, observedAt)).length
  const isPageScopedStats = Boolean(!canUseBoardSummary && data && data.totalPages > 1)
  const doneCount = canUseBoardSummary && summaryMap
    ? (summaryMap.DONE ?? 0)
    : activeScopedItems.filter(item => item.status === 'DONE').length
  const cancelledCount = canUseBoardSummary && summaryMap
    ? (summaryMap.CANCELLED ?? 0)
    : activeScopedItems.filter(item => item.status === 'CANCELLED').length

  const visibleBoardStatuses = useMemo<BackendTaskStatus[]>(() => (
    showCancelledColumn || status === 'CANCELLED'
      ? columnOrder
      : columnOrder.filter(col => col !== 'CANCELLED')
  ), [columnOrder, showCancelledColumn, status])

  const isCustomColumnOrder = useMemo(
    () => columnOrder.some((col, idx) => col !== statuses[idx]),
    [columnOrder],
  )

  const moveColumnByStep = (col: BackendTaskStatus, delta: -1 | 1) => {
    const currentVisibleIndex = visibleBoardStatuses.indexOf(col)
    const targetVisibleIndex = currentVisibleIndex + delta
    if (currentVisibleIndex === -1 || targetVisibleIndex < 0 || targetVisibleIndex >= visibleBoardStatuses.length) return
    const targetCol = visibleBoardStatuses[targetVisibleIndex]
    reorderColumns(col, targetCol)
    window.requestAnimationFrame(() => {
      colGripRefs.current[col]?.focus()
    })
  }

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
  const isBoardRendered = view === 'board' && !initialLoading && !(error && !data) && Boolean(data) && sortedItems.length > 0

  useEffect(() => {
    if (!isBoardRendered) {
      draggingTaskIdRef.current = null
      draggingColumnRef.current = null
      setDraggingTaskId(null)
      setDraggingColumn(null)
      setDragOverColumn(null)
      setDragOverColumnOrder(null)
      setOpenColReorderMenu(null)
      clearDragActiveSoon()
    }
  }, [isBoardRendered])

  useEffect(() => {
    if (draggingColumn && !visibleBoardStatuses.includes(draggingColumn)) {
      draggingColumnRef.current = null
      setDraggingColumn(null)
      setDragOverColumnOrder(null)
    }
    if (openColReorderMenu && !visibleBoardStatuses.includes(openColReorderMenu)) {
      setOpenColReorderMenu(null)
    }
  }, [draggingColumn, openColReorderMenu, visibleBoardStatuses])
  const trimmedTransitionReason = transitionReason.trim()
  const blockerReasonRemaining = pendingTransition?.targetStatus === 'BLOCKED'
    ? Math.max(0, 15 - trimmedTransitionReason.length)
    : 0

  const showLeaderBar = !access.readOnly && access.canManageStructure

  function removeFilterChip(chipId: string) {
    if (chipId === 'sort') {
      setSortBy('default')
      return
    }
    if (chipId === 'cancelled') {
      setShowCancelledColumn(false)
      return
    }
    if (chipId === 'search') {
      setSearchDraft('')
    }
    updateParam(chipId, '')
  }

  return (
    <div className="workspace-page workspace-flat workspace-page--wide execution-page tb-page">
      {/* Row 1: Single Sleek Frameless Command Header */}
      <header className="tb-cmd-bar" aria-label="Thanh tiêu đề công việc">
        <div className="tb-cmd-left">
          <h1 className="ui-canvas-header__title tb-cmd-title">Bảng công việc</h1>

          {view !== 'sprint' && (
            <span
              className="tb-progress-pill"
              title={totalNonCancelledCount !== null ? `Đang thực hiện: ${inProgressCount}` : undefined}
            >
              <span className="tb-progress-pill__dot" aria-hidden="true" />
              {totalNonCancelledCount === null ? (
                <span>{initialLoading ? 'Đang tải…' : '—'}</span>
              ) : (
                <>
                  <span>
                    {doneCount}/{totalNonCancelledCount} hoàn thành{isPageScopedStats ? ' (trang này)' : ''}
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

          <div className="tb-view-switcher" role="group" aria-label="Cách hiển thị">
            <button
              type="button"
              className="tb-view-tab"
              aria-label="Bảng Kanban"
              aria-pressed={view === 'board'}
              onClick={() => setView('board')}
            >
              Bảng
            </button>
            <button
              type="button"
              className="tb-view-tab"
              aria-label="Danh sách"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              Danh sách
            </button>
            <button
              type="button"
              className="tb-view-tab"
              aria-label="Theo trạng thái"
              aria-pressed={view === 'status'}
              onClick={() => setView('status')}
            >
              Trạng thái
            </button>
            {env.jiraSprintEnabled && (
              <button
                type="button"
                className="tb-view-tab"
                aria-label="Kế hoạch Sprint"
                aria-pressed={view === 'sprint'}
                onClick={() => setView('sprint')}
              >
                Sprint
              </button>
            )}
          </div>
        </div>

        <div className="tb-cmd-right">
          {view !== 'sprint' && (
            <>
              <div className="tb-search-pill">
                <span className="material-symbols-outlined tb-search-pill__icon" aria-hidden="true">search</span>
                <input
                  type="search"
                  aria-label="Tìm công việc"
                  value={searchDraft}
                  placeholder="Tìm công việc…"
                  onChange={(e) => handleSearchInput(e.target.value)}
                />
                {searchDraft && (
                  <button
                    type="button"
                    className="tb-search-pill__clear"
                    aria-label="Xóa từ khóa tìm kiếm"
                    onClick={() => handleSearchInput('')}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">close</span>
                  </button>
                )}
              </div>

              <div className="tb-filter-anchor" ref={filterAnchorRef}>
                <button
                  ref={filterTriggerRef}
                  type="button"
                  className={`tb-filter-trigger ${popoverActiveCount > 0 ? 'has-filters' : ''}`}
                  aria-expanded={filterPopoverOpen}
                  aria-haspopup="dialog"
                  aria-controls={filterPopoverId}
                  onClick={() => setFilterPopoverOpen(open => !open)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">tune</span>
                  <span>Bộ lọc</span>
                  {popoverActiveCount > 0 && (
                    <span className="tb-filter-badge" aria-label={`${popoverActiveCount} bộ lọc đang bật`}>
                      {popoverActiveCount}
                    </span>
                  )}
                </button>

                {filterPopoverOpen && (
                  <div
                    ref={filterPopoverRef}
                    id={filterPopoverId}
                    role="dialog"
                    tabIndex={-1}
                    aria-label="Bộ lọc công việc"
                    className="tb-filter-popover"
                  >
                    <div className="tb-filter-popover__head">
                      <h2 className="tb-filter-popover__title">Bộ lọc công việc</h2>
                      <div className="inline-flex items-center gap-1">
                        {hasActiveFilters && (
                          <button type="button" className="tb-clear-all-btn" onClick={clearAllFilters}>
                            Xóa lọc
                          </button>
                        )}
                        <IconActionButton
                          icon="close"
                          label="Đóng bộ lọc"
                          size="sm"
                          onClick={() => closeFilterPopover(true)}
                        />
                      </div>
                    </div>

                    {access.actor === 'student' && currentUserId && (
                      <div className="tb-filter-popover__section">
                        <span className="tb-filter-popover__label">Phạm vi</span>
                        <div className="tb-pop-segments" role="group" aria-label="Phạm vi công việc">
                          <button
                            type="button"
                            className="tb-pop-segment"
                            aria-pressed={assigneeUserId === currentUserId}
                            onClick={() => updateParam('assignee', String(currentUserId))}
                          >
                            Việc của tôi
                          </button>
                          <button
                            type="button"
                            className="tb-pop-segment"
                            aria-pressed={!assigneeUserId}
                            onClick={() => updateParam('assignee', '')}
                          >
                            Cả nhóm
                          </button>
                        </div>
                      </div>
                    )}

                    {showMajorFilter && (
                      <div className="tb-filter-popover__section">
                        <span className="tb-filter-popover__label">Chuyên ngành</span>
                        <div className="tb-pop-segments" role="group" aria-label="Lọc theo chuyên ngành">
                          <button
                            type="button"
                            className="tb-pop-segment"
                            aria-pressed={!majorId}
                            onClick={() => updateParam('major', '')}
                          >
                            Tất cả
                          </button>
                          {project.majors.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className="tb-pop-segment"
                              aria-pressed={majorId === item.majorId}
                              onClick={() => updateParam('major', majorId === item.majorId ? '' : String(item.majorId))}
                            >
                              {compactMajorLabel(item)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="tb-pop-grid">
                      <label className="tb-pop-field">
                        <span>Trạng thái</span>
                        <select
                          aria-label="Trạng thái"
                          className="tb-pop-select"
                          value={status}
                          onChange={(e) => updateParam('status', e.target.value)}
                        >
                          <option value="">Mọi trạng thái</option>
                          {statuses.map(value => <option key={value} value={value}>{taskStatusLabel(value)}</option>)}
                        </select>
                      </label>

                      {members.length > 0 && (
                        <label className="tb-pop-field">
                          <span>Thành viên</span>
                          <select
                            aria-label="Người phụ trách"
                            className="tb-pop-select"
                            value={String(assigneeUserId ?? '')}
                            onChange={(e) => updateParam('assignee', e.target.value)}
                          >
                            <option value="">Mọi thành viên</option>
                            {members.map(member => <option key={member.userId} value={member.userId}>{member.fullName}</option>)}
                          </select>
                        </label>
                      )}

                      <label className="tb-pop-field">
                        <span>Mốc đồ án</span>
                        <select
                          aria-label="Mốc đồ án"
                          className="tb-pop-select"
                          value={String(milestoneId ?? '')}
                          onChange={(e) => updateParam('milestone', e.target.value)}
                        >
                          <option value="">Tất cả mốc</option>
                          {milestones.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                        </select>
                      </label>

                      <label className="tb-pop-field">
                        <span>Ưu tiên</span>
                        <select
                          aria-label="Mức ưu tiên"
                          className="tb-pop-select"
                          value={priority}
                          onChange={(e) => updateParam('priority', e.target.value)}
                        >
                          <option value="">Mọi ưu tiên</option>
                          {Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </label>

                      {showMajorFilter && (
                        <label className="tb-pop-field">
                          <span>Vai trò ngành</span>
                          <select
                            aria-label="Vai trò chuyên ngành"
                            className="tb-pop-select"
                            value={disciplineRole ?? ''}
                            onChange={(e) => updateParam('role', e.target.value)}
                          >
                            <option value="">Mọi vai trò ngành</option>
                            {disciplineRoles.map(role => (
                              <option key={role} value={role}>{disciplineRoleLabels[role] ?? role}</option>
                            ))}
                          </select>
                        </label>
                      )}

                      <label className="tb-pop-field">
                        <span>Sắp xếp</span>
                        <select
                          aria-label="Sắp xếp"
                          className="tb-pop-select"
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value as TaskSortMode)}
                        >
                          <option value="default">Mặc định</option>
                          <option value="due_asc">Hạn gần nhất</option>
                          <option value="priority_desc">Ưu tiên cao nhất</option>
                          <option value="updated_desc">Mới cập nhật</option>
                        </select>
                      </label>
                    </div>

                    <div className="tb-pop-toggles">
                      <button
                        type="button"
                        className="tb-pop-toggle tb-pop-toggle--warning"
                        aria-pressed={focusOnly}
                        onClick={() => updateParam('focus', focusOnly ? '' : 'true')}
                      >
                        <span className={`material-symbols-outlined ${focusOnly ? 'material-symbols-fill' : ''}`} aria-hidden="true">star</span>
                        <span>Trọng tâm tuần ({weeklyFocus?.studentPinnedCount ?? 0}/{weeklyFocus?.studentLimit ?? 5})</span>
                      </button>

                      <button
                        type="button"
                        className="tb-pop-toggle tb-pop-toggle--warning"
                        aria-pressed={overdue}
                        onClick={() => updateParam('overdue', overdue ? '' : 'true')}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">schedule</span>
                        <span>Chỉ việc quá hạn</span>
                      </button>

                      {view === 'board' && (
                        <>
                          <button
                            type="button"
                            className="tb-pop-toggle"
                            aria-label={showCancelledColumn || status === 'CANCELLED' ? 'Ẩn việc đã hủy' : `Hiện việc đã hủy (${cancelledCount})`}
                            aria-pressed={showCancelledColumn || status === 'CANCELLED'}
                            onClick={() => setShowCancelledColumn(prev => !prev)}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              {showCancelledColumn || status === 'CANCELLED' ? 'visibility_off' : 'visibility'}
                            </span>
                            <span>Hiện cột Đã hủy ({cancelledCount})</span>
                          </button>

                          <button
                            type="button"
                            className="tb-pop-toggle"
                            disabled={!isCustomColumnOrder}
                            onClick={() => resetColumnOrder('popover')}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">restart_alt</span>
                            <span>Đặt lại thứ tự cột</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {view === 'board' && isCustomColumnOrder && (
                <IconActionButton
                  bordered
                  icon="restart_alt"
                  label="Khôi phục thứ tự cột mặc định"
                  onClick={() => resetColumnOrder('toolbar')}
                />
              )}
            </>
          )}

          {showLeaderBar ? (
            <section aria-label="Điều phối công việc" className="tb-action-cluster">
              <IconActionButton
                bordered
                icon="flag"
                label="Quản lý mốc"
                to={`${routeBase}/milestones`}
              />
              {view !== 'sprint' && (
                <IconActionButton
                  bordered
                  icon="report_problem"
                  label={status === 'BLOCKED' ? 'Hiện mọi trạng thái' : 'Lọc việc bị chặn'}
                  tone={status === 'BLOCKED' ? 'danger' : 'neutral'}
                  aria-pressed={status === 'BLOCKED'}
                  onClick={() => updateParam('status', status === 'BLOCKED' ? '' : 'BLOCKED')}
                />
              )}
              <IconActionButton
                bordered
                icon="refresh"
                label="Tải lại"
                loading={loading && Boolean(data)}
                disabled={loading}
                onClick={refreshAll}
              />
              {canCreate && (
                <button
                  ref={createRef}
                  type="button"
                  className="tb-primary-cta"
                  onClick={() => { setCreating(true); setCreated(false) }}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">add</span>
                  <span>Tạo công việc</span>
                </button>
              )}
            </section>
          ) : (
            <div className="tb-action-cluster">
              {access.actor !== 'mentor' && (
                <IconActionButton
                  bordered
                  icon="flag"
                  label="Quản lý mốc"
                  to={`${routeBase}/milestones`}
                />
              )}
              {view !== 'sprint' && (
                <IconActionButton
                  bordered
                  icon="report_problem"
                  label={status === 'BLOCKED' ? 'Hiện mọi trạng thái' : 'Lọc việc bị chặn'}
                  tone={status === 'BLOCKED' ? 'danger' : 'neutral'}
                  aria-pressed={status === 'BLOCKED'}
                  onClick={() => updateParam('status', status === 'BLOCKED' ? '' : 'BLOCKED')}
                />
              )}
              <IconActionButton
                bordered
                icon="refresh"
                label="Tải lại"
                loading={loading && Boolean(data)}
                disabled={loading}
                onClick={refreshAll}
              />
              {canCreate ? (
                <button
                  ref={createRef}
                  type="button"
                  className="tb-primary-cta"
                  onClick={() => { setCreating(true); setCreated(false) }}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">add</span>
                  <span>Tạo công việc</span>
                </button>
              ) : access.readOnly ? (
                <InstantTooltip content={readOnlyLockReason(project.status, access.actor)}>
                  <button
                    type="button"
                    className="tb-readonly-tag"
                    title={readOnlyLockReason(project.status, access.actor)}
                    onClick={() => showToast({ message: readOnlyLockReason(project.status, access.actor), tone: 'info' }, 5500)}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">lock</span>
                    <span>Chỉ xem</span>
                  </button>
                </InstantTooltip>
              ) : null}
            </div>
          )}
        </div>
      </header>

      {/* Active Filter Chips Strip — ONLY appears when >= 1 filter is active */}
      {view !== 'sprint' && hasActiveFilters && (
        <div className="tb-chips-strip" role="region" aria-label="Bộ lọc đang áp dụng">
          {activeChips.map(chip => (
            <button
              key={chip.id}
              type="button"
              onClick={() => removeFilterChip(chip.id)}
              className="tb-active-chip"
              title={`Bỏ lọc ${chip.label}`}
            >
              <span>{chip.label}: {chip.value}</span>
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          ))}
          <button type="button" className="tb-clear-all-btn" onClick={clearAllFilters}>
            Xóa lọc
          </button>
        </div>
      )}

      {created && (
        <div className="ex-notice flex items-center justify-between !mb-0" role="status">
          <span>Đã tạo công việc.</span>
          <button type="button" className="text-sm font-semibold underline ml-3" onClick={() => setCreated(false)} aria-label="Đóng thông báo">Đóng</button>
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

      <section
        className={view === 'board' && !initialLoading && !error && sortedItems.length > 0 ? 'tb-board-surface' : 'ui-sheet task-board-panel'}
        aria-label="Danh sách công việc"
      >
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
                action={hasActiveFilters ? <button type="button" className="ex-button" onClick={clearAllFilters}>Xóa lọc</button> : undefined}
              />
            ) : (
              <>
                {view === 'board' ? (
                  <>
                    <span className="sr-only" role="status" aria-live="polite">{columnAnnouncement}</span>
                    <section
                      className={`task-board-scroll ${visibleBoardStatuses.length === 6 ? 'task-board-scroll--6' : 'task-board-scroll--5'} ${draggingTask ? 'is-board-dragging' : ''} ${draggingColumn ? 'is-board-col-dragging' : ''}`}
                      aria-label="Bảng Kanban công việc"
                      tabIndex={0}
                    >
                      {visibleBoardStatuses.map((value, colIndex) => {
                        const colTasks = sortedItems.filter(task => task.status === value)
                        const isExpanded = Boolean(expandedColumns[value])
                        const visibleTasks = isExpanded || colTasks.length <= COLUMN_DEFAULT_LIMIT
                          ? colTasks
                          : colTasks.slice(0, COLUMN_DEFAULT_LIMIT)
                        const hiddenCount = colTasks.length - visibleTasks.length

                        const isSourceCol = Boolean(draggingTask && draggingTask.status === value)
                        const isAllowedTarget = Boolean(draggingTask && !isSourceCol && allowedDropTargets.has(value))
                        const isBlockedTarget = Boolean(draggingTask && !isSourceCol && !allowedDropTargets.has(value))
                        const isOver = dragOverColumn === value && !isSourceCol
                        const isDraggingThisCol = draggingColumn === value
                        const isColDropTarget = dragOverColumnOrder === value && draggingColumn !== value
                        const draggingColIndex = draggingColumn ? visibleBoardStatuses.indexOf(draggingColumn) : -1
                        const isColDropBefore = isColDropTarget && draggingColIndex !== -1 && draggingColIndex > colIndex
                        const isColDropAfter = isColDropTarget && draggingColIndex !== -1 && draggingColIndex < colIndex
                        const columnClasses = [
                          'task-board-column',
                          value === 'IN_PROGRESS' ? 'task-board-column--in-progress' : '',
                          isAllowedTarget ? 'is-drop-allowed' : '',
                          isBlockedTarget ? 'is-drop-blocked' : '',
                          isOver && isAllowedTarget ? 'is-drag-over' : '',
                          isOver && isBlockedTarget ? 'is-drag-over-blocked' : '',
                          isDraggingThisCol ? 'is-col-dragging' : '',
                          isColDropTarget ? 'is-col-drop-target' : '',
                          isColDropBefore ? 'is-col-drop-before' : '',
                          isColDropAfter ? 'is-col-drop-after' : '',
                        ].filter(Boolean).join(' ')

                        return (
                          <section
                            data-status={value}
                            className={columnClasses}
                            key={value}
                            aria-label={taskStatusLabel(value)}
                            onDragOver={e => {
                              const activeLocalCol = draggingColumnRef.current
                              if (activeLocalCol && visibleBoardStatuses.includes(activeLocalCol)) {
                                e.preventDefault()
                                const sameCol = activeLocalCol === value
                                if (e.dataTransfer) e.dataTransfer.dropEffect = sameCol ? 'none' : 'move'
                                if (dragOverColumn !== null) setDragOverColumn(null)
                                const nextTarget = sameCol ? null : value
                                if (dragOverColumnOrder !== nextTarget) setDragOverColumnOrder(nextTarget)
                                return
                              }
                              if (hasDataTransferMime(e, COLUMN_DND_MIME)) {
                                return
                              }
                              const isTaskDrag = Boolean(
                                draggingTaskIdRef.current !== null ||
                                hasDataTransferMime(e, TASK_DND_MIME) ||
                                !e.dataTransfer?.types,
                              )
                              if (!isTaskDrag) return
                              e.preventDefault()
                              if (e.dataTransfer) e.dataTransfer.dropEffect = isBlockedTarget ? 'none' : 'move'
                              if (dragOverColumnOrder !== null) setDragOverColumnOrder(null)
                              if (dragOverColumn !== value) setDragOverColumn(value)
                            }}
                            onDragLeave={e => {
                              if (e.currentTarget.contains(e.relatedTarget as Node)) return
                              if (dragOverColumn === value) setDragOverColumn(null)
                              if (dragOverColumnOrder === value) setDragOverColumnOrder(null)
                            }}
                            onDrop={e => {
                              e.preventDefault()
                              const draggedCol = resolveDraggedColumn(e)
                              if (draggedCol) {
                                handleColumnDrop(draggedCol, value)
                                return
                              }
                              if (hasDataTransferMime(e, COLUMN_DND_MIME)) {
                                draggingColumnRef.current = null
                                setDraggingColumn(null)
                                setDragOverColumnOrder(null)
                                return
                              }
                              handleDropOnColumn(value, e)
                            }}
                          >
                            <header
                              className="task-board-column-head"
                              draggable={true}
                              title="Kéo thả để sắp xếp lại thứ tự cột"
                              onDragStart={e => {
                                setOpenColReorderMenu(null)
                                setOpenQuickMenuTaskId(null)
                                draggingTaskIdRef.current = null
                                setDraggingTaskId(null)
                                setDragOverColumn(null)
                                draggingColumnRef.current = value
                                setDraggingColumn(value)
                                e.dataTransfer?.setData?.(COLUMN_DND_MIME, value)
                                if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
                              }}
                              onDragEnd={() => {
                                draggingColumnRef.current = null
                                setDraggingColumn(null)
                                setDragOverColumnOrder(null)
                              }}
                            >
                              <div className="task-board-column-head__left">
                                <div className="tb-col-reorder-wrap" data-col-reorder-root>
                                  <button
                                    ref={el => { colGripRefs.current[value] = el }}
                                    type="button"
                                    className="tb-col-drag-grip"
                                    aria-label={`Sắp xếp cột ${taskStatusLabel(value)} (nhấn để mở tùy chọn hoặc dùng phím mũi tên trái/phải)`}
                                    aria-expanded={openColReorderMenu === value}
                                    aria-haspopup="menu"
                                    title="Kéo thả, nhấn để mở tùy chọn di chuyển hoặc dùng phím mũi tên Trái/Phải"
                                    onClick={e => {
                                      e.stopPropagation()
                                      setOpenQuickMenuTaskId(null)
                                      setOpenColReorderMenu(prev => (prev === value ? null : value))
                                    }}
                                    onKeyDown={e => {
                                      if (e.key === 'ArrowLeft') {
                                        e.preventDefault()
                                        setOpenColReorderMenu(null)
                                        moveColumnByStep(value, -1)
                                      } else if (e.key === 'ArrowRight') {
                                        e.preventDefault()
                                        setOpenColReorderMenu(null)
                                        moveColumnByStep(value, 1)
                                      } else if (e.key === 'Home') {
                                        e.preventDefault()
                                        setOpenColReorderMenu(null)
                                        const first = visibleBoardStatuses[0]
                                        if (first && first !== value) {
                                          reorderColumns(value, first)
                                          window.requestAnimationFrame(() => colGripRefs.current[value]?.focus())
                                        }
                                      } else if (e.key === 'End') {
                                        e.preventDefault()
                                        setOpenColReorderMenu(null)
                                        const last = visibleBoardStatuses[visibleBoardStatuses.length - 1]
                                        if (last && last !== value) {
                                          reorderColumns(value, last)
                                          window.requestAnimationFrame(() => colGripRefs.current[value]?.focus())
                                        }
                                      }
                                    }}
                                  >
                                    <span className="material-symbols-outlined" aria-hidden="true">drag_indicator</span>
                                  </button>
                                  {openColReorderMenu === value && (
                                    <div
                                      className="tb-col-reorder-menu"
                                      role="menu"
                                      aria-label={`Di chuyển cột ${taskStatusLabel(value)}`}
                                      draggable={false}
                                      onDragStart={e => {
                                        e.preventDefault()
                                        e.stopPropagation()
                                      }}
                                    >
                                      <p className="task-quick-move-heading">Vị trí cột</p>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="task-quick-move-item"
                                        disabled={colIndex === 0}
                                        onClick={e => {
                                          e.stopPropagation()
                                          setOpenColReorderMenu(null)
                                          moveColumnByStep(value, -1)
                                        }}
                                      >
                                        <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
                                        <span>Chuyển sang trái</span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="task-quick-move-item"
                                        disabled={colIndex === visibleBoardStatuses.length - 1}
                                        onClick={e => {
                                          e.stopPropagation()
                                          setOpenColReorderMenu(null)
                                          moveColumnByStep(value, 1)
                                        }}
                                      >
                                        <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
                                        <span>Chuyển sang phải</span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="task-quick-move-item"
                                        disabled={colIndex === 0}
                                        onClick={e => {
                                          e.stopPropagation()
                                          setOpenColReorderMenu(null)
                                          const first = visibleBoardStatuses[0]
                                          if (first && first !== value) {
                                            reorderColumns(value, first)
                                            window.requestAnimationFrame(() => colGripRefs.current[value]?.focus())
                                          }
                                        }}
                                      >
                                        <span className="material-symbols-outlined" aria-hidden="true">first_page</span>
                                        <span>Đưa lên đầu</span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="task-quick-move-item"
                                        disabled={colIndex === visibleBoardStatuses.length - 1}
                                        onClick={e => {
                                          e.stopPropagation()
                                          setOpenColReorderMenu(null)
                                          const last = visibleBoardStatuses[visibleBoardStatuses.length - 1]
                                          if (last && last !== value) {
                                            reorderColumns(value, last)
                                            window.requestAnimationFrame(() => colGripRefs.current[value]?.focus())
                                          }
                                        }}
                                      >
                                        <span className="material-symbols-outlined" aria-hidden="true">last_page</span>
                                        <span>Đưa xuống cuối</span>
                                      </button>
                                      {isCustomColumnOrder && (
                                        <button
                                          type="button"
                                          role="menuitem"
                                          className="task-quick-move-item"
                                          onClick={e => {
                                            e.stopPropagation()
                                            setOpenColReorderMenu(null)
                                            resetColumnOrder(value)
                                          }}
                                        >
                                          <span className="material-symbols-outlined" aria-hidden="true">restart_alt</span>
                                          <span>Đặt lại mặc định</span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                                <h2>
                                  <span
                                    className={`material-symbols-outlined tb-gh-status-icon tb-gh-status-icon--${value}`}
                                    aria-hidden="true"
                                  >
                                    {githubStatusIcon(value)}
                                  </span>
                                  <span className="task-board-column-title" title={taskStatusLabel(value)}>
                                    {taskStatusLabel(value)}
                                  </span>
                                </h2>
                              </div>
                              <span className="task-board-column-count" aria-label={`${colTasks.length} công việc`}>
                                {colTasks.length}
                              </span>
                            </header>

                            <div className="tb-gh-column-body">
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
                                {visibleTasks.map(task => {
                                  const taskSaving = savingTaskIds.has(task.id)
                                  const canDrag = !taskSaving && !access.readOnly
                                  const taskOverdue = task.status !== 'DONE' && task.status !== 'CANCELLED' && isOverdue({ ...task, assignees: [] }, observedAt)
                                  const rawNextTransitions = taskTransitions[task.status] ?? []
                                  const nextTransitions = canApproveDone
                                    ? rawNextTransitions
                                    : rawNextTransitions.filter(nextStatus => nextStatus !== 'DONE')
                                  const isMenuOpen = openQuickMenuTaskId === task.id
                                  const parsedTitle = resolveTaskDisplayIdentity(task.title, task.taskCode, 'board')
                                  const priorityInfo = compactPriorityDisplay(task.priority)
                                  const highPriorityPill = priorityInfo && (priorityInfo.code === 'CRITICAL' || priorityInfo.code === 'HIGH')
                                    ? priorityInfo
                                    : null
                                  const chips = collectTaskChips(task)
                                  const handoffShort = handoffFlagShortLabel(task.handoffFlag)
                                  const allTagChips: Array<{ key: string; label: string; tone: 'se' | 'mkt' | 'integration' | 'warning' | 'neutral' }> = [
                                    ...(handoffShort ? [{ key: `handoff:${handoffShort}`, label: handoffShort, tone: 'warning' as const }] : []),
                                    ...chips,
                                  ]
                                  const primaryChip = allTagChips[0] ?? null
                                  const overflowChips = allTagChips.slice(1)
                                  const overflowLabelText = overflowChips.map(c => c.label).join(', ')
                                  const hasPoints = task.storyPoints != null && task.storyPoints > 0

                                  return (
                                    <li
                                      key={task.id}
                                      draggable={canDrag}
                                      onDragStart={e => {
                                        e.stopPropagation()
                                        if (!canDrag) { e.preventDefault(); return }
                                        if (dragResetTimerRef.current !== null) {
                                          window.clearTimeout(dragResetTimerRef.current)
                                          dragResetTimerRef.current = null
                                        }
                                        draggingColumnRef.current = null
                                        setDraggingColumn(null)
                                        setDragOverColumnOrder(null)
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
                                        {/* Row 1: Grip + Status Icon + Code | Avatars + Star + Menu */}
                                        <div className="task-board-card-top">
                                          <div className="tb-card-top-left">
                                            {canDrag && (
                                              <span className="material-symbols-outlined tb-gh-drag-grip" aria-hidden="true">
                                                drag_indicator
                                              </span>
                                            )}
                                            <span
                                              className={`material-symbols-outlined tb-gh-card-status tb-gh-status-icon--${task.status}`}
                                              aria-hidden="true"
                                            >
                                              {githubStatusIcon(task.status)}
                                            </span>
                                            {parsedTitle.code && (
                                              <span className="tb-card-key" title={parsedTitle.code}>{parsedTitle.code}</span>
                                            )}
                                          </div>

                                          <div className="task-board-card-actions">
                                            {task.assignees.length > 0 ? (
                                              <span className="flex items-center -space-x-1 shrink-0 mr-0.5">
                                                {task.assignees.slice(0, 2).map(person => (
                                                  <Avatar key={person.userId} name={person.userFullName} title={person.userFullName} size="xs" shape="circle" />
                                                ))}
                                                {task.assignees.length > 2 && (
                                                  <span className="tb-avatar-overflow" title={task.assignees.slice(2).map(p => p.userFullName).join(', ')}>
                                                    +{task.assignees.length - 2}
                                                  </span>
                                                )}
                                              </span>
                                            ) : null}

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
                                                  className={`task-card-star ${isSupPin ? 'is-sup-pin' : wf ? 'is-pinned' : ''} ${lockedForStudent ? 'is-locked' : ''}`}
                                                >
                                                  <span className={`material-symbols-outlined ${wf ? 'material-symbols-fill' : ''}`} aria-hidden="true">star</span>
                                                  {isSupPin && <span>GVHD</span>}
                                                </button>
                                              )
                                            })()}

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
                                                    setOpenColReorderMenu(null)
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
                                        </div>

                                        {/* Row 2: Clean Issue Title */}
                                        <div className="tb-gh-title-wrap">
                                          <Link
                                            className="task-board-card-title"
                                            to={`${routeBase}/tasks/${task.id}`}
                                            state={{ taskListSearch: params.toString() }}
                                            title={task.title}
                                            draggable={false}
                                            onClick={e => {
                                              if (e.metaKey || e.ctrlKey || e.shiftKey) return
                                              e.preventDefault()
                                              e.stopPropagation()
                                              if (!dragActive.current) openTaskDetail(task.id)
                                            }}
                                          >
                                            <strong>{parsedTitle.title}</strong>
                                          </Link>
                                        </div>

                                        {/* Row 3: Dedicated Tag Strip (full card width — zero crushing to "Li..." / "P") */}
                                        {primaryChip && (
                                          <div className="tb-card-tag-strip">
                                            <span
                                              className={`tb-chip tb-chip--primary tb-chip--${primaryChip.tone}`}
                                              title={primaryChip.label}
                                            >
                                              {primaryChip.label}
                                            </span>
                                            {overflowChips.length > 0 && (
                                              <InstantTooltip content={overflowLabelText}>
                                                <button
                                                  type="button"
                                                  className="tb-chip tb-chip--overflow tb-chip--neutral"
                                                  title={overflowLabelText}
                                                  aria-label={`Xem thêm ${overflowChips.length} nhãn: ${overflowLabelText}`}
                                                  draggable={false}
                                                  onClick={e => {
                                                    e.stopPropagation()
                                                    showToast({
                                                      message: `Nhãn công việc: ${allTagChips.map(c => c.label).join(' · ')}`,
                                                      tone: 'info',
                                                    }, 3500)
                                                  }}
                                                >
                                                  +{overflowChips.length}
                                                </button>
                                              </InstantTooltip>
                                            )}
                                          </div>
                                        )}

                                        {/* Row 4: Fixed-Slot Metrics Footer (Priority Left | Points + Due Date Locked Right) */}
                                        {(highPriorityPill || hasPoints || task.dueAt) && (
                                          <div className="tb-card-footer-fixed">
                                            <div className="tb-card-slot-priority">
                                              {highPriorityPill && (
                                                <span
                                                  className={`tb-gh-priority-pill tb-gh-priority-pill--${highPriorityPill.code}`}
                                                  title={`Ưu tiên: ${highPriorityPill.label}`}
                                                >
                                                  {highPriorityPill.shortLabel}
                                                </span>
                                              )}
                                            </div>

                                            {(hasPoints || task.dueAt) && (
                                              <div className="tb-card-slot-metrics">
                                                {hasPoints && (
                                                  <span
                                                    className="tb-card-points"
                                                    title={`${task.storyPoints} điểm công việc`}
                                                    aria-label={`${task.storyPoints} điểm`}
                                                  >
                                                    {task.storyPoints}đ
                                                  </span>
                                                )}
                                                {task.dueAt && (
                                                  <span
                                                    className={`task-board-card-due ${taskOverdue ? 'is-overdue' : ''}`}
                                                    title={taskOverdue ? `Quá hạn: ${dateLabel(task.dueAt)}` : `Hạn: ${dateLabel(task.dueAt)}`}
                                                  >
                                                    <span className="material-symbols-outlined" aria-hidden="true">schedule</span>
                                                    <span>{dateLabel(task.dueAt)}</span>
                                                  </span>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        )}

                                        <span className="sr-only">{task.assignees.map(person => person.userFullName).join(', ') || 'Chưa phân công'}</span>
                                      </div>
                                    </li>
                                  )
                                })}
                              </ul>

                              {!colTasks.length && !(isOver && isAllowedTarget) && (
                                <div className="task-board-empty">
                                  <span className="material-symbols-outlined" aria-hidden="true">inbox</span>
                                  <span>Không có việc trong cột này.</span>
                                </div>
                              )}

                              {hiddenCount > 0 && (
                                <button
                                  type="button"
                                  className="tb-lane-more-btn"
                                  onClick={() => setExpandedColumns(prev => ({ ...prev, [value]: true }))}
                                >
                                  <span className="material-symbols-outlined" aria-hidden="true">expand_more</span>
                                  <span>Xem thêm {hiddenCount} công việc</span>
                                </button>
                              )}

                              {isExpanded && colTasks.length > COLUMN_DEFAULT_LIMIT && (
                                <button
                                  type="button"
                                  className="tb-lane-more-btn"
                                  onClick={() => setExpandedColumns(prev => ({ ...prev, [value]: false }))}
                                >
                                  <span className="material-symbols-outlined" aria-hidden="true">expand_less</span>
                                  <span>Thu gọn cột</span>
                                </button>
                              )}
                            </div>

                            {value === 'TODO' && canCreate && !access.readOnly && (
                              <footer className="tb-gh-column-footer">
                                <button
                                  type="button"
                                  className="tb-gh-add-item-btn"
                                  onClick={() => { setCreating(true); setCreated(false) }}
                                >
                                  <span className="material-symbols-outlined" aria-hidden="true">add</span>
                                  <span>Thêm công việc</span>
                                </button>
                              </footer>
                            )}
                          </section>
                        )
                      })}
                    </section>
                  </>
                ) : (
                  <>
                    <div className="ex-task-list-heading" aria-hidden="true">
                      <span>Công việc / mốc đồ án</span>
                      <span>Người phụ trách</span>
                      <span>Trạng thái</span>
                      <span>Hạn hoàn thành</span>
                    </div>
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

function compactMajorLabel(major: { majorCode?: string | null; majorName: string }) {
  const code = (major.majorCode ?? '').trim().toUpperCase()
  const name = major.majorName.trim()
  if (code === 'SE' || code === 'IT' || code === 'CNTT' || /công nghệ thông tin|kỹ thuật phần mềm/i.test(name)) return 'CNTT'
  if (code === 'MKT' || code === 'DM' || /marketing/i.test(name)) return 'Marketing'
  const humanized = humanizeDisciplineTag(code || name)
  return humanized || name
}

function TaskRow({ task, observedAt, routeBase, milestones, listSearch, onSelect }: {
  task: TaskDto; observedAt: number; routeBase: string; milestones: MilestoneDto[]; listSearch: string; onSelect?: (id: number) => void
}) {
  const overdue = isOverdue({ ...task, assignees: [] }, observedAt)
  const parsed = resolveTaskDisplayIdentity(task.title, task.taskCode, 'board')
  const chips = collectTaskChips(task).slice(0, 1)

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
            <div className="tb-list-title-line">
              {parsed.code && <span className="ui-code-pill">{parsed.code}</span>}
              <strong>{parsed.title}</strong>
              {chips.map(chip => (
                <span key={chip.key} className={`tb-chip tb-chip--${chip.tone}`}>{chip.label}</span>
              ))}
            </div>
            <small>
              {milestones.find(item => item.id === task.milestoneId)?.title || 'Công việc của đồ án'} · Ưu tiên {priorityLabels[task.priority ?? '']?.toLowerCase() ?? 'chưa chọn'}
              {task.storyPoints != null ? ` · ${task.storyPoints}đ` : ''}
            </small>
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
