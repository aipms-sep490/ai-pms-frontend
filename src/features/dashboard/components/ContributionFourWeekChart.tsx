import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { EChart, type FusionChartOption } from '../../../components/charts/EChart'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { displayLabel } from '../../../components/ui/display-label'
import { HttpError } from '../../../services/http/http-client'
import { getInternalHeatmap, type InternalContributionHeatmap } from '../../projects/api/project-hub-api'
import type { ProjectProgressAnalysis } from '../../ai/ai-api'

export interface ContributionMajorRef {
  majorId: number
  majorCode: string
  majorName: string
}

export interface ContributionFourWeekChartProps {
  projectId: number
  projectMajors?: ContributionMajorRef[] | null
  contributionDataStatus?: string | null
  riskAnalysis?: ProjectProgressAnalysis | null
  projectCode?: string | null
  showProjectCode?: boolean
  refreshNonce?: number
}

export interface FourWeekSeriesItem {
  key: string
  label: string
  fullName: string
  tone: 'primary' | 'emerald' | 'violet' | 'neutral'
  data: number[]
  totalActions: number
  sharePercent: number
}

export interface FourWeekChartModel {
  hasData: boolean
  weekLabels: string[]
  series: FourWeekSeriesItem[]
}

const SERIES_TONES: ReadonlyArray<'primary' | 'emerald' | 'violet'> = ['primary', 'emerald', 'violet']

export function localizeContributionDataStatus(value?: string | null): string {
  const normalized = (value ?? '').trim().toUpperCase()
  const map: Record<string, string> = {
    CURRENT: 'Đã cập nhật',
    READY: 'Đủ dữ liệu tổng hợp',
    AVAILABLE: 'Đủ dữ liệu tổng hợp',
    COMPLETE: 'Đủ dữ liệu tổng hợp',
    SUFFICIENT: 'Đủ dữ liệu tổng hợp',
    SUFFICIENT_DATA: 'Đủ dữ liệu tổng hợp',
    INSUFFICIENT_DATA: 'Chưa đủ dữ liệu tổng hợp',
    INSUFFICIENT: 'Chưa đủ dữ liệu tổng hợp',
    UNAVAILABLE: 'Chưa có dữ liệu',
  }
  return map[normalized] ?? (value ? displayLabel(value) : 'Chưa có dữ liệu')
}

