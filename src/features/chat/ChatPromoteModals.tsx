import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { DateTimePicker } from '../../components/ui/DateTimePicker'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { Modal } from '../../components/ui/Modal'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { taskStatusLabel } from '../projects/utils/collaboration-workspace'
import { getProjectMilestones } from '../../services/api/milestones.api'
import { listProjectLabels, type ProjectLabelDto } from '../../services/api/project-labels.api'
import { getProject } from '../../services/api/projects.api'
import { getTeam } from '../../services/api/teams.api'
import { getProjectTasks } from '../../services/api/tasks.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import type { MilestoneDto, ProjectDto, TaskDto, TeamMemberDto } from '../../types/backend'
import {
  chatApi,
  type ChatMessage,
  type ChatMessageLink,
  type ChatPerson,
  type ProjectDecisionSummary,
} from './chat-api'

function firstLine(text?: string | null, max = 180): string {
  const first = (text ?? '').split(/\r?\n/).find(l => l.trim().length > 0)?.trim() ?? ''
  return first.length > max ? first.slice(0, max) : first
}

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

function pickDefaultMilestoneId(list: MilestoneDto[]): string {
  if (!list.length) return ''
  const today = todayVnDate()
  const inProgressCoveringToday = list.find(
    m => m.status === 'IN_PROGRESS'
      && (!m.startDate || m.startDate.slice(0, 10) <= today)
      && (!m.dueDate || m.dueDate.slice(0, 10) >= today),
  )
  if (inProgressCoveringToday) return String(inProgressCoveringToday.id)
  const inProgress = list.find(m => m.status === 'IN_PROGRESS')
  if (inProgress) return String(inProgress.id)
  const coveringToday = list.find(
    m => (!m.startDate || m.startDate.slice(0, 10) <= today)
      && (!m.dueDate || m.dueDate.slice(0, 10) >= today),
  )
  if (coveringToday) return String(coveringToday.id)
  return String(list[0].id)
}

const PRIORITY_OPTIONS: ReadonlyArray<{ value: string; label: string; tone?: string }> = [
  { value: 'LOW', label: 'Thấp' },
  { value: 'MEDIUM', label: 'Trung bình' },
  { value: 'HIGH', label: 'Cao', tone: 'is-high' },
  { value: 'CRITICAL', label: 'Khẩn cấp', tone: 'is-critical' },
]

