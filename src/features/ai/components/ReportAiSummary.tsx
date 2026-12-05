import { useCallback, useState } from 'react'
import { HttpError } from '../../../services/http/http-client'
import { getReportAiSummary, type ReportAiSummary as Summary } from '../ai-api'
import { EvidenceReferences } from './EvidenceReferences'

const SUMMARY_FIELDS: ReadonlyArray<{
  key: keyof Summary['summary']
  label: string
  tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral'
}> = [
  { key: 'completed', label: 'Đã hoàn thành', tone: 'success' },
  { key: 'inProgress', label: 'Đang thực hiện', tone: 'info' },
  { key: 'blockers', label: 'Vướng mắc', tone: 'warning' },
  { key: 'risks', label: 'Rủi ro', tone: 'danger' },
  { key: 'nextActions', label: 'Việc tiếp theo', tone: 'neutral' },
]

export function ReportAiSummary({ projectId, reportId }: { projectId: number; reportId: number }) {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setSummary(await getReportAiSummary(projectId, reportId))
      setError(null)
      setCollapsed(false)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setLoading(false)
    }
  }, [projectId, reportId])

  return (
    <section className="report-panel report-ai-card" aria-labelledby="ai-report-summary">
      <div className="report-ai-head">
        <div className="report-ai-title-row">
          <span className="report-ai-icon" aria-hidden="true">
            <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
          </span>
          <div>
            <h2 id="ai-report-summary">Tóm tắt AI tham khảo</h2>
            <p className="report-ai-sub">Đối chiếu nhanh nội dung &amp; minh chứng. Luôn kiểm tra báo cáo gốc.</p>
          </div>
        </div>
        <div className="report-ai-head-actions">
          <span className="report-ai-badge">AI</span>
          {summary && (
            <button
              type="button"
              className="report-chip-action"
              onClick={() => setCollapsed((value) => !value)}
              aria-expanded={!collapsed}
            >
              {collapsed ? 'Mở rộng' : 'Thu gọn'}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div role="status" className="report-ai-status">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">hourglass_top</span>
          <span>Đang tạo tóm tắt từ dữ liệu hệ thống…</span>
        </div>
      ) : error ? (
        <div role="alert" className="report-ai-error">
          <p>{error}</p>
          <button type="button" className="report-button report-button--secondary report-btn-compact" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      ) : !summary ? (
        <div className="report-ai-cta-box">
          <button
            type="button"
            className="report-button report-button--secondary report-ai-trigger"
            onClick={() => void load()}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">auto_awesome</span>
            <span>Tạo tóm tắt AI</span>
          </button>
        </div>
      ) : collapsed ? (
        <div className="report-ai-collapsed-bar">
          <span>Đã có tóm tắt ({summary.evidence.length} chứng cứ · {formatDate(summary.generatedAt)})</span>
          <button type="button" className="report-chip-action" onClick={() => setCollapsed(false)}>
            Xem chi tiết
          </button>
        </div>
      ) : (
        <div className="report-ai-body">
          <dl className="report-ai-dl">
            {SUMMARY_FIELDS.map(({ key, label, tone }) => {
              const value = summary.summary[key]
              return (
                <div key={label} className={`report-ai-item report-ai-item--${tone}`}>
                  <dt>{label}</dt>
                  <dd>{value || 'Hệ thống chưa có nội dung.'}</dd>
                </div>
              )
            })}
          </dl>

          {summary.limitationNote && (
            <p className="report-ai-limitation">
              <strong>Giới hạn:</strong> {summary.limitationNote}
            </p>
          )}

          <div className="report-ai-evidence">
            <EvidenceReferences items={summary.evidence} heading="Chứng cứ dùng để tạo tóm tắt" />
          </div>

          <div className="report-ai-footer">
            <span>Phạm vi {summary.contextScope} · {summary.evidence.length} chứng cứ · tạo lúc {formatDate(summary.generatedAt)}</span>
            <button
              type="button"
              className="report-chip-action"
              onClick={() => void load()}
            >
              Cập nhật
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

function errorMessage(reason: unknown) {
  if (reason instanceof HttpError) {
    if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn.'
    if (reason.status === 403) return 'Hệ thống không cấp quyền xem tóm tắt AI của báo cáo này.'
    if (reason.status === 404) return 'Không tìm thấy báo cáo hoặc đồ án trong phạm vi hiện tại.'
    if (reason.status === 429) return 'Yêu cầu tóm tắt đang vượt giới hạn. Hãy chờ rồi thử lại.'
  }
  return 'Không thể tạo tóm tắt AI từ hệ thống. Báo cáo gốc vẫn có thể xem được.'
}
