import { useState } from 'react'
import { ExpandingNotes } from './AssistantMeetingDraft'
import { DateTimePicker } from '../../../components/ui/DateTimePicker'
import { displayLabel } from '../../../components/ui/display-label'
import type { AssistantDraft } from '../academic-ai-api'
import { uniqueNameMatch } from '../assistant-action-draft'
import { formatMeetingTime, toMeetingInput } from '../../meetings/meeting-utils'
import { AssistantProjectSetupCard, AssistantRubricSetupCard } from './AssistantSetupPlanCard'
import { AssistantReviewGateSetupCard } from './AssistantReviewGateSetupCard'
import { createTask } from '../../../services/api/tasks.api'
import { getProjectMilestones } from '../../../services/api/milestones.api'
import {
  HANDOFF_FLAG_OPTIONS,
  handoffFlagShortLabel,
  listProjectLabels,
  TASK_CATEGORY_GROUPS,
  TASK_SUB_STATUS_GROUPS,
  type ProjectLabelDto,
} from '../../../services/api/project-labels.api'
import { services } from '../../../services/service-gateway'
import { executionError } from '../../execution/execution-utils'
import type { MilestoneDto, ProjectMajorDto, TeamMemberDto } from '../../../types/backend'

function formatDateVn(isoDate?: string | null): string | null {
  if (!isoDate) return null
  const parts = isoDate.slice(0, 10).split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : null
}

