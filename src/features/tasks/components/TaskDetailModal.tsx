import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/ui/Avatar'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { Modal } from '../../../components/ui/Modal'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { resolveTaskDisplayIdentity } from '../task-display-utils'
import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { ExConfirm, ExIcon, ExState } from '../../execution/execution-ui'
import { dateTimeLabel, dependencyLabels, executionError, priorityLabels } from '../../execution/execution-utils'
import { useExecutionMutation } from '../../execution/useExecutionMutation'
import { services } from '../../../services/service-gateway'
import type { ProjectTimelineDataDto, TaskDto, TaskStatusHistoryDto } from '../../../types/backend'
import { taskStatusLabel, utcTimestamp } from '../../projects/utils/collaboration-workspace'
import { TaskEvidenceAndComments } from './TaskEvidenceAndComments'
import { TaskDisciplinePanel } from './TaskDisciplinePanel'
import { TaskLifecycleStepper } from './TaskLifecycleStepper'
import { TaskReviewCallout } from './TaskReviewCallout'
import { TaskTaxonomyPanel } from './TaskTaxonomyPanel'
import { useTaskExecutionCapabilities } from '../../execution/hooks/useTaskExecutionCapabilities'
import { canApproveTaskDone, canUseTaskExecutionAction } from '../../execution/execution-authority'
import * as disciplineApi from '../../projects/api/discipline-governance-api'
import { saveEditedTask } from '../task-edit-persistence'
import {
  TaskContentEditor,
  AssigneeEditor,
  DependencyEditor,
  StatusEditor,
  taskStatusTone,
  taskPriorityTone,
} from '../pages/TaskDetailPage'

