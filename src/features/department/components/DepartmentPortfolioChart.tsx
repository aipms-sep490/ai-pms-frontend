import { useMemo, useState } from 'react'
import { EChart, type FusionChartOption } from '../../../components/charts/EChart'
import { Button } from '../../../components/ui/Button'
import type { PortfolioDashboard } from '../../dashboard/api/dashboard-api'
import { projectStatusLabel } from '../../projects/utils/project-status'

type ChartDimension = 'states' | 'majors'

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function readCssToken(token: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallback
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(token).trim()
  return value || fallback
}

function barColorForStatus(status: string, palette: {
  primary: string
  success: string
  warning: string
  danger: string
  muted: string
}): string {
  const normalized = status.replaceAll('_', '').toUpperCase()
  if (normalized === 'ACTIVE' || normalized === 'APPROVED' || normalized === 'COMPLETED') return palette.success
  if (normalized === 'FINALSUBMISSION') return palette.primary
  if (normalized === 'REJECTED') return palette.danger
  if (
    normalized === 'SUBMITTED'
    || normalized === 'UNDERREVIEW'
    || normalized === 'REVISIONREQUIRED'
    || normalized === 'SUPERVISORPENDING'
  ) {
    return palette.warning
  }
  return palette.muted
}

export interface DepartmentPortfolioChartProps {
  summary: PortfolioDashboard['summary'] | null | undefined
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  semesterName?: string | null
}

