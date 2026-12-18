import { useContext, useEffect, useState, type FormEvent } from 'react'
import { displayLabel } from '../../components/ui/display-label'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { DateTimePicker } from '../../components/ui/DateTimePicker'
import * as api from '../../services/api/meetings.api'
import * as governanceApi from '../projects/api/project-governance-api'
import * as tasksApi from '../../services/api/tasks.api'
import * as milestonesApi from '../../services/api/milestones.api'
import { ExecutionAccessContext } from '../execution/context/ExecutionAccessContext'
import type { MilestoneDto, TaskDto } from '../../types/backend'
import type { MeetingActionItem, MeetingCandidate, MeetingDecision, MeetingDetail } from './meeting-types'
import type { ProjectActionItem } from '../projects/api/project-governance-api'
import {
  displayDescription,
  extractTaskId,
  formatMeetingTime,
  isPastVietnamDateTime,
  meetingError,
  toMeetingInput,
  toMeetingUtc,
} from './meeting-utils'
import { taskStatusTone } from '../tasks/pages/TaskDetailPage'
import { taskStatusLabel } from '../projects/utils/collaboration-workspace'

const actionLabels: Record<string, string> = {
  TODO: 'Chưa bắt đầu',
  OPEN: 'Mở',
  IN_PROGRESS: 'Đang thực hiện',
  BLOCKED: 'Bị chặn',
  DONE: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
}

