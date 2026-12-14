import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { Modal } from '../../../components/ui/Modal'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { getProjectFiles, type ProjectFile } from '../../files/project-files-api'
import {
  acknowledgeProjectBroadcast,
  getProjectBroadcasts,
  respondProjectBroadcast,
  type ProjectBroadcastItemDto,
} from '../../../services/api/supervisor-broadcasts.api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'

function formatDateTimeVn(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

export function StudentBroadcastChecklistCard({
  projectId,
  projectStatus,
}: {
  projectId: number
  projectStatus: string
}) {
  const [searchParams] = useSearchParams()
  const highlightedBroadcastId = Number(searchParams.get('broadcastId') ?? 0) || null
  const [items, setItems] = useState<ProjectBroadcastItemDto[]>([])
  const [busyId, setBusyId] = useState<number | null>(null)
  const [respondTarget, setRespondTarget] = useState<ProjectBroadcastItemDto | null>(null)
  const [responseNote, setResponseNote] = useState('')
  const [evidenceFileId, setEvidenceFileId] = useState<string>('')
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([])
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (!projectId || projectStatus !== 'ACTIVE') return
    const controller = new AbortController()
    void getProjectBroadcasts(projectId, controller.signal)
      .then(res => { if (!controller.signal.aborted) setItems(res) })
      .catch(() => { /* optional card */ })
    return () => controller.abort()
  }, [projectId, projectStatus])

  const openRespondModal = (item: ProjectBroadcastItemDto) => {
    setRespondTarget(item)
    setResponseNote(item.responseNote ?? '')
    setEvidenceFileId(item.evidenceFileId ? String(item.evidenceFileId) : '')
    setMessage(null)
    if (item.requireAttachment || projectFiles.length === 0) {
      void getProjectFiles(projectId, { pageSize: 50 })
        .then(res => setProjectFiles(res.items ?? []))
        .catch(() => {})
    }
  }

  const handleAcknowledgeAndCreateTask = async (item: ProjectBroadcastItemDto) => {
    setBusyId(item.targetId)
    setMessage(null)
    try {
      const updated = await acknowledgeProjectBroadcast(projectId, item.targetId, {
        createTask: true,
        pinWeeklyFocus: true,
      })
      setItems(prev => prev.map(x => (x.targetId === updated.targetId ? updated : x)))
      setMessage({
        tone: 'success',
        text: updated.linkedTaskId
          ? `Đã tạo TASK-${updated.linkedTaskId} và gắn vào ★ Trọng tâm tuần này.`
          : 'Đã tiếp nhận mốc kiểm tra chung.',
      })
    } catch (err) {
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể tiếp nhận mốc kiểm tra.') })
    } finally {
      setBusyId(null)
    }
  }

  const handleRespondSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!respondTarget) return
    if (respondTarget.requireAttachment && !evidenceFileId) {
      setMessage({ tone: 'error', text: 'Mốc kiểm tra này bắt buộc chọn tệp minh chứng đã tải lên đồ án.' })
      return
    }
    setBusyId(respondTarget.targetId)
    setMessage(null)
    try {
      const updated = await respondProjectBroadcast(projectId, respondTarget.targetId, {
        responseNote: responseNote.trim(),
        evidenceFileId: evidenceFileId ? Number(evidenceFileId) : null,
        concurrencyToken: respondTarget.concurrencyToken,
      })
      setItems(prev => prev.map(x => (x.targetId === updated.targetId ? updated : x)))
      setRespondTarget(null)
      setMessage({ tone: 'success', text: `Đã gửi phản hồi hoàn thành cho mốc "${updated.title}".` })
    } catch (err) {
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể gửi phản hồi mốc kiểm tra.') })
    } finally {
      setBusyId(null)
    }
  }

  const actionable = items.filter(i => ['UNREAD', 'ACKNOWLEDGED', 'NEEDS_REVISION'].includes(i.status))
  if (actionable.length === 0) return null

  return (
    <section
      aria-label="Mốc kiểm tra chung từ Giảng viên"
      className="rounded-xl border border-primary/25 bg-card p-4 shadow-xs space-y-3"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">campaign</span>
          <h2 className="text-sm font-bold text-ink">
            Mốc kiểm tra chung cần phản hồi ({actionable.length})
          </h2>
        </div>
        <StatusBadge tone="warning" label="Ưu tiên" />
      </header>

      {message && <InlineAlert tone={message.tone}>{message.text}</InlineAlert>}

      <ul className="space-y-2.5">
        {actionable.map(item => {
          const isBusy = busyId === item.targetId
          const highlighted = highlightedBroadcastId === item.broadcastId
          return (
            <li
              key={item.targetId}
              className={`rounded-lg border p-3 space-y-2 ${highlighted ? 'border-primary bg-primary-subtle/30' : 'border-hairline bg-canvas/40'}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-sm font-semibold text-ink">{item.title}</strong>
                    <StatusBadge
                      tone="info"
                      label={item.senderRole === 'PRIMARY' ? 'GVHD Chính' : 'Cố vấn chuyên ngành'}
                    />
                    {item.status === 'NEEDS_REVISION' && (
                      <StatusBadge tone="danger" label="Yêu cầu bổ sung" />
                    )}
                    {item.requireAttachment && (
                      <StatusBadge tone="warning" label="Cần tệp minh chứng" />
                    )}
                  </div>
                  <p className="text-xs text-ink-soft whitespace-pre-wrap">{item.instructions}</p>
                  <p className="text-xs text-ink-muted">
                    Người giao: {item.lecturerName}
                    {item.dueAt ? ` · Hạn chót: ${formatDateTimeVn(item.dueAt)}` : ''}
                  </p>
                  {item.reviewerNote && (
                    <p className="text-xs font-medium text-status-error-text">Góp ý cần bổ sung: {item.reviewerNote}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {item.linkedTaskId ? (
                    <Link
                      to={`/project/tasks?taskDetail=${item.linkedTaskId}`}
                      className="inline-flex min-h-8 items-center rounded-md border border-hairline bg-card px-2.5 text-xs font-semibold text-primary hover:bg-primary-subtle"
                    >
                      Mở TASK-{item.linkedTaskId}
                    </Link>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => void handleAcknowledgeAndCreateTask(item)}
                    >
                      Tạo Task &amp; ★ Trọng tâm tuần
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={isBusy}
                    onClick={() => openRespondModal(item)}
                  >
                    Báo đã hoàn thành
                  </Button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      {respondTarget && (
        <Modal
          open
          title={`Báo hoàn thành: ${respondTarget.title}`}
          description="Gửi tóm tắt kết quả thực hiện của nhóm để giảng viên kiểm tra và xác nhận đạt."
          onClose={() => setRespondTarget(null)}
        >
          <form className="space-y-4" onSubmit={e => void handleRespondSubmit(e)}>
            <label className="block space-y-1 text-xs font-semibold text-ink">
              <span>Ghi chú kết quả thực hiện *</span>
              <textarea
                required
                rows={4}
                maxLength={2000}
                value={responseNote}
                onChange={e => setResponseNote(e.target.value)}
                placeholder="Tóm tắt những gì nhóm đã hoàn tất theo yêu cầu…"
                className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
              />
            </label>

            <label className="block space-y-1 text-xs font-semibold text-ink">
              <span>Tệp minh chứng {respondTarget.requireAttachment ? '*' : '(tùy chọn)'}</span>
              <select
                required={respondTarget.requireAttachment}
                value={evidenceFileId}
                onChange={e => setEvidenceFileId(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
              >
                <option value="">-- Chọn tệp đã tải lên trong kho tài liệu đồ án --</option>
                {projectFiles.map(file => (
                  <option key={file.id} value={file.id}>
                    {file.fileName} (#{file.id})
                  </option>
                ))}
              </select>
              <span className="block text-xs font-normal text-ink-muted">
                Chưa thấy tệp? Tải lên trước tại <Link to="/project/files" className="text-primary underline">Tài liệu đồ án</Link>.
              </span>
            </label>

            <div className="flex justify-end gap-2 border-t border-hairline pt-3">
              <Button type="button" variant="secondary" onClick={() => setRespondTarget(null)}>Hủy</Button>
              <Button type="submit" disabled={busyId === respondTarget.targetId}>
                {busyId === respondTarget.targetId ? 'Đang gửi…' : 'Gửi báo cáo hoàn thành'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  )
}
