import { useMemo, useState } from 'react'
import { safeLocalizeProjectLabel } from '../task-display-utils'

function displayPickerLabelName(label: { slug: string; name: string; isSystem?: boolean }): string {
  const localized = safeLocalizeProjectLabel(label.slug)
  if (!label.name.trim()) return localized
  if (label.name.trim().toLowerCase() === label.slug.trim().toLowerCase()) {
    return localized !== label.slug ? localized : label.name
  }
  if (label.isSystem && localized !== label.slug) return localized
  return label.name
}

export interface ProjectLabelItem {
  id: number
  slug: string
  name: string
  colorHex: string
  description?: string | null
  isSystem?: boolean
}

interface ProjectLabelPickerProps {
  labels: ProjectLabelItem[]
  selectedSlugs: string[]
  canEditCatalog?: boolean
  onToggle: (slug: string) => void
  onEditCatalog?: () => void
}

export function ProjectLabelPicker({
  labels,
  selectedSlugs,
  canEditCatalog = false,
  onToggle,
  onEditCatalog,
}: ProjectLabelPickerProps) {
  const [query, setQuery] = useState('')
  const selectedSet = useMemo(() => new Set(selectedSlugs), [selectedSlugs])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return labels
    return labels.filter(l => {
      const displayName = displayPickerLabelName(l).toLowerCase()
      return (
        displayName.includes(q)
        || l.name.toLowerCase().includes(q)
        || l.slug.toLowerCase().includes(q)
        || (l.description?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [labels, query])

  const selectedList = filtered.filter(l => selectedSet.has(l.slug))
  const availableList = filtered.filter(l => !selectedSet.has(l.slug))

  return (
    <div className="w-full max-w-72 rounded-xl border border-hairline bg-card p-3 shadow-sm space-y-2.5" aria-label="Chọn nhãn dự án">
      <input
        type="search"
        aria-label="Lọc nhãn"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Tìm nhãn..."
        className="min-h-11 w-full rounded-md border border-line-strong bg-card px-2.5 py-1.5 text-xs text-ink focus:border-primary focus:outline-hidden"
      />

      {selectedList.length > 0 && (
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Đã chọn</div>
          {selectedList.map(label => (
            <label key={label.slug} className="flex min-h-11 items-center gap-2 rounded p-1.5 hover:bg-canvas cursor-pointer text-xs">
              <input type="checkbox" checked onChange={() => onToggle(label.slug)} className="accent-primary" />
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: label.colorHex }} />
              <span className="min-w-0">
                <span className="block font-medium text-ink">{displayPickerLabelName(label)}</span>
                {label.description && <span className="block text-xs text-ink-muted truncate">{label.description}</span>}
              </span>
            </label>
          ))}
        </div>
      )}

      <div className="space-y-1">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Nhãn</div>
        {availableList.map(label => (
          <label key={label.slug} className="flex min-h-11 items-center gap-2 rounded p-1.5 hover:bg-canvas cursor-pointer text-xs">
            <input type="checkbox" checked={false} onChange={() => onToggle(label.slug)} className="accent-primary" />
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: label.colorHex }} />
            <span className="min-w-0">
              <span className="block font-medium text-ink">{label.name}</span>
              {label.description && <span className="block text-xs text-ink-muted truncate">{label.description}</span>}
            </span>
          </label>
        ))}
      </div>

      {canEditCatalog && onEditCatalog && (
        <div className="border-t border-hairline pt-2">
          <button type="button" onClick={onEditCatalog} className="min-h-11 w-full rounded-md px-2 text-left text-xs font-medium text-primary hover:bg-primary-subtle">
            Quản lý nhãn
          </button>
        </div>
      )}
    </div>
  )
}
