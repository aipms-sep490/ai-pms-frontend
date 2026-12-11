import { useContext, useEffect, useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { AcademicWorkflowContext } from '../../../app/context'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { upsertExternalPortal, type ExternalPortalConfigDto } from '../../../services/api/external-portals.api'

const DEFAULT_PORTAL_URLS: Record<'FLM' | 'EDUNEXT' | 'FAP', string> = {
  FLM: 'https://flm.fpt.edu.vn',
  EDUNEXT: 'https://fu-edunext.fpt.edu.vn',
  FAP: 'https://fap.fpt.edu.vn',
}

export function DepartmentAcademicSetupPage() {
  const workflow = useContext(AcademicWorkflowContext)
  const semesters = workflow?.academic?.currentSemesters ?? []
  const selectedSemesterId = workflow?.academic?.selectedSemester?.id ?? semesters[0]?.id ?? null
  const departments = workflow?.academic?.departments ?? []
  const majors = workflow?.academic?.majors ?? []

  const [semesterId, setSemesterId] = useState(selectedSemesterId ? String(selectedSemesterId) : '')
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ? String(departments[0].id) : '')
  const [majorId, setMajorId] = useState('')
  const [portalType, setPortalType] = useState<'FLM' | 'EDUNEXT' | 'FAP'>('FLM')
  const [url, setUrl] = useState(DEFAULT_PORTAL_URLS.FLM)
  const [label, setLabel] = useState('')
  const [lastSaved, setLastSaved] = useState<ExternalPortalConfigDto | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (!semesterId && selectedSemesterId) {
      setSemesterId(String(selectedSemesterId))
    }
  }, [semesterId, selectedSemesterId])

  useEffect(() => {
    if (!departmentId && departments[0]?.id) {
      setDepartmentId(String(departments[0].id))
    }
  }, [departmentId, departments])

  async function handleSavePortal(e: React.FormEvent) {
    e.preventDefault()
    if (!semesterId.trim() || !url.trim().startsWith('https://')) {
      setFeedback({ tone: 'error', text: 'Vui lòng chọn học kỳ và nhập đường dẫn hợp lệ bắt đầu bằng https://.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const saved = await upsertExternalPortal({
        academicSemesterId: Number(semesterId),
        departmentId: departmentId.trim() ? Number(departmentId) : null,
        majorId: majorId.trim() ? Number(majorId) : null,
        portalType,
        url: url.trim(),
        label: label.trim() || null,
        concurrencyToken:
          lastSaved && lastSaved.portalType === portalType && lastSaved.academicSemesterId === Number(semesterId)
            ? lastSaved.concurrencyToken
            : null,
      })
      setLastSaved(saved)
      setFeedback({ tone: 'success', text: `Đã lưu cấu hình cổng ${portalType} thành công.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể lưu cấu hình cổng trường.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Thiết lập Học vụ Kỳ & Cổng FPTU"
      eyebrow="AI-PMS V5.2 · Học vụ Khoa"
      description="Cấu hình cửa sổ học kỳ, 3 Chặng + Mốc 4, sinh chu kỳ báo cáo tuần, danh mục phòng, tiêu chí tham khảo và đường dẫn cổng FLM / EduNext / FAP."
    >
      <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
        <h2 className="text-base font-bold text-ink">Cấu hình đường dẫn Cổng Trường (FLM · EduNext · FAP)</h2>
        <p className="text-sm text-ink-muted">
          Biểu mẫu chuẩn do Trường đăng trên <strong>FLM</strong>; Khoa chỉ đăng <strong>Tài liệu gợi ý tham khảo</strong>. Khi đồ án kích hoạt hoặc mở Chặng 1–3, hệ thống tự động gửi kèm đường dẫn FLM tương ứng.
        </p>

        {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}

        <form onSubmit={handleSavePortal} className="grid gap-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="grid gap-1 text-sm font-medium text-ink">
              Học kỳ áp dụng
              {semesters.length > 0 ? (
                <select
                  value={semesterId}
                  onChange={(e) => setSemesterId(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  required
                >
                  <option value="">— Chọn học kỳ —</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={1}
                  value={semesterId}
                  onChange={(e) => setSemesterId(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="Nhập mã số học kỳ (VD: 60004)"
                  required
                />
              )}
            </label>

            <label className="grid gap-1 text-sm font-medium text-ink">
              Loại cổng trường
              <select
                value={portalType}
                onChange={(e) => {
                  const v = e.target.value as 'FLM' | 'EDUNEXT' | 'FAP'
                  setPortalType(v)
                  setUrl(DEFAULT_PORTAL_URLS[v])
                }}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              >
                <option value="FLM">FLM — Biểu mẫu chuẩn</option>
                <option value="EDUNEXT">EduNext — Cổng nộp bản cuối</option>
                <option value="FAP">FAP — Cổng kết quả tốt nghiệp</option>
              </select>
            </label>
          </div>

          {(departments.length > 0 || majors.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {departments.length > 0 && (
                <label className="grid gap-1 text-sm font-medium text-ink">
                  Phạm vi Khoa (tùy chọn)
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  >
                    <option value="">Toàn trường / Mặc định theo Khoa hiện tại</option>
                    {departments.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {majors.length > 0 && (
                <label className="grid gap-1 text-sm font-medium text-ink">
                  Phạm vi Chuyên ngành (tùy chọn)
                  <select
                    value={majorId}
                    onChange={(e) => setMajorId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  >
                    <option value="">Áp dụng chung toàn Khoa</option>
                    {majors.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.code} — {m.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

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

        {lastSaved && (
          <div className="rounded-lg border border-hairline bg-canvas p-4 text-xs text-ink-soft space-y-1">
            <p className="font-semibold text-ink">Cấu hình vừa cập nhật</p>
            <p>
              Cổng <strong>{lastSaved.portalType}</strong>: <a href={lastSaved.url} target="_blank" rel="noopener noreferrer" className="text-primary underline">{lastSaved.url}</a>
              {lastSaved.label ? ` (${lastSaved.label})` : ''}
            </p>
            <p className="text-ink-muted">Cập nhật lúc: {new Date(lastSaved.updatedAt).toLocaleString('vi-VN')}</p>
          </div>
        )}
      </section>
    </WorkspacePage>
  )
}
