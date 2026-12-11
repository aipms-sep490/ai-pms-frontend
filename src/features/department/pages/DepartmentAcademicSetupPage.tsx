import { useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { upsertExternalPortal } from '../../../services/api/external-portals.api'

export function DepartmentAcademicSetupPage() {
  const [semesterId, setSemesterId] = useState('')
  const [portalType, setPortalType] = useState<'FLM' | 'EDUNEXT' | 'FAP'>('FLM')
  const [url, setUrl] = useState('https://flm.fpt.edu.vn')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)

  async function handleSavePortal(e: React.FormEvent) {
    e.preventDefault()
    if (!semesterId.trim() || !url.startsWith('https://')) {
      setFeedback({ tone: 'danger', text: 'Vui lòng nhập Semester ID và URL hợp lệ bắt đầu bằng https://.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      await upsertExternalPortal({
        academicSemesterId: Number(semesterId),
        portalType,
        url: url.trim(),
        label: label.trim() || null,
      })
      setFeedback({ tone: 'success', text: `Đã lưu cấu hình cổng ${portalType} thành công.` })
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể lưu cấu hình cổng ngoài.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Thiết lập Học vụ Kỳ & Cổng FPTU"
      eyebrow="AI-PMS V5.2 · Học vụ Khoa"
      description="Cấu hình cửa sổ kỳ, 3 Chặng + Mốc 4, sinh chu kỳ báo cáo tuần, danh mục phòng, Rubric tham khảo và link cổng FLM / EduNext / FAP."
    >
      <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
        <h2 className="text-base font-bold text-ink">Cấu hình Link Cổng Trường (FLM · EduNext · FAP)</h2>
        <p className="text-sm text-ink-muted">
          Biểu mẫu chuẩn do Trường đăng trên <strong>FLM</strong>; Khoa chỉ đăng <strong>Tài liệu gợi ý tham khảo</strong>. Khi đồ án kích hoạt hoặc mở Chặng 1–3, hệ thống tự động gửi kèm link FLM.
        </p>
        {feedback && <InlineAlert tone={feedback.tone} title={feedback.tone === 'success' ? 'Đã lưu' : 'Lỗi'}>{feedback.text}</InlineAlert>}
        <form onSubmit={handleSavePortal} className="grid gap-4 max-w-xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="grid gap-1 text-sm font-medium text-ink">
              Học kỳ (Semester ID)
              <input
                type="number"
                value={semesterId}
                onChange={(e) => setSemesterId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="VD: 60004"
                required
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-ink">
              Loại cổng
              <select
                value={portalType}
                onChange={(e) => {
                  const v = e.target.value as 'FLM' | 'EDUNEXT' | 'FAP'
                  setPortalType(v)
                  setUrl(v === 'FLM' ? 'https://flm.fpt.edu.vn' : v === 'EDUNEXT' ? 'https://fu-edunext.fpt.edu.vn' : 'https://fap.fpt.edu.vn')
                }}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              >
                <option value="FLM">FLM (Biểu mẫu chuẩn)</option>
                <option value="EDUNEXT">EduNext (Cổng nộp bản cuối)</option>
                <option value="FAP">FAP (Cổng kết quả tốt nghiệp)</option>
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-sm font-medium text-ink">
            Đường dẫn HTTPS
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              required
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink">
            Nhãn hiển thị (tùy chọn)
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              placeholder="VD: Cổng FLM Học kỳ Fall 2026"
            />
          </label>
          <div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Đang lưu…' : 'Lưu cấu hình cổng'}
            </button>
          </div>
        </form>
      </section>
    </WorkspacePage>
  )
}
