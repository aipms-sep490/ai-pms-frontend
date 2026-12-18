import { useId, useMemo, useState } from 'react'
import type { SprintBurndownDto, SprintBurndownPointDto } from '../../../types/backend'
import { formatVnDayMonth, formatVnShortDate } from '../task-display-utils'

interface SprintBurndownChartProps {
  burndown: SprintBurndownDto | null
  points: { total: number; done: number; count: number }
  doneTaskCount: number
  sprintStatus?: string
}

const CHART_W = 600
const CHART_H = 186
const PAD_LEFT = 46
const PAD_RIGHT = 24
const PAD_TOP = 24
const PAD_BOTTOM = 32
const PLOT_W = CHART_W - PAD_LEFT - PAD_RIGHT
const PLOT_H = CHART_H - PAD_TOP - PAD_BOTTOM

const safeNum = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export function SprintBurndownChart({
  burndown,
  points,
  doneTaskCount,
  sprintStatus,
}: SprintBurndownChartProps) {
  const gradId = useId().replace(/:/g, '')
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const dailyPoints = useMemo<SprintBurndownPointDto[]>(
    () =>
      (burndown?.points ?? []).map(pt => ({
        ...pt,
        scopePoints: safeNum(pt.scopePoints, points.total),
        remainingPoints: safeNum(pt.remainingPoints, 0),
        unestimatedTasks: safeNum(pt.unestimatedTasks, 0),
      })),
    [burndown, points.total],
  )
  const latest = dailyPoints.length > 0 ? dailyPoints[dailyPoints.length - 1] : null

  const scopePoints = latest ? Math.max(safeNum(latest.scopePoints, points.total), points.total) : points.total
  const remainingPoints = latest
    ? safeNum(latest.remainingPoints, Math.max(0, points.total - points.done))
    : Math.max(0, points.total - points.done)
  const completedPoints = Math.max(0, scopePoints - remainingPoints)
  const progressPct = scopePoints > 0
    ? Math.min(100, Math.round((completedPoints / scopePoints) * 100))
    : points.count > 0
      ? Math.min(100, Math.round((doneTaskCount / points.count) * 100))
      : 0
  const unestimatedTasks = latest?.unestimatedTasks ?? 0

  const geometry = useMemo(() => {
    if (dailyPoints.length === 0) return null
    const maxVal = Math.max(
      1,
      ...dailyPoints.map(p => Math.max(p.scopePoints, p.remainingPoints)),
    )
    const count = dailyPoints.length
    const xAt = (idx: number) =>
      count === 1
        ? PAD_LEFT + PLOT_W / 2
        : PAD_LEFT + (idx / (count - 1)) * PLOT_W
    const yAt = (val: number) =>
      PAD_TOP + PLOT_H - (Math.max(0, Math.min(maxVal, val)) / maxVal) * PLOT_H

    const coords = dailyPoints.map((pt, idx) => ({
      ...pt,
      idx,
      x: xAt(idx),
      y: yAt(pt.remainingPoints),
      dateShort: formatVnDayMonth(pt.at),
      dateFull: formatVnShortDate(pt.at),
    }))

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ')

    const baselineY = PAD_TOP + PLOT_H
    const areaPath =
      coords.length === 1
        ? ''
        : `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`

    const idealStartY = yAt(dailyPoints[0].scopePoints || maxVal)
    const idealEndY = yAt(0)
    const idealX1 = coords[0].x
    const idealX2 = coords.length === 1 ? PAD_LEFT + PLOT_W : coords[coords.length - 1].x

    // Choose evenly spaced X-axis labels (max 6) so date ticks never collide
    const maxTicks = 6
    const tickIndices = new Set<number>()
    if (count <= maxTicks) {
      for (let i = 0; i < count; i++) tickIndices.add(i)
    } else {
      tickIndices.add(0)
      tickIndices.add(count - 1)
      const step = (count - 1) / (maxTicks - 1)
      for (let k = 1; k < maxTicks - 1; k++) {
        tickIndices.add(Math.round(k * step))
      }
    }

    const midVal = Math.round(maxVal / 2)
    const yTicks = [
      { value: maxVal, y: yAt(maxVal) },
      ...(midVal > 0 && midVal < maxVal ? [{ value: midVal, y: yAt(midVal) }] : []),
      { value: 0, y: yAt(0) },
    ]

    return {
      coords,
      linePath,
      areaPath,
      idealX1,
      idealStartY,
      idealX2,
      idealEndY,
      tickIndices,
      yTicks,
      baselineY,
    }
  }, [dailyPoints])

  const activeCoord =
    geometry && geometry.coords.length > 0
      ? geometry.coords[
          hoveredIdx !== null && hoveredIdx < geometry.coords.length
            ? hoveredIdx
            : geometry.coords.length - 1
        ]
      : null

  return (
    <div className="sp-burndown-panel">
      <div className="sp-burndown-top">
        <div className="sp-burndown-heading">
          <h3>Biểu đồ tiến độ hoàn thành theo ngày</h3>
          <p>Theo dõi khối lượng điểm còn lại qua từng ngày trong đợt.</p>
        </div>

        {activeCoord && (
          <div className="sp-burndown-readout" aria-live="polite">
            <span className="sp-burndown-readout__dot" aria-hidden="true" />
            <span className="sp-burndown-readout__date">{activeCoord.dateFull}</span>
            <span aria-hidden="true">·</span>
            <strong>Còn {activeCoord.remainingPoints}/{activeCoord.scopePoints}đ</strong>
          </div>
        )}
      </div>

      {/* 3-stat progress summary + smooth horizontal progress bar */}
      <div className="sp-burndown-summary">
        <div className="sp-burndown-metrics">
          <div className="sp-burndown-metric">
            <span className="sp-burndown-metric__label">Tổng khối lượng</span>
            <strong className="sp-burndown-metric__val">{scopePoints}đ</strong>
          </div>
          <div className="sp-burndown-metric sp-burndown-metric--done">
            <span className="sp-burndown-metric__label">Đã hoàn thành</span>
            <strong className="sp-burndown-metric__val">
              {completedPoints}đ <span>({progressPct}%)</span>
            </strong>
          </div>
          <div className="sp-burndown-metric sp-burndown-metric--rem">
            <span className="sp-burndown-metric__label">Còn lại</span>
            <strong className="sp-burndown-metric__val">{remainingPoints}đ</strong>
          </div>
          <div className="sp-burndown-metric sp-burndown-metric--count">
            <span className="sp-burndown-metric__label">Công việc</span>
            <strong className="sp-burndown-metric__val">
              {doneTaskCount}/{points.count} xong
            </strong>
          </div>
        </div>

        <div className="sp-progress-wrap">
          <div
            className="sp-progress-track"
            role="progressbar"
            aria-label="Tiến độ hoàn thành khối lượng đợt hiện tại"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
          >
            <span className="sp-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
          {unestimatedTasks > 0 && (
            <span className="sp-unestimated-note">
              {unestimatedTasks} việc chưa ước lượng điểm
            </span>
          )}
          {sprintStatus === 'COMPLETED' && (
            <span className="sp-unestimated-note">Đợt đã hoàn tất</span>
          )}
        </div>
      </div>

      {/* Responsive SVG Daily Remaining-Points Chart */}
      {geometry ? (
        <div className="sp-chart-frame">
          <svg
            className="sp-burndown-svg"
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            role="img"
            aria-label={`Biểu đồ tiến độ hoàn thành theo ngày: còn ${remainingPoints} trên tổng ${scopePoints} điểm khối lượng`}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id={`sp-area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.2" />
                <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal gridlines & Y-axis labels */}
            {geometry.yTicks.map(tick => (
              <g key={tick.value}>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_W - PAD_RIGHT}
                  y1={tick.y}
                  y2={tick.y}
                  className={tick.value === 0 ? 'sp-chart-axis' : 'sp-chart-grid'}
                />
                <text
                  x={PAD_LEFT - 8}
                  y={tick.y + 4}
                  textAnchor="end"
                  className="sp-chart-tick"
                >
                  {tick.value}đ
                </text>
              </g>
            ))}

            {/* Ideal burndown guide line */}
            {geometry.coords.length > 1 && (
              <line
                x1={geometry.idealX1}
                y1={geometry.idealStartY}
                x2={geometry.idealX2}
                y2={geometry.idealEndY}
                className="sp-chart-ideal"
              />
            )}

            {/* Area fill under actual remaining curve */}
            {geometry.areaPath && (
              <path
                d={geometry.areaPath}
                fill={`url(#sp-area-${gradId})`}
              />
            )}

            {/* Actual remaining points curve */}
            {geometry.coords.length > 1 && (
              <path
                d={geometry.linePath}
                fill="none"
                className="sp-chart-line"
              />
            )}

            {/* Data points & interactive hover markers */}
            {geometry.coords.map((coord, idx) => {
              const isActive = activeCoord?.idx === idx
              const showValueLabel =
                isActive ||
                geometry.coords.length <= 6 ||
                idx === 0 ||
                idx === geometry.coords.length - 1
              return (
                <g
                  key={coord.at}
                  className="sp-chart-point-group"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  tabIndex={0}
                  role="button"
                  aria-label={`Ngày ${coord.dateFull}: còn ${coord.remainingPoints} trên ${coord.scopePoints} điểm`}
                >
                  {isActive && (
                    <line
                      x1={coord.x}
                      x2={coord.x}
                      y1={PAD_TOP}
                      y2={geometry.baselineY}
                      className="sp-chart-crosshair"
                    />
                  )}
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r={14}
                    className="sp-chart-hit"
                  />
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r={isActive ? 5.5 : 4}
                    className={`sp-chart-dot ${isActive ? 'is-active' : ''}`}
                  />
                  {showValueLabel && (
                    <text
                      x={coord.x}
                      y={Math.max(13, coord.y - 10)}
                      textAnchor={
                        idx === 0 && geometry.coords.length > 1
                          ? 'start'
                          : idx === geometry.coords.length - 1 && geometry.coords.length > 1
                            ? 'end'
                            : 'middle'
                      }
                      className={`sp-chart-val ${isActive ? 'is-active' : ''}`}
                    >
                      {coord.remainingPoints}đ
                    </text>
                  )}
                </g>
              )
            })}

            {/* X-axis date ticks */}
            {geometry.coords.map((coord, idx) =>
              geometry.tickIndices.has(idx) ? (
                <text
                  key={`x-${coord.at}`}
                  x={coord.x}
                  y={CHART_H - 8}
                  textAnchor={
                    idx === 0 && geometry.coords.length > 1
                      ? 'start'
                      : idx === geometry.coords.length - 1 && geometry.coords.length > 1
                        ? 'end'
                        : 'middle'
                  }
                  className="sp-chart-tick"
                >
                  {coord.dateShort}
                </text>
              ) : null,
            )}
          </svg>

          <div className="sp-chart-legend" aria-hidden="true">
            <span className="sp-chart-legend__item">
              <span className="sp-chart-legend__swatch sp-chart-legend__swatch--actual" />
              Điểm còn lại thực tế
            </span>
            {geometry.coords.length > 1 && (
              <span className="sp-chart-legend__item">
                <span className="sp-chart-legend__swatch sp-chart-legend__swatch--ideal" />
                Đường mục tiêu lý tưởng
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="sp-burndown-empty">
          Chưa có dữ liệu biến động điểm theo ngày cho đợt thực hiện này.
        </p>
      )}
    </div>
  )
}
