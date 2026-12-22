import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { DateTimePicker } from '../../../components/ui/DateTimePicker'
import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { ExecutionPage, ExConfirm, ExIcon, ExState } from '../../execution/execution-ui'
import { dateTimeLabel, dependencyLabels, executionError, localDateTime, priorityLabels, taskTransitions, toUtcDateTime } from '../../execution/execution-utils'
import { useExecutionMutation } from '../../execution/useExecutionMutation'
import { services } from '../../../services/service-gateway'
import {
  HANDOFF_FLAG_OPTIONS,
  listProjectLabels,
  TASK_CATEGORY_GROUPS,
  TASK_SUB_STATUS_GROUPS,
  type ProjectLabelDto,
} from '../../../services/api/project-labels.api'
import type { ProjectTimelineDataDto, SprintDto, TaskDto, TaskStatusHistoryDto } from '../../../types/backend'
import { getTaskCriteria } from '../task-criteria-api'
import { MAX_TASK_CRITERIA_ITEMS, saveEditedTask, type TaskEditPayload } from '../task-edit-persistence'
import { taskStatusLabel, utcTimestamp } from '../../projects/utils/collaboration-workspace'
import { TaskEvidenceAndComments } from '../components/TaskEvidenceAndComments'
import { TaskDisciplinePanel } from '../components/TaskDisciplinePanel'
import { TaskLifecycleStepper } from '../components/TaskLifecycleStepper'
import { TaskReviewCallout } from '../components/TaskReviewCallout'
import { TaskCriteriaPanel } from '../components/TaskCriteriaPanel'
import { TaskTaxonomyPanel } from '../components/TaskTaxonomyPanel'
import { TaskBreakdownAiPanel } from '../../ai-suite/TaskSprintAiPanels'
import { useTaskExecutionCapabilities } from '../../execution/hooks/useTaskExecutionCapabilities'
import { canApproveTaskDone, canUseTaskExecutionAction } from '../../execution/execution-authority'
import * as disciplineApi from '../../projects/api/discipline-governance-api'
import { Modal } from '../../../components/ui/Modal'
import { Avatar } from '../../../components/ui/Avatar'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import type { BadgeTone } from '../../../components/ui/status-badge-tone'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import {
  cleanTaxonomyOptionLabel,
  formatSprintDisplayName,
  resolveTaskDisplayIdentity,
  safeLocalizeProjectLabel,
  safeLocalizeTaskCategory,
} from '../task-display-utils'
import './task-board.css'

export function taskStatusTone(status?: string | null): BadgeTone {
  switch ((status ?? '').toUpperCase()) {
    case 'COMPLETED':
    case 'DONE': return 'success'
    case 'IN_PROGRESS':
    case 'DOING': return 'info'
    case 'IN_REVIEW': return 'warning'
    case 'BLOCKED': return 'danger'
    case 'CANCELLED': return 'neutral'
    case 'TODO':
    case 'NOT_STARTED':
    default: return 'neutral'
  }
}

export function taskPriorityTone(priority?: string | null): BadgeTone {
  switch ((priority ?? '').toUpperCase()) {
    case 'CRITICAL':
    case 'URGENT':
    case 'HIGH': return 'danger'
    case 'MEDIUM': return 'warning'
    case 'LOW': return 'neutral'
    default: return 'neutral'
  }
}

