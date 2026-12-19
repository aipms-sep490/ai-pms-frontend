import { useEffect, useRef, useState, type FormEvent } from 'react'
import { DateTimePicker } from '../../../components/ui/DateTimePicker'
import { services } from '../../../services/service-gateway'
import {
  HANDOFF_FLAG_OPTIONS,
  listProjectLabels,
  TASK_CATEGORY_GROUPS,
  TASK_SUB_STATUS_GROUPS,
  type ProjectLabelDto,
} from '../../../services/api/project-labels.api'
import {
  cleanTaxonomyOptionLabel,
  safeLocalizeProjectLabel,
  safeLocalizeTaskCategory,
} from '../../tasks/task-display-utils'
import { executionError } from '../../execution/execution-utils'
import type { TeamMemberDto, MilestoneDto, ProjectDto } from '../../../types/backend'
import { useProjectDisciplineScope } from '../hooks/useProjectDisciplineScope'
import type { AssistantDraft } from '../../ai/academic-ai-api'
import { uniqueNameMatch } from '../../ai/assistant-action-draft'
import { toMeetingInput } from '../../meetings/meeting-utils'
import '../pages/collaboration-workspace.css'
import './workspace-task-form.css'

type TaskMilestoneOption = Pick<MilestoneDto, 'id' | 'title'> & {
  startDate?: string | null
  dueDate?: string | null
}

function formatCalendarDateVn(isoDate?: string | null): string | null {
  if (!isoDate) return null
  const parts = isoDate.slice(0, 10).split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : null
}

