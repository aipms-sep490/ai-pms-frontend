import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/ui/Avatar'
import { DatePicker } from '../../../components/ui/DatePicker'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { InstantTooltip } from '../../../components/ui/InstantTooltip'
import { ListLoading } from '../../../components/ui/ListLoading'
import { Modal } from '../../../components/ui/Modal'
import { Pagination } from '../../../components/ui/Pagination'
import { StatTileRow, type StatTile } from '../../../components/ui/StatTileRow'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import type { BadgeTone } from '../../../components/ui/status-badge-tone'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import * as tasksApi from '../../../services/api/tasks.api'
import { handoffFlagShortLabel } from '../../../services/api/project-labels.api'
import { HttpError } from '../../../services/http/http-client'
import type {
  BackendTaskStatus,
  SprintBurndownDto,
  SprintCarryover,
  SprintDto,
  TaskDto,
} from '../../../types/backend'
import { executionError } from '../../execution/execution-utils'
import { taskStatusLabel } from '../../projects/utils/collaboration-workspace'
import { loadSprintBoard } from '../sprint-board-data'
import {
  backlogTasks,
  collectLabels,
  parseLabels,
  pendingTasksInSprint,
  sprintPoints,
  STORY_POINTS,
  tasksInSprint,
} from '../sprint-model'
import {
  formatSprintDisplayName,
  formatVnShortDate,
  humanizeTaskChip,
  resolveTaskDisplayIdentity,
  safeLocalizeProjectLabel,
} from '../task-display-utils'
import { SprintRetroAiButton } from '../../ai-suite/TaskSprintAiPanels'
import { SprintBurndownChart } from './SprintBurndownChart'
import './sprint-backlog-panel.css'

const STATUS_FILTER_OPTIONS: BackendTaskStatus[] = [
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'IN_REVIEW',
  'DONE',
  'CANCELLED',
]

function resolveStatusTone(status?: string | null): BadgeTone {
  switch ((status ?? '').toUpperCase()) {
    case 'DONE':
    case 'COMPLETED':
      return 'success'
    case 'IN_PROGRESS':
      return 'info'
    case 'IN_REVIEW':
      return 'warning'
    case 'BLOCKED':
      return 'danger'
    default:
      return 'neutral'
  }
}

function collectRowChips(
  task: TaskDto,
): Array<{ key: string; label: string; tone: 'se' | 'mkt' | 'integration' | 'warning' | 'neutral' }> {
  const seen = new Set<string>()
  const chips: Array<{ key: string; label: string; tone: 'se' | 'mkt' | 'integration' | 'warning' | 'neutral' }> = []
  const handoffShort = handoffFlagShortLabel(task.handoffFlag)
  if (handoffShort) {
    seen.add(handoffShort.toLowerCase())
    chips.push({ key: `handoff:${handoffShort}`, label: handoffShort, tone: 'warning' })
  }
  const pushRaw = (raw?: string | null) => {
    const cleaned = (raw ?? '').trim()
    if (!cleaned) return
    const chip = humanizeTaskChip(cleaned)
    const dedupe = chip.label.toLowerCase()
    if (seen.has(dedupe)) return
    seen.add(dedupe)
    chips.push({ key: `${cleaned}:${dedupe}`, ...chip })
  }
  pushRaw(task.taskCategory)
  for (const label of task.labels ?? []) pushRaw(label)
  return chips
}

function formatDateRange(startAt?: string | null, endAt?: string | null): string {
  const start = formatVnShortDate(startAt)
  const end = formatVnShortDate(endAt)
  if (start === '—' && end === '—') return 'Chưa đặt khung thời gian'
  return `${start} – ${end}`
}

/**
 * Warm Daylight Studio execution-cycle ("Đợt thực hiện") & backlog view.
 * Self-contained: fetches its own cycles and task board page, renders daily burndown SVG,
 * paginated fixed-column task grids, and clean read-only presentation without disabled control clutter.
 */
