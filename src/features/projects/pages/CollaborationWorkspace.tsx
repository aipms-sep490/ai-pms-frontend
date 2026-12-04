import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { Avatar } from '../../../components/ui/Avatar'
import { Modal } from '../../../components/ui/Modal'
import { StatTileRow } from '../../../components/ui'
import { ContextualBlockerBanner } from '../../../components/ui/WorkspacePrimitives'
import type { ProjectDto, SupervisorAssignmentDto, TeamDto } from '../../../types/backend'
import { useCollaborationWorkspace, type Resource } from '../hooks/useCollaborationWorkspace'
import { dateLabel, isOpenTask, isOverdue, summarizeMembers, taskStatusLabel, utcTimestamp } from '../utils/collaboration-workspace'
import { WorkspaceTaskForm } from '../components/WorkspaceTaskForm'
import type { ProjectExecutionCapabilities } from '../../execution/hooks/useProjectExecutionCapabilities'
import './collaboration-workspace.css'
import { getStudentReviewTimeline, submitRevision } from '../../review-gates/api/review-gates-api'
import { ReviewGatesMockNotice } from '../../review-gates/components/ReviewGatesMockNotice'
import type { StudentReviewTimelineDto } from '../../review-gates/types/review-gates.types'
import { NextActionBanner } from '../components/NextActionBanner'
import { ProjectHubContainer } from '../components/ProjectHubContainer'
import type { ReviewSubmissionPayload } from '../../review-gates/components/ReviewSubmissionModal'