export function DepartmentPortfolioChart({
  summary,
  loading = false,
  error = null,
  onRetry,
  semesterName,
}: DepartmentPortfolioChartProps) {
  const [selectedDimension, setSelectedDimension] = useState<ChartDimension>('states')

  const stateRows = useMemo(() => {
    const raw = summary?.projectStates ?? []
    return raw
      .filter((item) => Number.isFinite(item.count) && item.count > 0)
      .sort((a, b) => b.count - a.count)
      .map((item) => ({
        key: item.status,
        label: projectStatusLabel(item.status),
        shortLabel: projectStatusLabel(item.status),
        count: item.count,
      }))
  }, [summary?.projectStates])

  const majorRows = useMemo(() => {
    const raw = summary?.majors ?? []
    return raw
      .filter((item) => Number.isFinite(item.projectCount) && item.projectCount > 0)
      .sort((a, b) => b.projectCount - a.projectCount)
      .map((item) => ({
        key: String(item.majorId),
        label: item.code ? `${item.code} — ${item.name}` : item.name,
        shortLabel: item.code || item.name,
        count: item.projectCount,
      }))
  }, [summary?.majors])

  const hasStates = stateRows.length > 0
  const hasMajors = majorRows.length > 0
  const activeDimension: ChartDimension =
    selectedDimension === 'majors' && hasMajors
      ? 'majors'
      : hasStates
        ? 'states'
        : hasMajors
          ? 'majors'
          : 'states'

  const chartOption = useMemo<FusionChartOption | null>(() => {
    const palette = {
      primary: readCssToken('--color-primary', 'steelblue'),
      success: readCssToken('--color-status-success-text', 'seagreen'),
      warning: readCssToken('--color-status-warning-text', 'darkgoldenrod'),
      danger: readCssToken('--color-status-error-text', 'crimson'),
      muted: readCssToken('--color-ink-muted', 'slategray'),
      ink: readCssToken('--color-ink', 'darkslategray'),
      hairline: readCssToken('--color-hairline', 'gainsboro'),
      card: readCssToken('--color-card', 'white'),
    }

    const reducedMotion = prefersReducedMotion()

    if (activeDimension === 'states') {
      if (!stateRows.length) return null
      return {
        animation: !reducedMotion,
        animationDuration: reducedMotion ? 0 : 320,
        grid: {
          left: 12,
          right: 36,
          top: 16,
          bottom: 10,
          outerBoundsMode: 'same',
          outerBoundsContain: 'axisLabel',
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          confine: true,
          renderMode: 'richText',
          backgroundColor: palette.card,
          borderColor: palette.hairline,
          textStyle: { color: palette.ink, fontSize: 12 },
          valueFormatter: (value) => `${Number(value ?? 0)} đồ án`,
        },
        xAxis: {
          type: 'value',
          minInterval: 1,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: palette.hairline, type: 'dashed' } },
          axisLabel: { color: palette.muted, fontSize: 12 },
        },
        yAxis: {
          type: 'category',
          inverse: true,
          data: stateRows.map((row) => row.label),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            color: palette.ink,
            fontSize: 12,
            width: 156,
            overflow: 'truncate',
          },
        },
        series: [
          {
            name: 'Số đồ án',
            type: 'bar',
            barMaxWidth: 22,
            data: stateRows.map((row) => ({
              value: row.count,
              itemStyle: {
                color: barColorForStatus(row.key, palette),
                borderRadius: [0, 8, 8, 0],
              },
            })),
            label: {
              show: true,
              position: 'right',
              color: palette.ink,
              fontSize: 12,
              fontWeight: 600,
            },
          },
        ],
      }
    }

    if (!majorRows.length) return null
    return {
      animation: !reducedMotion,
      animationDuration: reducedMotion ? 0 : 320,
      grid: {
        left: 12,
        right: 36,
        top: 16,
        bottom: 10,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        confine: true,
        renderMode: 'richText',
        backgroundColor: palette.card,
        borderColor: palette.hairline,
        textStyle: { color: palette.ink, fontSize: 12 },
        valueFormatter: (value) => `${Number(value ?? 0)} đồ án`,
      },
      xAxis: {
        type: 'value',
        minInterval: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: palette.hairline, type: 'dashed' } },
        axisLabel: { color: palette.muted, fontSize: 12 },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: majorRows.map((row) => row.label),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: palette.ink,
          fontSize: 12,
          width: 176,
          overflow: 'truncate',
        },
      },
      series: [
        {
          name: 'Số đồ án theo ngành',
          type: 'bar',
          barMaxWidth: 22,
          data: majorRows.map((row) => ({
            value: row.count,
            itemStyle: {
              color: palette.primary,
              borderRadius: [0, 8, 8, 0],
            },
          })),
          label: {
            show: true,
            position: 'right',
            color: palette.ink,
            fontSize: 12,
            fontWeight: 600,
          },
        },
      ],
    }
  }, [activeDimension, majorRows, stateRows])

  const chartHeight = useMemo(() => {
    const count = activeDimension === 'states' ? stateRows.length : majorRows.length
    return Math.min(340, Math.max(176, count * 38 + 44))
  }, [activeDimension, majorRows.length, stateRows.length])

  const totalProjects = summary?.totalProjects ?? 0
  const hasAnyData = hasStates || hasMajors

  return (
    <section
      aria-labelledby="department-portfolio-chart-heading"
      className="ui-tactile-card overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--studio-border)] px-6 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="department-portfolio-chart-heading" className="font-heading text-base font-bold text-ink">
              Phân bố danh mục đồ án
            </h2>
            {summary && (
              <span className="ui-code-pill">
                {totalProjects} đồ án{semesterName ? ` · ${semesterName}` : ''}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-ink-muted">
            Thống kê trực tiếp từ danh mục đồ án thuộc phạm vi bộ môn hiện tại.
          </p>
        </div>

        {hasStates && hasMajors && (
          <div className="ws-toolbar__segments" role="group" aria-label="Chuyển chiều phân bố đồ án">
            <button
              type="button"
              className="ws-toolbar__segment"
              aria-pressed={activeDimension === 'states'}
              onClick={() => setSelectedDimension('states')}
            >
              Theo trạng thái ({stateRows.length})
            </button>
            <button
              type="button"
              className="ws-toolbar__segment"
              aria-pressed={activeDimension === 'majors'}
              onClick={() => setSelectedDimension('majors')}
            >
              Theo chuyên ngành ({majorRows.length})
            </button>
          </div>
        )}
      </div>

      <div className="px-5 py-4">
        {loading && !summary ? (
          <div role="status" className="ui-empty-calm py-10">
            <span className="material-symbols-outlined animate-spin" aria-hidden="true">progress_activity</span>
            <span>Đang tổng hợp biểu đồ phân bố danh mục đồ án…</span>
          </div>
        ) : error && !summary ? (
          <div role="alert" className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-sm text-status-warning-text">
            <p>{error}</p>
            {onRetry && (
              <Button className="mt-3" size="sm" variant="secondary" onClick={onRetry}>
                Thử lại
              </Button>
            )}
          </div>
        ) : !hasAnyData || !chartOption ? (
          <div className="ui-empty-calm py-10">
            <span className="material-symbols-outlined" aria-hidden="true">bar_chart</span>
            <span>Chưa có dữ liệu phân bố trạng thái hoặc chuyên ngành trong phạm vi hiện tại.</span>
          </div>
        ) : (
          <div className="space-y-4">
            <EChart
              option={chartOption}
              height={chartHeight}
              notMerge
              ariaLabel={
                activeDimension === 'states'
                  ? `Biểu đồ phân bố ${totalProjects} đồ án theo trạng thái`
                  : `Biểu đồ phân bố ${totalProjects} đồ án theo chuyên ngành`
              }
            />
            <ul
              className="flex flex-wrap items-center gap-2 border-t border-[var(--studio-border)] pt-3.5 text-xs"
              aria-label="Chi tiết số lượng phân bố"
            >
              {(activeDimension === 'states' ? stateRows : majorRows).map((row) => (
                <li
                  key={row.key}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--studio-border)] bg-[var(--studio-surface-soft)] px-3 py-1 font-medium text-ink-soft"
                >
                  <span>{row.shortLabel}</span>
                  <strong className="font-mono font-bold tabular-nums text-ink">{row.count}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