export function SprintBacklogPanel({
  projectId,
  routeBase,
  canManage = false,
  onOpenTask,
}: {
  projectId: number
  routeBase: string
  canManage?: boolean
  onOpenTask?: (taskId: number) => void
}) {
  const [sprints, setSprints] = useState<SprintDto[]>([])
  const [tasks, setTasks] = useState<TaskDto[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [busy, setBusy] = useState(false)
  const mutation = useRef(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ name: '', startAt: '', endAt: '' })
  const [creatingSprint, setCreatingSprint] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [revision, setRevision] = useState(0)
  const [completingSprintId, setCompletingSprintId] = useState<number | null>(null)

  useEffect(() => {
    const abort = new AbortController()
    let alive = true
    loadSprintBoard(projectId, abort.signal)
      .then(data => {
        if (!alive) return
        setSprints(data.sprints)
        setTasks(data.tasks)
        setState('ready')
      })
      .catch(reason => {
        if (alive && !abort.signal.aborted) {
          setError(
            reason instanceof Error && reason.message.startsWith('SPRINT_BOARD_')
              ? 'Dữ liệu công việc quá lớn hoặc vừa thay đổi trong lúc tải. Hãy tải lại hoặc dùng bộ lọc ở mục Danh sách.'
              : executionError(reason),
          )
          setState('error')
        }
      })
    return () => {
      alive = false
      abort.abort()
    }
  }, [projectId, revision])

  const reload = () => {
    setState('loading')
    setRevision(r => r + 1)
  }

  const run = async (action: () => Promise<unknown>, success: string) => {
    if (mutation.current || !canManage) return false
    mutation.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(success)
      reload()
      return true
    } catch (reason) {
      setError(executionError(reason))
      if (reason instanceof HttpError && reason.status === 409) {
        setCompletingSprintId(null)
        reload()
      }
      return false
    } finally {
      mutation.current = false
      setBusy(false)
    }
  }

  const createSprint = (event: FormEvent) => {
    event.preventDefault()
    if (!form.name.trim()) {
      setError('Nhập tên đợt thực hiện.')
      return
    }
    if (!form.startAt || !form.endAt) {
      setError('Chọn ngày bắt đầu và ngày kết thúc.')
      return
    }
    if (form.endAt <= form.startAt) {
      setError('Ngày kết thúc phải sau ngày bắt đầu.')
      return
    }
    const durationDays = Math.round(
      (Date.parse(`${form.endAt}T00:00:00Z`) - Date.parse(`${form.startAt}T00:00:00Z`)) / 86_400_000,
    )
    if (durationDays > 90) {
      setError('Thời lượng đợt thực hiện không được vượt quá 90 ngày.')
      return
    }
    void run(async () => {
      const result = await tasksApi.createSprint(projectId, {
        name: form.name.trim(),
        startAt: form.startAt,
        endAt: form.endAt,
      })
      setForm({ name: '', startAt: '', endAt: '' })
      setCreatingSprint(false)
      return result
    }, 'Đã tạo đợt thực hiện mới.')
  }

  const labels = useMemo(() => collectLabels(tasks), [tasks])

  const assigneeOptions = useMemo(() => {
    const map = new Map<number, string>()
    for (const task of tasks) {
      for (const person of task.assignees) {
        if (!map.has(person.userId)) map.set(person.userId, person.userFullName)
      }
    }
    return [...map.entries()]
      .map(([userId, fullName]) => ({ userId, fullName }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'))
  }, [tasks])

  const hasUnassigned = useMemo(() => tasks.some(task => task.assignees.length === 0), [tasks])

  const visibleTasks = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return tasks.filter(task => {
      if (statusFilter && task.status !== statusFilter) return false
      if (assigneeFilter === 'unassigned' && task.assignees.length > 0) return false
      if (
        assigneeFilter &&
        assigneeFilter !== 'unassigned' &&
        !task.assignees.some(person => String(person.userId) === assigneeFilter)
      ) {
        return false
      }
      if (!needle) return true
      const identity = resolveTaskDisplayIdentity(task.title, task.taskCode, 'board')
      if (identity.title.toLowerCase().includes(needle)) return true
      if (task.title.toLowerCase().includes(needle)) return true
      if ((identity.code ?? '').toLowerCase().includes(needle)) return true
      if ((task.taskCode ?? '').toLowerCase().includes(needle)) return true
      if (task.assignees.some(person => person.userFullName.toLowerCase().includes(needle))) return true
      if (
        (task.labels ?? []).some(
          l => l.toLowerCase().includes(needle) || safeLocalizeProjectLabel(l).toLowerCase().includes(needle),
        )
      ) {
        return true
      }
      return false
    })
  }, [tasks, search, statusFilter, assigneeFilter])

  const activeSprints = useMemo(() => sprints.filter(s => s.status === 'ACTIVE'), [sprints])
  const plannedSprints = useMemo(() => sprints.filter(s => s.status === 'PLANNED'), [sprints])
  const planningOrActive = useMemo(() => [...activeSprints, ...plannedSprints], [activeSprints, plannedSprints])
  const completed = useMemo(
    () =>
      sprints
        .filter(s => s.status === 'COMPLETED')
        .sort((a, b) => (b.endAt || '').localeCompare(a.endAt || '') || b.id - a.id),
    [sprints],
  )

  const allBacklog = useMemo(() => backlogTasks(tasks), [tasks])
  const filteredBacklog = useMemo(() => backlogTasks(visibleTasks), [visibleTasks])
  const completingSprint = completingSprintId != null ? sprints.find(s => s.id === completingSprintId) ?? null : null
  const hasFilters = Boolean(search.trim() || statusFilter || assigneeFilter)

  // KPI strip computations (always reflect full project cycle state)
  const kpiTiles = useMemo<StatTile[]>(() => {
    const primarySprint = activeSprints[0] ?? plannedSprints[0] ?? null
    const primaryPts = primarySprint ? sprintPoints(tasks, primarySprint.id) : { total: 0, done: 0, count: 0 }
    const primaryMembers = primarySprint ? tasksInSprint(tasks, primarySprint.id) : []
    const primaryDoneCount = primaryMembers.filter(t => t.status === 'DONE').length
    const primaryPct =
      primaryPts.total > 0
        ? Math.round((primaryPts.done / primaryPts.total) * 100)
        : primaryPts.count > 0
          ? Math.round((primaryDoneCount / primaryPts.count) * 100)
          : 0

    const unestimatedBacklog = allBacklog.filter(t => t.storyPoints == null || t.storyPoints <= 0).length
    const completedDonePoints = completed.reduce((sum, s) => sum + sprintPoints(tasks, s.id).done, 0)

    return [
      {
        icon: 'rocket_launch',
        label: 'Đợt đang triển khai',
        value: activeSprints.length,
        badge: activeSprints.length > 0 ? 'Đang chạy' : plannedSprints.length > 0 ? 'Lên kế hoạch' : undefined,
        tone: activeSprints.length > 0 ? 'success' : 'neutral',
        hero: true,
        caption: activeSprints[0]
          ? formatSprintDisplayName(activeSprints[0].name)
          : plannedSprints.length > 0
            ? `${plannedSprints.length} đợt đang lên kế hoạch`
            : 'Chưa có đợt nào đang chạy',
      },
      {
        icon: 'trending_up',
        label: 'Tiến độ đợt hiện tại',
        value: primarySprint ? `${primaryPts.done}/${primaryPts.total}đ · ${primaryPct}%` : '—',
        tone: primaryPct >= 80 ? 'success' : 'info',
        caption: primarySprint
          ? `${primaryDoneCount}/${primaryPts.count} công việc đã hoàn thành`
          : 'Chưa có đợt thực hiện đang mở',
      },
      {
        icon: 'inventory_2',
        label: 'Việc chưa xếp đợt',
        value: allBacklog.length,
        tone: allBacklog.length > 0 ? 'warning' : 'success',
        caption:
          allBacklog.length > 0
            ? unestimatedBacklog > 0
              ? `${unestimatedBacklog} việc chưa ước lượng điểm`
              : 'Sẵn sàng phân bổ vào đợt thực hiện'
            : 'Toàn bộ việc đã được phân đợt',
      },
      {
        icon: 'task_alt',
        label: 'Đợt đã hoàn tất',
        value: completed.length,
        tone: 'neutral',
        caption:
          completed.length > 0
            ? `${completedDonePoints}đ hoàn thành qua ${completed.length} đợt`
            : 'Chưa có đợt nào đã đóng',
      },
    ]
  }, [activeSprints, plannedSprints, completed, tasks, allBacklog])

  if (state === 'loading') {
    return (
      <div className="sp-shell" role="status">
        <ListLoading label="Đang tải kế hoạch đợt thực hiện và kho việc…" />
      </div>
    )
  }

  if (state === 'error') {
    return (
      <section className="sp-card">
        <div className="sp-card-body">
          <div role="alert" className="sp-inline-alert sp-inline-alert--error">
            <span>{error || 'Chưa tải được dữ liệu đợt thực hiện.'}</span>
            <button type="button" className="sp-inline-alert__action" onClick={reload}>
              Tải lại
            </button>
          </div>
        </div>
      </section>
    )
  }

  return (
    <div className="sp-shell">
      {/* 1. Unified Top Summary Strip (4 Single-Bar KPIs) */}
      <StatTileRow tiles={kpiTiles} />

      {/* 2. Compact Warm Daylight Filter Toolbar */}
      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm công việc hoặc nhãn trong đợt thực hiện…"
        searchLabel="Tìm công việc trong đợt thực hiện"
        debounceMs={120}
        controls={(
          <>
            <select
              aria-label="Lọc trạng thái công việc trong đợt"
              className="sp-filter-select"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
            >
              <option value="">Mọi trạng thái</option>
              {STATUS_FILTER_OPTIONS.map(st => (
                <option key={st} value={st}>
                  {taskStatusLabel(st)}
                </option>
              ))}
            </select>

            {(assigneeOptions.length > 0 || hasUnassigned) && (
              <select
                aria-label="Lọc người phụ trách trong đợt"
                className="sp-filter-select"
                value={assigneeFilter}
                onChange={e => setAssigneeFilter(e.target.value)}
              >
                <option value="">Mọi thành viên</option>
                {assigneeOptions.map(member => (
                  <option key={member.userId} value={String(member.userId)}>
                    {member.fullName}
                  </option>
                ))}
                {hasUnassigned && <option value="unassigned">Chưa phân công</option>}
              </select>
            )}
          </>
        )}
        hasActiveFilters={hasFilters}
        onClearAll={() => {
          setSearch('')
          setStatusFilter('')
          setAssigneeFilter('')
        }}
        resultSummary={`${planningOrActive.length} đợt đang mở · ${filteredBacklog.length} việc chưa xếp đợt`}
        rightActions={
          canManage ? (
            <button
              type="button"
              className="tb-primary-cta"
              onClick={() => {
                setError('')
                setCreatingSprint(true)
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">add</span>
              <span>Tạo đợt mới</span>
            </button>
          ) : undefined
        }
      />

      {notice && (
        <p role="status" className="sp-inline-alert sp-inline-alert--success">
          <span>{notice}</span>
        </p>
      )}
      {error && !creatingSprint && (
        <p role="alert" className="sp-inline-alert sp-inline-alert--error">
          <span>{error}</span>
        </p>
      )}

      {/* Create Execution Cycle Modal */}
      {creatingSprint && canManage && (
        <Modal
          open
          title="Tạo đợt thực hiện mới"
          description="Đặt tên và khung thời gian thực hiện cho đợt công việc."
          busy={busy}
          onClose={() => setCreatingSprint(false)}
        >
          {error && (
            <p role="alert" className="sp-inline-alert sp-inline-alert--error mb-3">
              <span>{error}</span>
            </p>
          )}
          <form className="ex-form !p-0" onSubmit={createSprint}>
            <div className="ex-fields">
              <label className="ex-full">
                Tên đợt thực hiện
                <input
                  autoFocus
                  value={form.name}
                  maxLength={120}
                  required
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="Ví dụ: Đợt 1 — Khởi tạo & thiết kế"
                />
              </label>
              <label>
                Bắt đầu
                <DatePicker
                  disablePast
                  delegatePastValidation
                  value={form.startAt}
                  max={form.endAt || undefined}
                  required
                  onChange={startAt => setForm({ ...form, startAt })}
                />
              </label>
              <label>
                Kết thúc
                <DatePicker
                  disablePast
                  delegatePastValidation
                  value={form.endAt}
                  min={form.startAt || undefined}
                  required
                  onChange={endAt => setForm({ ...form, endAt })}
                />
              </label>
            </div>
            <div className="ex-form-footer">
              <button type="button" className="ex-button" disabled={busy} onClick={() => setCreatingSprint(false)}>
                Hủy
              </button>
              <button type="submit" className="ex-button ex-button-primary" disabled={busy}>
                {busy ? 'Đang tạo…' : 'Tạo đợt'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* 3. Active & Planned Execution Cycle Cards */}
      {planningOrActive.map(sprint => (
        <SprintCard
          key={sprint.id}
          sprint={sprint}
          allTasks={tasks}
          visibleTasks={visibleTasks}
          sprints={sprints}
          routeBase={routeBase}
          canManage={canManage}
          busy={busy}
          hasFilters={hasFilters}
          labelOptions={labels}
          run={run}
          onOpenTask={onOpenTask}
          onRequestComplete={() => setCompletingSprintId(sprint.id)}
        />
      ))}

      {/* 4. Self-Explanatory Backlog Card ("Kho việc chưa xếp đợt") WITH Pagination */}
      <BacklogCard
        tasks={filteredBacklog}
        totalUnfiltered={allBacklog.length}
        sprints={sprints}
        routeBase={routeBase}
        canManage={canManage}
        busy={busy}
        hasFilters={hasFilters}
        labelOptions={labels}
        run={run}
        onOpenTask={onOpenTask}
      />

      {/* 5. Paginated Completed Execution Cycles History Card */}
      {completed.length > 0 && (
        <CompletedSprintsCard
          projectId={projectId}
          completed={completed}
          tasks={tasks}
        />
      )}

      {/* Carryover Modal when completing an active cycle */}
      {completingSprint && (
        <Modal
          open
          title={`Hoàn tất ${formatSprintDisplayName(completingSprint.name)}`}
          description="Kiểm tra các công việc chưa hoàn thành và chọn nơi chuyển tiếp trước khi đóng đợt."
          busy={busy}
          onClose={() => setCompletingSprintId(null)}
        >
          <CompleteSprintDialog
            openTasks={pendingTasksInSprint(tasks, completingSprint.id)}
            otherSprints={planningOrActive.filter(s => s.id !== completingSprint.id && s.status === 'PLANNED')}
            busy={busy}
            onCancel={() => setCompletingSprintId(null)}
            onConfirm={carryover =>
              void run(
                () => tasksApi.completeSprint(projectId, completingSprint.id, completingSprint.concurrencyToken, carryover),
                `Đã hoàn tất ${formatSprintDisplayName(completingSprint.name)}.`,
              ).then(saved => {
                if (saved) setCompletingSprintId(null)
              })
            }
          />
        </Modal>
      )}
    </div>
  )
}

function SprintCard({
  sprint,
  allTasks,
  visibleTasks,
  sprints,
  routeBase,
  canManage,
  busy,
  hasFilters,
  labelOptions,
  run,
  onOpenTask,
  onRequestComplete,
}: {
  sprint: SprintDto
  allTasks: TaskDto[]
  visibleTasks: TaskDto[]
  sprints: SprintDto[]
  routeBase: string
  canManage: boolean
  busy: boolean
  hasFilters: boolean
  labelOptions: string[]
  run: (action: () => Promise<unknown>, success: string) => Promise<boolean>
  onOpenTask?: (taskId: number) => void
  onRequestComplete: () => void
}) {
  const displayName = formatSprintDisplayName(sprint.name)
  const points = useMemo(() => sprintPoints(allTasks, sprint.id), [allTasks, sprint.id])
  const allSprintMembers = useMemo(() => tasksInSprint(allTasks, sprint.id), [allTasks, sprint.id])
  const visibleSprintMembers = useMemo(() => tasksInSprint(visibleTasks, sprint.id), [visibleTasks, sprint.id])
  const doneTaskCount = useMemo(
    () => allSprintMembers.filter(task => task.status === 'DONE').length,
    [allSprintMembers],
  )

  const [burndown, setBurndown] = useState<SprintBurndownDto | null>(null)
  const projectIdForBurndown = sprint.projectId

  useEffect(() => {
    const abort = new AbortController()
    tasksApi
      .getSprintBurndown(projectIdForBurndown, sprint.id, abort.signal)
      .then(data => {
        if (!abort.signal.aborted) setBurndown(data)
      })
      .catch(() => {
        if (!abort.signal.aborted) setBurndown(null)
      })
    return () => abort.abort()
  }, [projectIdForBurndown, sprint.id])

  const isActive = sprint.status === 'ACTIVE'

  return (
    <section className="sp-card" aria-label={displayName}>
      <header className={`sp-card-head ${isActive ? 'sp-card-head--active' : ''}`}>
        <div className="sp-card-head__main">
          <div className="sp-card-head__title-row">
            <h2>{displayName}</h2>
            <span className={`sp-status-pill ${isActive ? 'sp-status-pill--active' : 'sp-status-pill--planned'}`}>
              <span className="sp-status-pill__dot" aria-hidden="true" />
              <span>{isActive ? 'Đang triển khai' : 'Đang lên kế hoạch'}</span>
            </span>
            <span className="sp-count-pill">{allSprintMembers.length} việc</span>
          </div>
          <span className="sp-date-meta">
            <span className="material-symbols-outlined" aria-hidden="true">calendar_today</span>
            <span>{formatDateRange(sprint.startAt, sprint.endAt)}</span>
          </span>
        </div>

        <div className="sp-card-actions">
          {isActive && (
            <div className="sp-retro-slot">
              <SprintRetroAiButton
                projectId={sprint.projectId}
                sprintId={sprint.id}
                sprintName={displayName}
              />
            </div>
          )}

          {canManage && sprint.status === 'PLANNED' && (
            <InstantTooltip
              content={sprint.canStart ? 'Bắt đầu triển khai đợt thực hiện này' : 'Chưa thể bắt đầu đợt này'}
            >
              <button
                type="button"
                className="sp-action-btn sp-action-btn--primary"
                disabled={busy || !sprint.canStart}
                onClick={() =>
                  void run(
                    () => tasksApi.startSprint(sprint.projectId, sprint.id, sprint.concurrencyToken),
                    `Đã bắt đầu ${displayName}.`,
                  )
                }
              >
                Bắt đầu đợt
              </button>
            </InstantTooltip>
          )}

          {canManage && isActive && (
            <InstantTooltip
              content={sprint.canComplete ? 'Đóng đợt thực hiện và chuyển việc còn lại' : 'Chưa thể hoàn tất đợt này'}
            >
              <button
                type="button"
                className="sp-action-btn sp-action-btn--primary"
                disabled={busy || !sprint.canComplete}
                onClick={onRequestComplete}
              >
                Hoàn tất đợt
              </button>
            </InstantTooltip>
          )}
        </div>
      </header>

      <div className="sp-card-body">
        <SprintBurndownChart
          burndown={burndown}
          points={points}
          doneTaskCount={doneTaskCount}
          sprintStatus={sprint.status}
        />

        <SprintTaskGrid
          tasks={visibleSprintMembers}
          sprints={sprints}
          routeBase={routeBase}
          canManage={canManage}
          busy={busy}
          labelOptions={labelOptions}
          pageSize={6}
          run={run}
          onOpenTask={onOpenTask}
          emptyText={
            hasFilters
              ? 'Không có công việc phù hợp với bộ lọc trong đợt thực hiện này.'
              : 'Chưa có công việc nào được phân vào đợt thực hiện này.'
          }
        />
      </div>
    </section>
  )
}

function BacklogCard({
  tasks,
  totalUnfiltered,
  sprints,
  routeBase,
  canManage,
  busy,
  hasFilters,
  labelOptions,
  run,
  onOpenTask,
}: {
  tasks: TaskDto[]
  totalUnfiltered: number
  sprints: SprintDto[]
  routeBase: string
  canManage: boolean
  busy: boolean
  hasFilters: boolean
  labelOptions: string[]
  run: (action: () => Promise<unknown>, success: string) => Promise<boolean>
  onOpenTask?: (taskId: number) => void
}) {
  return (
    <section className="sp-card" aria-label="Kho việc chưa xếp đợt">
      <header className="sp-card-head">
        <div className="sp-card-head__main">
          <div className="sp-card-head__title-row">
            <h2>Kho việc chưa xếp đợt</h2>
            <span className="sp-count-pill">
              {hasFilters ? `${tasks.length}/${totalUnfiltered}` : totalUnfiltered} việc
            </span>
          </div>
          <p className="sp-card-head__sub">
            Các công việc đã tạo nhưng chưa phân vào đợt thực hiện nào.
          </p>
        </div>
      </header>

      <div className="sp-card-body">
        <SprintTaskGrid
          tasks={tasks}
          sprints={sprints}
          routeBase={routeBase}
          canManage={canManage}
          busy={busy}
          labelOptions={labelOptions}
          pageSize={5}
          run={run}
          onOpenTask={onOpenTask}
          emptyText={
            hasFilters
              ? 'Không có công việc phù hợp với bộ lọc trong kho việc chưa xếp đợt.'
              : 'Tất cả công việc đã được xếp vào đợt thực hiện.'
          }
        />
      </div>
    </section>
  )
}

function CompletedSprintsCard({
  projectId,
  completed,
  tasks,
}: {
  projectId: number
  completed: SprintDto[]
  tasks: TaskDto[]
}) {
  const pager = useClientPagination(completed, 5)

  return (
    <section className="sp-card" aria-label="Lịch sử các đợt đã hoàn tất">
      <header className="sp-card-head">
        <div className="sp-card-head__main">
          <div className="sp-card-head__title-row">
            <h2>Lịch sử các đợt đã hoàn tất</h2>
            <span className="sp-count-pill">{completed.length} đợt</span>
          </div>
          <p className="sp-card-head__sub">
            Lưu trữ kết quả các đợt trước để đối chiếu tiến độ và xem tổng kết AI.
          </p>
        </div>
      </header>

      <div className="sp-card-body">
        <div className="sp-grid-wrap">
          <div className="sp-history-head" aria-hidden="true">
            <span>Đợt thực hiện &amp; Thời gian</span>
            <span>Tiến độ hoàn thành</span>
            <span className="sp-grid-head__right">Tổng kết</span>
          </div>

          <ul className="sp-history-list">
            {pager.paginatedItems.map(sprint => {
              const displayName = formatSprintDisplayName(sprint.name)
              const pts = sprintPoints(tasks, sprint.id)
              const sprintMembers = tasksInSprint(tasks, sprint.id)
              const doneTasks = sprintMembers.filter(t => t.status === 'DONE').length
              const pct =
                pts.total > 0
                  ? Math.min(100, Math.round((pts.done / pts.total) * 100))
                  : pts.count > 0
                    ? Math.min(100, Math.round((doneTasks / pts.count) * 100))
                    : 100

              return (
                <li key={sprint.id} className="sp-history-row">
                  <div className="sp-history-name">
                    <strong title={displayName}>{displayName}</strong>
                    <span className="sp-date-meta">
                      <span className="material-symbols-outlined" aria-hidden="true">calendar_today</span>
                      <span>{formatDateRange(sprint.startAt, sprint.endAt)}</span>
                    </span>
                  </div>

                  <div className="sp-history-progress">
                    <div className="sp-history-progress__meta">
                      <span>
                        {pts.done}/{pts.total}đ · {pts.count} việc
                      </span>
                      <span className="sp-history-progress__pct">{pct}%</span>
                    </div>
                    <div
                      className="sp-progress-track"
                      role="progressbar"
                      aria-label={`Tiến độ ${displayName}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                    >
                      <span className="sp-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <div className="sp-history-action sp-retro-slot">
                    <SprintRetroAiButton
                      projectId={projectId}
                      sprintId={sprint.id}
                      sprintName={displayName}
                    />
                  </div>
                </li>
              )
            })}
          </ul>

          {pager.showPagination && (
            <div className="sp-grid-pagination">
              <Pagination
                page={pager.page}
                pages={pager.pages}
                total={pager.total}
                pageSize={pager.pageSize}
                onPage={pager.setPage}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function SprintTaskGrid({
  tasks,
  sprints,
  routeBase,
  canManage,
  busy,
  labelOptions,
  pageSize,
  run,
  onOpenTask,
  emptyText,
}: {
  tasks: TaskDto[]
  sprints: SprintDto[]
  routeBase: string
  canManage: boolean
  busy: boolean
  labelOptions: string[]
  pageSize: number
  run: (action: () => Promise<unknown>, success: string) => Promise<boolean>
  onOpenTask?: (taskId: number) => void
  emptyText: string
}) {
  const pager = useClientPagination(tasks, pageSize)

  if (tasks.length === 0) {
    return (
      <div className="sp-grid-wrap">
        <div className="sp-empty-block">
          <span className="material-symbols-outlined" aria-hidden="true">inbox</span>
          <span>{emptyText}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="sp-grid-wrap">
      <div className={`sp-grid-head ${canManage ? 'sp-grid-head--manage' : ''}`} aria-hidden="true">
        <span>Mã &amp; Công việc</span>
        <span>Trạng thái</span>
        <span>Nhãn &amp; Điểm</span>
        <span>Phụ trách</span>
        {canManage && <span className="sp-grid-head__right">Thao tác</span>}
      </div>

      <ul className="sp-task-list">
        {pager.paginatedItems.map(task => (
          <SprintTaskRow
            key={task.id}
            task={task}
            sprints={sprints}
            routeBase={routeBase}
            canManage={canManage}
            busy={busy}
            labelOptions={labelOptions}
            run={run}
            onOpenTask={onOpenTask}
          />
        ))}
      </ul>

      {pager.showPagination && (
        <div className="sp-grid-pagination">
          <Pagination
            page={pager.page}
            pages={pager.pages}
            total={pager.total}
            pageSize={pager.pageSize}
            onPage={pager.setPage}
          />
        </div>
      )}
    </div>
  )
}

function SprintTaskRow({
  task,
  sprints,
  routeBase,
  canManage,
  busy,
  labelOptions,
  run,
  onOpenTask,
}: {
  task: TaskDto
  sprints: SprintDto[]
  routeBase: string
  canManage: boolean
  busy: boolean
  labelOptions: string[]
  run: (action: () => Promise<unknown>, success: string) => Promise<boolean>
  onOpenTask?: (taskId: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const [points, setPoints] = useState<string>(task.storyPoints == null ? '' : String(task.storyPoints))
  const [labelsText, setLabelsText] = useState((task.labels ?? []).join(', '))
  const openSprints = sprints.filter(s => s.status !== 'COMPLETED')
  const controlsDisabled = busy || task.status === 'CANCELLED'

  const saveBoard = (overrides: { sprintId?: number | null; storyPoints?: number | null; labels?: string[] }) => {
    const token = task.concurrencyToken
    if (!token) return Promise.resolve(false)
    return run(
      () =>
        tasksApi.saveTaskBoard(task.id, {
          sprintId: 'sprintId' in overrides ? overrides.sprintId : task.sprintId,
          storyPoints: 'storyPoints' in overrides ? overrides.storyPoints : task.storyPoints,
          labels: overrides.labels ?? (task.labels ?? []),
          concurrencyToken: token,
        }),
      'sprintId' in overrides ? 'Đã chuyển công việc sang đợt mới.' : 'Đã cập nhật điểm khối lượng và nhãn.',
    )
  }

  const savePlanning = () =>
    void saveBoard({
      storyPoints: points === '' ? null : Number(points),
      labels: parseLabels(labelsText),
    }).then(saved => {
      if (saved) setEditing(false)
    })

  const parsed = resolveTaskDisplayIdentity(task.title, task.taskCode, 'board')
  const chips = collectRowChips(task)
  const visibleChips = chips.slice(0, 2)
  const extraChips = chips.slice(2)
  const extraTooltip = extraChips.map(c => c.label).join(', ')

  return (
    <li className="sp-task-item">
      <div
        className={`sp-task-row ${canManage ? 'sp-task-row--manage' : ''}`}
        onClick={event => {
          if (!onOpenTask) return
          if ((event.target as HTMLElement).closest('a, button, select, input, label, form')) return
          onOpenTask(task.id)
        }}
      >
        {/* Col 1: Clean Code + Title */}
        <div className="sp-col-title">
          {parsed.code && <span className="ui-code-pill shrink-0">{parsed.code}</span>}
          <Link
            className="sp-task-link"
            to={`${routeBase}/tasks/${task.id}`}
            title={parsed.title}
            onClick={event => {
              if (!onOpenTask || event.metaKey || event.ctrlKey || event.shiftKey) return
              event.preventDefault()
              onOpenTask(task.id)
            }}
          >
            {parsed.title}
          </Link>
        </div>

        {/* Col 2: Semantic Status Pill */}
        <div className="sp-col-status">
          <StatusBadge
            status={task.status}
            label={taskStatusLabel(task.status)}
            tone={resolveStatusTone(task.status)}
          />
        </div>

        {/* Col 3: Points + Humanized Tags */}
        <div className="sp-col-tags">
          {task.storyPoints != null && task.storyPoints > 0 && (
            <InstantTooltip content={`Điểm khối lượng: ${task.storyPoints} điểm`}>
              <span className="sp-points-chip" aria-label={`${task.storyPoints} điểm khối lượng`}>
                {task.storyPoints}đ
              </span>
            </InstantTooltip>
          )}
          {visibleChips.map(chip => (
            <span key={chip.key} className={`tb-chip tb-chip--${chip.tone}`}>
              {chip.label}
            </span>
          ))}
          {extraChips.length > 0 && (
            <InstantTooltip content={extraTooltip}>
              <span className="tb-chip tb-chip--neutral" aria-label={`Còn ${extraChips.length} nhãn: ${extraTooltip}`}>
                +{extraChips.length}
              </span>
            </InstantTooltip>
          )}
        </div>

        {/* Col 4: Assignee */}
        <div className="sp-col-assignee">
          {task.assignees.length > 0 ? (
            <>
              <span className="flex items-center -space-x-1 shrink-0">
                {task.assignees.slice(0, 2).map(person => (
                  <Avatar
                    key={person.userId}
                    name={person.userFullName}
                    title={person.userFullName}
                    size="xs"
                    shape="circle"
                  />
                ))}
              </span>
              <span className="sp-assignee-name" title={task.assignees.map(a => a.userFullName).join(', ')}>
                {task.assignees.map(a => a.userFullName).join(', ')}
              </span>
            </>
          ) : (
            <span className="sp-assignee-empty">Chưa phân công</span>
          )}
        </div>

        {/* Col 5: Management Controls (ONLY rendered when canManage === true; ZERO disabled clutter in read-only mode) */}
        {canManage && (
          <div className="sp-col-actions">
            <label className="sr-only" htmlFor={`sp-move-${task.id}`}>
              Chuyển đợt thực hiện cho công việc {parsed.title}
            </label>
            <select
              id={`sp-move-${task.id}`}
              className="sp-move-select"
              value={task.sprintId ?? ''}
              disabled={controlsDisabled}
              onChange={e => void saveBoard({ sprintId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Chưa xếp đợt</option>
              {openSprints.map(s => (
                <option key={s.id} value={s.id}>
                  {formatSprintDisplayName(s.name)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="sp-edit-trigger"
              disabled={controlsDisabled}
              aria-expanded={editing}
              onClick={() => setEditing(v => !v)}
            >
              Điểm &amp; nhãn
            </button>
          </div>
        )}
      </div>

      {/* Inline Planning Editor (only in manage mode) */}
      {canManage && editing && (
        <form
          className="sp-inline-editor"
          onSubmit={e => {
            e.preventDefault()
            savePlanning()
          }}
        >
          <fieldset disabled={controlsDisabled}>
            <div className="sp-point-picker" role="group" aria-label="Chọn điểm khối lượng">
              <span className="sp-point-picker__label">Điểm khối lượng:</span>
              {STORY_POINTS.map(value => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={points === String(value)}
                  className={points === String(value) ? 'sp-point-option sp-point-option--on' : 'sp-point-option'}
                  onClick={() => setPoints(String(value))}
                >
                  {value}
                </button>
              ))}
              <button type="button" className="sp-point-option" onClick={() => setPoints('')}>
                Xóa
              </button>
            </div>
            <div className="sp-inline-editor__row">
              <label className="sp-inline-editor__field">
                <span>Nhãn (phân tách bằng dấu phẩy)</span>
                <input
                  list={`sprint-labels-${task.id}`}
                  value={labelsText}
                  onChange={e => setLabelsText(e.target.value)}
                  placeholder="Ví dụ: dữ liệu thử nghiệm, sẵn sàng chặng 3"
                />
              </label>
              <datalist id={`sprint-labels-${task.id}`}>
                {labelOptions.map(label => (
                  <option key={label} value={label} />
                ))}
              </datalist>
              <div className="sp-inline-editor__actions">
                <button type="submit" className="ex-button ex-button-primary">
                  Lưu
                </button>
                <button type="button" className="ex-button" onClick={() => setEditing(false)}>
                  Hủy
                </button>
              </div>
            </div>
          </fieldset>
        </form>
      )}
    </li>
  )
}

function CompleteSprintDialog({
  openTasks,
  otherSprints,
  busy,
  onCancel,
  onConfirm,
}: {
  openTasks: TaskDto[]
  otherSprints: SprintDto[]
  busy: boolean
  onCancel: () => void
  onConfirm: (carryover: SprintCarryover[]) => void
}) {
  const [targets, setTargets] = useState<Record<number, string>>({})

  const confirm = () => {
    const carryover: SprintCarryover[] = openTasks.map(task => ({
      taskId: task.id,
      targetSprintId: targets[task.id] ? Number(targets[task.id]) : null,
      taskConcurrencyToken: task.concurrencyToken ?? '',
    }))
    onConfirm(carryover)
  }

  return (
    <div className="space-y-4">
      {openTasks.length === 0 ? (
        <p className="ex-muted">Không còn công việc nào chưa hoàn tất trong đợt này.</p>
      ) : (
        <>
          <p className="text-sm text-ink-soft">
            Chọn nơi chuyển các công việc chưa hoàn tất trước khi đóng đợt thực hiện:
          </p>
          <ul className="sp-carryover-list">
            {openTasks.map(task => {
              const parsed = resolveTaskDisplayIdentity(task.title, task.taskCode, 'board')
              return (
                <li key={task.id} className="sp-carryover-item">
                  <span className="sp-carryover-item__title">
                    {parsed.code && <span className="ui-code-pill mr-2">{parsed.code}</span>}
                    {parsed.title}
                  </span>
                  <label>
                    <span className="sr-only">Chuyển công việc {parsed.title} đến</span>
                    <select
                      className="sp-move-select"
                      value={targets[task.id] ?? ''}
                      disabled={busy}
                      onChange={e => setTargets({ ...targets, [task.id]: e.target.value })}
                    >
                      <option value="">Chưa xếp đợt</option>
                      {otherSprints.map(s => (
                        <option key={s.id} value={s.id}>
                          {formatSprintDisplayName(s.name)}
                        </option>
                      ))}
                    </select>
                  </label>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <div className="ex-form-footer">
        <button type="button" className="ex-button" disabled={busy} onClick={onCancel}>
          Hủy
        </button>
        <button type="button" className="ex-button ex-button-primary" disabled={busy} onClick={confirm}>
          Xác nhận hoàn tất
        </button>
      </div>
    </div>
  )
}