export function ChatPromoteTaskModal({
  conversationId,
  projectId,
  message,
  members,
  currentUserId,
  onClose,
  onPromoted,
}: {
  conversationId: string
  projectId: number
  message: ChatMessage
  members: ChatPerson[]
  currentUserId?: number
  onClose: () => void
  onPromoted: (link: ChatMessageLink) => void
}) {
  const [loadingMeta, setLoadingMeta] = useState(true)
  const [milestones, setMilestones] = useState<MilestoneDto[]>([])
  const [project, setProject] = useState<ProjectDto | null>(null)
  const [teamMembers, setTeamMembers] = useState<TeamMemberDto[]>([])
  const [projectLabels, setProjectLabels] = useState<ProjectLabelDto[]>([])

  const [milestoneId, setMilestoneId] = useState<string>('')
  const [title, setTitle] = useState(() => firstLine(message.body, 250))
  const [description, setDescription] = useState(() => message.body ?? '')
  const [priority, setPriority] = useState('MEDIUM')
  const [dueAt, setDueAt] = useState('')
  const [assigneeIds, setAssigneeIds] = useState<number[]>(() => (currentUserId ? [currentUserId] : []))
  const [primaryMajorId, setPrimaryMajorId] = useState('')
  const [supportingMajorIds, setSupportingMajorIds] = useState<number[]>([])
  const [selectedLabels, setSelectedLabels] = useState<string[]>([])
  const [pinWeeklyFocus, setPinWeeklyFocus] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoadingMeta(true)

    const loadAll = async () => {
      const [msRes, projRes, labelsRes] = await Promise.allSettled([
        getProjectMilestones(projectId, controller.signal),
        getProject(projectId),
        listProjectLabels(projectId, controller.signal),
      ])
      if (!active || controller.signal.aborted) return

      if (msRes.status === 'fulfilled') {
        const list = msRes.value
        const eligible = list.filter(m => !['COMPLETED', 'CANCELLED'].includes(m.status))
        const targetList = eligible.length > 0 ? eligible : list
        setMilestones(targetList)
        setMilestoneId(pickDefaultMilestoneId(targetList))
      }

      if (labelsRes.status === 'fulfilled' && Array.isArray(labelsRes.value)) {
        setProjectLabels(labelsRes.value)
      }

      if (projRes.status === 'fulfilled') {
        const proj = projRes.value
        setProject(proj)
        let loadedMembers: TeamMemberDto[] = []
        if (proj.teamId) {
          try {
            const team = await getTeam(proj.teamId)
            if (active && Array.isArray(team.members)) {
              loadedMembers = team.members
              setTeamMembers(loadedMembers)
              if (currentUserId && loadedMembers.some(m => m.userId === currentUserId)) {
                setAssigneeIds([currentUserId])
              } else {
                setAssigneeIds([])
              }
            }
          } catch {
            // Fall back to chat room members
          }
        }
        if (!active) return
        const majors = proj.majors ?? []
        const isInterdisciplinary =
          proj.academicScope?.projectMode === 'INTERDISCIPLINARY' || majors.length > 1
        if (isInterdisciplinary && majors.length > 0) {
          const self = currentUserId ? loadedMembers.find(m => m.userId === currentUserId) : undefined
          const selfMajor = self?.majorId && majors.some(m => m.majorId === self.majorId)
            ? self.majorId
            : undefined
          setPrimaryMajorId(String(selfMajor ?? majors[0].majorId))
        }
      }

      if (active) setLoadingMeta(false)
    }

    void loadAll()
    return () => {
      active = false
      controller.abort()
    }
  }, [projectId, currentUserId])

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
  const selfMember = currentUserId ? teamMembers.find(m => m.userId === currentUserId) : undefined
  const isMajorLocked = Boolean(
    selfMember && !selfMember.isLeader && selfMember.majorId && projectMajors.some(m => m.majorId === selfMember.majorId),
  )

  const majorCodeById = useMemo(() => {
    const map = new Map<number, string>()
    for (const m of projectMajors) map.set(m.majorId, m.majorCode)
    return map
  }, [projectMajors])

  const assigneeOptions = useMemo(() => {
    if (teamMembers.length > 0) {
      return teamMembers.map(m => ({
        userId: m.userId,
        fullName: m.fullName,
        majorCode: m.majorId ? majorCodeById.get(m.majorId) : undefined,
        isLeader: Boolean(m.isLeader),
      }))
    }
    return members
      .map(m => ({
        userId: Number(m.userId),
        fullName: m.fullName,
        majorCode: undefined,
        isLeader: false,
      }))
      .filter(m => Number.isFinite(m.userId) && m.userId > 0)
  }, [teamMembers, members, majorCodeById])

  const toggleAssignee = (uid: number) => {
    setAssigneeIds(prev => (prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid]))
  }

  const toggleLabel = (slug: string) => {
    setSelectedLabels(prev => (prev.includes(slug) ? prev.filter(s => s !== slug) : [...prev, slug]))
  }

  const toggleSupportingMajor = (majorId: number) => {
    setSupportingMajorIds(prev => (prev.includes(majorId) ? prev.filter(id => id !== majorId) : [...prev, majorId]))
  }

  const setQuickDue = (daysFromNow: number | 'end') => {
    if (daysFromNow === 'end') {
      if (milestoneMaxDate) setDueAt(`${milestoneMaxDate}T23:59`)
      return
    }
    const clamped = clampDateToWindow(addDaysVnDate(daysFromNow), milestoneMinDate, milestoneMaxDate)
    setDueAt(`${clamped}T23:59`)
  }

  const handleMilestoneChange = (nextId: string) => {
    setMilestoneId(nextId)
    setError(null)
    const nextMs = milestones.find(m => String(m.id) === nextId)
    if (dueAt && nextMs) {
      const datePart = dueAt.slice(0, 10)
      const minD = nextMs.startDate?.slice(0, 10)
      const maxD = nextMs.dueDate?.slice(0, 10)
      if ((minD && datePart < minD) || (maxD && datePart > maxD)) {
        setDueAt('')
      }
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!milestoneId) {
      setError('Vui lòng chọn một Mốc đồ án để gắn công việc.')
      return
    }
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề công việc.')
      return
    }
    if (dueAt) {
      const datePart = dueAt.slice(0, 10)
      if (milestoneMinDate && datePart < milestoneMinDate) {
        setError(`Hạn hoàn thành phải từ ngày bắt đầu mốc (${formatDateVn(milestoneMinDate)}).`)
        return
      }
      if (milestoneMaxDate && datePart > milestoneMaxDate) {
        setError(`Hạn hoàn thành không được vượt quá ngày kết thúc mốc (${formatDateVn(milestoneMaxDate)}).`)
        return
      }
    }
    if (isInterdisciplinary && !primaryMajorId) {
      setError('Đồ án liên ngành yêu cầu chọn Ngành chính cho công việc.')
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

    setBusy(true)
    try {
      const link = await chatApi.promoteTask(conversationId, message.id, {
        title: title.trim(),
        milestoneId: Number(milestoneId),
        description: description.trim() || null,
        priority,
        dueAt: dueAt ? new Date(`${dueAt}+07:00`).toISOString() : null,
        assigneeUserIds: assigneeIds,
        pinWeeklyFocus,
        disciplines,
        labels: selectedLabels.length > 0 ? selectedLabels : undefined,
      })
      onPromoted(link)
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể tạo công việc từ tin nhắn này.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      busy={busy}
      className="max-w-xl"
      title="Tạo công việc từ tin nhắn"
      description="Biến nội dung trao đổi thành công việc trên Bảng công việc và gắn thẻ trạng thái trực tiếp ngay trong phòng chat."
      onClose={onClose}
    >
      <form className="chat-promote-form space-y-3.5" onSubmit={e => void handleSubmit(e)}>
        {/* Source chat message context */}
        {message.body && (
          <div className="rounded-xl border border-hairline bg-canvas/70 px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-ink-soft">
              <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">chat_bubble_outline</span>
              <span>Tin nhắn gốc từ {message.senderName}</span>
            </div>
            <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-ink-muted">“{message.body}”</p>
          </div>
        )}

        <label className="space-y-1">
          <span>Tiêu đề công việc *</span>
          <input
            type="text"
            required
            maxLength={250}
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Ví dụ: Hoàn thiện API thanh toán trước thứ 6"
          />
        </label>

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
                <option key={m.id} value={m.id}>{m.title}{range}</option>
              )
            })}
          </select>
        </label>

        {/* Priority pill selector */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-ink">Mức ưu tiên</span>
          <div className="chat-promote-priority-group" role="group" aria-label="Mức ưu tiên công việc">
            {PRIORITY_OPTIONS.map(opt => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={priority === opt.value}
                onClick={() => setPriority(opt.value)}
                className={`chat-promote-priority-btn ${opt.tone ?? ''} ${priority === opt.value ? 'is-active' : ''}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Due date bounded to milestone */}
        <div className="space-y-1.5">
          <label className="space-y-1">
            <span>Hạn hoàn thành <span className="font-normal text-ink-muted">(theo khung mốc)</span></span>
            <DateTimePicker
              disablePast
              min={milestoneMinDate ? `${milestoneMinDate}T00:00` : undefined}
              max={milestoneMaxDate ? `${milestoneMaxDate}T23:59` : undefined}
              value={dueAt}
              onChange={setDueAt}
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setQuickDue(0)} className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary">Hôm nay</button>
            <button type="button" onClick={() => setQuickDue(3)} className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary">+3 ngày</button>
            <button type="button" onClick={() => setQuickDue(7)} className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary">+7 ngày</button>
            {milestoneMaxDate && (
              <button type="button" onClick={() => setQuickDue('end')} className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary">Cuối mốc</button>
            )}
            {dueAt && (
              <button type="button" onClick={() => setDueAt('')} className="px-1.5 py-0.5 text-xs font-medium text-ink-muted hover:text-ink">Xóa hạn</button>
            )}
          </div>
          {milestoneWindowText && (
            <p className="text-xs text-ink-muted">Giới hạn mốc: {milestoneWindowText} (UTC+7)</p>
          )}
        </div>

        {/* Interdisciplinary discipline picker */}
        {isInterdisciplinary && projectMajors.length > 0 && (
          <div className="space-y-2 rounded-xl border border-hairline bg-canvas/50 p-3">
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
                  <option key={m.majorId} value={m.majorId}>{m.majorCode} — {m.majorName}</option>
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
                        <label key={m.majorId} className={`chat-promote-chip ${active ? 'chat-promote-chip--active' : ''}`}>
                          <input type="checkbox" checked={active} onChange={() => toggleSupportingMajor(m.majorId)} />
                          <span>{m.majorCode} · {m.majorName}</span>
                        </label>
                      )
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Multi-assignee chips */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-ink">
            Người phụ trách <span className="font-normal text-ink-muted">(chọn một hoặc nhiều thành viên)</span>
          </span>
          {assigneeOptions.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {assigneeOptions.map(member => {
                const active = assigneeIds.includes(member.userId)
                return (
                  <label key={member.userId} className={`chat-promote-chip ${active ? 'chat-promote-chip--active' : ''}`}>
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleAssignee(member.userId)}
                    />
                    <span>
                      {member.fullName}
                      {member.majorCode ? ` (${member.majorCode})` : ''}
                      {member.isLeader ? ' ★' : ''}
                    </span>
                  </label>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">Có thể phân công thành viên sau trên Bảng công việc.</p>
          )}
        </div>

        {/* Project Labels / Tags */}
        {projectLabels.length > 0 && (
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-ink">
              Nhãn / Tag dự án <span className="font-normal text-ink-muted">(không bắt buộc)</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {projectLabels.map(label => {
                const active = selectedLabels.includes(label.slug)
                return (
                  <label key={label.slug} className={`chat-promote-chip ${active ? 'chat-promote-chip--active' : ''}`}>
                    <input type="checkbox" checked={active} onChange={() => toggleLabel(label.slug)} />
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

        <label className="space-y-1">
          <span>Mô tả chi tiết <span className="font-normal text-ink-muted">(không bắt buộc)</span></span>
          <textarea
            rows={2}
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Bối cảnh hoặc kết quả cần đạt..."
          />
        </label>

        <label className="chat-promote-check-row rounded-xl border border-status-warning-border bg-status-warning-bg/40 px-3 py-2.5 text-xs font-semibold text-ink">
          <input
            type="checkbox"
            checked={pinWeeklyFocus}
            onChange={e => setPinWeeklyFocus(e.target.checked)}
          />
          <span>Gắn vào ★ Trọng tâm tuần này</span>
        </label>

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="submit" disabled={busy || !milestoneId}>{busy ? 'Đang tạo…' : 'Tạo Công việc'}</Button>
        </div>
      </form>
    </Modal>
  )
}

export function ChatPromoteDecisionModal({
  conversationId,
  message,
  onClose,
  onPromoted,
}: {
  conversationId: string
  message: ChatMessage
  onClose: () => void
  onPromoted: (link: ChatMessageLink) => void
}) {
  const [title, setTitle] = useState(() => firstLine(message.body, 200))
  const [content, setContent] = useState(() => message.body ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề quyết định.')
      return
    }
    setBusy(true)
    try {
      const link = await chatApi.promoteDecision(conversationId, message.id, {
        title: title.trim(),
        content: content.trim() || title.trim(),
      })
      onPromoted(link)
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể chốt quyết định từ tin nhắn này.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      title="Chốt vào Sổ Quyết định Đồ án"
      description="Lưu thống nhất quan trọng từ tin nhắn vào Sổ Quyết định chung (hợp nhất với Quyết định Cuộc họp)."
      onClose={onClose}
    >
      <form className="space-y-3.5" onSubmit={e => void handleSubmit(e)}>
        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <label className="block space-y-1 text-xs font-semibold text-ink">
          <span>Tiêu đề quyết định *</span>
          <input
            type="text"
            required
            maxLength={300}
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
          />
        </label>

        <label className="block space-y-1 text-xs font-semibold text-ink">
          <span>Nội dung chi tiết</span>
          <textarea
            rows={4}
            maxLength={4000}
            value={content}
            onChange={e => setContent(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
          />
        </label>

        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Chốt Quyết định'}</Button>
        </div>
      </form>
    </Modal>
  )
}

export function ChatPromoteEvidenceModal({
  conversationId,
  projectId,
  message,
  onClose,
  onPromoted,
}: {
  conversationId: string
  projectId: number
  message: ChatMessage
  onClose: () => void
  onPromoted: (link: ChatMessageLink) => void
}) {
  const attachments = message.attachments ?? []
  const [attachmentId, setAttachmentId] = useState<string>(() => attachments[0]?.id ?? '')
  const [tasks, setTasks] = useState<TaskDto[]>([])
  const [taskId, setTaskId] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void getProjectTasks(projectId, { page: 1, pageSize: 50 }, controller.signal)
      .then(res => {
        if (controller.signal.aborted) return
        const openTasks = (res.items ?? []).filter(t => t.status !== 'CANCELLED')
        setTasks(openTasks)
        if (openTasks[0]) setTaskId(String(openTasks[0].id))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [projectId])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!attachmentId || !taskId) {
      setError('Vui lòng chọn tệp đính kèm và công việc đích.')
      return
    }
    setBusy(true)
    try {
      const link = await chatApi.promoteEvidence(conversationId, message.id, {
        attachmentId,
        taskId: Number(taskId),
      })
      onPromoted(link)
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể đẩy tệp đính kèm vào minh chứng công việc.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      title="Đẩy đính kèm Chat vào Minh chứng Công việc"
      description="Tệp sẽ được ghi nhận vào Sổ Minh chứng tự động của công việc đã chọn."
      onClose={onClose}
    >
      <form className="space-y-3.5" onSubmit={e => void handleSubmit(e)}>
        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <label className="block space-y-1 text-xs font-semibold text-ink">
          <span>Chọn tệp đính kèm *</span>
          <select
            required
            value={attachmentId}
            onChange={e => setAttachmentId(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
          >
            {attachments.map(att => (
              <option key={att.id} value={att.id}>{att.fileName}</option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-xs font-semibold text-ink">
          <span>Gắn vào công việc *</span>
          <select
            required
            value={taskId}
            onChange={e => setTaskId(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
          >
            <option value="">-- Chọn công việc --</option>
            {tasks.map(t => (
              <option key={t.id} value={t.id}>#{t.id} · {t.title} ({taskStatusLabel(t.status)})</option>
            ))}
          </select>
        </label>

        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="submit" disabled={busy || !taskId || !attachmentId}>
            {busy ? 'Đang đẩy…' : 'Đẩy vào Minh chứng'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function ProjectDecisionsModal({
  projectId,
  onClose,
}: {
  projectId: number
  onClose: () => void
}) {
  const [decisions, setDecisions] = useState<ProjectDecisionSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void chatApi.projectDecisions(projectId, controller.signal)
      .then(list => { if (!controller.signal.aborted) setDecisions(list) })
      .catch(err => { if (!controller.signal.aborted) setError(humanizeHttpError(err, 'Không tải được Sổ Quyết định.')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [projectId])

  return (
    <Modal
      open
      title="Sổ Quyết định Đồ án (Họp & Chat)"
      description="Tổng hợp chỉ đọc toàn bộ quyết định đã chốt từ cuộc họp và tin nhắn phòng chat đồ án."
      onClose={onClose}
    >
      <div className="space-y-3">
        {loading && <p role="status" className="text-xs text-ink-muted">Đang tải Sổ Quyết định…</p>}
        {error && <InlineAlert tone="error">{error}</InlineAlert>}
        {!loading && !error && decisions.length === 0 && (
          <p className="text-xs text-ink-muted">Chưa có quyết định nào được ghi nhận.</p>
        )}
        {decisions.length > 0 && (
          <ul className="max-h-96 overflow-auto divide-y divide-hairline rounded-lg border border-hairline bg-canvas/30">
            {decisions.map(item => (
              <li key={`${item.sourceType}-${item.id}`} className="p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-xs font-bold text-ink">{item.title}</strong>
                  <StatusBadge
                    tone={item.sourceType === 'CHAT' ? 'info' : 'neutral'}
                    label={item.sourceType === 'CHAT' ? 'Từ Chat' : 'Từ Cuộc họp'}
                  />
                </div>
                <p className="text-xs text-ink-soft whitespace-pre-wrap">{item.content}</p>
                <p className="text-xs text-ink-muted">
                  Chốt bởi {item.decidedByName} · {new Date(item.decidedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                </p>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end border-t border-hairline pt-3">
          <Button type="button" variant="secondary" onClick={onClose}>Đóng</Button>
        </div>
      </div>
    </Modal>
  )
}