export function buildFourWeekSeries(
  heatmap: InternalContributionHeatmap | null,
  projectMajors?: ContributionMajorRef[] | null,
): FourWeekChartModel {
  if (!heatmap || !Array.isArray(heatmap.members) || heatmap.members.length === 0) {
    return { hasData: false, weekLabels: [], series: [] }
  }

  const maxMemberWeeks = heatmap.members.reduce(
    (max, member) => Math.max(max, Array.isArray(member.weeklyCounts) ? member.weeklyCounts.length : 0),
    0,
  )
  const weekCount = Math.max(0, heatmap.weeks || maxMemberWeeks)
  if (weekCount === 0) {
    return { hasData: false, weekLabels: [], series: [] }
  }

  const totalWeeklyActions = heatmap.members.reduce((sum, member) => {
    const counts = Array.isArray(member.weeklyCounts) ? member.weeklyCounts : []
    return sum + counts.slice(0, weekCount).reduce((acc, value) => acc + Math.max(0, Number(value) || 0), 0)
  }, 0)

  if (totalWeeklyActions === 0) {
    return { hasData: false, weekLabels: [], series: [] }
  }

  const weekLabels = Array.from({ length: weekCount }, (_, index) => `Tuần ${index + 1}`)
  const validMajors = (projectMajors ?? []).filter((m) => Number.isFinite(m.majorId))

  if (validMajors.length >= 2) {
    const buckets = new Map<number, number[]>()
    const matchedMajorIds = new Set<number>()
    const unattributed = Array.from({ length: weekCount }, () => 0)

    for (const major of validMajors) {
      buckets.set(major.majorId, Array.from({ length: weekCount }, () => 0))
    }

    for (const member of heatmap.members) {
      if (member.majorId != null && buckets.has(member.majorId)) {
        matchedMajorIds.add(member.majorId)
        const arr = buckets.get(member.majorId)!
        for (let w = 0; w < weekCount; w += 1) {
          arr[w] += Math.max(0, Number(member.weeklyCounts?.[w]) || 0)
        }
      } else {
        for (let w = 0; w < weekCount; w += 1) {
          unattributed[w] += Math.max(0, Number(member.weeklyCounts?.[w]) || 0)
        }
      }
    }

    if (matchedMajorIds.size >= 2) {
      const unattributedTotal = unattributed.reduce((a, b) => a + b, 0)
      const groupedMajorTotal = validMajors.reduce(
        (sum, m) => sum + (buckets.get(m.majorId)?.reduce((a, b) => a + b, 0) ?? 0),
        0,
      )
      const denominator = groupedMajorTotal + unattributedTotal

      const series: FourWeekSeriesItem[] = validMajors.slice(0, 3).map((major, idx) => {
        const data = buckets.get(major.majorId) ?? Array.from({ length: weekCount }, () => 0)
        const total = data.reduce((a, b) => a + b, 0)
        const sharePercent = denominator > 0 ? Math.round((total / denominator) * 100) : 0
        return {
          key: `major-${major.majorId}`,
          label: major.majorCode?.trim() || major.majorName?.trim() || `Ngành ${idx + 1}`,
          fullName: major.majorName?.trim() || major.majorCode?.trim() || `Ngành ${idx + 1}`,
          tone: SERIES_TONES[idx % SERIES_TONES.length],
          data,
          totalActions: total,
          sharePercent,
        }
      })

      if (unattributedTotal > 0) {
        series.push({
          key: 'major-unattributed',
          label: 'Chưa gắn ngành',
          fullName: 'Thành viên chưa gắn chuyên ngành',
          tone: 'neutral',
          data: unattributed,
          totalActions: unattributedTotal,
          sharePercent: denominator > 0 ? Math.round((unattributedTotal / denominator) * 100) : 0,
        })
      }

      return { hasData: true, weekLabels, series }
    }
  }

  // Fallback team-wide series: only use single major label if the project has exactly 1 major
  // AND every active member belongs to that major; otherwise label honestly as "Cả nhóm".
  const teamData = Array.from({ length: weekCount }, () => 0)
  let allActiveMatchSingleMajor = validMajors.length === 1
  const onlyMajor = validMajors.length === 1 ? validMajors[0] : null

  for (const member of heatmap.members) {
    let memberWeeklySum = 0
    for (let w = 0; w < weekCount; w += 1) {
      const count = Math.max(0, Number(member.weeklyCounts?.[w]) || 0)
      teamData[w] += count
      memberWeeklySum += count
    }
    if (onlyMajor && memberWeeklySum > 0 && member.majorId !== onlyMajor.majorId) {
      allActiveMatchSingleMajor = false
    }
  }

  const teamTotal = teamData.reduce((a, b) => a + b, 0)
  const useSingleMajorLabel = Boolean(onlyMajor && allActiveMatchSingleMajor)

  return {
    hasData: teamTotal > 0,
    weekLabels,
    series: [
      {
        key: 'team-total',
        label: useSingleMajorLabel ? (onlyMajor?.majorCode?.trim() || 'Cả nhóm') : 'Cả nhóm',
        fullName: useSingleMajorLabel ? (onlyMajor?.majorName?.trim() || 'Hoạt động cả nhóm') : 'Hoạt động cả nhóm',
        tone: 'primary',
        data: teamData,
        totalActions: teamTotal,
        sharePercent: 100,
      },
    ],
  }
}

function readCssToken(tokenName: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(tokenName).trim()
  return value || fallback
}

