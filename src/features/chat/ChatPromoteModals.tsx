import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { Modal } from '../../components/ui/Modal'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { getProjectMilestones } from '../../services/api/milestones.api'
import { getProjectTasks } from '../../services/api/tasks.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import type { MilestoneDto, TaskDto } from '../../types/backend'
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

export function ChatPromoteTaskModal({
  conversationId,
  projectId,
  message,
  members,
  onClose,
  onPromoted,
}: {
  conversationId: string
  projectId: number
  message: ChatMessage
  members: ChatPerson[]
  onClose: () => void
  onPromoted: (link: ChatMessageLink) => void
}) {
  const [milestones, setMilestones] = useState<MilestoneDto[]>([])
  const [milestoneId, setMilestoneId] = useState<string>('')
  const [title, setTitle] = useState(() => firstLine(message.body, 250))
  const [description, setDescription] = useState(() => message.body ?? '')
  const [priority, setPriority] = useState('MEDIUM')
  const [dueAt, setDueAt] = useState('')
  const [assigneeId, setAssigneeId] = useState<string>('')
  const [pinWeeklyFocus, setPinWeeklyFocus] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void getProjectMilestones(projectId, controller.signal)
      .then(list => {
        if (controller.signal.aborted) return
        const eligible = list.filter(m => !['COMPLETED', 'CANCELLED'].includes(m.status))
        const targetList = eligible.length > 0 ? eligible : list
        setMilestones(targetList)
        if (targetList[0]) setMilestoneId(String(targetList[0].id))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [projectId])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!milestoneId) {
      setError('Vui lòng chọn một Mốc đồ án (Milestone) để gắn công việc.')
      return
    }
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề công việc.')
      return
    }
    setBusy(true)
    try {
      const link = await chatApi.promoteTask(conversationId, message.id, {
        title: title.trim(),
        milestoneId: Number(milestoneId),
        description: description.trim() || null,
        priority,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        assigneeUserIds: assigneeId ? [Number(assigneeId)] : [],
        pinWeeklyFocus,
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
      title="Tạo Công việc từ tin nhắn Chat"
      description="Biến nội dung trao đổi thành công việc thật trên TaskBoard và gắn Live Card đồng bộ trạng thái ngay trong phòng chat."
      onClose={onClose}
    >
      <form className="space-y-3.5" onSubmit={e => void handleSubmit(e)}>
        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <label className="block space-y-1 text-xs font-semibold text-ink">
          <span>Tiêu đề công việc *</span>
          <input
            type="text"
            required
            maxLength={250}
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
          />
        </label>

        <label className="block space-y-1 text-xs font-semibold text-ink">
          <span>Mô tả</span>
          <textarea
            rows={3}
            value={description}
            onChange={e => setDescription(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-semibold text-ink">
            <span>Mốc đồ án *</span>
            <select
              required
              value={milestoneId}
              onChange={e => setMilestoneId(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
            >
              <option value="">-- Chọn mốc --</option>
              {milestones.map(m => (
                <option key={m.id} value={m.id}>{m.title}</option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs font-semibold text-ink">
            <span>Người phụ trách</span>
            <select
              value={assigneeId}
              onChange={e => setAssigneeId(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
            >
              <option value="">-- Chưa phân công --</option>
              {members.map(m => (
                <option key={m.userId} value={m.userId}>{m.fullName}</option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs font-semibold text-ink">
            <span>Mức ưu tiên</span>
            <select
              value={priority}
              onChange={e => setPriority(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
            >
              <option value="LOW">Thấp</option>
              <option value="MEDIUM">Trung bình</option>
              <option value="HIGH">Cao</option>
              <option value="CRITICAL">Khẩn cấp</option>
            </select>
          </label>

          <label className="block space-y-1 text-xs font-semibold text-ink">
            <span>Hạn hoàn thành</span>
            <input
              type="datetime-local"
              value={dueAt}
              onChange={e => setDueAt(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg/40 px-3 py-2 text-xs font-semibold text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={pinWeeklyFocus}
            onChange={e => setPinWeeklyFocus(e.target.checked)}
          />
          <span>Gắn vào ★ Trọng tâm tuần này</span>
        </label>

        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo Công việc'}</Button>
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
              <option key={t.id} value={t.id}>TASK-{t.id} · {t.title} ({t.status})</option>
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
