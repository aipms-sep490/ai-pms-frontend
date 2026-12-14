import { useMemo, useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { Modal } from '../../../components/ui/Modal'
import { createSupervisorBroadcast, type SupervisorBroadcastDto } from '../../../services/api/supervisor-broadcasts.api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'

export interface BroadcastCandidateProject {
  projectId: number
  code: string
  title: string
  teamName: string
  isPrimary: boolean
  isMentor: boolean
}

export function CreateBroadcastModal({
  open,
  candidates,
  onClose,
  onCreated,
}: {
  open: boolean
  candidates: BroadcastCandidateProject[]
  onClose: () => void
  onCreated: (created: SupervisorBroadcastDto) => void
}) {
  const [selectedIds, setSelectedIds] = useState<number[]>(() => candidates.map(c => c.projectId))
  const [title, setTitle] = useState('')
  const [instructions, setInstructions] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [requireAttachment, setRequireAttachment] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const primaryIds = useMemo(() => candidates.filter(c => c.isPrimary).map(c => c.projectId), [candidates])
  const mentorIds = useMemo(() => candidates.filter(c => c.isMentor).map(c => c.projectId), [candidates])

  const toggleProject = (id: number) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (selectedIds.length === 0) {
      setError('Vui lòng chọn ít nhất 1 nhóm đang thực hiện (ACTIVE).')
      return
    }
    if (!title.trim() || !instructions.trim()) {
      setError('Vui lòng nhập đầy đủ tiêu đề và hướng dẫn mốc kiểm tra.')
      return
    }
    setBusy(true)
    try {
      const created = await createSupervisorBroadcast({
        projectIds: selectedIds,
        title: title.trim(),
        instructions: instructions.trim(),
        requireAttachment,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      })
      setTitle('')
      setInstructions('')
      setDueAt('')
      setRequireAttachment(false)
      onCreated(created)
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể gửi mốc kiểm tra chung.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      title="Giao mốc kiểm tra chung cho nhiều nhóm"
      description="Gửi 1 yêu cầu kiểm tra đồng thời tới các nhóm đang thực hiện (ACTIVE) và theo dõi tiến độ phản hồi tập trung."
      onClose={onClose}
    >
      <form className="space-y-4" onSubmit={e => void handleSubmit(e)}>
        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">
              Chọn nhóm đích ({selectedIds.length}/{candidates.length} nhóm ACTIVE)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {primaryIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(primaryIds)}
                  className="rounded-md border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary"
                >
                  Chọn tất cả GVHD Chính ({primaryIds.length})
                </button>
              )}
              {mentorIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(mentorIds)}
                  className="rounded-md border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink-soft hover:border-primary hover:text-primary"
                >
                  Chọn tất cả Cố vấn ({mentorIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-md border border-hairline bg-card px-2 py-1 text-xs text-ink-muted hover:text-ink"
              >
                Bỏ chọn
              </button>
            </div>
          </div>

          {candidates.length === 0 ? (
            <p className="rounded-lg border border-hairline bg-canvas/40 p-3 text-xs text-ink-muted">
              Hiện chưa có đồ án nào ở trạng thái Đang thực hiện (ACTIVE) để giao mốc kiểm tra chung.
            </p>
          ) : (
            <ul className="max-h-44 overflow-auto divide-y divide-hairline rounded-lg border border-hairline bg-canvas/30">
              {candidates.map(item => (
                <li key={item.projectId} className="px-3 py-2">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={selectedIds.includes(item.projectId)}
                      onChange={() => toggleProject(item.projectId)}
                    />
                    <span className="min-w-0 flex-1">
                      <strong className="font-semibold text-ink">{item.code}</strong>
                      {' · '}
                      <span className="text-ink-soft">{item.title}</span>
                      <span className="block text-xs text-ink-muted">
                        Nhóm: {item.teamName} · {item.isPrimary ? 'GVHD Chính' : 'Cố vấn chuyên ngành'}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        <label className="block space-y-1 text-xs font-semibold text-ink">
          <span>Tiêu đề mốc kiểm tra *</span>
          <input
            type="text"
            required
            maxLength={250}
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Ví dụ: Kiểm tra sơ đồ kiến trúc & kịch bản Demo Tuần 7"
            className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
          />
        </label>

        <label className="block space-y-1 text-xs font-semibold text-ink">
          <span>Hướng dẫn & yêu cầu đầu ra *</span>
          <textarea
            required
            rows={4}
            maxLength={3000}
            value={instructions}
            onChange={e => setInstructions(e.target.value)}
            placeholder="Mô tả rõ các hạng mục cần nhóm chuẩn bị trước hạn chót…"
            className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-semibold text-ink">
            <span>Hạn chót (tùy chọn)</span>
            <input
              type="datetime-local"
              value={dueAt}
              onChange={e => setDueAt(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
            />
          </label>

          <label className="flex items-center gap-2 self-end rounded-lg border border-hairline bg-canvas/40 px-3 py-2.5 text-xs font-medium text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={requireAttachment}
              onChange={e => setRequireAttachment(e.target.checked)}
            />
            <span>Bắt buộc nhóm đính kèm tệp minh chứng khi nộp</span>
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="submit" disabled={busy || selectedIds.length === 0}>
            {busy ? 'Đang gửi…' : `Gửi tới ${selectedIds.length} nhóm`}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
