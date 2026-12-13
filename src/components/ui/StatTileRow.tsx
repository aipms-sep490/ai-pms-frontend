import { badgeToneClass, type BadgeTone } from './status-badge-tone'
import { compactStatCaption } from '../../shared/v5-terminology'

export type StatTile = {
  icon: string
  label: string
  value: number | string | null
  caption?: string
  badge?: string
  tone?: BadgeTone
  hero?: boolean
  onClick?: () => void
  active?: boolean
}

const toneValueText: Record<BadgeTone, string> = {
  info: 'text-ink',
  success: 'text-ink',
  warning: 'text-ink',
  danger: 'text-status-error-text',
  neutral: 'text-ink',
}

export function StatTileRow({ tiles }: { tiles: readonly StatTile[] }) {
  if (tiles.length === 0) return null
  const visible = tiles.slice(0, 4)
  const heroIndex = visible.findIndex((tile) => tile.hero)

  const gridCols = visible.length === 1
    ? 'grid-cols-1'
    : visible.length === 2
      ? 'sm:grid-cols-2'
      : visible.length === 3
        ? 'sm:grid-cols-3'
        : 'sm:grid-cols-2 lg:grid-cols-4'

  return (
    <ul className={`grid items-stretch gap-3 ${gridCols}`} aria-label="Chỉ số tổng quan">
      {visible.map((tile, index) => {
        const hero = index === heroIndex
        const tone: BadgeTone = tile.tone ?? 'info'
        const isInteractive = typeof tile.onClick === 'function'
        const cleanCaption = compactStatCaption(tile.caption)
        const activeClass = tile.active
          ? (hero ? 'ring-2 ring-primary/35' : 'border-primary bg-primary-subtle/40')
          : ''
        const interactiveClass = isInteractive
          ? 'cursor-pointer transition-colors duration-150 hover:border-primary/50 text-left w-full'
          : ''

        const surfaceClass = hero
          ? 'border-primary bg-primary text-white'
          : 'border-hairline bg-card text-ink'

        const valueTextClass = hero ? 'text-white' : toneValueText[tone]

        return (
          <li
            key={`${tile.label}-${index}`}
            data-hero={hero || undefined}
            data-active={tile.active || undefined}
            className={`flex h-full min-w-0 flex-col justify-between gap-2 rounded-xl border p-4 ${surfaceClass} ${activeClass} ${interactiveClass}`.trim()}
            onClick={tile.onClick}
            role={isInteractive ? 'button' : undefined}
            tabIndex={isInteractive ? 0 : undefined}
            aria-pressed={isInteractive ? Boolean(tile.active) : undefined}
            onKeyDown={isInteractive ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tile.onClick?.() } } : undefined}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`block text-xs font-semibold leading-snug ${hero ? 'text-white/90' : 'text-ink-muted'}`}>
                {tile.label}
              </span>
              {tile.badge ? (
                <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-semibold leading-tight whitespace-nowrap ${hero ? 'border-white/30 bg-white/15 text-white' : badgeToneClass[tone]}`}>
                  {tile.badge}
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className={`material-symbols-outlined shrink-0 text-[18px] ${hero ? 'text-white/85' : 'text-ink-muted'}`}
                >
                  {tile.icon}
                </span>
              )}
            </div>

            <strong
              className={`block font-heading font-bold leading-tight tabular-nums ${
                typeof tile.value === 'string' && tile.value.length > 8
                  ? 'text-xl break-words'
                  : 'text-2xl'
              } ${valueTextClass}`}
            >
              {tile.value === null ? '—' : typeof tile.value === 'string' ? tile.value : tile.value.toLocaleString('vi-VN')}
            </strong>

            {(cleanCaption || tile.value === null) && (
              <p className={`text-xs leading-snug ${hero ? 'text-white/85' : 'text-ink-muted'}`}>
                {cleanCaption ?? 'Chưa có dữ liệu trong phạm vi hiện tại.'}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
