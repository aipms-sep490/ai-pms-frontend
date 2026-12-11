import { useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import {
  autoSolveCouncilProposals,
  exportCouncilProposalsExcel,
  listCouncilProposals,
  type AutoSolveCouncilsResultDto,
  type CouncilProposalDto,
} from '../../../services/api/council-proposals.api'
import { completeProjectDefense } from '../../../services/api/external-portals.api'

export function DepartmentCouncilProposalsPage() {
  const [tab, setTab] = useState<'councils' | 'archive'>('councils')
  const [semesterId, setSemesterId] = useState('')
  const [proposals, setProposals] = useState<CouncilProposalDto[]>([])
  const [solveResult, setSolveResult] = useState<AutoSolveCouncilsResultDto | null>(null)
  const [completeProjectId, setCompleteProjectId] = useState('')
  const [completeReason, setCompleteReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null)

  async function loadProposals() {
    if (!semesterId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const data = await listCouncilProposals(Number(semesterId))
      setProposals(data)
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể tải danh sách đề xuất Hội đồng.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleAutoSolve() {
    if (!semesterId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await autoSolveCouncilProposals({ academicSemesterId: Number(semesterId) })
      setSolveResult(res)
      setFeedback({
        tone: res.overallStatus === 'CONFLICT_FREE' ? 'success' : 'danger',
        text:
          res.overallStatus === 'CONFLICT_FREE'
            ? `Bộ giải chống trùng lịch hoàn tất: 0 xung đột (${res.proposalsEvaluated} hội đồng, ${res.projectsScheduled} đồ án).`
            : `Phát hiện ${res.conflicts.length} xung đột cần xử lý.`,
      })
      await loadProposals()
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Lỗi khi chạy bộ giải chống trùng lịch.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleExportExcel() {
    if (!semesterId.trim()) return
    setBusy(true)
    try {
      const blob = await exportCouncilProposalsExcel(Number(semesterId))
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `de-xuat-da-hoi-dong-hk-${semesterId}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
      setFeedback({ tone: 'success', text: 'Đã xuất file Excel 3 sheet gửi Phòng Khảo thí.' })
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể xuất file Excel 3 sheet.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleCompleteDefense(e: React.FormEvent) {
    e.preventDefault()
    if (!completeProjectId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await completeProjectDefense(Number(completeProjectId), completeReason.trim() || null)
      setFeedback({ tone: 'success', text: `Đã chuyển đồ án #${res.projectId} từ ${res.previousStatus} → ${res.newStatus}. Có thể Đóng Lưu trữ (ARCHIVED) ngay.` })
      setCompleteProjectId('')
      setCompleteReason('')
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể hoàn tất bảo vệ đồ án.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Đề xuất Đa Hội đồng & Đóng Lưu trữ Cuối kỳ"
      eyebrow="AI-PMS V5.2 · Gửi Phòng Khảo thí"
      description="Lập Đề xuất Đa Hội đồng chống trùng lịch (H1–H6, đệm đổi phòng >= 15 phút), xuất Excel 3 sheet gửi Phòng Khảo thí và hoàn tất/lưu trữ đồ án cuối kỳ."
    >
      <div className="flex flex-wrap gap-2 border-b border-hairline pb-3">
        <button
          type="button"
          onClick={() => setTab('councils')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'councils' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Tab 1 · Đề xuất Đa Hội đồng &amp; Xuất Excel 3 Sheet
        </button>
        <button
          type="button"
          onClick={() => setTab('archive')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'archive' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Tab 2 · Xác nhận thay (Quá hạn) &amp; Đóng Lưu trữ
        </button>
      </div>

      {feedback && <InlineAlert tone={feedback.tone} title="Thông báo">{feedback.text}</InlineAlert>}

      {tab === 'councils' && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm font-medium text-ink">
              Học kỳ (Semester ID)
              <input
                type="number"
                value={semesterId}
                onChange={(e) => setSemesterId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="VD: 60004"
              />
            </label>
            <button
              type="button"
              disabled={busy || !semesterId.trim()}
              onClick={() => void loadProposals()}
              className="min-h-10 rounded-lg border border-hairline px-4 text-sm font-semibold text-ink"
            >
              Tải danh sách
            </button>
            <button
              type="button"
              disabled={busy || !semesterId.trim()}
              onClick={() => void handleAutoSolve()}
              className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white"
            >
              Chạy Bộ giải chống trùng lịch
            </button>
            <button
              type="button"
              disabled={busy || !semesterId.trim()}
              onClick={() => void handleExportExcel()}
              className="min-h-10 rounded-lg border border-hairline px-4 text-sm font-semibold text-primary"
            >
              Xuất Excel 3 Sheet (.xlsx)
            </button>
          </div>

          {solveResult && solveResult.conflicts.length > 0 && (
            <div className="rounded-lg border border-status-error-border bg-status-error-bg p-4 space-y-1 text-sm text-status-error-text">
              <p className="font-bold">Conflict Explainer ({solveResult.conflicts.length} xung đột):</p>
              {solveResult.conflicts.map((c, idx) => (
                <p key={idx}>• [{c.constraintCode}] {c.message}</p>
              ))}
            </div>
          )}

          {proposals.length > 0 ? (
            <div className="space-y-3">
              {proposals.map((p) => (
                <div key={p.id} className="rounded-lg border border-hairline p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-ink">{p.councilCode} — {p.name} ({p.defenseRound})</h3>
                    <StatusBadge tone={p.status === 'CONFLICT_FREE' ? 'success' : p.status === 'HAS_CONFLICTS' ? 'danger' : 'neutral'}>
                      {p.status}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-ink-muted">
                    Thành viên ({p.members.length}): {p.members.map((m) => `${m.fullName} (${m.roleCode})`).join(', ') || 'Chưa đề cử'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Đồ án ({p.projects.length}): {p.projects.map((pr) => pr.projectCode).join(', ') || 'Chưa gán đồ án'}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-muted">Chưa có đề xuất Hội đồng nào cho học kỳ này.</p>
          )}
        </section>
      )}

      {tab === 'archive' && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-4 max-w-xl">
          <h2 className="text-base font-bold text-ink">Hoàn tất Bảo vệ (FINAL_SUBMISSION → COMPLETED)</h2>
          <p className="text-sm text-ink-muted">
            Chuyển đồ án từ <code>FINAL_SUBMISSION</code> sang <code>COMPLETED</code> không cần bảng điểm (V5.2) để Khoa Chủ trì Đóng Lưu trữ (<code>ARCHIVED</code>).
          </p>
          <form onSubmit={handleCompleteDefense} className="grid gap-4">
            <label className="grid gap-1 text-sm font-medium text-ink">
              Project ID
              <input
                type="number"
                value={completeProjectId}
                onChange={(e) => setCompleteProjectId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="VD: 110020"
                required
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-ink">
              Ghi chú / Lý do (bắt buộc nếu đồ án NOT_ELIGIBLE)
              <input
                type="text"
                value={completeReason}
                onChange={(e) => setCompleteReason(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="Hoàn tất bảo vệ đợt chính..."
              />
            </label>
            <div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Hoàn tất bảo vệ (COMPLETED)
              </button>
            </div>
          </form>
        </section>
      )}
    </WorkspacePage>
  )
}