export function TaskDetailPage() {
  const { taskId } = useParams()
  const { project } = useExecutionAccess()
  return <TaskDetail key={`${project.id}:${taskId}`} id={Number(taskId)} />
}
function TaskDetail({ id }: { id: number }) {
  const access = useExecutionAccess()
  const { project, routeBase, team, teamLoadError, retryTeam } = access
  const navigate = useNavigate()
  const location = useLocation()
  const listSearch = typeof location.state?.taskListSearch === 'string' ? location.state.taskListSearch : ''
  const taskListUrl = `${routeBase}/tasks${listSearch ? `?${listSearch}` : ''}`
  const [revision, setRevision] = useState(0)
  const [task, setTask] = useState<TaskDto | null>(null)
  const [history, setHistory] = useState<TaskStatusHistoryDto[]>([])
  const [timeline, setTimeline] = useState<ProjectTimelineDataDto | null>(null)
  const taskCapabilities = useTaskExecutionCapabilities(id, revision)
  const [loading, setLoading] = useState(true)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [error, setError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [contextError, setContextError] = useState('')
  const [mentorDisciplineScope, setMentorDisciplineScope] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [mentorDisciplineItems, setMentorDisciplineItems] = useState<disciplineApi.TaskDiscipline[]>([])
  const [editing, setEditing] = useState<'content' | 'assignees' | 'dependency' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const reload = () => setRevision(value => value + 1)
  const mutation = useExecutionMutation({ onForbidden: reload })
  useEffect(() => {
    if (!Number.isSafeInteger(id) || id < 1) { setError('Đường dẫn công việc không hợp lệ.'); setLoading(false); return }
    const controller = new AbortController(); const signal = controller.signal
    setLoading(true); setError(''); setHistoryError(''); setContextError(''); setHistoryLoading(true)
    services.task.getTask(id, signal).then(next => { if (!signal.aborted) setTask(next) })
      .catch(reason => { if (!signal.aborted) setError(executionError(reason, 'tải công việc')) }).finally(() => { if (!signal.aborted) setLoading(false) })
    services.task.getTaskHistory(id, signal).then(items => { if (!signal.aborted) setHistory(items) })
      .catch(reason => { if (!signal.aborted) setHistoryError(executionError(reason, 'tải lịch sử')) }).finally(() => { if (!signal.aborted) setHistoryLoading(false) })
    services.task.getProjectTimeline(project.id, signal).then(next => { if (!signal.aborted) setTimeline(next) })
      .catch(reason => { if (!signal.aborted) setContextError(executionError(reason, 'tải các công việc liên quan')) })
    return () => controller.abort()
  }, [id, project.id, revision])
  useEffect(() => {
    if (access.actor !== 'mentor') { setMentorDisciplineScope('ready'); setMentorDisciplineItems([]); return }
    let active = true
    setMentorDisciplineScope('loading'); setMentorDisciplineItems([])
    void disciplineApi.getTaskDisciplines(id).then(result => {
      if (!active) return
      setMentorDisciplineItems(result.items); setMentorDisciplineScope('ready')
    }).catch(() => { if (active) setMentorDisciplineScope('unavailable') })
    return () => { active = false }
  }, [access.actor, id, revision])
  if (!task) return <ExecutionPage title="Chi tiết công việc" backTo={taskListUrl}><ExState loading={loading} message={error} retry={error ? reload : undefined} /></ExecutionPage>
  const allTasks = timeline?.milestones.flatMap(item => item.tasks) ?? []
  const milestone = timeline?.milestones.find(item => item.id === task.milestoneId)
  const contextValid = Boolean(milestone)
  const allowed = (code: string) => taskCapabilities.get(code)
  const mentorScopeProven = access.actor !== 'mentor' || (mentorDisciplineScope === 'ready' && Boolean(access.supervisor?.majorId) && mentorDisciplineItems.some(item => item.majorId === access.supervisor?.majorId))
  const canUpdate = contextValid && canUseTaskExecutionAction(access, 'update_task', allowed('update_task'), mentorScopeProven)
  const canUpdateStatus = contextValid && canUseTaskExecutionAction(access, 'change_task_status', allowed('change_task_status'), mentorScopeProven)
  const canApproveTask = contextValid && canApproveTaskDone(access, allowed('change_task_status'), allowed('approve_task'))
  const taskResultLocked = !['TODO', 'IN_PROGRESS', 'BLOCKED'].includes(task.status)
  const canAssign = contextValid && !taskResultLocked && canUseTaskExecutionAction(access, 'assign_task', allowed('assign_task'), mentorScopeProven)
  const canManageDependencies = contextValid && canUseTaskExecutionAction(access, 'manage_task_dependencies', allowed('manage_task_dependencies'), mentorScopeProven)
  // The current replace payload cannot prove a mentor-only discipline write scope, so this remains fail-closed.
  const canManageDisciplines = contextValid && access.actor !== 'mentor' && canUseTaskExecutionAction(access, 'manage_task_disciplines', allowed('manage_task_disciplines'), mentorScopeProven)
  // This is the exact code published by the task execution-capability contract.
  const canAddEvidence = contextValid && ['TODO', 'IN_PROGRESS', 'BLOCKED'].includes(task.status) && canUseTaskExecutionAction(access, 'add_task_evidence', allowed('add_task_evidence'), mentorScopeProven)
  const candidates = team?.members.map(member => ({ userId: member.userId, fullName: member.fullName })) ??
    [...new Map(allTasks.flatMap(item => item.assignees).map(person => [person.userId, person])).values()]
  const mayDelete = contextValid && !task.isCoreGateTask && canUseTaskExecutionAction(access, 'delete_task', allowed('delete_task'), mentorScopeProven)
  const saved = () => { setEditing(null); reload() }
  const parsedTitle = resolveTaskDisplayIdentity(task.title, task.taskCode, 'board')
  return <ExecutionPage title={parsedTitle.title} eyebrow={milestone?.title ?? project.code} backTo={taskListUrl}
    action={<>{canUpdate && <button type="button" className="ex-button" disabled={mutation.busy} onClick={() => { mutation.clear(); setEditing('content') }}><ExIcon name="edit" />Chỉnh sửa</button>}{mayDelete && <button type="button" className="ex-button border-status-error-border text-status-error-text hover:bg-status-error-bg" disabled={mutation.busy} onClick={() => { mutation.clear(); setDeleting(true) }}>Xóa công việc</button>}<IconActionButton bordered icon="refresh" label="Cập nhật" disabled={loading || mutation.busy} onClick={reload} /></>}>
    <div className="td-page">
    <div className="ex-actions mb-5 flex flex-wrap items-center gap-2">
      {parsedTitle.code && <span className="ui-code-pill">{parsedTitle.code}</span>}
      <StatusBadge status={task.status} label={taskStatusLabel(task.status)} tone={taskStatusTone(task.status)} />
      <StatusBadge tone={taskPriorityTone(task.priority)} label={`Ưu tiên ${priorityLabels[task.priority ?? '']?.toLowerCase() ?? 'chưa chọn'}`} />
      {task.isCoreGateTask && <StatusBadge tone="info" label="Việc bắt buộc theo Chặng (không thể xóa)" />}
    </div>
    <TaskLifecycleStepper status={task.status} />
    {task.status === 'BLOCKED' && (task.blockerReason || task.blockedSinceAt) && (
      <div role="alert" className="mb-4 rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text space-y-1">
        <p className="font-semibold">Công việc đang vướng mắc</p>
        {task.blockerReason && <p>{task.blockerReason}</p>}
        {task.blockedSinceAt && <p className="text-xs opacity-90">Thời điểm ghi nhận vướng mắc: {dateTimeLabel(task.blockedSinceAt)}</p>}
      </div>
    )}
    <TaskReviewCallout
      task={task}
      canUpdateStatus={canApproveTask}
      busy={mutation.busy}
      onAccept={(reason) => task.concurrencyToken ? mutation.run(() => services.task.updateTaskStatus(task.id, { newStatus: 'DONE', reason: reason ?? null, concurrencyToken: task.concurrencyToken! }), reload, 'Đã nghiệm thu công việc đạt yêu cầu.') : Promise.resolve(false)}
      onRequestChanges={(reason) => task.concurrencyToken ? mutation.run(() => services.task.updateTaskStatus(task.id, { newStatus: 'IN_PROGRESS', reason: reason.trim() || null, concurrencyToken: task.concurrencyToken! }), reload, 'Đã chuyển trạng thái và yêu cầu chỉnh sửa.') : Promise.resolve(false)}
    />

    {error && <ExState message={error} retry={reload} />}{contextError && <ExState message={contextError} retry={reload} />}
    {timeline && !contextValid && <p className="ex-notice ex-notice-error" role="alert">Công việc này không thuộc đồ án đang xem. <Link className="ex-link" to={`${routeBase}/tasks`}>Về danh sách công việc</Link></p>}
    {mutation.error && <p className="ex-notice ex-notice-error" role="alert">{mutation.error}</p>}{mutation.notice && <p className="ex-notice" role="status">{mutation.notice}</p>}
    {editing === 'content' && (
      <Modal open title="Chỉnh sửa công việc" description={task.title} busy={mutation.busy} onClose={() => setEditing(null)}>
        <TaskContentEditor
          projectId={project.id}
          task={task}
          timeline={timeline}
          busy={mutation.busy}
          onCancel={() => setEditing(null)}
          onSubmit={payload => task.concurrencyToken
            ? mutation.run(
                () => saveEditedTask(task, payload, {
                  onTaskProgress: (latest) => setTask(prev => (prev ? { ...prev, ...latest } : latest)),
                }),
                saved,
              )
            : Promise.resolve(false)}
        />
      </Modal>
    )}
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start"><div className="xl:col-span-8 space-y-5 min-w-0">
      <section className="ex-panel"><div className="ex-panel-heading"><h2>Nội dung công việc</h2></div><div className="ex-padding ex-stack"><p className="ex-prose">{task.description?.trim() || 'Chưa có mô tả cho công việc này.'}</p><dl className="ex-facts"><div><dt>Bắt đầu dự kiến</dt><dd>{dateTimeLabel(task.startAt)}</dd></div><div><dt>Hạn hoàn thành</dt><dd>{dateTimeLabel(task.dueAt)}</dd></div>{task.parentTaskId && <div><dt>Thuộc công việc</dt><dd><Link className="ex-link" to={`${routeBase}/tasks/${task.parentTaskId}`}>{allTasks.find(item => item.id === task.parentTaskId)?.title ?? 'Xem công việc cha'}</Link></dd></div>}<div><dt>Mốc đồ án</dt><dd>{milestone ? (access.actor === 'mentor' ? milestone.title : <Link className="ex-link" to={`${routeBase}/milestones/${milestone.id}`}>{milestone.title}</Link>) : 'Đang tải thông tin mốc…'}</dd></div>{task.description?.match(/Cuộc họp #(\d+)/i)?.[1] && <div><dt>Nguồn phát sinh</dt><dd><Link className="ex-link" to={`${routeBase}/meetings/${task.description.match(/Cuộc họp #(\d+)/i)![1]}`}>Xem cuộc họp nguồn</Link></dd></div>}</dl></div></section>
      {contextValid && <TaskCriteriaPanel key={`criteria-${task.id}`} taskId={task.id} revision={revision} />}
      {contextValid && <div className="mb-4"><TaskBreakdownAiPanel key={`ai-bd-${task.id}`} projectId={project.id} taskId={task.id} taskTitle={task.title} taskDescription={task.description} onCriteriaApplied={reload} /></div>}
      <section className="ex-panel"><div className="ex-panel-heading"><div><h2>Công việc tiền đề (phụ thuộc)</h2><p>Các công việc cần hoàn thành hoặc bắt đầu trước khi thực hiện việc này.</p></div>{canManageDependencies && <button className="ex-text-button" disabled={mutation.busy} onClick={() => { mutation.clear(); setEditing('dependency') }}>Thêm liên kết</button>}</div>
        <div className="ex-padding">{task.dependencies.length ? <ul className="space-y-2.5">{task.dependencies.map(dependency => {
          const predecessor = allTasks.find(item => item.id === dependency.dependsOnTaskId)
          const isSatisfied = predecessor?.status === 'DONE'
          return <li key={dependency.id} className="flex items-start justify-between gap-3 rounded-lg border border-hairline bg-canvas p-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link className="ex-link font-semibold" to={`${routeBase}/tasks/${dependency.dependsOnTaskId}`}>{predecessor?.title ?? 'Xem công việc tiền đề'}</Link>
                {predecessor && <StatusBadge status={predecessor.status} label={taskStatusLabel(predecessor.status)} tone={taskStatusTone(predecessor.status)} />}
              </div>
              <small className="block text-xs text-ink-soft">
                {dependencyLabels[dependency.dependencyType] ?? 'Cần hoàn thành công việc tiền đề trước'}
                {predecessor && <span className={`ml-1.5 font-semibold ${isSatisfied ? 'text-status-success-text' : 'text-status-warning-text'}`}>· {isSatisfied ? 'Đã đáp ứng' : 'Chưa hoàn thành'}</span>}
              </small>
            </div>
            {canManageDependencies && <button className="ex-text-button ex-danger-text shrink-0" disabled={mutation.busy} onClick={() => { if (task.concurrencyToken) void mutation.run(() => services.task.removeTaskDependency(task.id, dependency.dependsOnTaskId, task.concurrencyToken!), reload) }}>Bỏ liên kết</button>}
          </li>
        })}</ul> : <p className="ex-muted">Chưa có công việc tiền đề nào.</p>}
          {editing === 'dependency' && <DependencyEditor tasks={allTasks.filter(item => item.id !== task.id && !task.dependencies.some(dependency => dependency.dependsOnTaskId === item.id))} busy={mutation.busy} onCancel={() => setEditing(null)} onSubmit={(dependsOnTaskId, dependencyType) => task.concurrencyToken ? mutation.run(() => services.task.addTaskDependency({ taskId: task.id, dependsOnTaskId, dependencyType, concurrencyToken: task.concurrencyToken! }), saved) : Promise.resolve(false)} />}
        </div>
      </section>
      <section className="ex-panel"><div className="ex-panel-heading"><h2>Lịch sử cập nhật</h2></div><div className="ex-padding">{historyLoading ? <ExState loading /> : historyError ? <ExState message={historyError} retry={reload} /> : history.length ? <TaskHistoryList history={history} /> : <p className="ex-muted">Chưa có thay đổi trạng thái.</p>}</div></section>
      <TaskEvidenceAndComments taskId={task.id} projectId={project.id} majors={project.majors ?? []} mentorMajorId={access.actor === 'mentor' ? access.supervisor?.majorId ?? null : null} canAddEvidence={canAddEvidence} />
      <TaskDisciplinePanel taskId={task.id} majors={project.majors} canManage={canManageDisciplines} />
      {task.isCoreGateTask ? (
        <p className="ex-muted">Công việc bắt buộc do hệ thống tự sinh theo Khung kế hoạch học vụ (Chặng đánh giá) nên không thể xóa.</p>
      ) : mayDelete && deleting ? (
        <ExConfirm title="Xóa công việc này?" description="Công việc sẽ được chuyển sang trạng thái đã xóa (có thể hoàn tác trong 5 giây). Các công việc bắt buộc theo Chặng, đã hoàn thành, thuộc đợt đã đóng hoặc đã gắn minh chứng học thuật không thể xóa." busy={mutation.busy} onCancel={() => setDeleting(false)} onConfirm={() => { if (task.concurrencyToken) { const deletedInfo = { id: task.id, title: task.title }; void mutation.run(() => services.task.deleteTask(task.id, task.concurrencyToken!), () => navigate(`${routeBase}/tasks`, { replace: true, state: { deletedTask: deletedInfo } }), 'Đã xóa công việc.') } }} />
      ) : !mayDelete && access.canManageStructure && !access.readOnly && allowed('delete_task')?.allowed === false ? (
        <p className="ex-muted">{task.status === 'DONE' ? 'Công việc đã hoàn thành nên không thể xóa — hãy mở lại trạng thái nếu cần chỉnh sửa.' : 'Công việc thuộc đợt đã đóng hoặc đã gắn minh chứng học thuật nên không thể xóa — hãy chuyển trạng thái sang Đã hủy.'}</p>
      ) : null}
    </div><aside className="xl:col-span-4 space-y-5 min-w-0">
      {canUpdateStatus && (
        <details className="ex-panel" key={task.status}>
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink">Đổi trạng thái</summary>
          <div className="ex-padding">
            <StatusEditor task={task} canApproveDone={canApproveTask} busy={mutation.busy}
              onSubmit={(newStatus, reason) => task.concurrencyToken ? mutation.run(() => services.task.updateTaskStatus(task.id, {
                newStatus, reason: reason.trim() || null, concurrencyToken: task.concurrencyToken!,
              }), reload, 'Đã cập nhật trạng thái.') : Promise.resolve(false)}
            />
          </div>
        </details>
      )}
      <section className="ex-panel"><div className="ex-panel-heading"><h2>Người phụ trách</h2>{canAssign && <button className="ex-text-button" disabled={mutation.busy} onClick={() => { mutation.clear(); setEditing('assignees') }}>Phân công</button>}</div>
        <div className="ex-padding">{editing === 'assignees' && canAssign ? <AssigneeEditor key={task.updatedAt} task={task} candidates={candidates} busy={mutation.busy} onCancel={() => setEditing(null)} onSubmit={ids => task.concurrencyToken ? mutation.run(() => services.task.setTaskAssignees(task.id, ids, task.concurrencyToken!), saved) : Promise.resolve(false)} />
          : task.assignees.length > 0 ? <ul className="space-y-2">{task.assignees.map(person => <li key={person.userId} className="flex items-center gap-2.5 text-sm font-medium text-ink"><Avatar name={person.userFullName} size="sm" shape="circle" /><span className="truncate">{person.userFullName}</span></li>)}</ul> : <p className="ex-muted">Chưa phân công người phụ trách.</p>}{!team && editing === 'assignees' && <ExState message={teamLoadError ?? 'Chưa tải được danh sách thành viên nhóm. Bạn vẫn xem được công việc nhưng chưa giao được người phụ trách.'} retry={retryTeam} />}</div>
        {taskResultLocked && <p className="ex-padding ex-muted">Phân công đã khóa khi chờ nghiệm thu hoặc hoàn thành. Nếu cần chỉnh sửa, trưởng nhóm hoặc GVHD phải mở lại công việc và ghi lý do.</p>}
      </section>
      {contextValid && (
        <TaskTaxonomyPanel
          projectId={project.id}
          task={task}
          canEdit={false}
          canEditCatalog={false}
          onUpdated={reload}
        />
      )}
    </aside></div>
    </div>
  </ExecutionPage>
}

function TaskHistoryList({ history }: { history: TaskStatusHistoryDto[] }) {
  const sorted = [...history].sort((a, b) => utcTimestamp(b.changedAt) - utcTimestamp(a.changedAt) || b.id - a.id)
  const pager = useClientPagination(sorted, 6)
  return (
    <div className="space-y-3">
      <ol className="ex-history">
        {pager.paginatedItems.map(item => (
          <li key={item.id}>
            <strong>{item.oldStatus ? taskStatusLabel(item.oldStatus) : 'Tạo công việc'} → {taskStatusLabel(item.newStatus)}</strong>
            <time>{dateTimeLabel(item.changedAt)} · {item.changedByFullName}</time>
            {item.reason && <p>{item.reason}</p>}
          </li>
        ))}
      </ol>
      {pager.showPagination && (
        <Pagination
          page={pager.page}
          pages={pager.pages}
          total={pager.total}
          pageSize={pager.pageSize}
          onPage={pager.setPage}
        />
      )}
    </div>
  )
}

function formatCalendarIsoVn(isoDate?: string | null): string | null {
  if (!isoDate) return null
  const parts = isoDate.slice(0, 10).split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : null
}

export function TaskContentEditor({
  projectId,
  task,
  timeline,
  busy,
  onCancel,
  onSubmit,
}: {
  projectId?: number
  task: TaskDto
  timeline: ProjectTimelineDataDto | null
  busy: boolean
  onCancel: () => void
  onSubmit: (payload: TaskEditPayload) => Promise<boolean>
}) {
  const effectiveProjectId = projectId ?? timeline?.projectId ?? 0
  const [validation, setValidation] = useState('')
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<number>(task.milestoneId)
  const [sprints, setSprints] = useState<SprintDto[]>([])
  const [projectLabels, setProjectLabels] = useState<ProjectLabelDto[]>([])
  const [sprintId, setSprintId] = useState<string>(() => (task.sprintId != null ? String(task.sprintId) : ''))
  const [storyPoints, setStoryPoints] = useState<string>(() => (task.storyPoints != null ? String(task.storyPoints) : ''))
  const [selectedLabels, setSelectedLabels] = useState<string[]>(() => task.labels ?? [])
  const [taskCategory, setTaskCategory] = useState<string>(() => task.taskCategory ?? '')
  const [disciplineSubStatus, setDisciplineSubStatus] = useState<string>(() => task.disciplineSubStatus ?? '')
  const [handoffFlag, setHandoffFlag] = useState<string>(() => task.handoffFlag ?? 'NONE')
  const [criteriaText, setCriteriaText] = useState<string>('')
  const [loadedCriteria, setLoadedCriteria] = useState<Array<{ title: string; isCompleted: boolean }>>([])
  const [criteriaDirty, setCriteriaDirty] = useState(false)
  const [criteriaStatus, setCriteriaStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [canManageCriteria, setCanManageCriteria] = useState(false)
  const [criteriaRetryKey, setCriteriaRetryKey] = useState(0)

  useEffect(() => {
    if (!effectiveProjectId) return
    const controller = new AbortController()
    if (typeof services.task.getProjectSprints === 'function') {
      void Promise.resolve(services.task.getProjectSprints(effectiveProjectId, 1, 50, controller.signal))
        .then((res) => { if (!controller.signal.aborted && Array.isArray(res?.items)) setSprints(res.items) })
        .catch(() => { /* Optional sprint catalog */ })
    }
    if (typeof listProjectLabels === 'function') {
      void Promise.resolve(listProjectLabels(effectiveProjectId, controller.signal))
        .then((items) => { if (!controller.signal.aborted && Array.isArray(items)) setProjectLabels(items) })
        .catch(() => { /* Optional label catalog */ })
    }
    return () => controller.abort()
  }, [effectiveProjectId])

  useEffect(() => {
    if (typeof getTaskCriteria !== 'function') {
      setCriteriaStatus('error')
      setCanManageCriteria(false)
      return
    }
    const controller = new AbortController()
    setCriteriaStatus('loading')
    void Promise.resolve(getTaskCriteria(task.id, controller.signal))
      .then((res) => {
        if (controller.signal.aborted) return
        if (res && Array.isArray(res.items)) {
          setLoadedCriteria(res.items.map((item) => ({ title: item.title, isCompleted: Boolean(item.isCompleted) })))
          setCriteriaText(res.items.map((item) => item.title).join('\n'))
          setCriteriaDirty(false)
          setCanManageCriteria(Boolean(res.canManage))
          setCriteriaStatus('ready')
        } else {
          setCanManageCriteria(false)
          setCriteriaStatus('error')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCanManageCriteria(false)
          setCriteriaStatus('error')
        }
      })
    return () => controller.abort()
  }, [task.id, criteriaRetryKey])

  const canEditCriteria = criteriaStatus === 'ready' && canManageCriteria

  const selectedMilestone = timeline?.milestones.find(item => item.id === selectedMilestoneId)
  const minDate = selectedMilestone?.startDate?.slice(0, 10)
  const maxDate = selectedMilestone?.dueDate?.slice(0, 10)
  const startVn = formatCalendarIsoVn(minDate)
  const dueVn = formatCalendarIsoVn(maxDate)
  const rangeText = startVn && dueVn ? `${startVn} – ${dueVn}` : startVn ? `từ ${startVn}` : dueVn ? `đến ${dueVn}` : null
  const mergedLabelOptions: Array<{ slug: string; name: string }> = [
    ...projectLabels.map((l) => {
      const localized = safeLocalizeProjectLabel(l.slug)
      const displayName = l.isSystem || l.name.trim().toLowerCase() === l.slug.trim().toLowerCase()
        ? (localized !== l.slug ? localized : l.name)
        : l.name
      return { slug: l.slug, name: displayName }
    }),
    ...selectedLabels
      .filter((slug) => !projectLabels.some((l) => l.slug === slug))
      .map((slug) => ({ slug, name: safeLocalizeProjectLabel(slug) })),
  ]

  const [startAtVal, setStartAtVal] = useState(() => localDateTime(task.startAt))
  const [dueAtVal, setDueAtVal] = useState(() => localDateTime(task.dueAt))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const start = String(form.get('startAt') ?? '')
    const due = String(form.get('dueAt') ?? '')
    if (!title || (start && due && due < start)) {
      setValidation('Nhập tên công việc và chọn hạn bằng hoặc sau ngày bắt đầu.')
      return
    }
    const parsedCriteria = canEditCriteria && criteriaDirty
      ? criteriaText.split('\n').map((line) => line.trim()).filter(Boolean)
      : undefined
    if (parsedCriteria && parsedCriteria.length > MAX_TASK_CRITERIA_ITEMS) {
      setValidation(
        `Tối đa ${MAX_TASK_CRITERIA_ITEMS} tiêu chí nghiệm thu cho mỗi công việc (hiện có ${parsedCriteria.length} dòng). Vui lòng rút gọn trước khi lưu.`,
      )
      return
    }
    const parsedCriteriaItems = parsedCriteria
      ? (() => {
          const remaining = [...loadedCriteria]
          return parsedCriteria.map((title) => {
            const matchIdx = remaining.findIndex((item) => item.title.trim() === title)
            if (matchIdx >= 0) {
              const [matched] = remaining.splice(matchIdx, 1)
              return { title, isCompleted: matched.isCompleted }
            }
            return { title, isCompleted: false }
          })
        })()
      : undefined
    setValidation('')
    const parsedSprintId = sprintId.trim() ? Number(sprintId) : null
    const parsedPoints = storyPoints.trim() ? Number(storyPoints) : null
    void onSubmit({
      milestoneId: Number(form.get('milestoneId')),
      parentTaskId: task.parentTaskId ?? null,
      title,
      description: String(form.get('description') ?? '').trim() || null,
      priority: String(form.get('priority')),
      startAt: toUtcDateTime(start),
      dueAt: toUtcDateTime(due),
      sprintId: parsedSprintId,
      storyPoints: parsedPoints,
      labels: selectedLabels,
      taskCategory: taskCategory || null,
      disciplineSubStatus: disciplineSubStatus || null,
      handoffFlag: handoffFlag || 'NONE',
      ...(parsedCriteria !== undefined ? { initialCriteria: parsedCriteria, initialCriteriaItems: parsedCriteriaItems } : {}),
    })
  }

  return (
    <section className="ex-panel" aria-label="Chỉnh sửa công việc">
      <div className="ex-panel-heading"><h2>Chỉnh sửa công việc</h2></div>
      <form className="ex-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="ex-fields">
            <label className="ex-full">Tên công việc<input autoFocus name="title" defaultValue={task.title} required maxLength={255} /></label>
            <label className="ex-full">Mô tả<textarea name="description" defaultValue={task.description ?? ''} rows={3} maxLength={10000} /></label>
            <label>Mốc đồ án<select name="milestoneId" value={selectedMilestoneId} onChange={event => setSelectedMilestoneId(Number(event.target.value))}>{timeline?.milestones.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
            <label>Mức ưu tiên<select name="priority" defaultValue={task.priority ?? 'MEDIUM'}>{Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Bắt đầu dự kiến<DateTimePicker name="startAt" disablePast delegatePastValidation min={minDate ? `${minDate}T00:00` : undefined} max={dueAtVal || (maxDate ? `${maxDate}T23:59` : undefined)} value={startAtVal} onChange={setStartAtVal} /></label>
            <label>Hạn hoàn thành<DateTimePicker name="dueAt" disablePast delegatePastValidation min={startAtVal || (minDate ? `${minDate}T00:00` : undefined)} max={maxDate ? `${maxDate}T23:59` : undefined} value={dueAtVal} onChange={setDueAtVal} /></label>
            <label>
              Đợt thực hiện
              <select name="sprintId" value={sprintId} onChange={(e) => setSprintId(e.target.value)}>
                <option value="">Chưa xếp đợt</option>
                {sprintId && !sprints.some((s) => String(s.id) === sprintId) && (
                  <option value={sprintId}>Đợt #{sprintId}</option>
                )}
                {sprints.filter((s) => s.status !== 'COMPLETED' || String(s.id) === sprintId).map((s) => (
                  <option key={s.id} value={s.id}>{formatSprintDisplayName(s.name)}</option>
                ))}
              </select>
            </label>
            <label>
              Điểm khối lượng
              <select name="storyPoints" value={storyPoints} onChange={(e) => setStoryPoints(e.target.value)}>
                <option value="">— Chưa ước lượng —</option>
                {[1, 2, 3, 5, 8, 13].map((pt) => <option key={pt} value={pt}>{pt} điểm</option>)}
              </select>
            </label>
            <label>
              Nhóm hạng mục
              <select name="taskCategory" value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)}>
                <option value="">— Chưa phân loại —</option>
                {TASK_CATEGORY_GROUPS.map((group) => (
                  <optgroup key={group.group} label={group.group}>
                    {group.options.map((option) => (
                      <option key={option} value={option}>{safeLocalizeTaskCategory(option)}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label>
              Trạng thái chuyên môn
              <select name="disciplineSubStatus" value={disciplineSubStatus} onChange={(e) => setDisciplineSubStatus(e.target.value)}>
                <option value="">— Mặc định —</option>
                {TASK_SUB_STATUS_GROUPS.map((group) => (
                  <optgroup key={group.group} label={group.group}>
                    {group.options.map((option) => (
                      <option key={option.value} value={option.value}>{cleanTaxonomyOptionLabel(option.label)}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="ex-full">
              Cờ chuyển giao liên ngành
              <select name="handoffFlag" value={handoffFlag} onChange={(e) => setHandoffFlag(e.target.value)}>
                {HANDOFF_FLAG_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{cleanTaxonomyOptionLabel(option.label)}</option>
                ))}
              </select>
            </label>
            {mergedLabelOptions.length > 0 && (
              <fieldset className="ex-full">
                <legend className="text-xs font-semibold text-ink-soft">Nhãn dự án</legend>
                <div className="mt-1 flex flex-wrap gap-2">
                  {mergedLabelOptions.map((label) => (
                    <label key={label.slug} className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-canvas px-2 py-1 text-xs">
                      <input
                        type="checkbox"
                        name="label"
                        value={label.slug}
                        checked={selectedLabels.includes(label.slug)}
                        onChange={() => setSelectedLabels((prev) => (prev.includes(label.slug) ? prev.filter((x) => x !== label.slug) : [...prev, label.slug]))}
                      />
                      <span>{label.name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="ex-full">
              Tiêu chí nghiệm thu (mỗi dòng 1 tiêu chí, tối đa {MAX_TASK_CRITERIA_ITEMS} mục)
              <textarea
                name="initialCriteria"
                rows={2}
                maxLength={5000}
                value={criteriaText}
                disabled={busy || !canEditCriteria}
                onChange={(e) => {
                  if (!canEditCriteria) return
                  setCriteriaText(e.target.value)
                  setCriteriaDirty(true)
                }}
                placeholder={
                  criteriaStatus === 'loading'
                    ? 'Đang tải danh sách tiêu chí nghiệm thu…'
                    : criteriaStatus === 'error'
                      ? 'Chưa tải được tiêu chí nghiệm thu hiện có.'
                      : !canManageCriteria
                        ? 'Bạn chỉ có quyền xem tiêu chí nghiệm thu.'
                        : 'Nhập hoặc cập nhật tiêu chí nghiệm thu…'
                }
              />
              {criteriaStatus === 'loading' && (
                <small className="mt-1 block text-xs text-ink-muted">
                  Đang tải tiêu chí nghiệm thu hiện có…
                </small>
              )}
              {criteriaStatus === 'error' && (
                <small className="mt-1 block text-xs text-status-warning-text">
                  Chưa tải được tiêu chí nghiệm thu hiện có nên tạm khóa mục này để tránh ghi đè. Các trường khác vẫn lưu bình thường.{' '}
                  <button
                    type="button"
                    className="underline font-semibold"
                    onClick={() => setCriteriaRetryKey((v) => v + 1)}
                  >
                    Thử tải lại tiêu chí
                  </button>
                </small>
              )}
              {criteriaStatus === 'ready' && !canManageCriteria && (
                <small className="mt-1 block text-xs text-ink-muted">
                  Bạn chỉ có quyền xem tiêu chí nghiệm thu của công việc này.
                </small>
              )}
            </label>
          </div>
          <p className="ex-muted mt-3">Thời gian tính theo giờ Việt Nam (UTC+7).{rangeText ? ` Khung thời gian của mốc: ${rangeText}.` : ''}</p>
          {validation && <p role="alert" className="ex-notice ex-notice-error mt-3">{validation}</p>}
          <div className="ex-form-footer"><button className="ex-button" type="button" onClick={onCancel}>Hủy</button><button className="ex-button ex-button-primary">{busy ? 'Đang lưu…' : 'Lưu nội dung'}</button></div>
        </fieldset>
      </form>
    </section>
  )
}
export function AssigneeEditor({ task, candidates, busy, onCancel, onSubmit }: { task: TaskDto; candidates: { userId: number; fullName: string }[]; busy: boolean; onCancel: () => void; onSubmit: (ids: number[]) => Promise<boolean> }) {
  return <form onSubmit={event => { event.preventDefault(); void onSubmit(new FormData(event.currentTarget).getAll('assignee').map(Number)) }}><fieldset disabled={busy}><legend className="ex-muted">Chọn người cùng phụ trách công việc</legend><div className="ex-checks">{candidates.map(person => <label key={person.userId}><input name="assignee" type="checkbox" value={person.userId} defaultChecked={task.assignees.some(item => item.userId === person.userId)} />{person.fullName}</label>)}</div><div className="ex-form-footer"><button className="ex-button" type="button" onClick={onCancel}>Hủy</button><button className="ex-button ex-button-primary">Lưu phân công</button></div></fieldset></form>
}
export function DependencyEditor({ tasks, busy, onCancel, onSubmit }: { tasks: { id: number; title: string }[]; busy: boolean; onCancel: () => void; onSubmit: (id: number, type: string) => Promise<boolean> }) {
  return <form className="mt-4" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); void onSubmit(Number(form.get('dependency')), String(form.get('type'))) }}><fieldset disabled={busy}><div className="ex-fields"><label className="ex-full">Công việc liên quan<select name="dependency" required defaultValue=""><option value="" disabled>Chọn công việc</option>{tasks.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="ex-full">Mối liên hệ<select name="type" defaultValue="FINISH_TO_START">{Object.entries(dependencyLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label></div><div className="ex-form-footer"><button className="ex-button" type="button" onClick={onCancel}>Hủy</button><button className="ex-button ex-button-primary" disabled={!tasks.length}>Lưu liên kết</button></div></fieldset></form>
}
export function StatusEditor({ task, busy, canApproveDone = true, onSubmit }: { task: TaskDto; busy: boolean; canApproveDone?: boolean; onSubmit: (status: string, reason: string) => Promise<boolean> }) {
  const rawNext = taskTransitions[task.status] ?? []
  const next = canApproveDone ? rawNext : rawNext.filter(value => value !== 'DONE')
  const hiddenDoneOption = !canApproveDone && rawNext.includes('DONE')
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  const [fieldError, setFieldError] = useState('')
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const status = String(form.get('status'))
    const reason = String(form.get('reason') ?? '')
    if (status === 'BLOCKED' && reason.trim().length < 15) {
      setFieldError('Cần nhập lý do vướng mắc tối thiểu 15 ký tự trước khi chuyển sang trạng thái Vướng mắc.')
      reasonRef.current?.focus()
      return
    }
    if (task.status === 'DONE' && status !== 'DONE' && !reason.trim()) {
      setFieldError('Cần ghi lý do thay đổi công việc đã hoàn thành để lưu lịch sử và kiểm tra ảnh hưởng.')
      reasonRef.current?.focus()
      return
    }
    if (task.status === 'CANCELLED' && status === 'TODO' && !reason.trim()) {
      setFieldError('Cần ghi lý do khôi phục công việc đã hủy để lưu lịch sử và kiểm tra ảnh hưởng nếu công việc từng hoàn thành.')
      reasonRef.current?.focus()
      return
    }
    setFieldError('')
    void onSubmit(status, reason)
  }
  return <form onSubmit={submit}><fieldset disabled={busy}><label className="ex-field">Trạng thái tiếp theo<select name="status" defaultValue={next[0] ?? ''} required>{next.map(value => <option key={value} value={value}>{taskStatusLabel(value)}</option>)}</select></label>{hiddenDoneOption && <p className="ex-muted mt-2 text-xs">Thành viên thực hiện chuyển công việc sang Chờ nghiệm thu để Trưởng nhóm hoặc GVHD duyệt hoàn thành.</p>}<label className="ex-field mt-4">Ghi chú thay đổi<textarea ref={reasonRef} name="reason" rows={2} maxLength={1000} aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? 'task-status-reason-error' : undefined} onChange={() => { if (fieldError) setFieldError('') }} placeholder="Vướng mắc hoặc lý do cập nhật (nếu có)" /></label>{fieldError && <p id="task-status-reason-error" className="ex-notice ex-notice-error" role="alert">{fieldError}</p>}<button className="ex-button ex-button-primary mt-4 w-full" disabled={!next.length}>{busy ? 'Đang lưu…' : 'Cập nhật trạng thái'}</button></fieldset></form>
}
