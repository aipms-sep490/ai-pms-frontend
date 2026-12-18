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

function resolveStripTone(tile: StatTile, isHero: boolean): 'primary' | 'success' | 'warning' | 'danger' | undefined {
  if (tile.tone === 'danger') return 'danger'
  if (tile.tone === 'warning') return 'warning'
  if (tile.tone === 'success') return 'success'
  if (isHero) return 'primary'
  return undefined
}

export function StatTileRow({ tiles }: { tiles: readonly StatTile[] }) {
  if (tiles.length === 0) return null
  const visible = tiles.slice(0, 4)
  const heroIndex = visible.findIndex((tile) => tile.hero)
  const colMod = `ws-metric-strip--${visible.length}`

  return (
    <ul className={`ws-metric-strip ${colMod} ws-metric-strip--unified`} aria-label="Chỉ số tổng quan">
      {visible.map((tile, index) => {
        const hero = index === heroIndex
        const tone: BadgeTone = tile.tone ?? 'info'
        const stripTone = resolveStripTone(tile, hero)
        const isInteractive = typeof tile.onClick === 'function'
        const cleanCaption = compactStatCaption(tile.caption)
        const formattedValue = tile.value === null
          ? '—'
          : typeof tile.value === 'string'
            ? tile.value
            : tile.value.toLocaleString('vi-VN')
        const isLongValue = typeof tile.value === 'string' && tile.value.length > 8

        return (
          <li
            key={`${tile.label}-${index}`}
            data-hero={hero || undefined}
            data-active={tile.active || undefined}
            data-tone={stripTone}
            data-interactive={isInteractive || undefined}
            className={`ws-metric-strip__item ${isInteractive ? 'ws-metric-strip__item--interactive' : ''} ${tile.active ? 'is-active' : ''}`.trim()}
            onClick={tile.onClick}
            role={isInteractive ? 'button' : undefined}
            tabIndex={isInteractive ? 0 : undefined}
            aria-pressed={isInteractive ? Boolean(tile.active) : undefined}
            onKeyDown={isInteractive ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tile.onClick?.() } } : undefined}
          >
            <div className="ws-metric-strip__head">
              <span className="ws-metric-strip__label-wrap">
                <span
                  aria-hidden="true"
                  className={`material-symbols-outlined ws-metric-strip__icon ${hero ? 'is-hero' : ''}`}
                >
                  {tile.icon}
                </span>
                <span className="ws-metric-strip__label">{tile.label}</span>
              </span>
              {tile.badge && (
                <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-semibold leading-tight whitespace-nowrap ${badgeToneClass[tone]}`}>
                  {tile.badge}
                </span>
              )}
            </div>

            <strong
              className={`ws-metric-strip__value ${isLongValue ? 'ws-metric-strip__value--compact' : ''}`.trim()}
              title={isLongValue ? formattedValue : undefined}
            >
              {formattedValue}
            </strong>

            {(cleanCaption || tile.value === null) && (
              <p className="ws-metric-strip__sub" title={cleanCaption ?? undefined}>
                {cleanCaption ?? 'Chưa có dữ liệu trong phạm vi hiện tại.'}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