function hexToTranslucent(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim())
  if (!match) return color
  const value = parseInt(match[1], 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function resolveRiskTone(level?: string | null): 'danger' | 'warning' | 'success' | 'neutral' {
  const key = (level ?? '').toUpperCase()
  if (key === 'HIGH' || key === 'CRITICAL' || key === 'SEVERE') return 'danger'
  if (key === 'MEDIUM' || key === 'MODERATE') return 'warning'
  if (key === 'LOW') return 'success'
  return 'neutral'
}

type HeatmapFetchState = {
  requestKey: string
  status: 'ready' | 'denied' | 'error'
  data: InternalContributionHeatmap | null
  errorMessage: string | null
}

export function ContributionFourWeekChart({
  projectId,
  projectMajors,
  contributionDataStatus,
  riskAnalysis,
  projectCode,
  showProjectCode = false,
  refreshNonce = 0,
}: ContributionFourWeekChartProps) {
  const prefersReducedMotion = useReducedMotion()
  const [localRetrySeq, setLocalRetrySeq] = useState(0)
  const [fetchState, setFetchState] = useState<HeatmapFetchState | null>(null)

  const requestKey = `${projectId}:${refreshNonce}:${localRetrySeq}`

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()

    void getInternalHeatmap(projectId, 4, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setFetchState({
          requestKey,
          status: 'ready',
          data: res && Array.isArray(res.members) ? res : null,
          errorMessage: null,
        })
      })
      .catch((reason) => {
        if (controller.signal.aborted) return
        const isDenied = reason instanceof HttpError && reason.status === 403
        setFetchState({
          requestKey,
          status: isDenied ? 'denied' : 'error',
          data: null,
          errorMessage: isDenied
            ? 'Bạn không có quyền xem dữ liệu đóng góp 4 tuần.'
            : 'Không thể tải biểu đồ đóng góp 4 tuần.',
        })
      })

    return () => controller.abort()
  }, [projectId, requestKey])

  const currentFetch = fetchState?.requestKey === requestKey ? fetchState : null
  const isLoading = Boolean(projectId > 0 && !currentFetch)
  const heatmap = currentFetch?.status === 'ready' ? currentFetch.data : null

  const chartModel = useMemo(
    () => buildFourWeekSeries(heatmap, projectMajors),
    [heatmap, projectMajors],
  )

  const chartOption = useMemo<FusionChartOption | null>(() => {
    if (!chartModel.hasData) return null

    const paletteByTone: Record<FourWeekSeriesItem['tone'], string> = {
      primary: readCssToken('--color-primary', 'steelblue'),
      emerald: readCssToken('--color-academic-emerald', 'seagreen'),
      violet: readCssToken('--color-accent-violet', 'rebeccapurple'),
      neutral: readCssToken('--color-ink-muted', 'slategray'),
    }
    const inkMuted = readCssToken('--color-ink-muted', 'slategray')
    const hairline = readCssToken('--color-hairline', 'lightgray')
    const cardSurface = readCssToken('--color-card', 'white')

    return {
      animation: !prefersReducedMotion,
      animationDuration: 420,
      grid: {
        left: 10,
        right: 12,
        top: 14,
        bottom: 8,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        renderMode: 'richText',
        valueFormatter: (value) => `${Number(value ?? 0)} hoạt động`,
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: chartModel.weekLabels,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          fontSize: 12,
          color: inkMuted,
          margin: 10,
        },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        splitNumber: 3,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        splitLine: {
          lineStyle: {
            color: hairline,
            type: 'dashed',
          },
        },
      },
      series: chartModel.series.map((item) => {
        const stroke = paletteByTone[item.tone]
        return {
          name: item.label,
          type: 'line',
          smooth: 0.35,
          symbol: 'circle',
          symbolSize: 7,
          showSymbol: true,
          data: item.data,
          lineStyle: {
            width: 2.2,
            color: stroke,
            type: item.tone === 'neutral' ? 'dashed' : 'solid',
          },
          itemStyle: {
            color: cardSurface,
            borderColor: stroke,
            borderWidth: 2,
          },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: hexToTranslucent(stroke, 0.16) },
                { offset: 1, color: hexToTranslucent(stroke, 0.01) },
              ],
            },
          },
        }
      }),
    }
  }, [chartModel, prefersReducedMotion])

  const localizedContributionStatus = localizeContributionDataStatus(contributionDataStatus)
  const topRiskMessage =
    riskAnalysis?.recommendations?.[0]
    ?? riskAnalysis?.factors?.[0]?.explanation
    ?? riskAnalysis?.summary
    ?? null
  const riskTone = resolveRiskTone(riskAnalysis?.riskLevel)

  return (
    <motion.section
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
      className="ui-tactile-card sh-card sh-contribution-card"
      aria-labelledby="contribution-4w-heading"
    >
      <div className="sh-card__head">
        <h2 id="contribution-4w-heading" className="sh-card__title">
          Đóng góp 4 tuần gần nhất
        </h2>

        {chartModel.hasData && (
          <ul className="sh-chart-legend" aria-label="Chú giải đóng góp theo chuyên ngành">
            {chartModel.series.map((item) => (
              <li
                key={item.key}
                className="sh-chart-legend__item"
                title={`${item.fullName}: ${item.totalActions} hoạt động trong 4 tuần`}
              >
                <span className={`sh-legend-dot sh-legend-dot--${item.tone}`} aria-hidden="true" />
                <span className="sh-chart-legend__label">{item.label}</span>
                <strong className="sh-chart-legend__val">
                  {chartModel.series.length > 1 ? `${item.sharePercent}%` : `${item.totalActions}`}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="sh-chart-body">
        {isLoading ? (
          <div className="sh-chart-skeleton" aria-busy="true" aria-label="Đang tải dữ liệu đóng góp 4 tuần">
            <div className="sh-skeleton-line sh-skeleton-line--wide" />
            <div className="sh-skeleton-line sh-skeleton-line--mid" />
          </div>
        ) : currentFetch && (currentFetch.status === 'error' || currentFetch.status === 'denied') ? (
          <div role="alert" className="sh-chart-error">
            <span className="material-symbols-outlined" aria-hidden="true">
              {currentFetch.status === 'denied' ? 'lock' : 'error_outline'}
            </span>
            <p className="sh-chart-error__text">{currentFetch.errorMessage}</p>
            {currentFetch.status === 'error' && (
              <IconActionButton
                icon="refresh"
                label="Thử tải lại biểu đồ đóng góp"
                tone="danger"
                size="sm"
                bordered
                onClick={() => setLocalRetrySeq((seq) => seq + 1)}
              />
            )}
          </div>
        ) : chartOption ? (
          <EChart
            option={chartOption}
            height={172}
            className="sh-chart-canvas"
            ariaLabel="Biểu đồ đóng góp 4 tuần gần nhất theo chuyên ngành"
            notMerge
          />
        ) : (
          <div className="sh-chart-empty">
            <span className="material-symbols-outlined sh-chart-empty__icon" aria-hidden="true">
              monitoring
            </span>
            <p className="sh-chart-empty__text">Chưa đủ dữ liệu hoạt động 4 tuần gần nhất</p>
            <Link to="/project/contributions" className="sh-inline-link">
              <span>Xem đóng góp</span>
              <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
            </Link>
          </div>
        )}
      </div>

      <footer className="sh-ai-footer">
        <div className="sh-ai-footer__copy">
          {riskAnalysis ? (
            <>
              <span>Nhận định AI: </span>
              <strong className={`sh-risk-text sh-risk-text--${riskTone}`}>
                Rủi ro {displayLabel(riskAnalysis.riskLevel)}
              </strong>
              {topRiskMessage ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{topRiskMessage}</span>
                </>
              ) : null}
            </>
          ) : (
            <>
              {showProjectCode && projectCode ? (
                <>
                  <strong className="font-mono text-ink">{projectCode}</strong>
                  <span aria-hidden="true"> · </span>
                </>
              ) : null}
              <span>Đóng góp: </span>
              <strong className="text-ink-soft">{localizedContributionStatus}</strong>
            </>
          )}
        </div>

        <Link
          to={riskAnalysis ? '/project/ai' : '/project/contributions'}
          className="sh-inline-link shrink-0"
        >
          <span>{riskAnalysis ? 'Xem phân tích' : 'Xem đóng góp'}</span>
          <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
        </Link>
      </footer>
    </motion.section>
  )
}