export function AssistantDraftCard({
  draft,
  projectId,
  runId,
  canApplyProjectSetup = false,
  canApplyRubricSetup = false,
  academicSemesterId,
  onUse,
  onNavigateTarget,
  onOpenRubrics,
}: {
  draft: AssistantDraft
  projectId?: number
  runId?: number | null
  canApplyProjectSetup?: boolean
  canApplyRubricSetup?: boolean
  academicSemesterId?: number
  onUse?: (draft: AssistantDraft) => void
  onNavigateTarget?: (target: string, resourceId?: number | null) => void
  onOpenRubrics?: () => void
}) {
  const [title, setTitle] = useState(draft.title)
  const [description, setDescription] = useState(draft.description)
  const [quickOpen, setQuickOpen] = useState(false)
  const [quickContextLoaded, setQuickContextLoaded] = useState(false)
  const [milestones, setMilestones] = useState<MilestoneDto[]>([])
  const [milestoneId, setMilestoneId] = useState<number | ''>('')
  const [projectMajors, setProjectMajors] = useState<ProjectMajorDto[]>([])
  const [isInterdisciplinary, setIsInterdisciplinary] = useState(false)
  const [primaryMajorId, setPrimaryMajorId] = useState<number | ''>('')
  const [supportingMajorIds, setSupportingMajorIds] = useState<number[]>([])
  const [teamMembers, setTeamMembers] = useState<TeamMemberDto[]>([])
  const [assigneeUserIds, setAssigneeUserIds] = useState<number[]>([])
  const [priority, setPriority] = useState<string>(() => draft.task?.priority || 'MEDIUM')
  const [startAtInput, setStartAtInput] = useState<string>(() => toMeetingInput(draft.task?.startAt ?? null))
  const [dueAtInput, setDueAtInput] = useState<string>(() => toMeetingInput(draft.task?.dueAt ?? null))
  const [storyPoints, setStoryPoints] = useState<string>(() => (draft.task?.storyPoints ? String(draft.task.storyPoints) : ''))
  const [taskCategory, setTaskCategory] = useState<string>(() => draft.task?.taskCategory ?? '')
  const [disciplineSubStatus, setDisciplineSubStatus] = useState<string>(() => draft.task?.disciplineSubStatus ?? '')
  const [handoffFlag, setHandoffFlag] = useState<'NONE' | 'WAITING_FOR_IT' | 'WAITING_FOR_MKT'>(() => {
    const raw = draft.task?.handoffFlag
    return raw === 'WAITING_FOR_IT' || raw === 'WAITING_FOR_MKT' ? raw : 'NONE'
  })
  const [projectLabels, setProjectLabels] = useState<ProjectLabelDto[]>([])
  const [selectedLabels, setSelectedLabels] = useState<string[]>(() =>
    (draft.task?.labels ?? []).filter((l): l is string => typeof l === 'string' && l.trim().length > 0),
  )
  const [criteriaText, setCriteriaText] = useState<string>(() =>
    (draft.task?.acceptanceCriteria ?? []).filter((c): c is string => typeof c === 'string' && c.trim().length > 0).join('\n'),
  )
  const [loadingMs, setLoadingMs] = useState(false)
  const [creatingTask, setCreatingTask] = useState(false)
  const [quickError, setQuickError] = useState('')
  const [createdTaskId, setCreatedTaskId] = useState<number | null>(null)

  if (draft.kind === 'PROJECT_SETUP' && draft.setupPlan) {
    return (
      <AssistantProjectSetupCard
        projectId={projectId}
        runId={runId}
        plan={draft.setupPlan}
        canApply={canApplyProjectSetup}
        onNavigateTarget={onNavigateTarget}
      />
    )
  }

  if (draft.kind === 'RUBRIC_SETUP' && draft.rubricSetup) {
    return (
      <AssistantRubricSetupCard
        runId={runId}
        plan={draft.rubricSetup}
        canApply={canApplyRubricSetup}
        academicSemesterId={academicSemesterId}
        onOpenRubrics={onOpenRubrics}
      />
    )
  }

  if (draft.kind === 'REVIEW_GATE_SETUP' && draft.reviewGateSetup) {
    return (
      <AssistantReviewGateSetupCard
        runId={runId}
        plan={draft.reviewGateSetup}
        canApply={canApplyRubricSetup}
      />
    )
  }

  if (draft.kind === 'TOPIC_BATCH_SETUP' && draft.topicBatchSetup) {
    const batch = draft.topicBatchSetup
    return (
      <section className="assistant-draft" aria-label="Bản nháp danh sách đề tài đề xuất">
        <h3>Danh sách đề tài đề xuất ({batch.topics.length} đề tài)</h3>
        {batch.summary && <p>{batch.summary}</p>}
        {batch.topics.length > 0 && (
          <ul className="mt-2 space-y-1.5 text-xs">
            {batch.topics.slice(0, 8).map((t, idx) => (
              <li key={t.tempKey || idx} className="rounded border border-hairline bg-canvas p-2">
                <strong className="text-ink">{t.code} · {t.title}</strong>
                <span className="ml-2 text-ink-muted">({t.projectMode === 'INTERDISCIPLINARY' ? 'Liên ngành' : 'Đơn ngành'})</span>
                {t.description && <p className="mt-0.5 text-ink-soft">{t.description}</p>}
              </li>
            ))}
          </ul>
        )}
        {batch.warnings.length > 0 && (
          <ul className="mt-2 list-disc pl-4 text-xs text-status-warning-text">
            {batch.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        )}
        <p className="mt-2 text-xs text-ink-muted">Mở <strong>Quản lý đề tài → Tạo hàng loạt bằng AI</strong> để rà soát và áp dụng vào ngân hàng đề tài.</p>
      </section>
    )
  }

  if (draft.kind === 'COLD_TEMPLATE_SETUP' && draft.coldTemplateSetup) {
    const cold = draft.coldTemplateSetup
    return (
      <section className="assistant-draft" aria-label="Bản nháp danh mục bàn giao cuối kỳ">
        <h3>Danh mục bàn giao cuối kỳ đề xuất: {cold.name}</h3>
        {cold.summary && <p>{cold.summary}</p>}
        <p className="text-xs text-ink-muted">Phạm vi: {displayLabel(cold.scope)}{cold.majorName ? ` · Ngành ${cold.majorName}` : ''} · {cold.reports.length} đầu mục kiểm tra</p>
        {cold.reports.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs">
            {cold.reports.slice(0, 8).map((it, idx) => (
              <li key={idx} className="rounded border border-hairline bg-canvas px-2 py-1.5">
                <strong className="text-ink">{it.name}</strong> ({it.code}{it.required ? ' · Bắt buộc' : ''})
              </li>
            ))}
          </ul>
        )}
        {cold.warnings.length > 0 && (
          <ul className="mt-2 list-disc pl-4 text-xs text-status-warning-text">
            {cold.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        )}
        <p className="mt-2 text-xs text-ink-muted">Mở <strong>Hồ sơ bàn giao cuối kỳ</strong> để rà soát và lưu phiên bản chính thức.</p>
      </section>
    )
  }

  if (draft.kind === 'MILESTONE_TEMPLATE_SETUP' && draft.milestoneTemplateSetup) {
    const ms = draft.milestoneTemplateSetup
    return (
      <section className="assistant-draft" aria-label="Bản nháp mẫu mốc tiến độ">
        <h3>Mẫu mốc tiến độ đề xuất: {ms.name}</h3>
        {ms.summary && <p>{ms.summary}</p>}
        {ms.items.length > 0 && (
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs">
            {ms.items.slice(0, 10).map((it, idx) => (
              <li key={idx}>
                <strong className="text-ink">{it.title}</strong>
                {it.dueOffsetDays != null ? <span className="text-ink-muted"> (Hạn ngày +{it.dueOffsetDays})</span> : null}
              </li>
            ))}
          </ol>
        )}
        {ms.warnings.length > 0 && (
          <ul className="mt-2 list-disc pl-4 text-xs text-status-warning-text">
            {ms.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        )}
        <p className="mt-2 text-xs text-ink-muted">Mở <strong>Mẫu mốc tiến độ</strong> để rà soát và áp dụng cho kỳ thực hiện.</p>
      </section>
    )
  }

  if (draft.kind === 'WORK_PLAN') {
    return (
      <section className="assistant-draft" aria-label="Kế hoạch công việc đề xuất">
        <h3>Kế hoạch công việc đề xuất</h3>
        <p>Kiểm tra và lưu từng công việc tại biểu mẫu hoặc tạo nhanh theo mốc. Chưa có công việc nào được tự động tạo.</p>
        {draft.tasks?.filter(task => task.kind === 'TASK').slice(0, 8).map((task, index) => (
          <AssistantDraftCard
            key={index}
            draft={task}
            projectId={projectId}
            onUse={onUse}
            onNavigateTarget={onNavigateTarget}
          />
        ))}
        {!draft.tasks?.length && (
          <p>Chưa có đầu việc cụ thể để điền vào biểu mẫu. Hãy yêu cầu AI tách kế hoạch thành các công việc.</p>
        )}
      </section>
    )
  }

  const openQuickCreate = async () => {
    if (!projectId) return
    setQuickOpen(true)
    setQuickError('')
    if (quickContextLoaded) return
    setLoadingMs(true)
    try {
      const [rawMilestones, project, loadedLabels] = await Promise.all([
        getProjectMilestones(projectId),
        services.project.getProject(projectId).catch(() => null),
        listProjectLabels(projectId).catch(() => [] as ProjectLabelDto[]),
      ])
      const eligible = rawMilestones.filter(m => !['COMPLETED', 'CANCELLED'].includes(m.status))
      const list = eligible.length > 0 ? eligible : rawMilestones
      setMilestones(list)
      if (Array.isArray(loadedLabels)) setProjectLabels(loadedLabels)

      const matchedMs = uniqueNameMatch(list, draft.task?.milestoneTitle, m => m.title)
      setMilestoneId((matchedMs ?? list[0])?.id ?? '')

      const majors = project?.majors ?? []
      const interdisciplinary = project?.academicScope?.projectMode === 'INTERDISCIPLINARY'
      setProjectMajors(majors)
      setIsInterdisciplinary(interdisciplinary)

      const matchedMajor = uniqueNameMatch(majors, draft.task?.primaryMajorName, m => m.majorName, m => [m.majorCode])
      let resolvedPrimaryId: number | '' = ''
      if (matchedMajor) {
        resolvedPrimaryId = matchedMajor.majorId
      } else if (!interdisciplinary && majors.length === 1) {
        resolvedPrimaryId = majors[0].majorId
      }
      setPrimaryMajorId(resolvedPrimaryId)

      const matchedSupportingIds = (draft.task?.supportingMajorNames ?? [])
        .map(name => uniqueNameMatch(majors, name, m => m.majorName, m => [m.majorCode])?.majorId)
        .filter((id): id is number => typeof id === 'number' && id !== resolvedPrimaryId)
      setSupportingMajorIds([...new Set(matchedSupportingIds)])

      if (project?.teamId) {
        const team = await services.team.getTeam(project.teamId).catch(() => null)
        const members = team?.members ?? []
        setTeamMembers(members)
        const matchedMemberIds = (draft.task?.assigneeNames ?? [])
          .map(name => uniqueNameMatch(members, name, m => m.fullName)?.userId)
          .filter((id): id is number => typeof id === 'number')
        setAssigneeUserIds([...new Set(matchedMemberIds)])
      }
      setQuickContextLoaded(true)
    } catch {
      setQuickError('Chưa tải được dữ liệu đồ án (mốc tiến độ / chuyên ngành). Bạn vẫn có thể mở biểu mẫu đầy đủ.')
    } finally {
      setLoadingMs(false)
    }
  }

  const toggleQuickAssignee = (userId: number) => {
    setAssigneeUserIds(current => current.includes(userId) ? current.filter(id => id !== userId) : [...current, userId])
  }
  const toggleQuickSupportingMajor = (majorId: number) => {
    setSupportingMajorIds(current => {
      const next = current.includes(majorId) ? current.filter(id => id !== majorId) : [...current, majorId]
      if (projectMajors.length > 1 && primaryMajorId) {
        const allowed = new Set<number>([Number(primaryMajorId), ...next])
        const eligibleIds = new Set(teamMembers.filter(m => m.majorId != null && allowed.has(m.majorId)).map(m => m.userId))
        if (eligibleIds.size > 0) {
          setAssigneeUserIds(prev => prev.filter(id => eligibleIds.has(id)))
        }
      }
      return next
    })
  }
  const toggleQuickLabel = (slug: string) => {
    setSelectedLabels(current => current.includes(slug) ? current.filter(x => x !== slug) : [...current, slug])
  }
  const mergedQuickLabels: Array<{ slug: string; name: string }> = [
    ...projectLabels.map(l => ({ slug: l.slug, name: l.name })),
    ...selectedLabels
      .filter(slug => !projectLabels.some(l => l.slug === slug))
      .map(slug => ({ slug, name: slug })),
  ]

  const selectedQuickMilestone = milestones.find(m => m.id === milestoneId)
  const quickMinDate = selectedQuickMilestone?.startDate?.slice(0, 10)
  const quickMaxDate = selectedQuickMilestone?.dueDate?.slice(0, 10)
  const quickWindowHint = quickMinDate && quickMaxDate
    ? `${formatDateVn(quickMinDate)} – ${formatDateVn(quickMaxDate)}`
    : quickMaxDate
      ? `đến ${formatDateVn(quickMaxDate)}`
      : null
  const showQuickMajorSelect = isInterdisciplinary || projectMajors.length > 1

  const submitQuickTask = async () => {
    if (!title.trim() || !milestoneId || creatingTask) return
    if (isInterdisciplinary && !primaryMajorId) {
      setQuickError('Đồ án liên ngành bắt buộc chọn Ngành chính cho công việc trước khi tạo.')
      return
    }
    const dueDatePart = dueAtInput ? dueAtInput.slice(0, 10) : ''
    if (dueDatePart && ((quickMinDate && dueDatePart < quickMinDate) || (quickMaxDate && dueDatePart > quickMaxDate))) {
      setQuickError(`Hạn hoàn thành phải nằm trong khung thời gian của mốc (${quickWindowHint ?? 'theo mốc đã chọn'}).`)
      return
    }
    setCreatingTask(true)
    setQuickError('')
    try {
      const cleanedCriteria = criteriaText.split('\n').map(c => c.trim()).filter(Boolean).slice(0, 10)
      const activeSupportingIds = supportingMajorIds.filter(id => id !== Number(primaryMajorId))
      const created = await createTask({
        milestoneId: Number(milestoneId),
        title: title.trim(),
        description: description.trim() || null,
        priority: priority || 'MEDIUM',
        ...(startAtInput ? { startAt: new Date(`${startAtInput}+07:00`).toISOString() } : {}),
        dueAt: dueAtInput ? new Date(`${dueAtInput}+07:00`).toISOString() : null,
        assigneeUserIds,
        disciplines: [
          ...(primaryMajorId ? [{ majorId: Number(primaryMajorId), role: 'PRIMARY' as const }] : []),
          ...activeSupportingIds.map(majorId => ({ majorId, role: 'SUPPORTING' as const })),
        ],
        ...(storyPoints ? { storyPoints: Number(storyPoints) } : {}),
        ...(taskCategory ? { taskCategory } : {}),
        ...(disciplineSubStatus ? { disciplineSubStatus } : {}),
        ...(handoffFlag !== 'NONE' ? { handoffFlag } : {}),
        ...(selectedLabels.length > 0 ? { labels: selectedLabels } : {}),
        ...(cleanedCriteria.length > 0 ? { initialCriteria: cleanedCriteria } : {}),
      })
      setCreatedTaskId(created.id)
      setQuickOpen(false)
      if (projectId) {
        window.dispatchEvent(new CustomEvent('aipms:task-created', { detail: { projectId, taskId: created.id } }))
      }
    } catch (reason) {
      const detail = executionError(reason, 'tạo công việc trực tiếp')
      setQuickError(`${detail} Bạn cũng có thể dùng nút "Mở biểu mẫu" để kiểm tra thêm thông tin.`)
    } finally {
      setCreatingTask(false)
    }
  }

  const buildDraftForForm = (): AssistantDraft => {
    const base: AssistantDraft = { ...draft, title: title.trim(), description }
    if (draft.kind !== 'TASK') return base
    const cleanedCriteria = criteriaText.split('\n').map(c => c.trim()).filter(Boolean).slice(0, 10)
    if (!quickContextLoaded) {
      const hasTaskMetadata = Boolean(
        draft.task || taskCategory || disciplineSubStatus || handoffFlag !== 'NONE'
        || selectedLabels.length > 0 || storyPoints || startAtInput || cleanedCriteria.length > 0,
      )
      if (!hasTaskMetadata) return base
      return {
        ...base,
        task: {
          ...draft.task,
          taskCategory: taskCategory || draft.task?.taskCategory || null,
          disciplineSubStatus: disciplineSubStatus || draft.task?.disciplineSubStatus || null,
          handoffFlag: handoffFlag || draft.task?.handoffFlag || null,
          labels: selectedLabels.length > 0 ? selectedLabels : (draft.task?.labels ?? []),
          storyPoints: storyPoints ? Number(storyPoints) : (draft.task?.storyPoints ?? null),
          startAt: startAtInput ? new Date(`${startAtInput}+07:00`).toISOString() : (draft.task?.startAt ?? null),
          acceptanceCriteria: cleanedCriteria.length > 0 ? cleanedCriteria : (draft.task?.acceptanceCriteria ?? []),
        },
      }
    }
    const chosenMs = milestones.find(m => m.id === milestoneId)
    const chosenMajor = projectMajors.find(m => m.majorId === primaryMajorId)
    const chosenSupporting = projectMajors
      .filter(m => supportingMajorIds.includes(m.majorId) && m.majorId !== Number(primaryMajorId))
      .map(m => m.majorName)
    const chosenAssignees = teamMembers.filter(m => assigneeUserIds.includes(m.userId)).map(m => m.fullName)
    return {
      ...base,
      task: {
        startAt: startAtInput ? new Date(`${startAtInput}+07:00`).toISOString() : (draft.task?.startAt ?? null),
        dueAt: dueAtInput ? new Date(`${dueAtInput}+07:00`).toISOString() : (draft.task?.dueAt ?? null),
        priority: priority || draft.task?.priority || 'MEDIUM',
        milestoneTitle: chosenMs?.title ?? draft.task?.milestoneTitle ?? null,
        primaryMajorName: chosenMajor?.majorName ?? draft.task?.primaryMajorName ?? null,
        supportingMajorNames: chosenSupporting.length > 0 ? chosenSupporting : (draft.task?.supportingMajorNames ?? []),
        assigneeNames: chosenAssignees.length > 0 ? chosenAssignees : (draft.task?.assigneeNames ?? []),
        taskCategory: taskCategory || null,
        disciplineSubStatus: disciplineSubStatus || null,
        handoffFlag,
        labels: selectedLabels,
        storyPoints: storyPoints ? Number(storyPoints) : null,
        acceptanceCriteria: cleanedCriteria,
      },
    }
  }

  const labels: Record<string, string> = { TASK: 'công việc', MEETING: 'lịch họp', WEEKLY_REPORT: 'báo cáo tuần', MEETING_MINUTES: 'biên bản họp' }
  const canQuickCreateTask = draft.kind === 'TASK' && Boolean(projectId && onUse)

  return (
    <fieldset className="assistant-draft">
      <legend>Bản nháp {labels[draft.kind] ?? 'nội dung'}</legend>
      <label>Tiêu đề<input value={title} maxLength={255} onChange={event => setTitle(event.target.value)} /></label>
      <label>Nội dung<ExpandingNotes value={description} onChange={setDescription} /></label>
      {draft.kind === 'TASK' && draft.task && (
        <div className="assistant-tool-help">
          {draft.task.startAt && <p>Bắt đầu: {formatMeetingTime(draft.task.startAt)} (giờ Việt Nam)</p>}
          {draft.task.dueAt && <p>Hạn: {formatMeetingTime(draft.task.dueAt)} (giờ Việt Nam)</p>}
          {draft.task.milestoneTitle && <p>Mốc: {draft.task.milestoneTitle}</p>}
          {!!draft.task.assigneeNames?.length && <p>Phụ trách: {draft.task.assigneeNames.join(', ')}</p>}
          {draft.task.primaryMajorName && <p>Ngành chính: {draft.task.primaryMajorName}</p>}
          {!!draft.task.supportingMajorNames?.length && <p>Ngành hỗ trợ: {draft.task.supportingMajorNames.join(', ')}</p>}
          {draft.task.taskCategory && <p>Nhóm hạng mục: <strong>{draft.task.taskCategory}</strong></p>}
          {draft.task.disciplineSubStatus && <p>Trạng thái chuyên môn: <strong>{draft.task.disciplineSubStatus}</strong></p>}
          {handoffFlagShortLabel(draft.task.handoffFlag) && <p>Cờ chuyển giao: <strong>{handoffFlagShortLabel(draft.task.handoffFlag)}</strong></p>}
          {!!draft.task.labels?.length && <p>Nhãn: <strong>{draft.task.labels.join(', ')}</strong></p>}
          {draft.task.storyPoints != null && <p>Điểm khối lượng: <strong>{draft.task.storyPoints}</strong></p>}
          {!!draft.task.acceptanceCriteria?.length && <p>Tiêu chí nghiệm thu: {draft.task.acceptanceCriteria.length} mục</p>}
        </div>
      )}
      {draft.kind === 'WEEKLY_REPORT' && draft.report && (
        <div className="assistant-tool-help">
          {Object.entries({ completedWork: 'Đã hoàn thành', inProgressWork: 'Đang thực hiện', blockers: 'Vướng mắc', risks: 'Rủi ro', nextActions: 'Bước tiếp theo', plannedWork: 'Kế hoạch' }).map(([key, label]) =>
            draft.report?.[key as keyof typeof draft.report]
              ? <p key={key}><strong>{label}:</strong> {draft.report[key as keyof typeof draft.report]}</p>
              : null,
          )}
        </div>
      )}
      {draft.kind === 'MEETING' && draft.meeting && (
        <div className="assistant-tool-help">
          {draft.meeting.startAt && <p>Bắt đầu: {formatMeetingTime(draft.meeting.startAt)} (giờ Việt Nam)</p>}
          {draft.meeting.endAt && <p>Kết thúc: {formatMeetingTime(draft.meeting.endAt)}</p>}
          {draft.meeting.meetingDeliveryMode && <p>Hình thức: {({ ONSITE: 'Tại chỗ', REMOTE: 'Từ xa', HYBRID: 'Kết hợp' })[draft.meeting.meetingDeliveryMode]}</p>}
          {draft.meeting.videoChannel === 'IN_APP_VIDEO' && <p>Kênh đề xuất: Video trong PMS (có thể đổi tại biểu mẫu).</p>}
          {draft.meeting.videoChannel === 'EXTERNAL_LINK' && (
            <p>Kênh trực tuyến: Liên kết ngoài{draft.meeting.onlineUrl ? ` (${draft.meeting.onlineUrl})` : ' (bổ sung liên kết tại biểu mẫu)'}</p>
          )}
          {draft.meeting.location && <p>Địa điểm: {draft.meeting.location}</p>}
          {draft.meeting.inviteAll && <p>Chọn sẵn tất cả thành viên và giảng viên trong danh sách được phép mời của đồ án.</p>}
          {!draft.meeting.inviteAll && draft.meeting.inviteeNames && draft.meeting.inviteeNames.length > 0 && (
            <p>Thành phần chọn sẵn: {draft.meeting.inviteeNames.join(', ')}</p>
          )}
        </div>
      )}

      {createdTaskId ? (
        <div className="assistant-draft-created" role="status">
          <span className="material-symbols-outlined" aria-hidden="true">task_alt</span>
          <span>Đã tạo công việc mới vào đồ án!</span>
          {onNavigateTarget && (
            <button type="button" className="assistant-draft-jump" onClick={() => onNavigateTarget('tasks', createdTaskId)}>
              Mở công việc
            </button>
          )}
        </div>
      ) : (
        <>
          <p>Chưa lưu hoặc gửi dữ liệu. Thông tin đã xác định sẽ được điền sẵn; kiểm tra và bổ sung mục còn thiếu trước khi lưu.</p>
          {quickOpen && canQuickCreateTask && (
            <div className="assistant-quick-task-box">
              <label>
                Mốc tiến độ *
                <select
                  aria-label="Mốc tiến độ tạo công việc"
                  value={milestoneId}
                  disabled={loadingMs || creatingTask}
                  onChange={e => setMilestoneId(e.target.value ? Number(e.target.value) : '')}
                >
                  <option value="">{loadingMs ? 'Đang tải mốc…' : '— Chọn mốc tiến độ —'}</option>
                  {milestones.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
                </select>
              </label>
              {showQuickMajorSelect && (
                <label>
                  Ngành chính{isInterdisciplinary ? ' *' : ''}
                  <select
                    aria-label="Ngành chính công việc"
                    value={primaryMajorId}
                    disabled={loadingMs || creatingTask}
                    onChange={e => {
                      const nextPrimary = e.target.value ? Number(e.target.value) : ''
                      setPrimaryMajorId(nextPrimary)
                      const nextSupporting = typeof nextPrimary === 'number'
                        ? supportingMajorIds.filter(id => id !== nextPrimary)
                        : supportingMajorIds
                      if (nextSupporting.length !== supportingMajorIds.length) {
                        setSupportingMajorIds(nextSupporting)
                      }
                      if (projectMajors.length > 1 && typeof nextPrimary === 'number') {
                        const allowed = new Set<number>([nextPrimary, ...nextSupporting])
                        const eligibleIds = new Set(teamMembers.filter(m => m.majorId != null && allowed.has(m.majorId)).map(m => m.userId))
                        if (eligibleIds.size > 0) {
                          setAssigneeUserIds(prev => prev.filter(id => eligibleIds.has(id)))
                        }
                      }
                    }}
                  >
                    <option value="">{isInterdisciplinary ? '— Chọn ngành chính —' : 'Chưa phân loại'}</option>
                    {projectMajors.map(m => <option key={m.majorId} value={m.majorId}>{m.majorName}</option>)}
                  </select>
                </label>
              )}
              <div className="assistant-quick-task-row">
                <label>
                  Mức ưu tiên
                  <select
                    aria-label="Mức ưu tiên công việc"
                    value={priority}
                    disabled={loadingMs || creatingTask}
                    onChange={e => setPriority(e.target.value)}
                  >
                    <option value="LOW">Thấp</option>
                    <option value="MEDIUM">Bình thường</option>
                    <option value="HIGH">Cao</option>
                    <option value="CRITICAL">Khẩn cấp</option>
                  </select>
                </label>
                <label>
                  Điểm khối lượng
                  <select
                    aria-label="Điểm khối lượng công việc"
                    value={storyPoints}
                    disabled={loadingMs || creatingTask}
                    onChange={e => setStoryPoints(e.target.value)}
                  >
                    <option value="">— Chưa ước lượng —</option>
                    {[1, 2, 3, 5, 8, 13].map(pt => <option key={pt} value={pt}>{pt} điểm</option>)}
                  </select>
                </label>
              </div>
              <div className="assistant-quick-task-row">
                <label>
                  Ngày bắt đầu (tùy chọn)
                  <DateTimePicker
                    aria-label="Ngày bắt đầu công việc"
                    disablePast
                    min={quickMinDate ? `${quickMinDate}T00:00` : undefined}
                    max={dueAtInput || (quickMaxDate ? `${quickMaxDate}T23:59` : undefined)}
                    value={startAtInput}
                    disabled={loadingMs || creatingTask}
                    onChange={setStartAtInput}
                  />
                </label>
                <label>
                  Hạn hoàn thành (tùy chọn)
                  <DateTimePicker
                    aria-label="Hạn hoàn thành công việc"
                    disablePast
                    min={startAtInput || (quickMinDate ? `${quickMinDate}T00:00` : undefined)}
                    max={quickMaxDate ? `${quickMaxDate}T23:59` : undefined}
                    value={dueAtInput}
                    disabled={loadingMs || creatingTask}
                    onChange={setDueAtInput}
                  />
                </label>
              </div>
              {quickWindowHint && (
                <p className="assistant-quick-task-hint">Khung thời gian mốc: {quickWindowHint} (UTC+7)</p>
              )}
              <div className="assistant-quick-task-row">
                <label>
                  Nhóm hạng mục
                  <select
                    aria-label="Nhóm hạng mục công việc"
                    value={taskCategory}
                    disabled={loadingMs || creatingTask}
                    onChange={e => setTaskCategory(e.target.value)}
                  >
                    <option value="">— Chưa phân loại —</option>
                    {TASK_CATEGORY_GROUPS.map(group => (
                      <optgroup key={group.group} label={group.group}>
                        {group.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label>
                  Trạng thái chuyên môn
                  <select
                    aria-label="Trạng thái chuyên môn công việc"
                    value={disciplineSubStatus}
                    disabled={loadingMs || creatingTask}
                    onChange={e => setDisciplineSubStatus(e.target.value)}
                  >
                    <option value="">— Mặc định —</option>
                    {TASK_SUB_STATUS_GROUPS.map(group => (
                      <optgroup key={group.group} label={group.group}>
                        {group.options.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Cờ chuyển giao liên ngành
                <select
                  aria-label="Cờ chuyển giao công việc"
                  value={handoffFlag}
                  disabled={loadingMs || creatingTask}
                  onChange={e => setHandoffFlag(e.target.value as 'NONE' | 'WAITING_FOR_IT' | 'WAITING_FOR_MKT')}
                >
                  {HANDOFF_FLAG_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                </select>
              </label>
              {showQuickMajorSelect && projectMajors.filter(m => m.majorId !== Number(primaryMajorId)).length > 0 && (
                <div className="assistant-quick-assignees">
                  <span className="assistant-quick-assignees-label">Ngành hỗ trợ</span>
                  <div className="assistant-quick-assignee-chips">
                    {projectMajors.filter(m => m.majorId !== Number(primaryMajorId)).map(major => {
                      const active = supportingMajorIds.includes(major.majorId)
                      return (
                        <button
                          key={major.majorId}
                          type="button"
                          aria-pressed={active}
                          disabled={loadingMs || creatingTask}
                          className={`assistant-quick-assignee-chip${active ? ' is-selected' : ''}`}
                          onClick={() => toggleQuickSupportingMajor(major.majorId)}
                        >
                          {active ? '✓ ' : ''}{major.majorName}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {mergedQuickLabels.length > 0 && (
                <div className="assistant-quick-assignees">
                  <span className="assistant-quick-assignees-label">Nhãn dự án</span>
                  <div className="assistant-quick-assignee-chips">
                    {mergedQuickLabels.map(lbl => {
                      const active = selectedLabels.includes(lbl.slug)
                      return (
                        <button
                          key={lbl.slug}
                          type="button"
                          aria-pressed={active}
                          disabled={loadingMs || creatingTask}
                          className={`assistant-quick-assignee-chip${active ? ' is-selected' : ''}`}
                          onClick={() => toggleQuickLabel(lbl.slug)}
                        >
                          {active ? '✓ ' : ''}{lbl.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {teamMembers.length > 0 && (() => {
                const allowedMajorIds = new Set<number>([
                  ...(primaryMajorId ? [Number(primaryMajorId)] : []),
                  ...supportingMajorIds,
                ])
                const scopedMembers = projectMajors.length > 1 && allowedMajorIds.size > 0
                  ? teamMembers.filter(m => m.majorId != null && allowedMajorIds.has(m.majorId))
                  : teamMembers
                const visibleMembers = scopedMembers.length > 0 ? scopedMembers : teamMembers
                return (
                  <div className="assistant-quick-assignees">
                    <span className="assistant-quick-assignees-label">Người phụ trách</span>
                    <div className="assistant-quick-assignee-chips">
                      {visibleMembers.map(member => {
                        const active = assigneeUserIds.includes(member.userId)
                        return (
                          <button
                            key={member.userId}
                            type="button"
                            aria-pressed={active}
                            disabled={loadingMs || creatingTask}
                            className={`assistant-quick-assignee-chip${active ? ' is-selected' : ''}`}
                            onClick={() => toggleQuickAssignee(member.userId)}
                          >
                            {active ? '✓ ' : ''}{member.fullName}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
              {criteriaText.trim().length > 0 && (
                <label className="assistant-setup-sublabel">
                  Tiêu chí nghiệm thu (mỗi dòng 1 tiêu chí)
                  <textarea
                    aria-label="Tiêu chí nghiệm thu công việc"
                    rows={2}
                    value={criteriaText}
                    disabled={loadingMs || creatingTask}
                    onChange={e => setCriteriaText(e.target.value)}
                  />
                </label>
              )}
              {quickError && <p role="alert" className="assistant-draft-error">{quickError}</p>}
              <div className="assistant-draft-actions">
                <button
                  type="button"
                  disabled={!title.trim() || !milestoneId || (isInterdisciplinary && !primaryMajorId) || loadingMs || creatingTask}
                  onClick={() => void submitQuickTask()}
                >
                  {creatingTask ? 'Đang tạo…' : 'Xác nhận tạo công việc'}
                </button>
                <button type="button" className="is-secondary" disabled={creatingTask} onClick={() => setQuickOpen(false)}>Hủy</button>
              </div>
            </div>
          )}
          <div className="assistant-draft-actions">
            {onUse && (
              <button type="button" disabled={!title.trim()} onClick={() => onUse(buildDraftForForm())}>
                Dùng bản nháp · mở biểu mẫu
              </button>
            )}
            {canQuickCreateTask && !quickOpen && (
              <button type="button" className="is-secondary" disabled={!title.trim()} onClick={() => void openQuickCreate()}>
                Tạo nhanh tại đây
              </button>
            )}
          </div>
          {!onUse && <p>Mở trợ lý từ trang đồ án của sinh viên hoặc GVHD để chuyển bản nháp sang biểu mẫu.</p>}
        </>
      )}
    </fieldset>
  )
}
