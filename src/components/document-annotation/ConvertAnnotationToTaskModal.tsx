import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '../ui/Button'
import { DateTimePicker } from '../ui/DateTimePicker'
import { InlineAlert } from '../ui/InlineAlert'
import { Modal } from '../ui/Modal'
import {
  convertDocumentAnnotationToTask,
  type ConvertAnnotationToTaskResultDto,
  type DocumentAnnotationDto,
} from '../../services/api/document-annotations.api'
import { getProjectMilestones } from '../../services/api/milestones.api'
import {
  listProjectLabels,
  TASK_CATEGORY_GROUPS,
  type ProjectLabelDto,
} from '../../services/api/project-labels.api'
import { getProject } from '../../services/api/projects.api'
import { getTeam } from '../../services/api/teams.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import type { MilestoneDto, ProjectDto, TeamMemberDto } from '../../types/backend'

function formatDateVn(isoDate?: string | null): string | null {
  if (!isoDate) return null
  const parts = isoDate.slice(0, 10).split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : null
}

function todayVnDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function addDaysVnDate(daysFromNow: number): string {
  const target = new Date(Date.now() + daysFromNow * 86400_000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target)
}

function clampDateToWindow(dateStr: string, minDate?: string, maxDate?: string): string {
  if (minDate && dateStr < minDate) return minDate
  if (maxDate && dateStr > maxDate) return maxDate
  return dateStr
}

function pickDefaultMilestoneId(list: MilestoneDto[], boundMilestoneId?: number | null): string {
  if (boundMilestoneId != null) return String(boundMilestoneId)
  if (!list.length) return ''
  const today = todayVnDate()
  const inProgressCoveringToday = list.find(
    m => m.status === 'IN_PROGRESS' && (!m.startDate || m.startDate.slice(0, 10) <= today) && (!m.dueDate || m.dueDate.slice(0, 10) >= today),
  )
  if (inProgressCoveringToday) return String(inProgressCoveringToday.id)
  const inProgress = list.find(m => m.status === 'IN_PROGRESS')
  if (inProgress) return String(inProgress.id)
  const coveringToday = list.find(
    m => (!m.startDate || m.startDate.slice(0, 10) <= today) && (!m.dueDate || m.dueDate.slice(0, 10) >= today),
  )
  if (coveringToday) return String(coveringToday.id)
  return String(list[0].id)
}