const projectActionStatuses: Array<{ value: ProjectActionItem['status']; label: string }> = [
  { value: 'TODO', label: 'Chưa bắt đầu' },
  { value: 'IN_PROGRESS', label: 'Đang thực hiện' },
  { value: 'BLOCKED', label: 'Bị chặn' },
  { value: 'DONE', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
]

function allowedActionTransitions(current: ProjectActionItem['status']): ProjectActionItem['status'][] {
  switch (current) {
    case 'TODO': return ['TODO', 'IN_PROGRESS', 'BLOCKED', 'CANCELLED']
    case 'IN_PROGRESS': return ['IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED']
    case 'BLOCKED': return ['BLOCKED', 'TODO', 'IN_PROGRESS', 'CANCELLED']
    case 'DONE': return ['DONE']
    case 'CANCELLED': return ['CANCELLED']
    default: return ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED']
  }
}

export function MeetingGovernancePanel({ meeting, concurrencyToken, candidates, canManage, notesLocked = false, disabled, onChanged }: {
  meeting: MeetingDetail; concurrencyToken: string; candidates: MeetingCandidate[]; canManage: boolean; notesLocked?: boolean; disabled: boolean; onChanged: () => void
}) {
  const access = useContext(ExecutionAccessContext)
  const routeBase = access?.routeBase ?? '/project'
  const canCreateTask = access
    ? !access.readOnly && (access.actor === 'supervisor' || access.canManageStructure)
    : canManage
  const teamMembers = access?.team?.members ?? []
  const projectMajors = access?.project?.majors ?? []
  const isInterdisciplinary = access?.project?.academicScope?.projectMode === 'INTERDISCIPLINARY' || projectMajors.length > 1
  const defaultMajorId = projectMajors[0]?.majorId ? String(projectMajors[0].majorId) : ''

  const [decisions, setDecisions] = useState<MeetingDecision[]>([])
  const [projectActions, setProjectActions] = useState<ProjectActionItem[]>([])
  const [legacyActions, setLegacyActions] = useState<MeetingActionItem[]>([])
  const [milestones, setMilestones] = useState<MilestoneDto[]>([])
  const [tasksMap, setTasksMap] = useState<Record<number, TaskDto>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [awaitingRefresh, setAwaitingRefresh] = useState(false)
  const [decision, setDecision] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [assigneeUserId, setAssigneeUserId] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [dueAtError, setDueAtError] = useState('')
  const [createTaskOnSubmit, setCreateTaskOnSubmit] = useState(true)
  const [selectedMilestoneId, setSelectedMilestoneId] = useState('')
  const [selectedPriority, setSelectedPriority] = useState('MEDIUM')
  const [selectedPrimaryMajorId, setSelectedPrimaryMajorId] = useState(defaultMajorId)
  const [linkingActionId, setLinkingActionId] = useState<number | null>(null)
  const [linkMilestoneId, setLinkMilestoneId] = useState('')
  const [linkPriority, setLinkPriority] = useState('MEDIUM')
  const [linkPrimaryMajorId, setLinkPrimaryMajorId] = useState(defaultMajorId)
  const [decisionOpen, setDecisionOpen] = useState(false)
  const [actionOpen, setActionOpen] = useState(false)
  const [supersedingDecisionId, setSupersedingDecisionId] = useState<number | null>(null)
  const [supersedeContent, setSupersedeContent] = useState('')

  const [currentMinDueAt] = useState(() => toMeetingInput(new Date().toISOString()))

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(''); setNotice(''); setAwaitingRefresh(false)
    Promise.all([
      api.getMeetingDecisions(meeting.id, controller.signal),
      governanceApi.getProjectActionItems(meeting.projectId, controller.signal, 1, { meetingId: meeting.id, pageSize: 100 }).catch(() => ({ items: [] as ProjectActionItem[] })),
      api.getMeetingActionItems(meeting.id, controller.signal).catch(() => ({ items: [] as MeetingActionItem[] })),
      milestonesApi.getProjectMilestones(meeting.projectId, controller.signal).catch(() => []),
    ])
      .then(([decisionPage, projectActionPage, legacyActionPage, milestoneList]) => {
        if (!controller.signal.aborted) {
          setDecisions(decisionPage.items)
          setProjectActions(projectActionPage.items)
          setLegacyActions(legacyActionPage.items)
          setMilestones(milestoneList)
          if (milestoneList.length > 0) {
            setSelectedMilestoneId(String(milestoneList[0].id))
            setLinkMilestoneId(String(milestoneList[0].id))
          } else {
            setCreateTaskOnSubmit(false)
          }

          // Fetch linked tasks from unified project_action_items FK + legacy descriptions
          const taskIds = Array.from(new Set([
            ...projectActionPage.items.map(a => a.taskId).filter((id): id is number => Boolean(id)),
            ...legacyActionPage.items.map(a => extractTaskId(a.description)).filter((id): id is number => id !== null),
          ]))
          if (taskIds.length > 0) {
            Promise.all(taskIds.map(id => tasksApi.getTask(id).catch(() => null)))
              .then(taskList => {
                if (!controller.signal.aborted) {
                  const map: Record<number, TaskDto> = {}
                  taskList.forEach(t => { if (t) map[t.id] = t })
                  setTasksMap(current => ({ ...current, ...map }))
                }
              })
          }
        }
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(meetingError(reason)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [meeting.id, meeting.projectId, meeting.concurrencyToken])

  function isAssigneeTeamMember(userId: number | null): boolean {
    if (!userId) return false
    if (teamMembers.length > 0) {
      return teamMembers.some(m => m.userId === userId)
    }
    const candidate = candidates.find(c => c.userId === userId)
    if (!candidate) return true
    const roleLower = candidate.role.toLowerCase()
    return !roleLower.includes('giảng viên') && !roleLower.includes('supervisor') && !roleLower.includes('gvhd')
  }

  async function run(operation: () => Promise<void>, success: string) {
    if (busy || disabled || awaitingRefresh) return
    setBusy(true); setError(''); setNotice('')
    try { await operation(); setNotice(success); setAwaitingRefresh(true); onChanged() }
    catch (reason) { setError(meetingError(reason)) }
    finally { setBusy(false) }
  }

  function saveDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!mayRecordDecision) return
    const content = decision.trim()
    if (!content) return
    void run(async () => {
      const created = await api.createMeetingDecision(meeting.id, content, concurrencyToken)
      setDecisions(current => [created, ...current])
      setDecision('')
    }, 'Đã ghi nhận kết luận. Dữ liệu cuộc họp đang được tải lại.')
  }

  function submitSupersedeDecision(event: FormEvent<HTMLFormElement>, originalId: number) {
    event.preventDefault()
    if (!mayRecordDecision) return
    const content = supersedeContent.trim()
    if (!content) return
    void run(async () => {
      const replacement = await api.supersedeMeetingDecision(meeting.id, originalId, content, concurrencyToken)
      setDecisions(current => [
        replacement,
        ...current.map(d => (d.id === originalId ? { ...d, supersededByDecisionId: replacement.id } : d)),
      ])
      setSupersedingDecisionId(null)
      setSupersedeContent('')
    }, `Đã ghi nhận quyết định thay thế #${originalId} (giữ nguyên chuỗi lịch sử bất biến).`)
  }

  function handleDueAtChange(val: string) {
    setDueAt(val)
    if (val && isPastVietnamDateTime(val)) {
      setDueAtError('Hạn hoàn thành phải lớn hơn thời điểm hiện tại. Vui lòng chọn ngày và giờ trong tương lai.')
    } else {
      setDueAtError('')
    }
  }

  function saveAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) return

    if (dueAt && isPastVietnamDateTime(dueAt)) {
      setDueAtError('Hạn hoàn thành phải lớn hơn thời điểm hiện tại. Vui lòng chọn ngày và giờ trong tương lai.')
      return
    }

    const cleanDesc = description.trim()
    const dueAtUtc = dueAt ? toMeetingUtc(dueAt) : null

    void run(async () => {
      let createdTask: TaskDto | null = null
      const ownerIdNum = assigneeUserId ? Number(assigneeUserId) : null
      const milestoneIdNum = (canCreateTask && createTaskOnSubmit && selectedMilestoneId) ? Number(selectedMilestoneId) : null

      if (canCreateTask && createTaskOnSubmit && milestoneIdNum) {
        const meetingRef = `Nguồn: Cuộc họp #${meeting.id}: ${meeting.title}`
        const taskDesc = cleanDesc ? `${cleanDesc}\n\n${meetingRef}` : meetingRef
        const taskAssignees = (ownerIdNum && isAssigneeTeamMember(ownerIdNum)) ? [ownerIdNum] : []
        const ownerMajorId = ownerIdNum ? teamMembers.find(m => m.userId === ownerIdNum)?.majorId : null
        const resolvedMajorId = Number(selectedPrimaryMajorId) || ownerMajorId || projectMajors[0]?.majorId || 0

        createdTask = await tasksApi.createTask({
          milestoneId: milestoneIdNum,
          title: cleanTitle.slice(0, 255),
          description: taskDesc,
          priority: selectedPriority || 'MEDIUM',
          dueAt: dueAtUtc,
          assigneeUserIds: taskAssignees,
          ...(isInterdisciplinary && resolvedMajorId > 0
            ? { disciplines: [{ majorId: resolvedMajorId, role: 'PRIMARY' as const }] }
            : {}),
        })
      }

      const createdAction = await governanceApi.createProjectActionItem(meeting.projectId, {
        sourceType: 'MEETING',
        meetingId: meeting.id,
        title: cleanTitle,
        description: cleanDesc || null,
        ownerId: ownerIdNum,
        taskId: createdTask?.id ?? null,
        milestoneId: milestoneIdNum,
        dueAt: dueAtUtc,
      })

      if (createdTask) {
        setTasksMap(current => ({ ...current, [createdTask.id]: createdTask }))
      }

      setProjectActions(current => [createdAction, ...current])
      setTitle('')
      setDescription('')
      setAssigneeUserId('')
      setDueAt('')
      setDueAtError('')
    }, 'Đã tạo công việc sau họp. Dữ liệu cuộc họp đang được tải lại.')
  }

  function handleCreateTaskForAction(item: ProjectActionItem) {
    if (!linkMilestoneId) return
    const cleanDesc = item.description?.trim() ?? ''
    const meetingRef = `Nguồn: Cuộc họp #${meeting.id}: ${meeting.title}`
    const taskDesc = cleanDesc ? `${cleanDesc}\n\n${meetingRef}` : meetingRef

    const assigneeIdNum = item.ownerId
    const taskAssignees = (assigneeIdNum && isAssigneeTeamMember(assigneeIdNum)) ? [assigneeIdNum] : []

    void run(async () => {
      const ownerMajorId = assigneeIdNum ? teamMembers.find(m => m.userId === assigneeIdNum)?.majorId : null
      const resolvedMajorId = Number(linkPrimaryMajorId) || ownerMajorId || projectMajors[0]?.majorId || 0
      const createdTask = await tasksApi.createTask({
        milestoneId: Number(linkMilestoneId),
        title: item.title.slice(0, 255),
        description: taskDesc,
        priority: linkPriority || 'MEDIUM',
        dueAt: item.dueAt,
        assigneeUserIds: taskAssignees,
        ...(isInterdisciplinary && resolvedMajorId > 0
          ? { disciplines: [{ majorId: resolvedMajorId, role: 'PRIMARY' as const }] }
          : {}),
      })

      const updated = await governanceApi.updateProjectActionItem(meeting.projectId, item.id, {
        title: item.title,
        description: item.description,
        ownerId: item.ownerId,
        taskId: createdTask.id,
        milestoneId: Number(linkMilestoneId),
        dueAt: item.dueAt,
        concurrencyToken: item.concurrencyToken ?? '',
      })

      setTasksMap(current => ({ ...current, [createdTask.id]: createdTask }))
      setProjectActions(current => current.map(action => action.id === updated.id ? updated : action))
      setLinkingActionId(null)
    }, 'Đã tạo Task liên kết thành công.')
  }

  function updateStatus(item: ProjectActionItem, status: ProjectActionItem['status']) {
    if (status === item.status) return
    void run(async () => {
      const updated = await governanceApi.updateProjectActionItemStatus(
        meeting.projectId,
        item.id,
        status,
        item.concurrencyToken ?? '',
      )
      setProjectActions(current => current.map(action => action.id === updated.id ? updated : action))
    }, 'Đã cập nhật trạng thái công việc. Dữ liệu cuộc họp đang được tải lại.')
  }

  const mayRecordDecision = canManage && meeting.status === 'COMPLETED' && !notesLocked
  const mayManageActions = canManage && meeting.status !== 'CANCELLED'
  const controlsDisabled = disabled || busy || awaitingRefresh
  const isSubmitDisabled = controlsDisabled || !title.trim() || Boolean(dueAtError) || (canCreateTask && createTaskOnSubmit && !selectedMilestoneId && milestones.length > 0)

  return (
    <section className="ui-tactile-card mtg-panel mtg-padded" aria-labelledby="meeting-governance-title">
      <div className="mtg-section-heading">
        <div>
          <h2 id="meeting-governance-title">Kết luận và công việc sau họp</h2>
          <p className="mtg-help">Ghi kết luận sau khi cuộc họp hoàn tất để cả nhóm theo dõi bước tiếp theo.</p>
        </div>
      </div>
      {loading && <p role="status" className="mtg-help">Đang tải kết luận và công việc…</p>}
      {error && (
        <div className="mtg-notice mtg-notice--error" role="alert">
          <p>{error}</p>
          <button className="mtg-text-button" onClick={onChanged}>Tải lại dữ liệu cuộc họp</button>
        </div>
      )}
      {notice && <p className="mtg-notice mtg-notice--success" role="status">{notice}</p>}

      {!loading && (
        <div className="mtg-stack mtg-governance-sections">
          {/* Decisions Section */}
          <div>
            <div className="mtg-section-heading">
              <h3 className="mtg-subheading">
                Kết luận <span className="mtg-count">{decisions.length}</span>
              </h3>
              {mayRecordDecision && (
                <button
                  type="button"
                  className="mtg-text-button"
                  disabled={controlsDisabled}
                  aria-expanded={decisionOpen}
                  onClick={() => setDecisionOpen(value => !value)}
                >
                  {decisionOpen ? 'Đóng nhập kết luận' : 'Ghi kết luận'}
                </button>
              )}
              {canManage && meeting.status === 'COMPLETED' && notesLocked && (
                <span className="text-xs font-medium text-status-warning-text">
                  Biên bản đã khóa — mở khóa biên bản để ghi mới hoặc thay thế kết luận.
                </span>
              )}
            </div>
            {decisions.length ? (
              <ol className="mtg-feedback-list">
                {decisions.map(item => {
                  const isSuperseded = Boolean(item.supersededByDecisionId)
                  const supersedes = decisions.find(d => d.supersededByDecisionId === item.id)
                  return (
                    <li key={item.id}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-ink-muted">#{item.id}</span>
                          <time dateTime={item.decidedAt}>{formatMeetingTime(item.decidedAt)}{item.decidedByName ? ` · ${item.decidedByName}` : ''}</time>
                          {isSuperseded && (
                            <span className="rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
                              Đã được thay thế bởi #{item.supersededByDecisionId}
                            </span>
                          )}
                          {supersedes && (
                            <span className="rounded-full border border-primary/30 bg-primary-subtle px-2 py-0.5 text-xs font-semibold text-primary">
                              Thay thế cho #{supersedes.id}
                            </span>
                          )}
                        </div>
                        {mayRecordDecision && !isSuperseded && (
                          <button
                            type="button"
                            className="mtg-text-button text-xs"
                            disabled={controlsDisabled}
                            onClick={() => {
                              setSupersedingDecisionId(supersedingDecisionId === item.id ? null : item.id)
                              setSupersedeContent('')
                            }}
                          >
                            {supersedingDecisionId === item.id ? 'Đóng thay thế' : 'Thay thế quyết định'}
                          </button>
                        )}
                      </div>
                      <p className={`mtg-prose ${isSuperseded ? 'line-through text-ink-muted' : ''}`}>{item.content}</p>
                      {mayRecordDecision && supersedingDecisionId === item.id && !isSuperseded && (
                        <form className="mtg-form mt-2" onSubmit={e => submitSupersedeDecision(e, item.id)}>
                          <label>
                            Nội dung quyết định mới thay thế cho #{item.id}
                            <textarea
                              rows={2}
                              maxLength={4000}
                              required
                              value={supersedeContent}
                              disabled={controlsDisabled}
                              onChange={e => setSupersedeContent(e.target.value)}
                              placeholder="Nhập nội dung kết luận mới (bản cũ vẫn lưu nguyên lịch sử)…"
                            />
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              className="mtg-button mtg-button--secondary"
                              disabled={controlsDisabled || !supersedeContent.trim()}
                              type="submit"
                            >
                              {busy ? 'Đang lưu…' : 'Xác nhận thay thế'}
                            </button>
                            <button
                              type="button"
                              className="mtg-text-button"
                              disabled={controlsDisabled}
                              onClick={() => { setSupersedingDecisionId(null); setSupersedeContent('') }}
                            >
                              Hủy
                            </button>
                          </div>
                        </form>
                      )}
                    </li>
                  )
                })}
              </ol>
            ) : (
              <p className="mtg-help">Chưa có kết luận được ghi nhận.</p>
            )}
            {mayRecordDecision && decisionOpen && (
              <form className="mtg-form" onSubmit={saveDecision}>
                <label>
                  Kết luận mới
                  <textarea
                    rows={3}
                    maxLength={4000}
                    required
                    value={decision}
                    disabled={controlsDisabled}
                    onChange={event => setDecision(event.target.value)}
                  />
                </label>
                <button
                  className="mtg-button mtg-button--secondary"
                  disabled={controlsDisabled || !decision.trim()}
                  type="submit"
                >
                  {busy ? 'Đang lưu…' : 'Lưu kết luận'}
                </button>
              </form>
            )}
          </div>

          {/* Action Items Section */}
          <div>
            <div className="mtg-section-heading">
              <h3 className="mtg-subheading">
                Công việc sau họp <span className="mtg-count">{projectActions.length + legacyActions.length}</span>
              </h3>
              {mayManageActions && (
                <button
                  type="button"
                  className="mtg-text-button"
                  disabled={controlsDisabled}
                  aria-expanded={actionOpen}
                  onClick={() => setActionOpen(value => !value)}
                >
                  {actionOpen ? 'Đóng tạo công việc' : 'Thêm công việc'}
                </button>
              )}
            </div>

            {projectActions.length ? (
              <ul className="mtg-feedback-list">
                {projectActions.map(item => {
                  const linkedTaskId = item.taskId ?? null
                  const linkedTask = linkedTaskId ? tasksMap[linkedTaskId] : null
                  const milestoneFromTask = linkedTask ? milestones.find(m => m.id === linkedTask.milestoneId)?.title ?? null : null
                  const milestoneFromId = item.milestoneId ? milestones.find(m => m.id === item.milestoneId)?.title ?? null : null
                  const linkedMilestoneTitle = item.milestoneTitle || milestoneFromTask || milestoneFromId || null
                  const cleanDesc = item.description?.trim() ?? ''
                  const assigneeName = item.ownerName
                    ?? candidates.find(c => c.userId === item.ownerId)?.fullName
                    ?? meeting.participants.find(p => p.userId === item.ownerId)?.fullName
                    ?? 'Thành viên nhóm'

                  return (
                    <li key={item.id}>
                      <div className="mtg-section-heading">
                        <strong>{item.title}</strong>
                        <label className="mtg-inline-field">
                          Trạng thái
                          <select
                            value={item.status}
                            disabled={controlsDisabled || !mayManageActions}
                            onChange={event => updateStatus(item, event.target.value as ProjectActionItem['status'])}
                          >
                            {projectActionStatuses
                              .filter(({ value }) => allowedActionTransitions(item.status).includes(value))
                              .map(({ value, label }) => (
                              <option key={value} value={value}>{label}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                      {cleanDesc && <p className="mtg-prose">{cleanDesc}</p>}
                      <p className="mtg-help">
                        {item.dueAt ? `Hạn: ${formatMeetingTime(item.dueAt)}` : 'Chưa đặt hạn'}
                        {item.ownerId ? ` · Phụ trách: ${assigneeName}` : ' · Chưa giao người phụ trách'}
                      </p>

                      {/* Linked Task Display or Link Task Action */}
                      {linkedTaskId ? (
                        <div className="mtg-linked-task" data-testid={`linked-task-${item.id}`}>
                          <span className="mtg-linked-task-badge inline-flex items-center gap-1">
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">task_alt</span>
                            Công việc liên kết{linkedTask?.title && linkedTask.title !== item.title ? `: ${linkedTask.title}` : ''}
                          </span>
                          {linkedTask ? (
                            <>
                              <span className={`mtg-task-status mtg-task-status--${taskStatusTone(linkedTask.status)}`}>
                                {taskStatusLabel(linkedTask.status)}
                              </span>
                              {linkedMilestoneTitle && (
                                <span className="mtg-task-milestone inline-flex items-center gap-1" title="Mốc đồ án">
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">flag</span>
                                  {linkedMilestoneTitle}
                                </span>
                              )}
                              {linkedTask.assignees.length > 0 && (
                                <span className="mtg-task-assignee inline-flex items-center gap-1" title="Người phụ trách">
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">person</span>
                                  {linkedTask.assignees.map(a => a.userFullName).join(', ')}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="mtg-help">Đang tải thông tin công việc…</span>
                          )}
                          <IconActionButton
                            icon="open_in_new"
                            label="Mở công việc"
                            tone="primary"
                            size="sm"
                            to={`${routeBase}/tasks/${linkedTaskId}`}
                            className="ml-auto"
                          />
                        </div>
                      ) : (
                        canCreateTask && mayManageActions && !['DONE', 'CANCELLED'].includes(item.status) && (
                          <div className="mtg-action-link-task">
                            {linkingActionId === item.id ? (
                              <div className="mtg-inline-create-task" role="group" aria-label="Tạo Task liên kết">
                                <label>
                                  Mốc đồ án
                                  <select
                                    value={linkMilestoneId}
                                    disabled={controlsDisabled}
                                    onChange={event => setLinkMilestoneId(event.target.value)}
                                  >
                                    {milestones.map(m => (
                                      <option key={m.id} value={m.id}>{m.title}</option>
                                    ))}
                                  </select>
                                </label>
                                <label>
                                  Độ ưu tiên
                                  <select
                                    value={linkPriority}
                                    disabled={controlsDisabled}
                                    onChange={event => setLinkPriority(event.target.value)}
                                  >
                                    <option value="LOW">Thấp</option>
                                    <option value="MEDIUM">Trung bình</option>
                                    <option value="HIGH">Cao</option>
                                    <option value="CRITICAL">Khẩn cấp</option>
                                  </select>
                                </label>
                                {isInterdisciplinary && projectMajors.length > 0 && (
                                  <label>
                                    Chuyên ngành chủ trì *
                                    <select
                                      value={linkPrimaryMajorId}
                                      disabled={controlsDisabled}
                                      onChange={event => setLinkPrimaryMajorId(event.target.value)}
                                    >
                                      {projectMajors.map(m => (
                                        <option key={m.majorId} value={String(m.majorId)}>
                                          {m.majorName} ({m.majorCode})
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                )}
                                <div className="mtg-actions">
                                  <button
                                    type="button"
                                    className="mtg-button mtg-button--secondary mtg-button--small"
                                    disabled={controlsDisabled}
                                    onClick={() => setLinkingActionId(null)}
                                  >
                                    Hủy
                                  </button>
                                  <button
                                    type="button"
                                    className="mtg-button mtg-button--small"
                                    disabled={controlsDisabled || !linkMilestoneId}
                                    onClick={() => void handleCreateTaskForAction(item)}
                                  >
                                    {busy ? 'Đang tạo…' : 'Xác nhận tạo Task'}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="mtg-text-button"
                                disabled={controlsDisabled || milestones.length === 0}
                                onClick={() => {
                                  setLinkingActionId(item.id)
                                  if (!linkMilestoneId && milestones.length > 0) {
                                    setLinkMilestoneId(String(milestones[0].id))
                                  }
                                }}
                              >
                                + Tạo Task trên bảng Công việc
                              </button>
                            )}
                          </div>
                        )
                      )}
                    </li>
                  )
                })}
              </ul>
            ) : legacyActions.length === 0 ? (
              <p className="mtg-help">Chưa có công việc sau họp.</p>
            ) : null}

            {legacyActions.length > 0 && (
              <div className="mt-3 border-t border-hairline pt-3">
                <p className="mtg-help mb-2">Lịch sử công việc sau họp phiên bản cũ (Chỉ đọc):</p>
                <ul className="mtg-feedback-list">
                  {legacyActions.map(item => {
                    const linkedTaskId = extractTaskId(item.description)
                    const cleanDesc = displayDescription(item.description)
                    return (
                      <li key={`legacy-${item.id}`}>
                        <div className="mtg-section-heading">
                          <strong>{item.title}</strong>
                          <span className="text-xs text-ink-muted">{actionLabels[item.status] ?? item.status}</span>
                        </div>
                        {cleanDesc && <p className="mtg-prose">{cleanDesc}</p>}
                        {linkedTaskId && (
                          <IconActionButton
                            icon="open_in_new"
                            label={`Mở công việc #${linkedTaskId}`}
                            tone="primary"
                            size="sm"
                            to={`${routeBase}/tasks/${linkedTaskId}`}
                            className="ml-auto"
                          />
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            {/* Create Action Item Form */}
            {mayManageActions && actionOpen && (
              <form className="mtg-form" onSubmit={saveAction}>
                <div className="mtg-form-grid">
                  <label>
                    Công việc
                    <input
                      required
                      maxLength={255}
                      value={title}
                      disabled={controlsDisabled}
                      onChange={event => setTitle(event.target.value)}
                      placeholder="Tên công việc sau họp…"
                    />
                  </label>
                  <label>
                    Hạn hoàn thành (giờ Việt Nam)
                    <DateTimePicker
                      disablePast
                      delegatePastValidation
                      min={currentMinDueAt}
                      value={dueAt}
                      disabled={controlsDisabled}
                      onChange={handleDueAtChange}
                    />
                    {dueAtError && (
                      <span className="mtg-validation" role="alert">
                        {dueAtError}
                      </span>
                    )}
                  </label>
                  <label className="mtg-full">
                    Người phụ trách
                    <select
                      value={assigneeUserId}
                      disabled={controlsDisabled}
                      onChange={event => setAssigneeUserId(event.target.value)}
                    >
                      <option value="">Chưa phân công</option>
                      {candidates.map(candidate => (
                        <option key={candidate.userId} value={candidate.userId}>
                          {candidate.fullName} · {displayLabel(candidate.role)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="mtg-full">
                    Mô tả
                    <textarea
                      rows={2}
                      maxLength={4000}
                      value={description}
                      disabled={controlsDisabled}
                      onChange={event => setDescription(event.target.value)}
                      placeholder="Mô tả chi tiết công việc…"
                    />
                  </label>

                  {/* Task creation toggle and milestone options */}
                  {canCreateTask && (
                    <div className="mtg-full mtg-task-creation-opts">
                      <label className="mtg-checkbox">
                        <input
                          type="checkbox"
                          checked={createTaskOnSubmit}
                          disabled={controlsDisabled || milestones.length === 0}
                          onChange={event => setCreateTaskOnSubmit(event.target.checked)}
                        />
                        <span>Đồng thời tạo Task trên bảng Công việc</span>
                      </label>

                      {createTaskOnSubmit && (
                        <div className="mtg-field-grid mtg-task-params">
                          <label>
                            Mốc đồ án
                            <select
                              required={createTaskOnSubmit}
                              value={selectedMilestoneId}
                              disabled={controlsDisabled || milestones.length === 0}
                              onChange={event => setSelectedMilestoneId(event.target.value)}
                            >
                              {milestones.length === 0 ? (
                                <option value="">Chưa có mốc đồ án</option>
                              ) : (
                                milestones.map(m => (
                                  <option key={m.id} value={m.id}>
                                    {m.title}
                                  </option>
                                ))
                              )}
                            </select>
                          </label>
                          <label>
                            Độ ưu tiên
                            <select
                              value={selectedPriority}
                              disabled={controlsDisabled}
                              onChange={event => setSelectedPriority(event.target.value)}
                            >
                              <option value="LOW">Thấp</option>
                              <option value="MEDIUM">Trung bình</option>
                              <option value="HIGH">Cao</option>
                              <option value="CRITICAL">Khẩn cấp</option>
                            </select>
                          </label>
                          {isInterdisciplinary && projectMajors.length > 0 && (
                            <label>
                              Chuyên ngành chủ trì *
                              <select
                                required={createTaskOnSubmit}
                                value={selectedPrimaryMajorId}
                                disabled={controlsDisabled}
                                onChange={event => setSelectedPrimaryMajorId(event.target.value)}
                              >
                                {projectMajors.map(m => (
                                  <option key={m.majorId} value={String(m.majorId)}>
                                    {m.majorName} ({m.majorCode})
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                      )}
                      {milestones.length === 0 && (
                        <p className="mtg-help mtg-validation">
                          Đồ án chưa có mốc. Vui lòng tạo mốc trước khi tạo task liên kết.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <button
                  className="mtg-button mtg-button--secondary"
                  disabled={isSubmitDisabled}
                  type="submit"
                >
                  {busy ? 'Đang lưu…' : 'Tạo công việc'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
