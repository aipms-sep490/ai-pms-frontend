import { useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { listStageReviewSessions, publishStageReviewSession, type StageReviewSessionDto } from '../../../services/api/stage-reviews.api'
import { updateDefenseEligibility } from '../../../services/api/external-portals.api'

export function DepartmentStageReviewsPage() {
  const [projectId, setProjectId] = useState('')
  const [sessions, setSessions] = useState<StageReviewSessionDto[]>([])
  const [eligibility, setEligibility] = useState<'ELIGIBLE' | 'NOT_ELIGIBLE' | 'SECOND_DEFENSE'>('ELIGIBLE')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)

  async function loadSessions() {
    if (!projectId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const data = await listStageReviewSessions(Number(projectId))
      setSessions(data)
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể tải lịch Review Chặng 1–3.' })
    } finally {
      setBusy(false)
    }
  }

  async function handlePublish(sessionId: number) {
    setBusy(true)
    try {
      await publishStageReviewSession(sessionId)
      setFeedback({ tone: 'success', text: `Đã công bố lịch phiên Review #${sessionId}.` })
      await loadSessions()
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể công bố phiên Review.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleUpdateEligibility(e: React.FormEvent) {
    e.preventDefault()
    if (!projectId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      await updateDefenseEligibility(Number(projectId), eligibility, note.trim() || null)
      setFeedback({ tone: 'success', text: `Đã chốt điều kiện bảo vệ đồ án #${projectId}: ${eligibility}.` })
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể cập nhật điều kiện bảo vệ.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Lịch Review Chặng 1–3 & Điều kiện Bảo vệ"
      eyebrow="AI-PMS V5.2 · Thẩm định Chặng"
      description="Xếp lịch Review Online/Offline thống nhất cho Chặng 1, Chặng 2, Chặng 3 (0 trùng giờ, chỉ nhận xét & Đạt/Cần chỉnh sửa) và chốt điều kiện bảo vệ sau Chặng 3."
    >
      {feedback && <InlineAlert tone={feedback.tone} title={feedback.tone === 'success' ? 'Thành công' : 'Lỗi'}>{feedback.text}</InlineAlert>}

      <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-medium text-ink">
            Project ID
            <input
              type="number"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              placeholder="VD: 110020"
            />
          </label>
          <button
            type="button"
            onClick={() => void loadSessions()}
            disabled={busy || !projectId.trim()}
            className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            Tải lịch Chặng 1–3
          </button>
        </div>

        {sessions.length > 0 ? (
          <div className="space-y-2">
            {sessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline p-4">
                <div>
                  <p className="font-semibold text-ink">
                    Chặng {s.sequence} ({s.gateCode}) · {s.mode}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {new Date(s.scheduledStartAt).toLocaleString('vi-VN')} → {new Date(s.scheduledEndAt).toLocaleString('vi-VN')}
                    {s.roomCode ? ` · Phòng ${s.roomCode}` : ''}
                    {s.meetingUrl ? ` · ${s.meetingUrl}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={s.status === 'PUBLISHED' ? 'success' : 'neutral'}>{s.status}</StatusBadge>
                  {s.status !== 'PUBLISHED' && (
                    <button
                      type="button"
                      onClick={() => void handlePublish(s.id)}
                      className="min-h-9 rounded-lg border border-hairline px-3 text-xs font-semibold text-primary"
                    >
                      Công bố lịch
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">Chưa có phiên Review Chặng 1–3 nào được tải.</p>
        )}
      </section>

      <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
        <h2 className="text-base font-bold text-ink">Chốt Điều kiện Bảo vệ sau Chặng 3</h2>
        <form onSubmit={handleUpdateEligibility} className="grid gap-4 max-w-xl">
          <label className="grid gap-1 text-sm font-medium text-ink">
            Trạng thái đủ điều kiện bảo vệ
            <select
              value={eligibility}
              onChange={(e) => setEligibility(e.target.value as 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'SECOND_DEFENSE')}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
            >
              <option value="ELIGIBLE">ELIGIBLE — Đủ điều kiện bảo vệ đợt chính</option>
              <option value="SECOND_DEFENSE">SECOND_DEFENSE — Bảo vệ đợt 2</option>
              <option value="NOT_ELIGIBLE">NOT_ELIGIBLE — Không đủ điều kiện bảo vệ</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink">
            Ghi chú quyết định
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              placeholder="Ghi chú biên bản Chặng 3..."
            />
          </label>
          <div>
            <button
              type="submit"
              disabled={busy || !projectId.trim()}
              className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
            >
              Cập nhật điều kiện bảo vệ
            </button>
          </div>
        </form>
      </section>
    </WorkspacePage>
  )
}