export function TaskDetailModal({
  taskId,
  onClose,
  onTaskUpdated,
  onTaskDeleted,
}: {
  taskId: number
  onClose: () => void
  onTaskUpdated?: () => void
  onTaskDeleted?: (deleted: { id: number; title: string }) => void
}) {
  const access = useExecutionAccess()
  const { project, routeBase, team, teamLoadError, retryTeam } = access

  const [revision, setRevision] = useState(0)
  const [task, setTask] = useState<TaskDto | null>(null)
  const [history, setHistory] = useState<TaskStatusHistoryDto[]>([])
  const [timeline, setTimeline] = useState<ProjectTimelineDataDto | null>(null)
  const taskCapabilities = useTaskExecutionCapabilities(taskId, revision)
  const [loading, setLoading] = useState(true)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [error, setError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [contextError, setContextError] = useState('')
  const [mentorDisciplineScope, setMentorDisciplineScope] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [mentorDisciplineItems, setMentorDisciplineItems] = useState<disciplineApi.TaskDiscipline[]>([])
  const [editing, setEditing] = useState<'content' | 'assignees' | 'dependency' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [childModalOpen, setChildModalOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'evidence' | 'history' | 'discipline'>('evidence')

  const reload = () => {
    setRevision(value => value + 1)
    onTaskUpdated?.()
  }

  const mutation = useExecutionMutation({ onForbidden: reload })

  useEffect(() => {
    if (!Number.isSafeInteger(taskId) || taskId < 1) {
      setError('Đường dẫn công việc không hợp lệ.')
      setLoading(false)
      return
    }
    const controller = new AbortController()
    const signal = controller.signal
    setLoading(true)
    setError('')
    setHistoryError('')
    setContextError('')
    setHistoryLoading(true)

    services.task.getTask(taskId, signal)
      .then(next => { if (!signal.aborted) setTask(next) })
      .catch(reason => { if (!signal.aborted) setError(executionError(reason, 'tải công việc')) })
      .finally(() => { if (!signal.aborted) setLoading(false) })

    services.task.getTaskHistory(taskId, signal)
      .then(items => { if (!signal.aborted) setHistory(items) })
      .catch(reason => { if (!signal.aborted) setHistoryError(executionError(reason, 'tải lịch sử')) })
      .finally(() => { if (!signal.aborted) setHistoryLoading(false) })

    services.task.getProjectTimeline(project.id, signal)
      .then(next => { if (!signal.aborted) setTimeline(next) })
      .catch(reason => { if (!signal.aborted) setContextError(executionError(reason, 'tải các công việc liên quan')) })

    return () => controller.abort()
  }, [taskId, project.id, revision])

  useEffect(() => {
    if (access.actor !== 'mentor') {
      setMentorDisciplineScope('ready')
      setMentorDisciplineItems([])
      return
    }
    let active = true
    setMentorDisciplineScope('loading')
    setMentorDisciplineItems([])
    void disciplineApi.getTaskDisciplines(taskId).then(result => {
      if (!active) return
      setMentorDisciplineItems(result.items)
      setMentorDisciplineScope('ready')
    }).catch(() => { if (active) setMentorDisciplineScope('unavailable') })
    return () => { active = false }
  }, [access.actor, taskId, revision])

  const allTasks = timeline?.milestones.flatMap(item => item.tasks) ?? []
  const milestone = timeline?.milestones.find(item => item.id === task?.milestoneId)
  const contextValid = Boolean(milestone)
  const allowed = (code: string) => taskCapabilities.get(code)
  const mentorScopeProven = access.actor !== 'mentor' || (
    mentorDisciplineScope === 'ready' &&
    Boolean(access.supervisor?.majorId) &&
    mentorDisciplineItems.some(item => item.majorId === access.supervisor?.majorId)
  )

  const canUpdate = contextValid && canUseTaskExecutionAction(access, 'update_task', allowed('update_task'), mentorScopeProven)
  const canUpdateStatus = contextValid && canUseTaskExecutionAction(access, 'change_task_status', allowed('change_task_status'), mentorScopeProven)
  const canApproveTask = contextValid && canApproveTaskDone(access, allowed('change_task_status'), allowed('approve_task'))
  const taskResultLocked = !task || !['TODO', 'IN_PROGRESS', 'BLOCKED'].includes(task.status)
  const canAssign = contextValid && !taskResultLocked && canUseTaskExecutionAction(access, 'assign_task', allowed('assign_task'), mentorScopeProven)
  const canManageDependencies = contextValid && canUseTaskExecutionAction(access, 'manage_task_dependencies', allowed('manage_task_dependencies'), mentorScopeProven)
  const canManageDisciplines = contextValid && access.actor !== 'mentor' && canUseTaskExecutionAction(access, 'manage_task_disciplines', allowed('manage_task_disciplines'), mentorScopeProven)
  const canAddEvidence = contextValid && Boolean(task && ['TODO', 'IN_PROGRESS', 'BLOCKED'].includes(task.status)) && canUseTaskExecutionAction(access, 'add_task_evidence', allowed('add_task_evidence'), mentorScopeProven)
  const candidates = team?.members.map(member => ({ userId: member.userId, fullName: member.fullName })) ??
    [...new Map(allTasks.flatMap(item => item.assignees).map(person => [person.userId, person])).values()]
  const mayDelete = contextValid && !task?.isCoreGateTask && canUseTaskExecutionAction(access, 'delete_task', allowed('delete_task'), mentorScopeProven)

  const saved = () => {
    setEditing(null)
    reload()
  }

  const parsedTitle = task ? resolveTaskDisplayIdentity(task.title, task.taskCode, 'board') : null
  const titleText = parsedTitle ? parsedTitle.title : 'Chi tiết công việc'

  return (
    <Modal
      open={!childModalOpen}
      title={titleText}
      description={milestone ? `Mốc: ${milestone.title}` : undefined}
      busy={mutation.busy}
      onClose={onClose}
      className="app-modal--xl"
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <Link
            to={`${routeBase}/tasks/${taskId}`}
            className="inline-flex min-h-10 items-center text-sm font-semibold text-primary underline"
          >
            Mở trang chi tiết đầy đủ →
          </Link>
          <button
            type="button"
            className="app-modal__button app-modal__button--primary"
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      )}
    >
      <div className="space-y-4">
        {/* Badges and actions bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {task && (
              <>
                {parsedTitle?.code && <span className="ui-code-pill">{parsedTitle.code}</span>}
                <StatusBadge
                  status={task.status}
                  label={taskStatusLabel(task.status)}
                  tone={taskStatusTone(task.status)}
                />
                <StatusBadge
                  tone={taskPriorityTone(task.priority)}
                  label={`Ưu tiên ${priorityLabels[task.priority ?? '']?.toLowerCase() ?? 'chưa chọn'}`}
                />
                {task.isCoreGateTask && (
                  <StatusBadge tone="info" label="Việc bắt buộc theo Chặng (không thể xóa)" />
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <IconActionButton
              bordered
              size="sm"
              icon="refresh"
              label="Làm mới"
              disabled={loading || mutation.busy}
              onClick={reload}
            />
            {canUpdate && (
              <button
                type="button"
                className="ex-button text-xs"
                disabled={mutation.busy}
                onClick={() => {
                  mutation.clear()
                  setEditing('content')
                }}
              >
                <ExIcon name="edit" />
                Sửa nội dung
              </button>
            )}
            {mayDelete && (
              <button
                type="button"
                className="ex-button text-xs border-status-error-border text-status-error-text hover:bg-status-error-bg"
                disabled={mutation.busy}
                onClick={() => {
                  mutation.clear()
                  setDeleting(true)
                }}
              >
                Xóa công việc
              </button>
            )}
          </div>
        </div>
        {task && deleting && mayDelete && (
          <ExConfirm
            title="Xóa công việc này?"
            description="Công việc sẽ được chuyển sang trạng thái đã xóa (có thể hoàn tác trong 5 giây). Các công việc bắt buộc theo Chặng, đã hoàn thành, thuộc đợt đã đóng hoặc đã gắn minh chứng học thuật không thể xóa."
            busy={mutation.busy}
            onCancel={() => setDeleting(false)}
            onConfirm={() => {
              if (!task.concurrencyToken) return
              const deletedInfo = { id: task.id, title: task.title }
              void mutation.run(
                () => services.task.deleteTask(task.id, task.concurrencyToken!),
                () => {
                  onClose()
                  onTaskDeleted?.(deletedInfo)
                  onTaskUpdated?.()
                },
                'Đã xóa công việc.'
              )
            }}
          />
        )}

        {error && <ExState message={error} retry={reload} />}
        {contextError && <ExState message={contextError} retry={reload} />}
        {mutation.error && <p className="ex-notice ex-notice-error" role="alert">{mutation.error}</p>}
        {mutation.notice && <p className="ex-notice" role="status">{mutation.notice}</p>}

        {loading && !task ? (
          <ExState loading message="Đang tải thông tin công việc…" />
        ) : task ? (
          <>
            <TaskLifecycleStepper status={task.status} />
            {task.status === 'BLOCKED' && (task.blockerReason || task.blockedSinceAt) && (
              <div role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-3.5 text-sm text-status-error-text space-y-1">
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
            {editing === 'content' && (
              <TaskContentEditor
                projectId={project.id}
                task={task}
                timeline={timeline}
                busy={mutation.busy}
                onCancel={() => setEditing(null)}
                onSubmit={payload => task.concurrencyToken
                  ? mutation.run(
                      () => saveEditedTask(task, payload, {
                        onTaskProgress: (latest) => {
                          setTask(prev => (prev ? { ...prev, ...latest } : latest))
                          onTaskUpdated?.()
                        },
                      }),
                      saved,
                    )
                  : Promise.resolve(false)}
              />
            )}

            {/* 2-column layout */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Column: Details & Governance */}
              <div className="space-y-4 lg:col-span-7">
                {/* Description */}
                <section className="ui-tactile-card p-4">
                  <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-muted">Mô tả công việc</h3>
                  <p className="whitespace-pre-wrap text-sm text-ink">
                    {task.description?.trim() || 'Chưa có mô tả cho công việc này.'}
                  </p>
                  <dl className="mt-4 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-ink-muted">Bắt đầu dự kiến:</dt>
                      <dd className="font-semibold text-ink">{dateTimeLabel(task.startAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Hạn hoàn thành:</dt>
                      <dd className="font-semibold text-ink">{dateTimeLabel(task.dueAt)}</dd>
                    </div>
                    {task.parentTaskId && (
                      <div className="sm:col-span-2">
                        <dt className="text-ink-muted">Thuộc công việc cha:</dt>
                        <dd>
                          <Link className="font-semibold text-primary underline" to={`${routeBase}/tasks/${task.parentTaskId}`}>
                            {allTasks.find(item => item.id === task.parentTaskId)?.title ?? 'Xem công việc cha'}
                          </Link>
                        </dd>
                      </div>
                    )}
                    {task.description?.match(/Cuộc họp #(\d+)/i)?.[1] && (
                      <div className="sm:col-span-2">
                        <dt className="text-ink-muted">Nguồn phát sinh:</dt>
                        <dd>
                          <Link className="font-semibold text-primary underline" to={`${routeBase}/meetings/${task.description.match(/Cuộc họp #(\d+)/i)![1]}`}>
                            Xem cuộc họp nguồn
                          </Link>
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>

                {/* Assignees */}
                <section className="ui-tactile-card p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">Người phụ trách</h3>
                    {canAssign && (
                      <button
                        type="button"
                        className="ex-text-button text-xs font-semibold text-primary"
                        disabled={mutation.busy}
                        onClick={() => {
                          mutation.clear()
                          setEditing('assignees')
                        }}
                      >
                        Phân công
                      </button>
                    )}
                  </div>
                  {editing === 'assignees' && canAssign ? (
                    <AssigneeEditor
                      key={task.updatedAt}
                      task={task}
                      candidates={candidates}
                      busy={mutation.busy}
                      onCancel={() => setEditing(null)}
                      onSubmit={ids => task.concurrencyToken ? mutation.run(() => services.task.setTaskAssignees(task.id, ids, task.concurrencyToken!), saved) : Promise.resolve(false)}
                    />
                  ) : task.assignees.length > 0 ? (
                    <ul className="space-y-2">
                      {task.assignees.map(person => (
                        <li key={person.userId} className="flex items-center gap-2.5 text-sm font-medium text-ink">
                          <Avatar name={person.userFullName} size="xs" shape="circle" />
                          <span className="truncate">{person.userFullName}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-ink-muted">Chưa phân công người phụ trách.</p>
                  )}
                  {taskResultLocked && <p className="mt-2 text-xs text-ink-muted">Phân công đã khóa khi chờ nghiệm thu hoặc hoàn thành. Nếu cần chỉnh sửa, trưởng nhóm hoặc GVHD phải mở lại công việc và ghi lý do.</p>}
                  {!team && editing === 'assignees' && (
                    <ExState message={teamLoadError ?? 'Chưa tải được danh sách thành viên nhóm.'} retry={retryTeam} />
                  )}
                </section>

                {/* Dependencies */}
                <section className="ui-tactile-card p-4">
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">Công việc tiền đề (phụ thuộc)</h3>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        Các công việc cần hoàn thành hoặc bắt đầu trước khi thực hiện việc này.
                      </p>
                    </div>
                    {canManageDependencies && (
                      <button
                        type="button"
                        className="ex-text-button text-xs font-semibold text-primary"
                        disabled={mutation.busy}
                        onClick={() => {
                          mutation.clear()
                          setEditing('dependency')
                        }}
                      >
                        Thêm liên kết
                      </button>
                    )}
                  </div>
                  {task.dependencies.length ? (
                    <ul className="space-y-2.5 text-sm">
                      {task.dependencies.map(dependency => {
                        const predecessor = allTasks.find(item => item.id === dependency.dependsOnTaskId)
                        const isSatisfied = predecessor?.status === 'DONE'
                        return (
                          <li key={dependency.id} className="flex items-start justify-between gap-3 rounded-lg border border-hairline bg-canvas p-3">
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link className="font-semibold text-primary hover:underline" to={`${routeBase}/tasks/${dependency.dependsOnTaskId}`}>
                                  {predecessor?.title ?? 'Xem công việc tiền đề'}
                                </Link>
                                {predecessor && (
                                  <StatusBadge
                                    status={predecessor.status}
                                    label={taskStatusLabel(predecessor.status)}
                                    tone={taskStatusTone(predecessor.status)}
                                  />
                                )}
                              </div>
                              <p className="text-xs text-ink-soft">
                                {dependencyLabels[dependency.dependencyType] ?? 'Cần hoàn thành công việc tiền đề trước'}
                                {predecessor && (
                                  <span className={`ml-1.5 font-semibold ${isSatisfied ? 'text-status-success-text' : 'text-status-warning-text'}`}>
                                    · {isSatisfied ? 'Đã đáp ứng' : 'Chưa hoàn thành'}
                                  </span>
                                )}
                              </p>
                            </div>
                            {canManageDependencies && (
                              <button
                                type="button"
                                className="ex-text-button ex-danger-text shrink-0 text-xs font-semibold text-status-error-text"
                                disabled={mutation.busy}
                                onClick={() => { if (task.concurrencyToken) void mutation.run(() => services.task.removeTaskDependency(task.id, dependency.dependsOnTaskId, task.concurrencyToken!), reload) }}
                              >
                                Bỏ liên kết
                              </button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <p className="text-xs text-ink-muted">Chưa có công việc tiền đề nào.</p>
                  )}
                  {editing === 'dependency' && (
                    <DependencyEditor
                      tasks={allTasks.filter(item => item.id !== task.id && !task.dependencies.some(d => d.dependsOnTaskId === item.id))}
                      busy={mutation.busy}
                      onCancel={() => setEditing(null)}
                      onSubmit={(dependsOnTaskId, dependencyType) => task.concurrencyToken ? mutation.run(() => services.task.addTaskDependency({ taskId: task.id, dependsOnTaskId, dependencyType, concurrencyToken: task.concurrencyToken! }), saved) : Promise.resolve(false)}
                    />
                  )}
                </section>

                {/* Status Update / Action Verdict */}
                <section className="ui-tactile-card p-4">
                  <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-muted">Cập nhật tiến độ</h3>
                  {canUpdateStatus ? (
                    <StatusEditor
                      key={task.status}
                      task={task}
                      canApproveDone={canApproveTask}
                      busy={mutation.busy}
                      onSubmit={(newStatus, reason) => task.concurrencyToken ? mutation.run(
                        () => services.task.updateTaskStatus(task.id, { newStatus, reason: reason.trim() || null, concurrencyToken: task.concurrencyToken! }),
                        reload,
                        'Đã cập nhật trạng thái.'
                      ) : Promise.resolve(false)}
                    />
                  ) : (
                    <p className="text-xs text-ink-muted">
                      Người phụ trách, trưởng nhóm và GVHD có thể cập nhật trạng thái công việc.
                    </p>
                  )}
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

                {/* Deletion status notice when restricted */}
                {task.isCoreGateTask ? (
                  <p className="pt-1 text-xs text-ink-muted">
                    Công việc bắt buộc do hệ thống tự sinh theo Khung kế hoạch học vụ (Chặng đánh giá) nên không thể xóa.
                  </p>
                ) : !mayDelete && access.canManageStructure && !access.readOnly && allowed('delete_task')?.allowed === false ? (
                  <p className="pt-1 text-xs text-ink-muted">
                    {task.status === 'DONE'
                      ? 'Công việc đã hoàn thành nên không thể xóa — hãy mở lại trạng thái nếu cần chỉnh sửa.'
                      : 'Công việc thuộc đợt đã đóng hoặc đã gắn minh chứng học thuật nên không thể xóa — hãy chuyển trạng thái sang Đã hủy.'}
                  </p>
                ) : null}
              </div>

              {/* Right Column: Evidence, Comments, History, Discipline */}
              <div className="space-y-4 lg:col-span-5">
                {/* Secondary Tab Bar */}
                <div className="flex border-b border-hairline" role="tablist" aria-label="Nội dung chi tiết phụ">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'evidence'}
                    onClick={() => setActiveTab('evidence')}
                    className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                      activeTab === 'evidence'
                        ? 'border-primary text-primary'
                        : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    Minh chứng &amp; Bình luận
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'history'}
                    onClick={() => setActiveTab('history')}
                    className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                      activeTab === 'history'
                        ? 'border-primary text-primary'
                        : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    Lịch sử ({history.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'discipline'}
                    onClick={() => setActiveTab('discipline')}
                    className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                      activeTab === 'discipline'
                        ? 'border-primary text-primary'
                        : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    Chuyên ngành
                  </button>
                </div>

                {/* Tab 1: Evidence & Comments */}
                {activeTab === 'evidence' && (
                  <TaskEvidenceAndComments
                    taskId={task.id}
                    projectId={project.id}
                    majors={project.majors ?? []}
                    mentorMajorId={access.actor === 'mentor' ? access.supervisor?.majorId ?? null : null}
                    canAddEvidence={canAddEvidence}
                    onSuspendParentModal={setChildModalOpen}
                  />
                )}

                {/* Tab 2: History */}
                {activeTab === 'history' && (
                  <section className="ui-tactile-card p-4">
                    <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-muted">Lịch sử thay đổi</h3>
                    {historyLoading ? (
                      <ExState loading />
                    ) : historyError ? (
                      <ExState message={historyError} retry={reload} />
                    ) : history.length ? (
                      <ol className="ex-history max-h-80 overflow-y-auto space-y-2 text-xs">
                        {[...history]
                          .sort((a, b) => utcTimestamp(b.changedAt) - utcTimestamp(a.changedAt) || b.id - a.id)
                          .map(item => (
                            <li key={item.id} className="border-b border-hairline pb-2">
                              <strong>{item.oldStatus ? taskStatusLabel(item.oldStatus) : 'Tạo'} → {taskStatusLabel(item.newStatus)}</strong>
                              <time className="block text-ink-muted">{dateTimeLabel(item.changedAt)} · {item.changedByFullName}</time>
                              {item.reason && <p className="mt-1 text-ink-soft">{item.reason}</p>}
                            </li>
                          ))}
                      </ol>
                    ) : (
                      <p className="text-xs text-ink-muted">Chưa có thay đổi trạng thái.</p>
                    )}
                  </section>
                )}

                {/* Tab 3: Discipline */}
                {activeTab === 'discipline' && (
                  <TaskDisciplinePanel
                    taskId={task.id}
                    majors={project.majors}
                    canManage={canManageDisciplines}
                  />
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  )
}