export function CollaborationWorkspace({ project, team, supervisor, currentUserId, executionCapabilities }: {
  project: ProjectDto; team?: TeamDto | null; supervisor?: SupervisorAssignmentDto | null; currentUserId?: number; executionCapabilities?: ProjectExecutionCapabilities
}) {
  const navigate = useNavigate()
  const data = useCollaborationWorkspace(project.id)
  const [selectedMember, setSelectedMember] = useState<number | null>(null)
  const [taskQuickFilter, setTaskQuickFilter] = useState<'all' | 'blocked' | 'overdue'>('all')
  const [showAllFeedback, setShowAllFeedback] = useState(false)
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState(false)
  const createRef = useRef<HTMLButtonElement>(null)
  const closeCreate = () => { setCreating(false); createRef.current?.focus() }
  const [mountNow] = useState(Date.now)
  const now = data.updatedAt?.getTime() ?? mountNow
  const members = team?.members ?? []
  const currentMemberMajorId = currentUserId
    ? (members.find(member => member.userId === currentUserId)?.majorId ?? null)
    : null
  // still authorized by its Backend endpoint and project execution state.
  const isTeamLeader = Boolean(currentUserId && members.some(member => member.userId === currentUserId && member.isLeader))
  const timeline = data.timeline.state === 'ready' ? data.timeline.data : null
  const tasks = timeline?.milestones.flatMap(milestone => milestone.tasks) ?? []
  const memberRows = summarizeMembers(members, tasks, now)
  // Membership still shapes the read model; the API action contract alone gates creation.
  const canCreate = executionCapabilities?.get('create_task').allowed === true
  const editableMilestones = timeline?.milestones.filter(item => !['COMPLETED', 'CANCELLED'].includes(item.status)) ?? []
  const attention = tasks.filter(task => task.status === 'BLOCKED' || isOverdue(task, now))
    .sort((a, b) => Number(b.status === 'BLOCKED') - Number(a.status === 'BLOCKED') || utcTimestamp(a.dueAt) - utcTimestamp(b.dueAt))
  const focusedMemberId = isTeamLeader ? selectedMember : currentUserId ?? null
  const attentionForActor = isTeamLeader
    ? attention
    : attention.filter(task => currentUserId !== undefined && task.assignees.some(person => person.userId === currentUserId))
  const openTasks = tasks.filter(isOpenTask)
    .filter(task => focusedMemberId === null || task.assignees.some(person => person.userId === focusedMemberId))
    .filter(task => taskQuickFilter === 'all' ? true : taskQuickFilter === 'blocked' ? task.status === 'BLOCKED' : isOverdue(task, now))
    .sort((a, b) => utcTimestamp(a.dueAt) - utcTimestamp(b.dueAt) || a.id - b.id)
  const selectedName = members.find(member => member.userId === selectedMember)?.fullName
  const closestMilestone = timeline?.milestones.filter(item => !['COMPLETED', 'CANCELLED'].includes(item.status))
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.sortOrder - b.sortOrder)[0]
  const summary = data.summary.state === 'ready' ? data.summary.data : null
  const isLoading = [data.timeline, data.summary, data.feedback, data.deliverables, data.meetings].some(item => item.state === 'loading')
  const progress = summary ? Math.max(0, Math.min(100, summary.progressPercentage)) : null

  const [reviewTimeline, setReviewTimeline] = useState<StudentReviewTimelineDto | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getStudentReviewTimeline(String(project.id), controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setReviewTimeline(res)
      })
      .catch(() => {
        // Silently skip if gates are unconfigured
      })
    return () => {
      controller.abort()
    }
  }, [project.id])

  const activeGate = reviewTimeline?.gates.find((g) => g.code === reviewTimeline.currentGateCode) || reviewTimeline?.gates[0]

  const handleSubmitRevision = async (
    gateCode: string,
    requirementId: string,
    payload: ReviewSubmissionPayload,
  ) => {
    if (!reviewTimeline) return
    const updated = await submitRevision(
      {
        projectId: reviewTimeline.projectId,
        gateCode,
        requirementId,
        ...payload,
        file: payload.file ?? undefined,
        expectedVersion: reviewTimeline.gates.find(g => g.code === gateCode)?.requirements.find(r => r.id === requirementId)?.latestArtifact?.version ?? 0,
        concurrencyToken: reviewTimeline.gates.find(g => g.code === gateCode)?.concurrencyToken,
      },
      isTeamLeader,
    )
    setReviewTimeline(updated)
  }

  const normalizedProjectStatus = project.status.replaceAll('_', '').toUpperCase()
  const activationBlocker = normalizedProjectStatus === 'SUPERVISORPENDING'
    ? {
        title: 'Đồ án đang chờ kích hoạt',
        detail: env.workingAgreementEnabled
          ? 'Nhóm cần đủ GVHD/Mentor và toàn bộ thành viên ký Cam kết nhóm để mở khóa thao tác thực thi.'
          : 'Nhóm cần hoàn tất xác nhận GVHD/Mentor để mở khóa thao tác thực thi đồ án.',
        actionLabel: env.workingAgreementEnabled ? 'Mở Cam kết nhóm' : 'Mở không gian đồ án',
        actionPath: env.workingAgreementEnabled ? '/project/agreement' : '/project/workspace',
      }
    : !['ACTIVE', 'FINALSUBMISSION', 'COMPLETED'].includes(normalizedProjectStatus)
      ? {
          title: 'Đồ án chưa bước vào giai đoạn thực thi',
          detail: 'Một số thao tác công việc và nộp minh chứng đang bị khóa cho đến khi đề cương được Bộ môn phê duyệt và kích hoạt.',
          actionLabel: 'Xem trạng thái đề cương',
          actionPath: '/project/status',
        }
      : null

  return <div className="collaboration-workspace">
    <ReviewGatesMockNotice />
    {activationBlocker && (
      <div className="mb-4">
        <ContextualBlockerBanner
          title={activationBlocker.title}
          detail={activationBlocker.detail}
          actionLabel={activationBlocker.actionLabel}
          onAction={() => navigate(activationBlocker.actionPath)}
        />
      </div>
    )}
    <header className="workspace-heading cw-page-heading">
      <div className="workspace-heading-copy"><span className="workspace-kicker cw-eyebrow">{team?.name || project.teamName || 'Nhóm đồ án'} <span> / </span> {project.code}</span>
        <h1>{isTeamLeader ? 'Điều phối đồ án' : 'Công việc của tôi'}</h1><p className="cw-page-description">{isTeamLeader ? 'Theo dõi tiến độ, phân công công việc và hỗ trợ nhóm xử lý vướng mắc.' : 'Ưu tiên việc được giao, hạn gần, vướng mắc và các mốc cần phối hợp.'}</p>
      </div>
      <div className="cw-heading-actions">
        <button
          type="button"
          className="cw-button cw-button-icon"
          onClick={data.reload}
          disabled={isLoading}
          aria-label="Cập nhật dữ liệu nhóm"
          title={isLoading ? 'Đang cập nhật dữ liệu nhóm…' : 'Cập nhật dữ liệu nhóm'}
        >
          <span className={`material-symbols-outlined ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true">refresh</span>
        </button>
        {canCreate && <button ref={createRef} className="cw-button cw-button-primary" type="button" onClick={() => { setCreating(value => !value); setCreated(false) }} aria-expanded={creating}><Icon name="add" />Tạo công việc</button>}
      </div>
    </header>

    <section className="cw-project-line" aria-label="Tiến độ chung">
      <div className="cw-project-title">
        <Icon name="folder_open" />
        <div className="min-w-0">
          <strong>{project.title}</strong>
          <span>{supervisor?.supervisorName ? `Giảng viên hướng dẫn: ${supervisor.supervisorName}` : 'Chưa có thông tin giảng viên hướng dẫn'}</span>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {env.workingAgreementEnabled && <Link className="cw-chip-link" to="/project/agreement"><Icon name="handshake" />Cam kết nhóm</Link>}
            {env.weeklyAssessmentEnabled && <Link className="cw-chip-link" to="/project/weekly-assessments"><Icon name="rate_review" />Phản hồi tuần</Link>}
            <Link className="cw-chip-link" to="/project/timeline"><Icon name="flag" />Tiến trình Cổng</Link>
          </div>
        </div>
      </div>
      <div className="cw-project-progress">{summary ? <><div><span>{summary.doneTasks}/{summary.totalTasks} việc hoàn thành</span><strong>{new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(progress!)}%</strong></div><Progress value={progress!} label="Tiến độ chung của đồ án" /><p className="mt-1 text-xs text-ink-muted">* Tiến độ công việc nội bộ; tiến độ học thuật tính riêng theo Cổng thẩm định.</p></>
        : <ResourceState resource={data.summary} retry={data.reload} />}</div>
    </section>

    <div className="mb-5">
      <StatTileRow
        tiles={[
          {
            icon: 'flag',
            label: 'Mốc đồ án',
            value: data.timeline.state === 'ready' ? (timeline?.milestones.length ?? 0) : null,
            caption: closestMilestone ? `Gần nhất: ${closestMilestone.title}` : 'Theo lộ trình thực hiện',
            hero: true,
          },
          {
            icon: 'checklist',
            label: isTeamLeader ? 'Việc đang mở' : 'Việc được giao',
            value: data.timeline.state === 'ready' ? openTasks.length : null,
            caption: selectedName ? `Đang lọc theo ${selectedName}` : 'Ưu tiên các việc gần hạn',
            tone: 'info',
          },
          {
            icon: 'warning',
            label: 'Quá hạn & vướng mắc',
            value: data.timeline.state === 'ready' ? attentionForActor.length : null,
            caption: data.timeline.state === 'ready'
              ? `${attentionForActor.filter(t => isOverdue(t, now)).length} quá hạn · ${attentionForActor.filter(t => t.status === 'BLOCKED').length} vướng mắc`
              : 'Theo dõi rủi ro tiến độ',
            tone: attentionForActor.length > 0 ? 'danger' : 'neutral',
          },
          {
            icon: 'inventory_2',
            label: 'Hạng mục bàn giao',
            value: data.deliverables.state === 'ready' ? data.deliverables.data.length : null,
            caption: data.deliverables.state === 'ready'
              ? `${data.deliverables.data.filter(d => d.status === 'ACCEPTED').length} đã chấp nhận`
              : 'Theo dõi sản phẩm nộp',
            tone: 'neutral',
          },
        ]}
      />
    </div>

    <NextActionBanner
      timeline={reviewTimeline}
      activeGate={activeGate}
      isLeader={isTeamLeader}
      closestMilestone={closestMilestone}
      taskAttentionCount={{
        overdue: summary?.overdueTasks ?? attention.filter(t => isOverdue(t, now)).length,
        blocked: summary?.blockedTasks ?? attention.filter(t => t.status === 'BLOCKED').length,
      }}
      onSubmitRevision={handleSubmitRevision}
    />
    {created && <p className="cw-success" role="status"><Icon name="check_circle" />Đã tạo công việc.</p>}
    {creating && (
      <Modal open drawer title="Tạo công việc mới" description="Phân công đầu việc, mốc thời gian và mức ưu tiên cho nhóm." onClose={closeCreate}>
        {data.timeline.state === 'ready' && editableMilestones.length ? (
          <WorkspaceTaskForm
            project={project}
            milestones={editableMilestones}
            members={members}
            lockedMajorId={!isTeamLeader ? currentMemberMajorId : null}
            onCancel={closeCreate}
            onCreated={() => { closeCreate(); setCreated(true); data.reload() }}
          />
        ) : (
          <div className="cw-empty">
            <ResourceState resource={data.timeline} retry={data.reload} />
            {data.timeline.state === 'ready' && <p>Nhóm cần có một mốc đang thực hiện trước khi tạo công việc. <Link to="/project/milestones" className="cw-text-link">Quản lý mốc đồ án</Link></p>}
          </div>
        )}
      </Modal>
    )}

    {data.timeline.state === 'ready' && attentionForActor.length > 0 && <section className="cw-attention" aria-labelledby="attention-heading">
      <Icon name="error_outline" /><div><h2 id="attention-heading">{attentionForActor.length} {isTeamLeader ? 'công việc cần nhóm xử lý' : 'việc cần bạn xử lý'}</h2>
        <p>{attentionForActor.filter(task => task.status === 'BLOCKED').length} việc đang vướng mắc · {attentionForActor.filter(task => isOverdue(task, now)).length} việc quá hạn</p>
        <div className="cw-attention-links">{attentionForActor.slice(0, 2).map(task => <Link key={task.id} to={`/project/tasks/${task.id}`}><span>{task.title}</span><Icon name="arrow_forward" /></Link>)}</div>
      </div><Link className="cw-text-link" to={`/project/tasks${isTeamLeader || currentUserId === undefined ? '' : `?assignee=${currentUserId}`}`}>Xem công việc</Link>
    </section>}

    <div className="cw-columns">
      <div className="cw-main-column">
        {isTeamLeader && <section className="cw-panel" aria-labelledby="member-heading">
          <div className="cw-section-heading"><div><h2 id="member-heading">Tiến độ từng thành viên <span className="cw-count">{members.length}</span></h2><p>Chọn một người để xem công việc họ đang phụ trách.</p></div><Link className="cw-text-link" to="/team">Xem nhóm<Icon name="arrow_forward" /></Link></div>
          <ResourceState resource={data.timeline} retry={data.reload} />
          {data.timeline.state === 'ready' && (memberRows.length ? <>
            <div className="cw-member-table-heading" aria-hidden="true"><span>Thành viên / công việc đang làm</span><span>Đã hoàn thành</span><span>Cần chú ý</span></div>
            <ul className="cw-member-list">{memberRows.map(member => <li key={member.userId}>
              <button type="button" className={`cw-member-row ${selectedMember === member.userId ? 'is-selected' : ''}`} aria-pressed={selectedMember === member.userId}
                onClick={() => setSelectedMember(value => value === member.userId ? null : member.userId)}>
                <span className="cw-member-person"><Avatar name={member.fullName} size="md" shape="rounded" /><span className="cw-member-description"><span className="cw-member-name">{member.fullName}{member.isLeader && <span className="cw-leader">Trưởng nhóm</span>}</span><span className="cw-member-task">{member.currentTask?.title || (member.assigned ? 'Đã hoàn tất hoặc hủy các công việc được giao' : 'Chưa được giao công việc')}</span></span></span>
                <span className="cw-member-progress">{member.progress === null ? <span className="cw-muted">Chưa có công việc</span> : <><span><strong>{member.completed}</strong> / {member.assigned} việc</span><Progress value={member.progress} label={`Tiến độ công việc của ${member.fullName}`} /></>}</span>
                <span className="cw-member-attention">{member.blocked ? <span className="cw-status cw-status-warning">{member.blocked} vướng mắc</span> : null}{member.overdue ? <span className="cw-status cw-status-danger">{member.overdue} quá hạn</span> : null}{!member.blocked && !member.overdue && <span className="cw-muted">Không có cảnh báo</span>}</span>
              </button>
            </li>)}</ul>
            <p className="cw-panel-note">Tiến độ = việc hoàn thành / tổng việc được giao, bao gồm việc đã hủy. Việc có nhiều người phụ trách được tính cho từng người.</p>
          </> : <p className="cw-empty">Chưa tải được danh sách thành viên của nhóm. <Link className="cw-text-link" to="/team">Xem thông tin nhóm</Link></p>)}
        </section>}

        <section className="cw-panel" aria-labelledby="tasks-heading">
          <div className="cw-section-heading"><div><h2 id="tasks-heading">{isTeamLeader ? (selectedName ? `Công việc của ${selectedName}` : 'Công việc sắp tới') : 'Việc được giao'}</h2><p>{isTeamLeader ? 'Ưu tiên những việc có hạn hoàn thành gần nhất.' : 'Danh sách chỉ hiển thị các công việc được giao cho bạn.'}</p></div><Link className="cw-text-link" to={`/project/tasks${focusedMemberId === null ? '' : `?assignee=${focusedMemberId}`}`}>Xem tất cả<Icon name="arrow_forward" /></Link></div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-6 pb-4">
            {isTeamLeader && <div className="cw-filters !m-0" role="group" aria-label="Phạm vi công việc"><button className={selectedMember === null ? 'is-active' : ''} onClick={() => setSelectedMember(null)}>Cả nhóm</button>
              {currentUserId && members.some(member => member.userId === currentUserId) && <button className={selectedMember === currentUserId ? 'is-active' : ''} onClick={() => setSelectedMember(currentUserId)}>Của tôi</button>}
              {selectedMember !== null && selectedMember !== currentUserId && <span className="cw-selected-name">{selectedName}</span>}
            </div>}
            <div className="cw-filters !m-0" role="group" aria-label="Trạng thái nhanh">
              <button className={taskQuickFilter === 'all' ? 'is-active' : ''} onClick={() => setTaskQuickFilter('all')}>Đang mở</button>
              <button className={taskQuickFilter === 'overdue' ? 'is-active' : ''} onClick={() => setTaskQuickFilter('overdue')}>Quá hạn</button>
              <button className={taskQuickFilter === 'blocked' ? 'is-active' : ''} onClick={() => setTaskQuickFilter('blocked')}>Vướng mắc</button>
            </div>
          </div>
          <ResourceState resource={data.timeline} retry={data.reload} />
          {data.timeline.state === 'ready' && (openTasks.length ? <ul className="cw-task-list">{openTasks.slice(0, 4).map(task => <li key={task.id}><Link className="cw-task-row" to={`/project/tasks/${task.id}`}>
            <span className={`cw-task-indicator ${task.status === 'BLOCKED' ? 'is-blocked' : ''}`} aria-hidden="true"><Icon name={task.status === 'BLOCKED' ? 'pause' : 'check_box_outline_blank'} /></span>
            <span className="cw-task-text"><strong>{task.title}</strong><span>{isTeamLeader ? `${task.assignees.map(person => person.fullName).join(', ') || 'Chưa phân công'} · ${taskStatusLabel(task.status)}` : `${taskStatusLabel(task.status)} · được giao cho bạn`}</span></span>
            <span className={`cw-task-date ${isOverdue(task, now) ? 'is-overdue' : ''}`}>{isOverdue(task, now) && <span>Quá hạn</span>}{dateLabel(task.dueAt)}</span><Icon name="chevron_right" />
          </Link></li>)}</ul> : <div className="cw-empty"><Icon name="check_circle" /><p>{isTeamLeader ? (selectedMember === null ? 'Nhóm không có công việc nào đang mở.' : 'Thành viên này không có công việc nào đang mở.') : 'Bạn không có công việc nào đang mở.'}</p></div>)}
        </section>

        <section className="cw-panel" aria-labelledby="deliverable-heading">
          <div className="cw-section-heading"><div><h2 id="deliverable-heading">Hạng mục cần nộp</h2><p>Theo dõi yêu cầu nộp và các phiên bản của nhóm.</p></div><Link className="cw-text-link" to="/project/deliverables">Xem tất cả<Icon name="arrow_forward" /></Link></div>
          <ResourceState resource={data.deliverables} retry={data.reload} />
          {data.deliverables.state === 'ready' && (data.deliverables.data.length ? <ul className="cw-deliverable-list">{[...data.deliverables.data].sort((a, b) => Number(['ACCEPTED', 'CLOSED'].includes(a.status)) - Number(['ACCEPTED', 'CLOSED'].includes(b.status)) || utcTimestamp(a.dueAt) - utcTimestamp(b.dueAt)).slice(0, 3).map(item => <li key={item.id}><Link to="/project/deliverables"><Icon name="description" /><span><strong>{item.title}</strong><span>{item.latestVersion ? `Đã nộp ${item.latestVersion} phiên bản` : 'Chưa có bài nộp'} · {dateLabel(item.dueAt)}</span></span><span className={`cw-status ${item.status === 'ACCEPTED' ? 'cw-status-success' : ''}`}>{({ DRAFT: 'Bản nháp', OPEN: 'Đang nhận bài', SUBMITTED: 'Đã nộp', ACCEPTED: 'Đã chấp nhận', REJECTED: 'Không được chấp nhận', CLOSED: 'Đã đóng' })[item.status]}</span></Link></li>)}</ul>
            : <p className="cw-empty">Nhóm chưa có hạng mục cần nộp.</p>)}
        </section>

        {!isTeamLeader && (
          <div className="cw-secondary-grid">
            <section className="cw-panel cw-panel--stretch" aria-labelledby="milestone-heading">
              <div className="cw-section-heading cw-section-heading--compact">
                <div className="flex items-center gap-2">
                  <span className="cw-heading-icon" aria-hidden="true"><Icon name="flag" /></span>
                  <h2 id="milestone-heading">Mốc gần nhất</h2>
                </div>
                {data.timeline.state === 'ready' && closestMilestone && (
                  <span className="cw-milestone-pct">{Math.round(closestMilestone.progressPercentage)}%</span>
                )}
              </div>
              <div className="cw-panel-body-fill">
                <ResourceState resource={data.timeline} retry={data.reload} />
                {data.timeline.state === 'ready' && <ClosestMilestoneBody milestone={closestMilestone} now={now} />}
              </div>
              {data.timeline.state === 'ready' && closestMilestone && (
                <div className="cw-panel-footer cw-panel-footer--between">
                  <Link className="cw-text-link" to={`/project/milestones/${closestMilestone.id}`}>Xem mốc đồ án<Icon name="arrow_forward" /></Link>
                  <Link className="cw-subtle-link" to="/project/gantt">Lịch thực hiện</Link>
                </div>
              )}
            </section>

            <section className="cw-panel cw-panel--stretch" aria-labelledby="meeting-heading">
              <div className="cw-section-heading cw-section-heading--compact">
                <div className="flex items-center gap-2">
                  <span className="cw-heading-icon" aria-hidden="true"><Icon name="calendar_month" /></span>
                  <h2 id="meeting-heading">Lịch họp tiếp theo</h2>
                </div>
                {data.meetings.state === 'ready' && data.meetings.data.length > 0 && (
                  <span className="cw-count">{data.meetings.data.length}</span>
                )}
              </div>
              <div className="cw-panel-body-fill">
                <ResourceState resource={data.meetings} retry={data.reload} />
                {data.meetings.state === 'ready' && <UpcomingMeeting meetings={data.meetings.data} />}
              </div>
              <div className="cw-panel-footer cw-panel-footer--between">
                <Link className="cw-text-link" to="/project/meetings">Lịch họp và biên bản<Icon name="arrow_forward" /></Link>
              </div>
            </section>
          </div>
        )}
      </div>

      <aside className="cw-side-column" aria-label="Hướng dẫn và lịch của nhóm">
        <section className="cw-panel" aria-labelledby="feedback-heading">
          <div className="cw-section-heading">
            <div>
              <p className="cw-eyebrow">Cùng giảng viên</p>
              <h2 id="feedback-heading">
                Nhận xét gần đây
                {data.feedback.state === 'ready' && data.feedback.data.items.length > 0 && (
                  <span className="cw-count">{data.feedback.data.items.length}</span>
                )}
              </h2>
            </div>
            <Icon name="chat_bubble_outline" />
          </div>
          <ResourceState resource={data.feedback} retry={data.reload} />
          {data.feedback.state === 'ready' && <>
            {data.feedback.data.incomplete && <p className="cw-section-error" role="alert">Một số nhận xét chưa tải được. <button onClick={data.reload}>Thử lại</button></p>}
            {data.feedback.data.items.length ? (
              <>
                <ul className="cw-feedback-list">
                  {(showAllFeedback ? data.feedback.data.items : data.feedback.data.items.slice(0, 2)).map(item => (
                    <li key={item.id}>
                      <div className="cw-feedback-author">
                        <Avatar name={item.supervisorName} size="md" shape="rounded" />
                        <div>
                          <strong>{item.supervisorName}</strong>
                          <span>{dateLabel(item.createdAt)} · Nhận xét báo cáo</span>
                        </div>
                      </div>
                      <blockquote><p className={`m-0 ${showAllFeedback ? '' : 'line-clamp-3'}`}>{item.feedbackText}</p></blockquote>
                      <Link className="cw-text-link" to={`/project/reports/${item.reportId}`}>
                        Xem báo cáo {dateLabel(item.periodStart)} – {dateLabel(item.periodEnd)}<Icon name="arrow_forward" />
                      </Link>
                    </li>
                  ))}
                </ul>
                {data.feedback.data.items.length > 2 && (
                  <div className="px-6 pb-3">
                    <button
                      type="button"
                      className="text-xs font-semibold text-primary hover:underline underline-offset-4"
                      onClick={() => setShowAllFeedback(prev => !prev)}
                    >
                      {showAllFeedback ? 'Thu gọn nhận xét' : `Xem thêm ${data.feedback.data.items.length - 2} nhận xét`}
                    </button>
                  </div>
                )}
              </>
            ) : !data.feedback.data.incomplete && <p className="cw-empty">Chưa có nhận xét trong các kỳ báo cáo gần đây.</p>}
          </>}
          <div className="cw-panel-footer"><Link className="cw-text-link" to="/project/reports">Tất cả báo cáo<Icon name="arrow_forward" /></Link></div>
        </section>

        {!isTeamLeader ? (
          <section className="cw-panel" aria-labelledby="evidence-heading">
            <div className="cw-section-heading"><div><h2 id="evidence-heading">Đóng góp và chứng cứ</h2><p>Xem phần đóng góp đã ghi nhận và các tệp chứng cứ của đồ án.</p></div><Icon name="folder_open" /></div>
            <div className="cw-context-links cw-context-links--stack">
              <Link className="cw-text-link" to="/project/contributions">Đóng góp của nhóm<Icon name="arrow_forward" /></Link>
              <Link className="cw-text-link" to="/project/evidence">Sổ minh chứng<Icon name="arrow_forward" /></Link>
              <Link className="cw-text-link" to="/project/files">Tệp và chứng cứ<Icon name="arrow_forward" /></Link>
            </div>
          </section>
        ) : (
          <>
            <section className="cw-panel" aria-labelledby="milestone-heading">
              <div className="cw-section-heading cw-section-heading--compact">
                <div className="flex items-center gap-2">
                  <span className="cw-heading-icon" aria-hidden="true"><Icon name="flag" /></span>
                  <h2 id="milestone-heading">Mốc gần nhất</h2>
                </div>
                {data.timeline.state === 'ready' && closestMilestone && (
                  <span className="cw-milestone-pct">{Math.round(closestMilestone.progressPercentage)}%</span>
                )}
              </div>
              <ResourceState resource={data.timeline} retry={data.reload} />
              {data.timeline.state === 'ready' && <ClosestMilestoneBody milestone={closestMilestone} now={now} />}
              {data.timeline.state === 'ready' && closestMilestone && (
                <div className="cw-panel-footer cw-panel-footer--between">
                  <Link className="cw-text-link" to={`/project/milestones/${closestMilestone.id}`}>Xem mốc đồ án<Icon name="arrow_forward" /></Link>
                  <Link className="cw-subtle-link" to="/project/gantt">Lịch thực hiện</Link>
                </div>
              )}
            </section>

            <section className="cw-panel" aria-labelledby="meeting-heading">
              <div className="cw-section-heading cw-section-heading--compact">
                <div className="flex items-center gap-2">
                  <span className="cw-heading-icon" aria-hidden="true"><Icon name="calendar_month" /></span>
                  <h2 id="meeting-heading">Lịch họp tiếp theo</h2>
                </div>
                {data.meetings.state === 'ready' && data.meetings.data.length > 0 && (
                  <span className="cw-count">{data.meetings.data.length}</span>
                )}
              </div>
              <ResourceState resource={data.meetings} retry={data.reload} />
              {data.meetings.state === 'ready' && <UpcomingMeeting meetings={data.meetings.data} />}
              <div className="cw-panel-footer cw-panel-footer--between">
                <Link className="cw-text-link" to="/project/meetings">Lịch họp và biên bản<Icon name="arrow_forward" /></Link>
                <Link className="cw-subtle-link" to="/project/evidence">Sổ minh chứng</Link>
              </div>
            </section>
          </>
        )}
      </aside>
    </div>
    <div className="mt-5">
      <ProjectHubContainer
        projectId={project.id}
        gateCode={activeGate?.code ?? 'G1'}
        canPin={project.status === 'ACTIVE'}
        canCreateComment={project.status === 'ACTIVE'}
        canResolve={isTeamLeader && project.status === 'ACTIVE'}
        isStudent
        currentUserId={currentUserId}
      />
    </div>
    <footer className="cw-page-footer"><span>{data.updatedAt ? `Cập nhật lúc ${data.updatedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })}` : 'Đang tải thông tin nhóm…'}</span><span>{project.code} · {team?.code || project.teamName}</span></footer>
  </div>
}

function ClosestMilestoneBody({ milestone, now }: { milestone: import('../../../types/backend').TimelineMilestoneDto | undefined; now: number }) {
  if (!milestone) {
    return (
      <div className="cw-empty-card">
        <span className="cw-empty-icon" aria-hidden="true"><Icon name="flag" /></span>
        <div>
          <p className="cw-empty-title">Không có mốc nào đang thực hiện.</p>
          <p className="cw-empty-sub">Tạo mốc tiến độ để theo dõi hạn bàn giao của nhóm.</p>
        </div>
      </div>
    )
  }
  const doneCount = milestone.tasks.filter(task => task.status === 'DONE').length
  const totalCount = milestone.tasks.length
  const openTasks = milestone.tasks.filter(isOpenTask).sort((a, b) => utcTimestamp(a.dueAt) - utcTimestamp(b.dueAt))
  const overdueCount = openTasks.filter(task => isOverdue(task, now)).length
  const dueTs = milestone.dueDate ? Date.parse(`${milestone.dueDate.slice(0, 10)}T23:59:59+07:00`) : NaN
  const daysDelta = Number.isFinite(dueTs) ? Math.ceil((dueTs - now) / 86400000) : null
  const deltaTone = daysDelta === null ? '' : daysDelta < 0 ? 'cw-status-danger' : daysDelta <= 3 ? 'cw-status-warning' : 'cw-status-success'
  const deltaText = daysDelta === null ? null : daysDelta < 0 ? `Quá hạn ${Math.abs(daysDelta)} ngày` : daysDelta === 0 ? 'Hạn hôm nay' : `Còn ${daysDelta} ngày`

  return (
    <div className="cw-milestone">
      <div className="cw-milestone-head">
        <div className="cw-milestone-date-box">
          <strong>{dateLabel(milestone.dueDate)}</strong>
          <span>Hạn mốc</span>
        </div>
        <div className="min-w-0 flex-1">
          <h3>{milestone.title}</h3>
          <div className="cw-milestone-chips">
            {deltaText && <span className={`cw-status ${deltaTone}`}>{deltaText}</span>}
            {overdueCount > 0 && <span className="cw-status cw-status-danger">{overdueCount} việc quá hạn</span>}
          </div>
        </div>
      </div>

      <div className="cw-milestone-meter">
        <div className="cw-milestone-meter-row">
          <span>{doneCount}/{totalCount} công việc hoàn thành</span>
          <strong>{openTasks.length} việc còn lại</strong>
        </div>
        <Progress value={milestone.progressPercentage} label={`Tiến độ mốc ${milestone.title}`} />
      </div>

      {openTasks.length > 0 && (
        <ul className="cw-milestone-preview" aria-label="Công việc sắp đến hạn trong mốc">
          {openTasks.slice(0, 2).map(task => {
            const taskOverdue = isOverdue(task, now)
            return (
              <li key={task.id}>
                <Link to={`/project/tasks/${task.id}`} className="cw-milestone-task-link">
                  <span className={`cw-milestone-dot ${taskOverdue ? 'is-overdue' : ''}`} aria-hidden="true" />
                  <span className="truncate">{task.title}</span>
                  <span className={`cw-milestone-task-due ${taskOverdue ? 'is-overdue' : ''}`}>{dateLabel(task.dueAt)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function UpcomingMeeting({ meetings }: { meetings: import('../../meetings/meeting-types').Meeting[] }) {
  const next = [...meetings].sort((a, b) => utcTimestamp(a.startAt) - utcTimestamp(b.startAt))[0]
  if (!next) {
    return (
      <div className="cw-empty-card">
        <span className="cw-empty-icon" aria-hidden="true"><Icon name="event_available" /></span>
        <div>
          <p className="cw-empty-title">Nhóm chưa có lịch họp sắp tới.</p>
          <p className="cw-empty-sub">Lên lịch họp để thống nhất kế hoạch và ghi nhận biên bản với GVHD.</p>
        </div>
      </div>
    )
  }
  const isOnline = Boolean(next.onlineUrl || next.meetingDeliveryMode === 'REMOTE' || next.meetingDeliveryMode === 'HYBRID')
  return (
    <Link className="cw-meeting" to={`/project/meetings/${next.id}`}>
      <div className="cw-meeting-date">
        <strong>{dateLabel(next.startAt)}</strong>
        <span>{new Date(utcTimestamp(next.startAt)).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <strong>{next.title}</strong>
          <span className="cw-status">{isOnline ? 'Trực tuyến' : 'Trực tiếp'}</span>
        </div>
        <p>{next.location || (next.onlineUrl ? 'Họp trực tuyến' : 'Chưa có địa điểm')}</p>
        <small className="cw-meeting-sub">{next.participantCount} người tham gia · {next.createdByName}</small>
      </div>
      <Icon name="chevron_right" />
    </Link>
  )
}

function Icon({ name }: { name: string }) { return <span className="material-symbols-outlined" aria-hidden="true">{name}</span> }
function Progress({ value, label }: { value: number; label: string }) {
  const percentage = Math.max(0, Math.min(100, value))
  return <span className="cw-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percentage)}><span style={{ width: `${percentage}%` }} /></span>
}
function ResourceState<T>({ resource, retry }: { resource: Resource<T>; retry: () => void }): ReactNode {
  if (resource.state === 'ready') return null
  if (resource.state === 'error') return <div className="cw-section-error" role="alert"><span>{resource.message}</span><button type="button" onClick={retry}>Thử lại</button></div>
  return <div className="cw-loading" role="status" aria-label="Đang tải dữ liệu"><span /><span /><span /></div>
}
