import { useEffect, useRef } from 'react'

interface ContextualBlockerBannerProps {
  code?: string | null
  title: string
  detail: string
  actionLabel?: string
  onAction?: () => void
}

export function ContextualBlockerBanner({ code, title, detail, actionLabel, onAction }: ContextualBlockerBannerProps) {
  return (
    <div role="alert" className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1 text-xs">
        <div className="font-semibold text-status-warning-text">
          {title} {code && <span className="ml-1 rounded border border-status-warning-border bg-card px-1.5 py-0.5 font-mono text-xs text-status-warning-text">{code}</span>}
        </div>
        <p className="text-status-warning-text">{detail}</p>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="min-h-11 rounded-md bg-warning-strong px-3.5 py-2 text-xs font-medium text-white hover:bg-warning-strong-hover"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

export interface ImpactDiffRow {
  label: string
  before: string
  after: string
  highlight?: 'neutral' | 'warning' | 'danger'
}

interface ImpactDiffSheetProps {
  open: boolean
  title: string
  summary: string
  rows: ImpactDiffRow[]
  confirmLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => Promise<void> | void
  onClose: () => void
}

export function ImpactDiffSheet({
  open,
  title,
  summary,
  rows,
  confirmLabel = 'Xác nhận áp dụng',
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: ImpactDiffSheetProps) {
  const sheetRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)
  const busyRef = useRef(busy)

  useEffect(() => {
    onCloseRef.current = onClose
    busyRef.current = busy
  }, [onClose, busy])

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusables = () =>
      sheetRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
    const initial = focusables()
    if (initial && initial.length > 0) initial[0].focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key === 'Tab') {
        const nodes = focusables()
        if (!nodes || nodes.length === 0) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (event.shiftKey) {
          if (document.activeElement === first || !sheetRef.current?.contains(document.activeElement)) {
            event.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !sheetRef.current?.contains(document.activeElement)) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = originalOverflow
      window.removeEventListener('keydown', onKeyDown)
      if (opener?.isConnected) opener.focus()
    }
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[var(--z-index-modal)] flex justify-end">
      <div
        role="presentation"
        aria-hidden="true"
        onClick={() => { if (!busy) onClose() }}
        className="fixed inset-0 bg-brand-navy/45 backdrop-blur-xs"
      />
      <aside
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-full max-w-lg bg-card border-l border-hairline shadow-2xl p-6 flex flex-col justify-between gap-4 overflow-y-auto"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">{title}</h2>
              <p className="text-xs text-ink-muted mt-1">{summary}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-11 min-w-11 rounded px-3 py-1.5 text-xs text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-50"
            >
              Đóng
            </button>
          </div>

          <div className="divide-y divide-hairline rounded-lg border border-hairline bg-canvas/40 text-xs">
            {rows.map(row => (
              <div key={row.label} className="p-3 flex flex-wrap items-center justify-between gap-3">
                <span className="font-medium text-ink">{row.label}</span>
                <span className="text-ink-soft text-right">
                  {row.before && <span className="line-through text-ink-muted mr-2">{row.before}</span>}
                  <strong className={row.highlight === 'danger' ? 'text-status-error-text' : row.highlight === 'warning' ? 'text-status-warning-text' : 'text-status-success-text'}>
                    {row.after}
                  </strong>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-hairline pt-4">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-11 rounded-lg border border-hairline bg-card px-4 py-2 text-xs font-medium text-ink hover:bg-canvas disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={
              danger
                ? 'app-modal__button app-modal__button--danger min-h-11 rounded-lg bg-danger-strong px-4 py-2 text-xs font-semibold text-white hover:bg-danger-strong-hover disabled:opacity-50'
                : 'min-h-11 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50'
            }
          >
            {busy ? 'Đang xử lý…' : confirmLabel}
          </button>
        </div>
      </aside>
    </div>
  )
}
