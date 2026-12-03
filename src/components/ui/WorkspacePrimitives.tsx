import { useEffect, useMemo, useState } from 'react'

interface ContextualBlockerBannerProps {
  code?: string | null
  title: string
  detail: string
  actionLabel?: string
  onAction?: () => void
}

export function ContextualBlockerBanner({ code, title, detail, actionLabel, onAction }: ContextualBlockerBannerProps) {
  return (
    <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1 text-xs">
        <div className="font-semibold text-amber-950">
          {title} {code && <span className="ml-1 rounded bg-amber-200 px-1.5 py-0.5 font-mono text-xs">{code}</span>}
        </div>
        <p className="text-amber-900">{detail}</p>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="rounded-md bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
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
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, busy, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        role="presentation"
        aria-hidden="true"
        onClick={() => { if (!busy) onClose() }}
        className="fixed inset-0 bg-brand-navy/45 backdrop-blur-xs"
      />
      <aside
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
              className="rounded px-2 py-1 text-xs text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-50"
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
            className="min-h-10 rounded-lg border border-hairline bg-card px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-canvas disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={
              danger
                ? 'app-modal__button app-modal__button--danger min-h-10 rounded-lg bg-danger-strong px-4 py-1.5 text-xs font-semibold text-white hover:bg-danger-strong-hover disabled:opacity-50'
                : 'min-h-10 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50'
            }
          >
            {busy ? 'Đang xử lý…' : confirmLabel}
          </button>
        </div>
      </aside>
    </div>
  )
}

export interface CommandPaletteItem {
  id: string
  label: string
  category: string
  targetPath: string
  meta?: string
}

interface CommandPaletteProps {
  items: CommandPaletteItem[]
  onSelect: (item: CommandPaletteItem) => void
}

export function CommandPalette({ items, onSelect }: CommandPaletteProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(prev => !prev)
      } else if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items.slice(0, 12)
    return items.filter(i =>
      i.label.toLowerCase().includes(q)
      || i.category.toLowerCase().includes(q)
      || (i.meta?.toLowerCase().includes(q) ?? false),
    )
  }, [items, query])

  if (!open) return null

  return (
    <div role="dialog" aria-label="Chuyển nhanh Command Palette" className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 pt-24 px-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <input
          type="search"
          autoFocus
          aria-label="Tìm nhanh đồ án hoặc phiếu chấm"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Tìm nhanh đồ án, Gate Review, phiếu chấm (Ctrl/Cmd+K)..."
          className="w-full border-b border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none"
        />
        <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
          {matches.map(item => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onSelect(item)
                }}
                className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2"
              >
                <span className="font-medium text-slate-900">{item.label}</span>
                <span className="text-slate-500">{item.category}{item.meta ? ` · ${item.meta}` : ''}</span>
              </button>
            </li>
          ))}
          {matches.length === 0 && <li className="px-4 py-6 text-center text-slate-500">Không tìm thấy mục phù hợp.</li>}
        </ul>
      </div>
    </div>
  )
}