export function ConvertAnnotationToTaskModal({
  projectId,
  annotation,
  currentUserId,
  boundMilestoneId,
  boundMilestoneTitle,
  onClose,
  onConverted,
}: {
  projectId: number
  annotation: DocumentAnnotationDto
  currentUserId?: number
  boundMilestoneId?: number | null
  boundMilestoneTitle?: string | null
  onClose: () => void
  onConverted: (res: ConvertAnnotationToTaskResultDto) => void
}) {
  const [loadingMeta, setLoadingMeta] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const [milestones, setMilestones] = useState<MilestoneDto[]>([])
  const [project, setProject] = useState<ProjectDto | null>(null)
  const [members, setMembers] = useState<TeamMemberDto[]>([])
  const [projectLabels, setProjectLabels] = useState<ProjectLabelDto[]>([])

  const [title, setTitle] = useState(() => `[Trang ${annotation.pageNumber}] ${annotation.commentBody}`.slice(0, 200))
  const [milestoneId, setMilestoneId] = useState(() => (boundMilestoneId != null ? String(boundMilestoneId) : ''))
  const [priority, setPriority] = useState(() => (annotation.severity === 'MUST_FIX' ? 'HIGH' : 'MEDIUM'))
  const [dueAtInput, setDueAtInput] = useState('')
  const [assigneeIds, setAssigneeIds] = useState<number[]>(() => (currentUserId ? [currentUserId] : []))
  const [primaryMajorId, setPrimaryMajorId] = useState('')
  const [supportingMajorIds, setSupportingMajorIds] = useState<number[]>([])
  const [selectedLabels, setSelectedLabels] = useState<string[]>([])
  const [taskCategory, setTaskCategory] = useState('')
  const [pinWeeklyFocus, setPinWeeklyFocus] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoadingMeta(true)
    setModalError(null)

    const loadAll = async () => {
      const [msResult, projResult, labelsResult] = await Promise.allSettled([
        getProjectMilestones(projectId, controller.signal),
        getProject(projectId),
        listProjectLabels(projectId, controller.signal),
      ])

      if (!active || controller.signal.aborted) return

      if (msResult.status === 'fulfilled') {
        const list = msResult.value
        const eligible = list.filter(m => !['COMPLETED', 'CANCELLED'].includes(m.status))
        const target = boundMilestoneId != null
          ? list
          : (eligible.length > 0 ? eligible : list)
        setMilestones(target)
        setMilestoneId(pickDefaultMilestoneId(target, boundMilestoneId))
      }

      if (labelsResult.status === 'fulfilled' && Array.isArray(labelsResult.value)) {
        setProjectLabels(labelsResult.value)
      }

      if (projResult.status === 'fulfilled') {
        const proj = projResult.value
        setProject(proj)
        let teamMembers: TeamMemberDto[] = []
        if (proj.teamId) {
          try {
            const team = await getTeam(proj.teamId)
            if (active && Array.isArray(team.members)) {
              teamMembers = team.members
              setMembers(teamMembers)
              if (currentUserId && teamMembers.some(m => m.userId === currentUserId)) {
                setAssigneeIds([currentUserId])
              } else if (teamMembers[0]) {
                setAssigneeIds([teamMembers[0].userId])
              }
            }
          } catch {
            // Optional team fetch fallback
          }
        }

        if (!active) return
        const majors = proj.majors ?? []
        const isInterdisciplinary =
          proj.academicScope?.projectMode === 'INTERDISCIPLINARY' || majors.length > 1
        if (isInterdisciplinary && majors.length > 0) {
          const selfMember = currentUserId ? teamMembers.find(m => m.userId === currentUserId) : undefined
          const selfMajorInScope = selfMember?.majorId && majors.some(m => m.majorId === selfMember.majorId)
            ? selfMember.majorId
            : undefined
          const targetMajorInScope = annotation.targetMajorId && majors.some(m => m.majorId === annotation.targetMajorId)
            ? annotation.targetMajorId
            : undefined

          if (selfMember && !selfMember.isLeader && selfMajorInScope) {
            setPrimaryMajorId(String(selfMajorInScope))
          } else if (targetMajorInScope) {
            setPrimaryMajorId(String(targetMajorInScope))
          } else if (selfMajorInScope) {
            setPrimaryMajorId(String(selfMajorInScope))
          } else {
            setPrimaryMajorId(String(majors[0].majorId))
          }
        }
      }

      if (active) setLoadingMeta(false)
    }

    void loadAll()
    return () => {
      active = false
      controller.abort()
    }
  }, [projectId, annotation.targetMajorId, boundMilestoneId, currentUserId])

  const isMilestoneLocked = boundMilestoneId != null
  const selectedMilestone = useMemo(
    () => milestones.find(m => String(m.id) === milestoneId) ?? null,
    [milestones, milestoneId],
  )
  const milestoneMinDate = selectedMilestone?.startDate?.slice(0, 10)
  const milestoneMaxDate = selectedMilestone?.dueDate?.slice(0, 10)
  const milestoneWindowText = useMemo(() => {
    const startVn = formatDateVn(milestoneMinDate)
    const dueVn = formatDateVn(milestoneMaxDate)
    if (startVn && dueVn) return `${startVn} – ${dueVn}`
    if (startVn) return `từ ${startVn}`
    if (dueVn) return `đến ${dueVn}`
    return null
  }, [milestoneMinDate, milestoneMaxDate])

  const projectMajors = project?.majors ?? []
  const isInterdisciplinary =
    project?.academicScope?.projectMode === 'INTERDISCIPLINARY' || projectMajors.length > 1
  const selfMember = currentUserId ? members.find(m => m.userId === currentUserId) : undefined
  const isMajorLocked = Boolean(
    selfMember && !selfMember.isLeader && selfMember.majorId && projectMajors.some(m => m.majorId === selfMember.majorId),
  )

  const majorCodeById = useMemo(() => {
    const map = new Map<number, string>()
    for (const m of projectMajors) map.set(m.majorId, m.majorCode)
    return map
  }, [projectMajors])

  const toggleAssignee = (userId: number) => {
    setAssigneeIds(prev => (prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]))
  }

  const toggleLabel = (slug: string) => {
    setSelectedLabels(prev => (prev.includes(slug) ? prev.filter(s => s !== slug) : [...prev, slug]))
  }

  const toggleSupportingMajor = (majorId: number) => {
    setSupportingMajorIds(prev => (prev.includes(majorId) ? prev.filter(id => id !== majorId) : [...prev, majorId]))
  }

  const setQuickDue = (daysFromNow: number | 'end') => {
    if (daysFromNow === 'end') {
      if (milestoneMaxDate) setDueAtInput(`${milestoneMaxDate}T23:59`)
      return
    }
    const raw = addDaysVnDate(daysFromNow)
    const clamped = clampDateToWindow(raw, milestoneMinDate, milestoneMaxDate)
    setDueAtInput(`${clamped}T23:59`)
  }

  const handleMilestoneChange = (nextId: string) => {
    setMilestoneId(nextId)
    setModalError(null)
    const nextMs = milestones.find(m => String(m.id) === nextId)
    if (dueAtInput && nextMs) {
      const dueDatePart = dueAtInput.slice(0, 10)
      const minD = nextMs.startDate?.slice(0, 10)
      const maxD = nextMs.dueDate?.slice(0, 10)
      if ((minD && dueDatePart < minD) || (maxD && dueDatePart > maxD)) {
        setDueAtInput('')
      }
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setModalError(null)

    const effectiveMilestoneId = boundMilestoneId ?? Number(milestoneId)
    if (!effectiveMilestoneId || !Number.isFinite(effectiveMilestoneId)) {
      setModalError('Vui lòng chọn Mốc đồ án trước khi tạo công việc.')
      return
    }

    if (dueAtInput) {
      const dueDatePart = dueAtInput.slice(0, 10)
      if (milestoneMinDate && dueDatePart < milestoneMinDate) {
        setModalError(`Hạn hoàn thành phải nằm trong khung thời gian mốc (từ ${formatDateVn(milestoneMinDate)}).`)
        return
      }
      if (milestoneMaxDate && dueDatePart > milestoneMaxDate) {
        setModalError(`Hạn hoàn thành không được vượt quá ngày kết thúc mốc (${formatDateVn(milestoneMaxDate)}).`)
        return
      }
    }

    if (isInterdisciplinary && !primaryMajorId) {
      setModalError('Đồ án liên ngành yêu cầu chọn Ngành chính cho công việc.')
      return
    }

    const disciplines = isInterdisciplinary && primaryMajorId
      ? [
          { majorId: Number(primaryMajorId), role: 'PRIMARY' as const },
          ...supportingMajorIds
            .filter(id => String(id) !== primaryMajorId)
            .map(id => ({ majorId: id, role: 'SUPPORTING' as const })),
        ]
      : undefined

    setSubmitting(true)
    try {
      const res = await convertDocumentAnnotationToTask(projectId, annotation.id, {
        milestoneId: effectiveMilestoneId,
        title: title.trim() || null,
        priority,
        dueAt: dueAtInput ? new Date(`${dueAtInput}+07:00`).toISOString() : null,
        assigneeUserIds: assigneeIds.length > 0 ? assigneeIds : undefined,
        disciplines,
        labels: selectedLabels.length > 0 ? selectedLabels : undefined,
        taskCategory: taskCategory || null,
        pinWeeklyFocus,
      })
      onConverted(res)
    } catch (err) {
      setModalError(humanizeHttpError(err, 'Không thể tạo công việc từ góp ý tài liệu.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open
      busy={submitting}
      className="max-w-xl"
      title="Chuyển góp ý tài liệu thành Công việc"
      description="Tạo Task trực tiếp trên TaskBoard gắn chặt với điểm góp ý và khung thời gian của Mốc đồ án."
      onClose={onClose}
    >
      <form className="ann-task-modal-form space-y-3.5" onSubmit={e => void handleSubmit(e)}>
        {/* Tiêu đề công việc */}
        <label className="space-y-1">
          <span>Tiêu đề công việc *</span>
          <input
            type="text"
            required
            maxLength={255}
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Ví dụ: [Trang 2] Chỉnh sửa lại sơ đồ kiến trúc"
          />
        </label>

        {/* Mốc đồ án — tự khóa nếu tài liệu gắn với 1 mốc cụ thể */}
        {isMilestoneLocked ? (
          <div className="rounded-lg border border-primary/25 bg-primary-subtle/40 px-3 py-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-primary">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">lock</span>
              <span>Mốc đồ án (tự khóa theo tài liệu)</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-ink">
              {selectedMilestone?.title ?? boundMilestoneTitle ?? `Mốc #${boundMilestoneId}`}
            </p>
            {milestoneWindowText && (
              <p className="mt-0.5 text-xs text-ink-muted">Khung thời gian mốc: {milestoneWindowText}</p>
            )}
          </div>
        ) : (
          <label className="space-y-1">
            <span>Mốc đồ án *</span>
            <select
              required
              disabled={loadingMeta}
              value={milestoneId}
              onChange={e => handleMilestoneChange(e.target.value)}
            >
              <option value="">-- Chọn mốc đồ án --</option>
              {milestones.map(m => {
                const startVn = formatDateVn(m.startDate)
                const dueVn = formatDateVn(m.dueDate)
                const range = startVn && dueVn ? ` (${startVn} – ${dueVn})` : ''
                return (
                  <option key={m.id} value={m.id}>
                    {m.title}{range}
                  </option>
                )
              })}
            </select>
          </label>
        )}

        {/* Mức ưu tiên & Hạn hoàn thành (theo khung mốc) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span>Mức ưu tiên</span>
            <select value={priority} onChange={e => setPriority(e.target.value)}>
              <option value="LOW">Thấp</option>
              <option value="MEDIUM">Bình thường</option>
              <option value="HIGH">Cao</option>
              <option value="CRITICAL">Khẩn cấp</option>
            </select>
          </label>

          <div className="space-y-1">
            <label className="space-y-1">
              <span>Hạn hoàn thành <span className="font-normal text-ink-muted">(theo mốc)</span></span>
              <DateTimePicker
                disablePast
                min={milestoneMinDate ? `${milestoneMinDate}T00:00` : undefined}
                max={milestoneMaxDate ? `${milestoneMaxDate}T23:59` : undefined}
                value={dueAtInput}
                onChange={setDueAtInput}
              />
            </label>
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => setQuickDue(0)}
                className="rounded border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setQuickDue(3)}
                className="rounded border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary"
              >
                +3 ngày
              </button>
              <button
                type="button"
                onClick={() => setQuickDue(7)}
                className="rounded border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary"
              >
                +7 ngày
              </button>
              {milestoneMaxDate && (
                <button
                  type="button"
                  onClick={() => setQuickDue('end')}
                  className="rounded border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary"
                >
                  Cuối mốc
                </button>
              )}
              {dueAtInput && (
                <button
                  type="button"
                  onClick={() => setDueAtInput('')}
                  className="px-1.5 py-0.5 text-xs font-medium text-ink-muted hover:text-ink"
                >
                  Xóa
                </button>
              )}
            </div>
            {milestoneWindowText && (
              <p className="text-xs text-ink-muted">Giới hạn mốc: {milestoneWindowText}</p>
            )}
          </div>
        </div>

        {/* Ngành chính / Ngành hỗ trợ (khi đồ án liên ngành) */}
        {isInterdisciplinary && projectMajors.length > 0 && (
          <div className="space-y-2 rounded-lg border border-hairline bg-canvas/50 p-3">
            <label className="space-y-1">
              <span>Ngành chính *</span>
              <select
                required
                disabled={isMajorLocked}
                value={primaryMajorId}
                onChange={e => {
                  const next = e.target.value
                  setPrimaryMajorId(next)
                  setSupportingMajorIds(prev => prev.filter(id => String(id) !== next))
                }}
              >
                <option value="">-- Chọn ngành chính --</option>
                {projectMajors.map(m => (
                  <option key={m.majorId} value={m.majorId}>
                    {m.majorCode} — {m.majorName}
                  </option>
                ))}
              </select>
              {isMajorLocked && (
                <span className="mt-1 block text-xs font-normal text-ink-muted">
                  Tự khóa theo chuyên ngành của bạn trong nhóm.
                </span>
              )}
            </label>

            {!isMajorLocked && projectMajors.length > 1 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-ink">
                  Ngành hỗ trợ <span className="font-normal text-ink-muted">(tùy chọn)</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {projectMajors
                    .filter(m => String(m.majorId) !== primaryMajorId)
                    .map(m => {
                      const active = supportingMajorIds.includes(m.majorId)
                      return (
                        <label
                          key={m.majorId}
                          className={`ann-task-chip ${active ? 'ann-task-chip--active' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => toggleSupportingMajor(m.majorId)}
                          />
                          <span>{m.majorCode} · {m.majorName}</span>
                        </label>
                      )
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Người sửa / Phụ trách */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-ink">
            Người sửa / Phụ trách <span className="font-normal text-ink-muted">(chọn một hoặc nhiều thành viên)</span>
          </span>
          {members.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {members.map(member => {
                const active = assigneeIds.includes(member.userId)
                const majorCode = member.majorId ? majorCodeById.get(member.majorId) : undefined
                return (
                  <label
                    key={member.userId}
                    className={`ann-task-chip ${active ? 'ann-task-chip--active' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleAssignee(member.userId)}
                    />
                    <span>
                      {member.fullName}
                      {majorCode ? ` (${majorCode})` : ''}
                      {member.isLeader ? ' ★' : ''}
                    </span>
                  </label>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              {loadingMeta ? 'Đang tải danh sách thành viên nhóm…' : 'Mặc định giao cho bạn khi tạo công việc.'}
            </p>
          )}
        </div>

        {/* Các tag / Nhãn dự án */}
        {projectLabels.length > 0 && (
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-ink">
              Nhãn / Tag công việc <span className="font-normal text-ink-muted">(không bắt buộc)</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {projectLabels.map(label => {
                const active = selectedLabels.includes(label.slug)
                return (
                  <label
                    key={label.slug}
                    className={`ann-task-chip ${active ? 'ann-task-chip--active' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleLabel(label.slug)}
                    />
                    {label.colorHex && (
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: label.colorHex }}
                        aria-hidden="true"
                      />
                    )}
                    <span>{label.name}</span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        {/* Nhóm hạng mục */}
        <label className="space-y-1">
          <span>Nhóm hạng mục <span className="font-normal text-ink-muted">(không bắt buộc)</span></span>
          <select value={taskCategory} onChange={e => setTaskCategory(e.target.value)}>
            <option value="">— Chưa phân loại —</option>
            {TASK_CATEGORY_GROUPS.map(group => (
              <optgroup key={group.group} label={group.group}>
                {group.options.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        {/* Trọng tâm tuần */}
        <label className="ann-task-check-row rounded-lg border border-status-warning-border bg-status-warning-bg/40 px-3 py-2.5 text-xs font-semibold text-ink">
          <input
            type="checkbox"
            checked={pinWeeklyFocus}
            onChange={e => setPinWeeklyFocus(e.target.checked)}
          />
          <span>Gắn vào ★ Trọng tâm tuần này</span>
        </label>

        {modalError && <InlineAlert tone="error">{modalError}</InlineAlert>}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
            Hủy
          </Button>
          <Button
            type="submit"
            disabled={submitting || (!isMilestoneLocked && !milestoneId)}
          >
            {submitting ? 'Đang tạo…' : 'Tạo Công việc'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
