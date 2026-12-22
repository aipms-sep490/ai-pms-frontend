import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { displayLabel } from '../../../components/ui/display-label'
import { HttpError } from '../../../services/http/http-client'
import { env } from '../../../app/config/env'
import { getProjectProgressAnalysis, recordProjectProgressAnalysis, type ProjectProgressAnalysis } from '../ai-api'

const knownRiskLevels = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
const knownDataStatuses = new Set(['SUFFICIENT', 'INSUFFICIENT_DATA'])
const unavailableMetricLabels: Record<string, string> = {
  PROJECT_RISK: 'Rủi ro toàn đồ án',
  MILESTONES: 'Mốc tiến độ',
  REPORTS: 'Báo cáo tiến độ',
  MEETINGS: 'Cuộc họp',
  CONTRIBUTIONS: 'Đóng góp cá nhân',
}

export function ProjectProgressAnalysisPanel(props: { projectId: number; compact?: boolean; dock?: boolean; onSaved?: () => void }) {
  return <ProgressContent key={props.projectId} {...props} />
}

function ProgressContent({
  projectId,
  compact = false,
  dock = false,
  onSaved,
}: {
  projectId: number
  compact?: boolean
  dock?: boolean
  onSaved?: () => void
}) {
  const headingId = useId()
  const request = useRef(0)
  const saveLock = useRef(false)
  const alive = useRef(false)
  useEffect(() => {
    const pending = request
    alive.current = true
    return () => {
      alive.current = false
      pending.current++
    }
  }, [])

  const [analysis, setAnalysis] = useState<ProjectProgressAnalysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveNotice, setSaveNotice] = useState<{ message: string; error: boolean } | null>(null)

  const load = useCallback(async () => {
    const id = ++request.current
    setLoading(true)
    setSaveNotice(null)
    try {
      const value = await getProjectProgressAnalysis(projectId)
      if (alive.current && id === request.current) {
        setAnalysis(value)
        setError(null)
      }
    } catch (reason) {
      if (alive.current && id === request.current) setError(errorMessage(reason))
    } finally {
      if (alive.current && id === request.current) setLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])

  const save = async () => {
    if (saveLock.current) return
    saveLock.current = true
    setSaving(true)
    setSaveNotice(null)
    try {
      const recorded = await recordProjectProgressAnalysis(projectId)
      if (alive.current) {
        setAnalysis(recorded)
        setSaveNotice({ message: 'Đã lưu vào lịch sử phân tích.', error: false })
        onSaved?.()
      }
    } catch (reason) {
      if (alive.current) setSaveNotice({ message: errorMessage(reason), error: true })
    } finally {
      saveLock.current = false
      if (alive.current) setSaving(false)
    }
  }

  if (loading) {
    return (
      <section aria-label="Phân tích tiến độ" className="ui-tactile-card p-6">
        <div className="flex items-center gap-3 text-sm text-ink-muted" role="status">
          <span className="material-symbols-outlined animate-spin text-[20px] text-primary" aria-hidden="true">progress_activity</span>
          <span>Đang tải phân tích tiến độ từ hệ thống…</span>
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <section aria-label="Phân tích tiến độ" className="rounded-2xl border border-status-error-border bg-status-error-bg p-5 text-sm text-status-error-text">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="alert" className="font-medium">{error}</p>
          <button
            type="button"
            className="min-h-10 rounded-lg border border-status-error-border bg-card px-3.5 text-xs font-semibold text-status-error-text hover:bg-canvas"
            onClick={() => void load()}
          >
            Tải lại phân tích
          </button>
        </div>
      </section>
    )
  }

  if (!analysis) return null

  const insufficient = analysis.dataStatus === 'INSUFFICIENT_DATA'
  const isKnownStatus = knownDataStatuses.has(analysis.dataStatus)
  const isKnownRisk = knownRiskLevels.has(analysis.riskLevel)
  const majorScoped = analysis.contextScope === 'MAJOR'

  const riskTone: 'danger' | 'warning' | 'success' =
    insufficient || !isKnownStatus || !isKnownRisk
      ? 'warning'
      : analysis.riskLevel === 'CRITICAL' || analysis.riskLevel === 'HIGH'
        ? 'danger'
        : analysis.riskLevel === 'MEDIUM'
          ? 'warning'
          : 'success'

  const riskBadgeClass =
    riskTone === 'danger'
      ? 'border-status-error-border bg-status-error-bg text-status-error-text'
      : riskTone === 'warning'
        ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
        : 'border-status-success-border bg-status-success-bg text-status-success-text'

  const riskBarClass =
    riskTone === 'danger'
      ? 'bg-status-error-text'
      : riskTone === 'warning'
        ? 'bg-status-warning-text'
        : 'bg-status-success-text'

  const riskIcon =
    riskTone === 'danger' ? 'warning' : riskTone === 'warning' ? 'info' : 'verified'

  const riskLabel = insufficient
    ? 'Chưa đủ dữ liệu'
    : !isKnownStatus || !isKnownRisk
      ? 'Trạng thái chưa hỗ trợ'
      : `Mức rủi ro: ${displayLabel(analysis.riskLevel)}`

  const signalItems = analysis.signals?.length
    ? analysis.signals.map(s => ({ severity: s.severity, text: s.description }))
    : analysis.factors.map(f => ({ severity: f.severity, text: f.explanation }))

  const evidenceItems = (analysis.projectEvidence ?? []).map(e => formatEvidenceLine(e.title, e.excerpt))
  const hasProbabilities = Boolean(!compact && analysis.classProbabilities && Object.keys(analysis.classProbabilities).length > 0)

  return (
    <section aria-labelledby={headingId} className="ui-tactile-card overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline bg-canvas/50 px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-primary">
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">monitoring</span>
              Phân tích tư vấn
            </span>
            {analysis.inferenceMode === 'ONNX_ENSEMBLE_HYBRID' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary-subtle px-2.5 py-0.5 text-xs font-semibold text-primary">
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">neurology</span>
                Mô hình dự báo rủi ro ({analysis.featureVersion})
              </span>
            )}
          </div>
          <h2 id={headingId} className="mt-1 font-heading text-lg font-bold text-ink">
            Rủi ro và tiến độ đồ án
          </h2>
          <p className="mt-0.5 max-w-3xl text-xs leading-5 text-ink-muted">
            Phân tích giúp nhận biết điểm cần chú ý trong tiến độ. Kết quả mang tính tham khảo và không thay thế đánh giá của giảng viên.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold ${riskBadgeClass}`}>
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">{riskIcon}</span>
            {riskLabel}
          </span>
          <button
            type="button"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 text-xs font-semibold text-ink transition-colors hover:border-primary hover:bg-primary-subtle hover:text-primary disabled:opacity-50"
            disabled={loading || saving}
            onClick={() => void (env.aiProgressRiskEnabled ? save() : load())}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">refresh</span>
            <span>{saving ? 'Đang phân tích…' : 'Phân tích lại'}</span>
          </button>
        </div>
      </div>

      <div className="space-y-5 p-5">
        {majorScoped && (
          <p role="status" className="rounded-xl border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs leading-5 text-status-warning-text">
            Bạn chỉ xem được phạm vi ngành được phân công. Không khả dụng:{' '}
            {analysis.unavailableMetrics.map(code => unavailableMetricLabels[code] ?? code).join(', ') || 'không có'}. Các số liệu dưới đây chỉ tính trên công việc bạn thấy được, không phải toàn đồ án.
          </p>
        )}

        {/* KPI Row */}
        {insufficient ? (
          <p role="status" className="rounded-xl border border-status-warning-border bg-status-warning-bg px-4 py-3 text-sm text-status-warning-text">
            Chưa đủ dữ liệu để đánh giá rủi ro. Hãy bổ sung công việc, minh chứng và báo cáo tiến độ.
          </p>
        ) : !isKnownStatus || !isKnownRisk ? (
          <p role="status" className="rounded-xl border border-status-warning-border bg-status-warning-bg px-4 py-3 text-sm text-status-warning-text">
            Chưa thể xác định mức rủi ro từ kết quả hiện tại. Hãy kiểm tra dữ liệu tiến độ và thử lại.
          </p>
        ) : (
          <div className={dock ? 'grid grid-cols-2 gap-3' : 'grid gap-3 sm:grid-cols-2 xl:grid-cols-4'}>
            <KpiCard
              icon="trending_up"
              label={majorScoped ? 'Tiến độ (phạm vi ngành)' : 'Tiến độ'}
              value={`${analysis.progressSummary.progressPercentage}%`}
              progress={analysis.progressSummary.progressPercentage}
              tone="primary"
            />
            <KpiCard
              icon="schedule"
              label="Công việc quá hạn"
              value={analysis.progressSummary.overdueTasks}
              tone={analysis.progressSummary.overdueTasks > 0 ? 'danger' : 'success'}
              subtitle={analysis.progressSummary.overdueTasks > 0 ? 'Cần xử lý ưu tiên' : 'Đúng tiến độ'}
            />
            <KpiCard
              icon="block"
              label="Công việc vướng mắc"
              value={analysis.progressSummary.blockedTasks}
              tone={analysis.progressSummary.blockedTasks > 0 ? 'warning' : 'success'}
              subtitle={analysis.progressSummary.blockedTasks > 0 ? 'Đang bị chặn' : 'Không có vướng mắc'}
            />
            {majorScoped ? (
              <KpiCard icon="flag" label="Mốc tiến độ" value="Không khả dụng" tone="neutral" />
            ) : (
              <KpiCard
                icon="verified_user"
                label="Độ tin cậy"
                value={analysis.confidence === null ? 'Chưa có' : `${Math.round(analysis.confidence * 100)}%`}
                progress={analysis.confidence !== null ? Math.round(analysis.confidence * 100) : undefined}
                tone="neutral"
                subtitle={analysis.riskScore !== null ? `Chỉ số nguy cơ: ${analysis.riskScore}/100` : undefined}
              />
            )}
          </div>
        )}

        {/* Risk Score Bar + Summary Callout */}
        {!compact && (analysis.riskScore !== null || analysis.summary) && (
          <div className="rounded-xl border border-hairline bg-canvas/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">summarize</span>
                <h3 className="text-sm font-bold text-ink">Tóm tắt đánh giá</h3>
              </div>
              {analysis.riskScore !== null && (
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-bold tabular-nums text-ink">
                    Chỉ số nguy cơ: {analysis.riskScore}/100
                  </span>
                  <div className="h-2 w-28 overflow-hidden rounded-full bg-hairline/70">
                    <div
                      className={`h-full rounded-full transition-all ${riskBarClass}`}
                      style={{ width: `${Math.max(4, Math.min(100, analysis.riskScore))}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
            <p className="mt-2 text-sm leading-6 text-ink-soft">
              {analysis.summary || 'Chưa có tóm tắt.'}
            </p>
          </div>
        )}

        {/* Compact Risk Score Line */}
        {compact && analysis.riskScore !== null && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-canvas/70 px-3.5 py-2.5">
            <span className="text-xs font-bold text-ink">Chỉ số nguy cơ: {analysis.riskScore}/100</span>
            <div className="h-2 w-32 overflow-hidden rounded-full bg-hairline/70">
              <div
                className={`h-full rounded-full ${riskBarClass}`}
                style={{ width: `${Math.max(4, Math.min(100, analysis.riskScore))}%` }}
              />
            </div>
          </div>
        )}

        {/* Two-Column Breakdown: Left = Risk Signals + ML Probabilities/SHAP, Right = Recommendations + Evidence */}
        {!compact && (
          <div className={dock ? 'space-y-4' : 'grid gap-4 lg:grid-cols-2'}>
            {/* Left Column: Signals + Probabilities */}
            <div className="space-y-4">
              <div className="rounded-xl border border-hairline bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <span className="material-symbols-outlined text-[18px] text-status-error-text" aria-hidden="true">report_problem</span>
                    <span>Tín hiệu rủi ro</span>
                  </h3>
                  <span className="rounded-full bg-canvas px-2 py-0.5 font-mono text-xs font-semibold text-ink-muted">
                    {signalItems.length}
                  </span>
                </div>
                {signalItems.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {signalItems.map((sig, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 rounded-lg border border-hairline bg-canvas/55 px-3 py-2.5 text-sm leading-5 text-ink-soft"
                      >
                        <span className={`mt-0.5 shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold ${severityChipClass(sig.severity)}`}>
                          {displayLabel(sig.severity)}
                        </span>
                        <span className="min-w-0 flex-1">{sig.text}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-ink-muted">Hệ thống chưa trả tín hiệu rủi ro cụ thể.</p>
                )}
              </div>

              {hasProbabilities && (
                <section className="rounded-xl border border-hairline bg-card p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">bar_chart</span>
                    <span>Phân bố xác suất rủi ro</span>
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).map(level => {
                      const prob = analysis.classProbabilities?.[level] ?? 0
                      const pct = Math.round(prob * 100)
                      const barTone =
                        level === 'LOW'
                          ? 'bg-status-success-text'
                          : level === 'MEDIUM'
                            ? 'bg-status-warning-text'
                            : 'bg-status-error-text'
                      return (
                        <div key={level} className="rounded-lg border border-hairline bg-canvas/60 p-2.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-ink-soft">{displayLabel(level)}</span>
                            <span className="font-mono font-bold tabular-nums text-ink">{pct}%</span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-hairline/70">
                            <div className={`h-full rounded-full ${barTone}`} style={{ width: `${Math.max(3, pct)}%` }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {analysis.mlFeatureContributions && analysis.mlFeatureContributions.length > 0 && (
                    <div className="mt-3.5 border-t border-hairline pt-3">
                      <p className="text-xs font-semibold text-ink-soft">
                        Yếu tố ảnh hưởng nổi bật (SHAP — tập kiểm thử mô phỏng)
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {analysis.mlFeatureContributions.slice(0, 5).map(item => (
                          <li key={item.feature} className="flex items-center justify-between gap-2 rounded-md bg-canvas/60 px-2.5 py-1.5">
                            <span className="text-ink-soft">{item.labelVi}</span>
                            <span
                              className={
                                item.direction === 'INCREASES_RISK'
                                  ? 'shrink-0 font-semibold text-status-error-text'
                                  : item.direction === 'REDUCES_RISK'
                                    ? 'shrink-0 font-semibold text-status-success-text'
                                    : 'shrink-0 text-ink-muted'
                              }
                            >
                              {item.direction === 'INCREASES_RISK'
                                ? '↑ Tăng rủi ro'
                                : item.direction === 'REDUCES_RISK'
                                  ? '↓ Giảm rủi ro'
                                  : '• Trung lập'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* Right Column: Recommendations + Related Evidence */}
            <div className="space-y-4">
              <div className="rounded-xl border border-hairline bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">tips_and_updates</span>
                    <span>Gợi ý tư vấn</span>
                  </h3>
                  <span className="rounded-full bg-canvas px-2 py-0.5 font-mono text-xs font-semibold text-ink-muted">
                    {analysis.recommendations.length}
                  </span>
                </div>
                {analysis.recommendations.length > 0 ? (
                  <ol className="mt-3 space-y-2">
                    {analysis.recommendations.map((rec, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 rounded-lg border border-hairline bg-canvas/55 px-3 py-2.5 text-sm leading-5 text-ink-soft"
                      >
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-subtle font-mono text-xs font-bold text-primary">
                          {idx + 1}
                        </span>
                        <span className="min-w-0 flex-1">{rec}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-3 text-sm text-ink-muted">Hệ thống chưa trả gợi ý tư vấn.</p>
                )}
                <p className="mt-3 text-xs text-ink-muted">
                  Gợi ý là văn bản tham khảo; không có nút thực thi hay quyền được suy ra từ gợi ý.
                </p>
              </div>

              {evidenceItems.length > 0 && (
                <div className="rounded-xl border border-hairline bg-card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                      <span className="material-symbols-outlined text-[18px] text-ink-soft" aria-hidden="true">fact_check</span>
                      <span>Công việc và hạng mục liên quan</span>
                    </h3>
                    <span className="rounded-full bg-canvas px-2 py-0.5 font-mono text-xs font-semibold text-ink-muted">
                      {evidenceItems.length}
                    </span>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {evidenceItems.map((line, idx) => (
                      <li
                        key={idx}
                        className="flex items-center gap-2 rounded-lg border border-hairline bg-canvas/55 px-3 py-2 text-xs font-medium text-ink-soft"
                      >
                        <span className="material-symbols-outlined shrink-0 text-[15px] text-ink-muted" aria-hidden="true">subdirectory_arrow_right</span>
                        <span className="min-w-0 flex-1 break-words">{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        {analysis.generationStatus === 'FALLBACK' && (
          <p role="status" className="rounded-lg border border-hairline bg-canvas px-3.5 py-2 text-xs text-ink-muted">
            Đang dùng diễn giải từ quy tắc vì model AI chưa khả dụng.
          </p>
        )}

        {analysis.limitations && (
          <div className="flex items-start gap-2 rounded-xl border border-hairline bg-canvas/60 px-3.5 py-2.5 text-xs leading-5 text-ink-muted">
            <span className="material-symbols-outlined mt-0.5 shrink-0 text-[16px]" aria-hidden="true">info</span>
            <p className="m-0">
              <span className="font-semibold text-ink-soft">Giới hạn:</span> {analysis.limitations}
            </p>
          </div>
        )}

        {/* Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3.5">
          <div className="flex flex-wrap items-center gap-3">
            {env.aiRunHistoryEnabled && (
              <button
                type="button"
                disabled={saving}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-subtle px-3.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => void save()}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">bookmark_add</span>
                <span>{saving ? 'Đang lưu…' : 'Lưu vào lịch sử phân tích'}</span>
              </button>
            )}
            {saveNotice && (
              <p
                role={saveNotice.error ? 'alert' : 'status'}
                className={`text-xs font-medium ${saveNotice.error ? 'text-status-error-text' : 'text-status-success-text'}`}
              >
                {saveNotice.message}
              </p>
            )}
          </div>
          <p className="text-xs text-ink-muted">Phân tích lúc {formatDate(analysis.analysisTimeUtc)}</p>
        </div>
      </div>
    </section>
  )
}

function KpiCard({
  icon,
  label,
  value,
  subtitle,
  progress,
  tone = 'neutral',
}: {
  icon: string
  label: string
  value: string | number
  subtitle?: string
  progress?: number
  tone?: 'primary' | 'danger' | 'warning' | 'success' | 'neutral'
}) {
  const valueTone =
    tone === 'danger'
      ? 'text-status-error-text'
      : tone === 'warning'
        ? 'text-status-warning-text'
        : tone === 'success'
          ? 'text-status-success-text'
          : tone === 'primary'
            ? 'text-primary'
            : 'text-ink'
  const iconTone =
    tone === 'danger'
      ? 'bg-status-error-bg text-status-error-text'
      : tone === 'warning'
        ? 'bg-status-warning-bg text-status-warning-text'
        : tone === 'success'
          ? 'bg-status-success-bg text-status-success-text'
          : tone === 'primary'
            ? 'bg-primary-subtle text-primary'
            : 'bg-canvas text-ink-muted'

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-card p-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-ink-muted">{label}</p>
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconTone}`}>
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">{icon}</span>
        </span>
      </div>
      <div className="mt-2">
        <p className={`font-heading text-2xl font-bold tabular-nums leading-tight ${valueTone}`}>{value}</p>
        {typeof progress === 'number' && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${Math.max(2, Math.min(100, progress))}%` }}
            />
          </div>
        )}
        {subtitle && <p className="mt-1.5 text-xs text-ink-muted">{subtitle}</p>}
      </div>
    </div>
  )
}

function severityChipClass(severity: string): string {
  const upper = severity.trim().toUpperCase()
  if (upper === 'CRITICAL' || upper === 'HIGH') {
    return 'border-status-error-border bg-status-error-bg text-status-error-text'
  }
  if (upper === 'MEDIUM') {
    return 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
  }
  return 'border-hairline bg-card text-ink-soft'
}

function formatEvidenceSegment(value: string) {
  return value
    .split(/\s*·\s*/)
    .map(part => {
      const trimmed = part.trim()
      return /^[A-Z0-9_]+$/.test(trimmed) ? displayLabel(trimmed) : trimmed
    })
    .filter(Boolean)
    .join(' · ')
}

function formatEvidenceLine(title: string, excerpt?: string | null) {
  const formattedTitle = formatEvidenceSegment(title)
  const formattedExcerpt = excerpt ? formatEvidenceSegment(excerpt) : ''
  return formattedExcerpt ? `${formattedTitle} · ${formattedExcerpt}` : formattedTitle
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

function errorMessage(reason: unknown) {
  if (reason instanceof HttpError) {
    if (reason.status === 403) return 'Hệ thống không cấp quyền xem phân tích của đồ án này.'
    if (reason.status === 404) return 'Không tìm thấy đồ án hoặc dữ liệu phân tích.'
    if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn.'
  }
  return 'Không thể tải phân tích từ hệ thống.'
}
