import { useState, type FormEvent } from 'react'
import { Button } from '../ui/Button'
import type {
  AnnotationAnchorType,
  AnnotationRectDto,
  AnnotationSeverity,
} from '../../services/api/document-annotations.api'

export interface PendingAnnotationDraft {
  pageNumber: number
  anchorType: AnnotationAnchorType
  rects: AnnotationRectDto[]
  quoteText?: string | null
  anchorClientX: number
  anchorClientY: number
}

export function AnnotationComposerPopover({
  draft,
  busy,
  onCancel,
  onSave,
}: {
  draft: PendingAnnotationDraft
  busy: boolean
  onCancel: () => void
  onSave: (payload: { severity: AnnotationSeverity; commentBody: string }) => Promise<void> | void
}) {
  const [severity, setSeverity] = useState<AnnotationSeverity>('MUST_FIX')
  const [commentBody, setCommentBody] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!commentBody.trim()) return
    void onSave({ severity, commentBody: commentBody.trim() })
  }

  return (
    <div
      role="dialog"
      aria-label="Tạo góp ý trực tiếp trên tài liệu"
      className="rounded-xl border border-primary/35 bg-card p-3.5 shadow-lg space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-ink">
          Trang {draft.pageNumber} · {draft.anchorType === 'TEXT_HIGHLIGHT' ? 'Bôi đen văn bản' : 'Khoanh vùng'}
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Đóng khung tạo góp ý"
          className="text-xs text-ink-muted hover:text-ink"
        >
          ✕
        </button>
      </div>

      {draft.quoteText && (
        <blockquote className="rounded border-l-2 border-primary bg-canvas/60 px-2.5 py-1.5 text-xs italic text-ink-soft line-clamp-3">
          “{draft.quoteText}”
        </blockquote>
      )}

      <form className="space-y-2.5" onSubmit={handleSubmit}>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Mức độ góp ý">
          {(
            [
              { value: 'MUST_FIX', label: 'Bắt buộc sửa', cls: 'border-status-error-border bg-status-error-bg text-status-error-text' },
              { value: 'CLARIFY', label: 'Cần làm rõ', cls: 'border-status-warning-border bg-status-warning-bg text-status-warning-text' },
              { value: 'SUGGESTION', label: 'Đề xuất cải thiện', cls: 'border-primary/30 bg-primary-subtle text-primary' },
            ] as const
          ).map(opt => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={severity === opt.value}
              onClick={() => setSeverity(opt.value)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-all ${
                severity === opt.value ? `${opt.cls} ring-2 ring-primary/30` : 'border-hairline bg-canvas text-ink-muted'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <textarea
          required
          autoFocus
          rows={3}
          maxLength={2000}
          value={commentBody}
          onChange={e => setCommentBody(e.target.value)}
          placeholder="Nhập góp ý cụ thể cần sinh viên chỉnh sửa (lưu dạng Nháp, chưa gửi thông báo lẻ)…"
          className="w-full rounded-lg border border-hairline bg-card px-2.5 py-2 text-xs text-ink"
        />

        <div className="flex items-center justify-end gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={onCancel} disabled={busy}>Hủy</Button>
          <Button type="submit" size="sm" disabled={busy || !commentBody.trim()}>
            {busy ? 'Đang lưu…' : 'Lưu vào danh sách nháp'}
          </Button>
        </div>
      </form>
    </div>
  )
}
