import { useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { httpPost } from '../../../services/http/http-client'

type ActiveTab = 'import' | 'orphan' | 'roster'

export function DepartmentStudentsUnifiedPage() {
  const [tab, setTab] = useState<ActiveTab>('import')
  const [teamId, setTeamId] = useState('')
  const [studentUserId, setStudentUserId] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)

  async function handleAssignOrphan(e: React.FormEvent) {
    e.preventDefault()
    if (!teamId.trim() || !studentUserId.trim() || reason.trim().length < 5) {
      setMessage({ tone: 'danger', text: 'Vui lòng nhập Team ID, Student User ID và lý do ghép nhóm (>= 5 ký tự).' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      await httpPost(`/departments/teams/${Number(teamId)}/assign-orphan-student`, {
        studentUserId: Number(studentUserId),
        reason: reason.trim(),
      })
      setMessage({ tone: 'success', text: `Đã ghép sinh viên #${studentUserId} vào nhóm #${teamId} thành công.` })
      setStudentUserId('')
      setReason('')
    } catch (err) {
      setMessage({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể ghép sinh viên lẻ vào nhóm.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Quản lý Sinh viên & Đội nhóm Khoa"
      eyebrow="AI-PMS V5.2 · Học vụ Khoa"
      description="Import danh sách SV từ FAP (auto-VERIFIED trong phạm vi Khoa), ghép SV lẻ sau hạn đăng ký N1 và xuất Roster liên ngành."
    >
      <div className="flex flex-wrap gap-2 border-b border-hairline pb-3">
        <button
          type="button"
          onClick={() => setTab('import')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'import' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Import SV từ FAP
        </button>
        <button
          type="button"
          onClick={() => setTab('orphan')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'orphan' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Ghép SV lẻ sau hạn N1
        </button>
        <button
          type="button"
          onClick={() => setTab('roster')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'roster' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Roster Liên ngành 2 Khoa
        </button>
      </div>

      {tab === 'import' && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Import Excel Sinh viên thuộc Khoa</h2>
            <StatusBadge tone="success">Khoa tự nhập · Scope Isolation</StatusBadge>
          </div>
          <InlineAlert tone="info" title="Phạm vi bảo mật Khoa">
            Giáo vụ Khoa được phép Import trực tiếp file Excel sinh viên từ FAP cho các chuyên ngành thuộc Khoa mình (API{' '}
            <code>POST /api/v1/users/student-import/preview</code> &amp; <code>/commit</code>). Hệ thống tự chặn (<code>403 SCOPE_ACCESS_DENIED</code>) nếu chọn ngành thuộc Khoa khác.
          </InlineAlert>
        </section>
      )}

      {tab === 'orphan' && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
          <h2 className="text-base font-bold text-ink">Van ghép Sinh viên lẻ sau hạn đăng ký (N1)</h2>
          <p className="text-sm text-ink-muted">
            Cho phép Khoa ghép sinh viên đã xác minh học vụ (<code>VERIFIED</code>) vào nhóm chưa nộp đề cương sau khi cửa sổ đăng ký đóng. Mọi thao tác đều ghi Audit Log.
          </p>
          {message && <InlineAlert tone={message.tone} title={message.tone === 'success' ? 'Thành công' : 'Lỗi'}>{message.text}</InlineAlert>}
          <form onSubmit={handleAssignOrphan} className="grid gap-4 max-w-xl">
            <label className="grid gap-1 text-sm font-medium text-ink">
              Team ID
              <input
                type="number"
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="VD: 110028"
                required
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-ink">
              Student User ID
              <input
                type="number"
                value={studentUserId}
                onChange={(e) => setStudentUserId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="VD: 130080"
                required
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-ink">
              Lý do ghép nhóm (bắt buộc)
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-20 rounded-lg border border-hairline bg-canvas p-3 text-sm"
                placeholder="Nhập quyết định/lý do ghép sinh viên lẻ sau hạn N1..."
                required
              />
            </label>
            <div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Đang xử lý…' : 'Ghép sinh viên vào nhóm'}
              </button>
            </div>
          </form>
        </section>
      )}

      {tab === 'roster' && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-3">
          <h2 className="text-base font-bold text-ink">Roster &amp; Theo dõi nhóm Liên ngành IT × MKT</h2>
          <p className="text-sm text-ink-muted">
            Cả Khoa Chủ trì (CNTT) và Khoa Phối hợp (Marketing) đều xem được đầy đủ đội hình 2 ngành và xuất file Roster. Tệp chuyên môn ngành khác vẫn được bảo vệ theo Scope Isolation.
          </p>
        </section>
      )}
    </WorkspacePage>
  )
}
