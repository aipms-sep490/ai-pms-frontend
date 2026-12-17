import { useId, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { reviewGateError } from '../utils/review-gate-error'
import { gateStatusLabels } from '../utils/review-gate-labels'
import type { GateStatus } from '../types/review-gates.types'

interface SupervisorGateFollowupPanelProps {
  projectId: string
  projectName: string
  projectCode: string
  currentGateCode: string
  gateTitle: string
  gateStatus: string
  blockerMessage?: string
  isMentor?: boolean
  mentorMajorName?: string | null
  onSendFeedback?: (feedback: string) => Promise<void>
}

export function SupervisorGateFollowupPanel({
  projectName,
  projectCode,
  currentGateCode,
  gateTitle,
  gateStatus,
  blockerMessage,
  isMentor = false,
  mentorMajorName,
  onSendFeedback,
}: SupervisorGateFollowupPanelProps) {
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fieldId = useId()
  const sending = useRef(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (sending.current || !onSendFeedback || !feedback.trim()) return
    try {
      sending.current = true
      setBusy(true)
      setError(null)
      await onSendFeedback(feedback.trim())
      setSubmitted(true)
      setFeedback('')
    } catch (err: unknown) {
      setError(reviewGateError(err))
    } finally {
      setBusy(false)
      sending.current = false
    }
  }

  return (
    <div className="ws-section-flat">
      <div className="ws-section-flat__head">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="ws-page-header__pill border-primary/25 bg-primary-subtle text-primary font-semibold">
            {isMentor
              ? (mentorMajorName ? `Cố vấn chuyên ngành · ${mentorMajorName}` : 'Cố vấn chuyên ngành')
              : 'Giám sát Học vụ (Supervision)'}
          </span>
          <h3 className="ws-section-flat__title truncate">{projectName} ({projectCode})</h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="ws-page-header__pill font-mono text-primary">{currentGateCode}</span>
          <span className="text-xs font-medium text-ink-soft">{gateTitle}</span>
          <span className="ws-page-header__pill border-primary/20 bg-primary-subtle text-primary">
            {gateStatusLabels[gateStatus as GateStatus] ?? 'Chưa xác định'}
          </span>
        </div>
      </div>

      <div className="ws-section-flat__body space-y-3">
        {blockerMessage && (
          <div className="ws-inline-notice border border-status-error-border bg-status-error-bg text-status-error-text">
            <span><strong>Trở ngại hiện tại:</strong> {blockerMessage}</span>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink-soft">
          <span className="material-symbols-outlined mt-0.5 shrink-0 text-[16px] text-primary" aria-hidden="true">info</span>
          <span>
            <strong>Phạm vi vai trò:</strong>{' '}
            {isMentor
              ? 'Cố vấn chuyên ngành theo dõi, góp ý và định hướng các hạng mục thuộc chuyên ngành phụ trách. Kết luận đạt Chặng do Hội đồng phản biện Chặng ghi nhận độc lập.'
              : 'Giảng viên hướng dẫn chính đôn đốc, nhận xét và định hướng hành động cho nhóm sinh viên. Kết luận đạt Chặng do Hội đồng phản biện Chặng ghi nhận độc lập.'}
          </span>
        </div>

        {!onSendFeedback ? (
          <p className="text-xs text-ink-muted">Chế độ chỉ đọc. Mở tiến trình đồ án trong phạm vi hướng dẫn để gửi nhận xét.</p>
        ) : submitted ? (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs font-semibold text-status-success-text">
            <span className="inline-flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
              <span>Đã gửi nhận xét hướng dẫn cho nhóm sinh viên thành công.</span>
            </span>
            <button type="button" onClick={() => setSubmitted(false)} className="min-h-8 px-2 text-primary hover:underline">
              Gửi thêm
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <label htmlFor={fieldId} className="block text-xs font-semibold text-ink-soft">
              Nhận xét hướng dẫn / Gợi ý khắc phục cho nhóm sinh viên:
            </label>
            <textarea
              id={fieldId}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${fieldId}-error` : undefined}
              disabled={busy}
              rows={2}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Ví dụ: Cần rà soát tính nhất quán giữa cơ sở dữ liệu ERD và API contract theo nhận xét của phản biện..."
              className="w-full rounded-lg border border-hairline bg-card p-2.5 text-xs text-ink focus:border-primary focus:outline-hidden"
            />
            {error && <p id={`${fieldId}-error`} role="alert" className="text-xs text-status-error-text">{error}</p>}
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={busy || !feedback.trim()}>
                {busy ? 'Đang gửi...' : 'Gửi nhận xét hướng dẫn'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