export function WorkspaceTaskForm({ project, milestones, members, lockedMajorId = null, onCancel, onCreated, initialDraft }: {
  initialDraft?: Pick<AssistantDraft, 'title' | 'description' | 'task'>; project: ProjectDto; milestones: TaskMilestoneOption[]; members: TeamMemberDto[]; lockedMajorId?: number | null; onCancel: () => void; onCreated: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const scope = useProjectDisciplineScope(project)
  const [primaryChoice, setPrimary] = useState<string | null>(null)
  const isMajorLocked = lockedMajorId !== null && lockedMajorId > 0 && scope.majors.some(item => item.majorId === lockedMajorId)
  const matchedMajor = uniqueNameMatch(scope.majors, initialDraft?.task?.primaryMajorName, m => m.majorName, m => [m.majorCode])
  const primary = isMajorLocked
    ? String(lockedMajorId)
    : (primaryChoice ?? String(matchedMajor?.majorId ?? ''))
  const [milestoneChoice, setMilestoneChoice] = useState<string | null>(null)
  const [priorityChoice, setPriorityChoice] = useState<string | null>(null)
  const [assigneeChoice, setAssigneeChoice] = useState<number[] | null>(null)
  const [supportingChoice, setSupportingChoice] = useState<number[] | null>(null)
  const [startAtInput, setStartAtInput] = useState(() => toMeetingInput(initialDraft?.task?.startAt ?? null))
  const [dueAtInput, setDueAtInput] = useState(() => toMeetingInput(initialDraft?.task?.dueAt ?? null))
  const [storyPoints, setStoryPoints] = useState<string>(() => (initialDraft?.task?.storyPoints ? String(initialDraft.task.storyPoints) : ''))
  const [taskCategory, setTaskCategory] = useState(() => initialDraft?.task?.taskCategory ?? '')
  const [disciplineSubStatus, setDisciplineSubStatus] = useState(() => initialDraft?.task?.disciplineSubStatus ?? '')
  const [handoffFlag, setHandoffFlag] = useState<'NONE' | 'WAITING_FOR_IT' | 'WAITING_FOR_MKT'>(() => {
    const raw = initialDraft?.task?.handoffFlag
    return raw === 'WAITING_FOR_IT' || raw === 'WAITING_FOR_MKT' ? raw : 'NONE'
  })
  const [projectLabels, setProjectLabels] = useState<ProjectLabelDto[]>([])
  const [selectedLabels, setSelectedLabels] = useState<string[]>(() =>
    (initialDraft?.task?.labels ?? []).filter((l): l is string => typeof l === 'string' && l.trim().length > 0),
  )
  const [criteriaText, setCriteriaText] = useState<string>(() =>
    (initialDraft?.task?.acceptanceCriteria ?? []).filter((c): c is string => typeof c === 'string' && c.trim().length > 0).join('\n'),
  )
  const hasInitialAdvancedValues = Boolean(
    initialDraft?.description
    || initialDraft?.task?.startAt
    || initialDraft?.task?.storyPoints
    || initialDraft?.task?.taskCategory
    || initialDraft?.task?.disciplineSubStatus
    || (initialDraft?.task?.handoffFlag && initialDraft.task.handoffFlag !== 'NONE')
    || (initialDraft?.task?.labels?.length ?? 0) > 0
    || (initialDraft?.task?.acceptanceCriteria?.length ?? 0) > 0
    || (initialDraft?.task?.priority && initialDraft.task.priority !== 'MEDIUM'),
  )
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(hasInitialAdvancedValues)

  useEffect(() => {
    const controller = new AbortController()
    void listProjectLabels(project.id, controller.signal)
      .then(items => { if (!controller.signal.aborted && Array.isArray(items)) setProjectLabels(items) })
      .catch(() => { /* Optional label catalog */ })
    return () => controller.abort()
  }, [project.id])
  function setQuickDue(daysFromNow: number) {
    const target = new Date(Date.now() + daysFromNow * 86400_000)
    const vnDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(target)
    setDueAtInput(`${vnDate}T23:59`)
  }
  const showDisciplineFields = scope.ready && (scope.interdisciplinary || scope.majors.length > 1)
  const matchedMilestone = uniqueNameMatch(milestones, initialDraft?.task?.milestoneTitle, m => m.title)
  const milestone = milestoneChoice ?? String(matchedMilestone?.id ?? '')
  const priority = priorityChoice ?? initialDraft?.task?.priority ?? 'MEDIUM'
  const selectedMilestone = milestones.find(item => String(item.id) === milestone)
  const milestoneMinDate = selectedMilestone?.startDate?.slice(0, 10)
  const milestoneMaxDate = selectedMilestone?.dueDate?.slice(0, 10)
  const milestoneStartVn = formatCalendarDateVn(milestoneMinDate)
  const milestoneDueVn = formatCalendarDateVn(milestoneMaxDate)
  const milestoneWindowText = milestoneStartVn && milestoneDueVn
    ? `${milestoneStartVn} – ${milestoneDueVn}`
    : milestoneStartVn
      ? `từ ${milestoneStartVn}`
      : milestoneDueVn
        ? `đến ${milestoneDueVn}`
        : null
  const matchedAssignees = (initialDraft?.task?.assigneeNames ?? [])
    .map(name => uniqueNameMatch(members, name, m => m.fullName))
    .filter((m): m is TeamMemberDto => Boolean(m))
  const selectedAssigneeIds = assigneeChoice ?? matchedAssignees.map(m => m.userId)
  const toggleAssignee = (userId: number) => {
    const current = assigneeChoice ?? matchedAssignees.map(m => m.userId)
    setAssigneeChoice(current.includes(userId) ? current.filter(id => id !== userId) : [...current, userId])
  }
  const matchedSupportingIds = (initialDraft?.task?.supportingMajorNames ?? [])
    .map(name => uniqueNameMatch(scope.majors, name, m => m.majorName, m => [m.majorCode])?.majorId)
    .filter((id): id is number => typeof id === 'number' && String(id) !== primary)
  const selectedSupportingIds = (supportingChoice ?? matchedSupportingIds).filter(id => String(id) !== primary)
  const toggleSupportingMajor = (majorId: number) => {
    const current = (supportingChoice ?? matchedSupportingIds).filter(id => String(id) !== primary)
    setSupportingChoice(current.includes(majorId) ? current.filter(id => id !== majorId) : [...current, majorId])
  }
  const mergedLabelOptions: Array<{ slug: string; name: string }> = [
    ...projectLabels.map(l => {
      const localized = safeLocalizeProjectLabel(l.slug)
      const displayName =
        l.isSystem || l.name.trim().toLowerCase() === l.slug.trim().toLowerCase()
          ? (localized !== l.slug ? localized : l.name)
          : l.name
      return { slug: l.slug, name: displayName }
    }),
    ...selectedLabels
      .filter(slug => !projectLabels.some(l => l.slug === slug))
      .map(slug => ({ slug, name: safeLocalizeProjectLabel(slug) })),
  ]
  const unresolved = !!initialDraft?.task && ((!!initialDraft.task.milestoneTitle && !matchedMilestone) || matchedAssignees.length !== (initialDraft.task.assigneeNames?.length ?? 0) || (!!initialDraft.task.primaryMajorName && !matchedMajor))
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || !scope.ready) return
    const data = new FormData(event.currentTarget)
    const title = String(data.get('title') ?? '').trim()
    const milestoneId = Number(data.get('milestoneId'))
    const dueAt = String(data.get('dueAt') ?? '')
    if (!title || !milestones.some(item => item.id === milestoneId)) {
      setError('Nhập tên công việc và chọn mốc đồ án.'); return
    }
    const primaryId = Number(primary)
    const supporting = selectedSupportingIds.filter(id => id !== primaryId)
    if ((scope.interdisciplinary && !scope.majors.some(item => item.majorId === primaryId))
      || (primary && !scope.majors.some(item => item.majorId === primaryId))
      || supporting.some(id => !scope.majors.some(item => item.majorId === id))) {
      setError('Chọn ngành chính và ngành hỗ trợ trong phạm vi đồ án.'); return
    }
    const parsedCriteria = criteriaText.split('\n').map(c => c.trim()).filter(Boolean).slice(0, 10)
    pending.current = true; setBusy(true); setError('')
    try {
      await services.task.createTask({
        milestoneId, title, description: String(data.get('description') ?? '').trim() || null,
        priority,
        ...(startAtInput ? { startAt: new Date(`${startAtInput}+07:00`).toISOString() } : {}),
        dueAt: dueAt ? new Date(`${dueAt}+07:00`).toISOString() : null,
        assigneeUserIds: selectedAssigneeIds.filter(id => members.some(m => m.userId === id)),
        disciplines: [...(primary ? [{ majorId: primaryId, role: 'PRIMARY' as const }] : []), ...supporting.map(majorId => ({ majorId, role: 'SUPPORTING' as const }))],
        ...(storyPoints ? { storyPoints: Number(storyPoints) } : {}),
        ...(taskCategory ? { taskCategory } : {}),
        ...(disciplineSubStatus ? { disciplineSubStatus } : {}),
        ...(handoffFlag !== 'NONE' ? { handoffFlag } : {}),
        ...(selectedLabels.length > 0 ? { labels: selectedLabels } : {}),
        ...(parsedCriteria.length > 0 ? { initialCriteria: parsedCriteria } : {}),
      })
      onCreated()
    } catch (reason) {
      setError(executionError(reason, 'tạo công việc'))
    } finally { pending.current = false; setBusy(false) }
  }
  return <section className="cw-panel cw-create" aria-labelledby="create-task-heading">
    <div className="cw-section-heading"><div><p className="cw-eyebrow">Phân công trong nhóm</p><h2 id="create-task-heading">Tạo công việc</h2></div>
      <button className="cw-icon-button" type="button" onClick={onCancel} disabled={busy} aria-label="Đóng biểu mẫu tạo công việc"><span className="material-symbols-outlined" aria-hidden="true">close</span></button>
    </div>
    <form onSubmit={event => void submit(event)}>
      {scope.loading && <p role="status">Đang tải phạm vi ngành…</p>}
      {scope.error && <p role="alert" className="cw-form-error">{scope.error} <button type="button" className="cw-button" onClick={scope.retry}>Tải lại phạm vi ngành</button></p>}
      {initialDraft && <p role="status">Đã điền bản nháp AI. Kiểm tra thông tin trước khi tạo công việc.</p>}
      {unresolved && scope.ready && <p role="status">Một số tên trong bản nháp chưa khớp duy nhất với đồ án. Vui lòng chọn lại mốc, ngành hoặc người phụ trách.</p>}
      <fieldset disabled={busy || !scope.ready} className="space-y-4">
        {/* Section 1: Required & Core Fields (Always Open) */}
        <div className="space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-primary">Thông tin bắt buộc (*)</h3>
            <span className="text-xs text-ink-muted">Điền nhanh thông tin cốt lõi để tạo công việc ngay</span>
          </div>
          <div className="cw-form-fields">
            <label className="cw-full-width">
              <span>Tên công việc<span aria-hidden="true" className="text-status-error-text"> *</span></span>
              <input aria-label="Tên công việc" autoFocus name="title" defaultValue={initialDraft?.title} required maxLength={255} placeholder="Ví dụ: Hoàn thiện màn hình đăng nhập" />
            </label>
            <label>
              <span>Mốc đồ án<span aria-hidden="true" className="text-status-error-text"> *</span></span>
              <select aria-label="Mốc đồ án" name="milestoneId" required value={milestone} onChange={event => setMilestoneChoice(event.target.value)}>
                <option value="" disabled>Chọn mốc</option>
                {milestones.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </label>
            {showDisciplineFields && (
              <label>
                <span>Ngành chính{scope.interdisciplinary ? <span aria-hidden="true" className="text-status-error-text"> *</span> : null}</span>
                <select aria-label="Ngành chính" name="primaryMajor" value={primary} required={scope.interdisciplinary} disabled={isMajorLocked} onChange={event => setPrimary(event.target.value)}>
                  <option value="">{scope.interdisciplinary ? 'Chọn ngành chính' : 'Chưa phân loại'}</option>
                  {scope.majors.map(item => <option key={item.majorId} value={item.majorId}>{item.majorName}</option>)}
                </select>
                {isMajorLocked && <span className="cw-field-hint">Tự khóa theo chuyên ngành của thành viên.</span>}
              </label>
            )}
            <div className="flex flex-col gap-1">
              <label>
                <span>Hạn hoàn thành <span className="cw-optional">(không bắt buộc)</span></span>
                <DateTimePicker
                  name="dueAt"
                  disablePast
                  delegatePastValidation
                  min={startAtInput || (milestoneMinDate ? `${milestoneMinDate}T00:00` : undefined)}
                  max={milestoneMaxDate ? `${milestoneMaxDate}T23:59` : undefined}
                  value={dueAtInput}
                  onChange={setDueAtInput}
                />
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" className="rounded-md border border-hairline bg-card px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary" onClick={() => setQuickDue(0)}>Hôm nay</button>
                <button type="button" className="rounded-md border border-hairline bg-card px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary" onClick={() => setQuickDue(3)}>+3 ngày</button>
                <button type="button" className="rounded-md border border-hairline bg-card px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary" onClick={() => setQuickDue(7)}>+7 ngày</button>
                {dueAtInput && <button type="button" className="rounded-md px-1.5 py-0.5 text-xs font-medium text-ink-muted hover:text-ink" onClick={() => setDueAtInput('')}>Xóa hạn</button>}
              </div>
              <span className="cw-field-hint">
                Giờ Việt Nam (UTC+7){milestoneWindowText ? ` · Khung thời gian mốc: ${milestoneWindowText}` : ''}
              </span>
            </div>
            {showDisciplineFields && !isMajorLocked && (
              <fieldset className="cw-full-width cw-assignees">
                <legend>Ngành hỗ trợ</legend>
                <p className="cw-field-hint">Công việc liên ngành cần đúng một ngành chính. Chỉ chọn ngành thuộc phạm vi đồ án.</p>
                <div>
                  {scope.majors.filter(item => String(item.majorId) !== primary).map(item => (
                    <label key={item.majorId}>
                      <input type="checkbox" name="supportingMajor" value={item.majorId} checked={selectedSupportingIds.includes(item.majorId)} onChange={() => toggleSupportingMajor(item.majorId)} />
                      {item.majorName}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <fieldset className="cw-full-width cw-assignees">
              <legend>Người phụ trách</legend>
              <p className="cw-field-hint">Có thể chọn nhiều người hoặc phân công sau.</p>
              <div>
                {members.map(member => (
                  <label key={member.userId}>
                    <input type="checkbox" name="assignee" value={member.userId} checked={selectedAssigneeIds.includes(member.userId)} onChange={() => toggleAssignee(member.userId)} />
                    {member.fullName}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </div>

        {/* Section 2: Progressive Disclosure — Advanced Options */}
        <div className="rounded-xl border border-hairline bg-card">
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen(open => !open)}
            className="flex w-full min-h-11 items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-bold text-ink-soft hover:text-primary"
          >
            <span className="inline-flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">tune</span>
              <span>Tùy chọn nâng cao (Ưu tiên, Điểm khối lượng, Phân loại, Nhãn, Chuyển giao &amp; Tiêu chí)</span>
            </span>
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {advancedOpen ? 'expand_less' : 'expand_more'}
            </span>
          </button>
          <div className={advancedOpen ? 'border-t border-hairline p-4 cw-form-fields' : 'hidden'}>
            <label>
              Mức ưu tiên
              <select name="priority" value={priority} onChange={event => setPriorityChoice(event.target.value)}>
                <option value="LOW">Thấp</option>
                <option value="MEDIUM">Bình thường</option>
                <option value="HIGH">Cao</option>
                <option value="CRITICAL">Khẩn cấp</option>
              </select>
            </label>
            <label>
              <span>Điểm khối lượng <span className="cw-optional">(không bắt buộc)</span></span>
              <select name="storyPoints" value={storyPoints} onChange={event => setStoryPoints(event.target.value)}>
                <option value="">— Chưa ước lượng —</option>
                {[1, 2, 3, 5, 8, 13].map(pt => <option key={pt} value={pt}>{pt} điểm</option>)}
              </select>
            </label>
            <label>
              <span>Ngày bắt đầu <span className="cw-optional">(không bắt buộc)</span></span>
              <DateTimePicker
                name="startAt"
                disablePast
                delegatePastValidation
                min={milestoneMinDate ? `${milestoneMinDate}T00:00` : undefined}
                max={dueAtInput || (milestoneMaxDate ? `${milestoneMaxDate}T23:59` : undefined)}
                value={startAtInput}
                onChange={setStartAtInput}
              />
            </label>
            <label>
              <span>Nhóm hạng mục <span className="cw-optional">(không bắt buộc)</span></span>
              <select name="taskCategory" value={taskCategory} onChange={event => setTaskCategory(event.target.value)}>
                <option value="">— Chưa phân loại —</option>
                {TASK_CATEGORY_GROUPS.map(group => (
                  <optgroup key={group.group} label={group.group}>
                    {group.options.map(option => <option key={option} value={option}>{safeLocalizeTaskCategory(option)}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label>
              <span>Trạng thái chuyên môn <span className="cw-optional">(không bắt buộc)</span></span>
              <select name="disciplineSubStatus" value={disciplineSubStatus} onChange={event => setDisciplineSubStatus(event.target.value)}>
                <option value="">— Mặc định —</option>
                {TASK_SUB_STATUS_GROUPS.map(group => (
                  <optgroup key={group.group} label={group.group}>
                    {group.options.map(option => <option key={option.value} value={option.value}>{cleanTaxonomyOptionLabel(option.label)}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label>
              <span>Cờ chuyển giao liên ngành <span className="cw-optional">(Chờ nhánh khác)</span></span>
              <select name="handoffFlag" value={handoffFlag} onChange={event => setHandoffFlag(event.target.value as 'NONE' | 'WAITING_FOR_IT' | 'WAITING_FOR_MKT')}>
                {HANDOFF_FLAG_OPTIONS.map(option => <option key={option.value} value={option.value}>{cleanTaxonomyOptionLabel(option.label)}</option>)}
              </select>
            </label>
            {mergedLabelOptions.length > 0 && (
              <fieldset className="cw-full-width cw-assignees">
                <legend>Nhãn dự án <span className="cw-optional">(không bắt buộc)</span></legend>
                <div>
                  {mergedLabelOptions.map(label => (
                    <label key={label.slug}>
                      <input
                        type="checkbox"
                        name="label"
                        value={label.slug}
                        checked={selectedLabels.includes(label.slug)}
                        onChange={() => setSelectedLabels(prev => prev.includes(label.slug) ? prev.filter(x => x !== label.slug) : [...prev, label.slug])}
                      />
                      {label.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="cw-full-width">
              <span>Mô tả <span className="cw-optional">(không bắt buộc)</span></span>
              <textarea name="description" defaultValue={initialDraft?.description} rows={3} maxLength={10000} placeholder="Kết quả cần đạt và thông tin để bắt đầu công việc" />
            </label>
            <label className="cw-full-width">
              <span>Tiêu chí nghiệm thu <span className="cw-optional">(không bắt buộc · mỗi dòng 1 tiêu chí)</span></span>
              <textarea name="initialCriteria" value={criteriaText} onChange={event => setCriteriaText(event.target.value)} rows={2} maxLength={5000} placeholder="Ví dụ: Có báo cáo tổng hợp phân tích tối thiểu 50 khảo sát" />
            </label>
          </div>
        </div>
      </fieldset>
      {error && <p className="cw-form-error" role="alert">{error}</p>}
      <div className="cw-form-actions"><button type="button" className="cw-button" onClick={onCancel} disabled={busy}>Hủy</button><button type="submit" className="cw-button cw-button-primary" disabled={busy || !scope.ready}>{busy ? 'Đang tạo…' : 'Tạo công việc'}</button></div>
    </form>
  </section>
}
