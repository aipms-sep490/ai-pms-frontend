import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { ListLoading } from '../../components/ui/ListLoading'
import { Pagination } from '../../components/ui/Pagination'
import { StatTileRow } from '../../components/ui/StatTileRow'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { displayLabel } from '../../components/ui/display-label'
import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
import { useClientPagination } from '../../components/ui/useClientPagination'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/Table'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import { getAiTelemetrySummary, reindexKnowledgeEmbeddings } from './ai-telemetry-api'
import type { AiEvalRun, AiSafetyFlagItem, AiSafetyFlagsSnapshot, AiTelemetrySummary } from './ai-telemetry.types'
import './ai-telemetry.css'

const WINDOWS = [7, 30, 90, 365] as const

const EVAL_KIND_LABELS: Record<string, string> = {
  ML_PROGRESS_RISK: 'Mô hình dự báo rủi ro tiến độ',
  HYBRID_RAG_RETRIEVAL: 'Truy hồi tri thức học vụ kết hợp',
  TOPIC_SIMILARITY_RETRIEVAL: 'Đối chiếu tương đồng đề tài song ngữ',
  LIVE_LLM_E2E: 'Kiểm thử toàn trình chất lượng phản hồi AI',
}

const EXPECTED_SAFETY_FLAGS: ReadonlyArray<{
  key: keyof Omit<AiSafetyFlagsSnapshot, 'verifiedAtUtc' | 'flags'>
  labelVi: string
  expectedEnabled: boolean
  description: string
}> = [
  {
    key: 'scoringAiEnabled',
    labelVi: 'AI chấm điểm tự động',
    expectedEnabled: false,
    description: 'Bắt buộc tắt theo quy chế — hệ thống không tự chấm điểm đồ án.',
  },
  {
    key: 'autoGradingEnabled',
    labelVi: 'Tự động chấm điểm bài nộp',
    expectedEnabled: false,
    description: 'Bắt buộc tắt — chỉ hỗ trợ rà soát chất lượng định tính.',
  },
  {
    key: 'rubricScoreSuggestionEnabled',
    labelVi: 'Gợi ý điểm số theo bộ tiêu chí',
    expectedEnabled: false,
    description: 'Bắt buộc tắt để chống neo điểm và đảm bảo đánh giá độc lập.',
  },
  {
    key: 'peerScoreWeightingEnabled',
    labelVi: 'Quy đổi đánh giá chéo thành điểm chính thức',
    expectedEnabled: false,
    description: 'Bắt buộc tắt — Đánh giá chéo nội bộ chỉ mang tính tham khảo.',
  },
  {
    key: 'defenseScorePredictionEnabled',
    labelVi: 'Dự đoán điểm bảo vệ Hội đồng',
    expectedEnabled: false,
    description: 'Bắt buộc tắt — Hội đồng bảo vệ quyết định hoàn toàn trên FAP.',
  },
  {
    key: 'riskAlertEnabled',
    labelVi: 'Cảnh báo rủi ro tiến độ',
    expectedEnabled: true,
    description: 'Bật để cảnh báo sớm nguy cơ trễ mốc và tắc nghẽn tiến độ.',
  },
]

function resolveLiveSafetyFlags(snapshot: AiSafetyFlagsSnapshot | null | undefined): AiSafetyFlagItem[] | null {
  if (!snapshot) return null
  if (Array.isArray(snapshot.flags) && snapshot.flags.length > 0) {
    return snapshot.flags
  }
  const flatItems: AiSafetyFlagItem[] = []
  for (const spec of EXPECTED_SAFETY_FLAGS) {
    const val = snapshot[spec.key]
    if (typeof val === 'boolean') {
      flatItems.push({
        key: spec.key,
        labelVi: spec.labelVi,
        enabled: val,
        expectedEnabled: spec.expectedEnabled,
        description: spec.description,
      })
    }
  }
  return flatItems.length > 0 ? flatItems : null
}

function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `${(value * 100).toFixed(1)}%`
}

function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`
  return `${Math.round(value)} ms`
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Chưa ghi nhận'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(d)
}

function parseEvalExtra(run: AiEvalRun): string {
  try {
    const obj = JSON.parse(run.metricsJson) as Record<string, unknown>
    if (run.evalKind === 'ML_PROGRESS_RISK') {
      const acc = typeof obj.accuracy === 'number' ? `Acc ${(obj.accuracy * 100).toFixed(1)}%` : ''
      const auc = typeof obj.roc_auc_ovr === 'number' ? `ROC-AUC ${obj.roc_auc_ovr.toFixed(4)}` : ''
      const brier = typeof obj.brier_score === 'number' ? `Brier ${obj.brier_score.toFixed(4)}` : ''
      return [acc, auc, brier].filter(Boolean).join(' · ')
    }
    if (run.evalKind === 'HYBRID_RAG_RETRIEVAL') {
      const mrr = typeof obj.mrr === 'number' ? `MRR ${obj.mrr.toFixed(4)}` : ''
      const ndcg = typeof obj.ndcg_at_5 === 'number' ? `NDCG@5 ${obj.ndcg_at_5.toFixed(4)}` : ''
      const r1 = typeof obj.recall_at_1 === 'number' ? `R@1 ${(obj.recall_at_1 * 100).toFixed(1)}%` : ''
      return [r1, mrr, ndcg].filter(Boolean).join(' · ')
    }
    if (run.evalKind === 'TOPIC_SIMILARITY_RETRIEVAL') {
      const mrr = typeof obj.mrr === 'number' ? `MRR ${obj.mrr.toFixed(4)}` : ''
      const r5 = typeof obj.recall_at_5 === 'number' ? `R@5 ${(obj.recall_at_5 * 100).toFixed(1)}%` : ''
      return [r5, mrr].filter(Boolean).join(' · ')
    }
    if (run.evalKind === 'LIVE_LLM_E2E') {
      const cite = typeof obj.citation_precision === 'number' ? `CitePrec ${(obj.citation_precision * 100).toFixed(1)}%` : ''
      const ref = typeof obj.refusal_accuracy === 'number' ? `Refusal ${(obj.refusal_accuracy * 100).toFixed(1)}%` : ''
      return [cite, ref].filter(Boolean).join(' · ')
    }
    return ''
  } catch {
    return ''
  }
}

export function AiTelemetryDashboardPage() {
  const [windowDays, setWindowDays] = useState<number>(30)
  const [data, setData] = useState<AiTelemetrySummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reindexing, setReindexing] = useState(false)
  const [reindexNotice, setReindexNotice] = useState<{ text: string; isError: boolean } | null>(null)

  const [refreshTick, setRefreshTick] = useState(0)

  const triggerReload = useCallback(() => {
    setLoading(true)
    setError(null)
    setRefreshTick(t => t + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    void getAiTelemetrySummary(windowDays, controller.signal)
      .then(summary => {
        if (!active) return
        setData(summary)
        setError(null)
      })
      .catch(reason => {
        if (!active || controller.signal.aborted) return
        setError(humanizeHttpError(reason, 'Không thể tải dữ liệu giám sát chất lượng AI.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [windowDays, refreshTick])

  const handleWindowChange = (days: number) => {
    setWindowDays(days)
    setLoading(true)
    setError(null)
  }

  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
  const evalRunsPagination = useClientPagination(data?.recentEvalRuns ?? [], 10)
  const modelVersionPagination = useClientPagination(data?.byModelVersion ?? [], 10)

  const handleReindex = async () => {
    const confirmed = await requestConfirmation({
      title: 'Cập nhật lại chỉ mục tri thức AI?',
      description: 'Hệ thống sẽ tính lại chỉ mục tìm kiếm ngữ nghĩa cho các tài liệu học vụ đã công bố trong phạm vi quyền của bạn. Quá trình có thể mất vài giây.',
      confirmLabel: 'Xác nhận cập nhật',
    })
    if (confirmed === null) return
    setReindexing(true)
    setReindexNotice(null)
    try {
      const res = await reindexKnowledgeEmbeddings()
      setReindexNotice({
        text: `Đã cập nhật chỉ mục ngữ nghĩa cho ${res.reindexedChunks} đoạn kiến thức (${res.processedDocuments} tài liệu đã công bố) bằng mô hình ${res.embeddingModel} (${res.embeddingDim} chiều).`,
        isError: false,
      })
      triggerReload()
    } catch (reason) {
      setReindexNotice({
        text: humanizeHttpError(reason, 'Không thể cập nhật lại chỉ mục tri thức lúc này.'),
        isError: true,
      })
    } finally {
      setReindexing(false)
    }
  }

  return (
    <div className="ai-telemetry-page space-y-6">
      {confirmationDialog}
      <header className="ui-canvas-header">
        <div className="ui-canvas-header__left">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="ui-canvas-header__title">Giám sát Chất lượng Mô hình AI</h1>
            <span className="ui-code-pill">Tra cứu tri thức · Dự báo rủi ro</span>
          </div>
          <p className="max-w-3xl text-sm leading-relaxed text-ink-muted">
            Theo dõi hiệu năng vận hành của hệ thống tra cứu tri thức, mô hình dự báo rủi ro tiến độ, độ phủ chỉ mục tài liệu và kết quả kiểm định chất lượng.
          </p>
        </div>
        <div className="ui-canvas-header__actions">
          <div className="ws-toolbar__segments" role="group" aria-label="Khung thời gian thống kê">
            {WINDOWS.map(d => (
              <button
                key={d}
                type="button"
                aria-pressed={windowDays === d}
                onClick={() => handleWindowChange(d)}
                className="ws-toolbar__segment"
              >
                {d === 365 ? 'Toàn thời gian' : `${d} ngày`}
              </button>
            ))}
          </div>
          <Button variant="primary" onClick={() => void handleReindex()} disabled={reindexing}>
            {reindexing ? 'Đang cập nhật chỉ mục…' : 'Cập nhật chỉ mục tri thức'}
          </Button>
          <IconActionButton icon="refresh" label="Làm mới" loading={loading} bordered onClick={triggerReload} />
        </div>
      </header>

      {reindexNotice && (
        <div
          role={reindexNotice.isError ? 'alert' : 'status'}
          className={`rounded-xl border p-4 text-sm ${
            reindexNotice.isError
              ? 'border-status-error-border bg-status-error-bg text-status-error-text'
              : 'border-status-success-border bg-status-success-bg text-status-success-text'
          }`}
        >
          {reindexNotice.text}
        </div>
      )}

      {error && (
        <section role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-5 text-sm text-status-error-text">
          <p className="font-semibold">{error}</p>
          <Button variant="secondary" className="mt-3" onClick={triggerReload}>
            Thử tải lại
          </Button>
        </section>
      )}

      {loading && !data && (
        <ListLoading label="Đang tổng hợp dữ liệu giám sát chất lượng trợ lý AI…" />
      )}

      {data && (
        <>
          <StatTileRow
            tiles={[
              {
                icon: 'analytics',
                label: 'Tổng lượt chạy AI',
                value: data.kpi.totalRuns.toLocaleString('vi-VN'),
                caption: `${data.kpi.completedRuns} hoàn tất · ${data.kpi.insufficientEvidenceRuns} thiếu căn cứ · Hữu ích ${data.kpi.positiveFeedbackCount}/${data.kpi.negativeFeedbackCount} chưa hài lòng`,
                tone: 'info',
              },
              {
                icon: 'check_circle',
                label: 'Tỉ lệ hoàn tất',
                value: formatPct(data.kpi.completionRate),
                caption: `Chế độ dự phòng: ${formatPct(data.kpi.fallbackRate)} (${data.kpi.fallbackRuns} lượt)`,
                tone: data.kpi.completionRate >= 0.8 ? 'success' : 'warning',
              },
              {
                icon: 'speed',
                label: 'Độ trễ phản hồi P50 / P95',
                value: `${formatMs(data.kpi.latencyP50Ms)} / ${formatMs(data.kpi.latencyP95Ms)}`,
                caption: data.kpi.satisfactionRate === null
                  ? 'Đo trực tiếp thời gian xử lý mỗi lượt chạy'
                  : `Hài lòng phản hồi: ${formatPct(data.kpi.satisfactionRate)}`,
                tone: 'neutral',
              },
              {
                icon: 'hub',
                label: 'Độ phủ chỉ mục tài liệu',
                value: formatPct(data.vectorIndexHealth.coverageRate),
                caption: `${data.vectorIndexHealth.embeddedChunks}/${data.vectorIndexHealth.publishedChunks} đoạn nội dung (${data.vectorIndexHealth.publishedDocuments} tài liệu)`,
                tone: data.vectorIndexHealth.coverageRate >= 0.99 ? 'success' : 'warning',
              },
            ]}
          />

          {/* Read-only AI Safety Flags Card */}
          <AiSafetyFlagsCard snapshot={data.safetyFlags} />

          {/* Model Registry: Equal-height 2-col grid */}
          <div className="grid items-stretch gap-5 lg:grid-cols-2">
            <section className="ui-tactile-card flex h-full flex-col p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary">Mô hình học máy dự báo</p>
                  <h2 className="mt-1 font-heading text-lg font-semibold text-ink">
                    Dự báo Rủi ro Tiến độ ({data.riskModelInfo.modelVersion})
                  </h2>
                </div>
                <StatusBadge
                  tone={data.riskModelInfo.isLoaded ? 'success' : 'warning'}
                  label={data.riskModelInfo.isLoaded ? 'Mô hình đang hoạt động' : 'Chạy quy tắc dự phòng'}
                />
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox label="Độ chính xác (Mô phỏng)" value={formatPct(data.riskModelInfo.accuracy)} />
                <MetricBox label="Macro-F1 (Mô phỏng)" value={data.riskModelInfo.macroF1?.toFixed(4) ?? '—'} />
                <MetricBox label="ROC-AUC (OvR)" value={data.riskModelInfo.rocAucOvr?.toFixed(4) ?? '—'} />
                <MetricBox
                  label="Vượt mức cơ sở"
                  value={data.riskModelInfo.macroF1GainOverRule != null ? `${data.riskModelInfo.macroF1GainOverRule >= 0 ? '+' : ''}${(data.riskModelInfo.macroF1GainOverRule * 100).toFixed(1)}% F1` : '—'}
                />
              </dl>
              <p className="mt-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-1.5 text-xs text-status-warning-text">
                Lưu ý kiểm chuẩn: Các chỉ số đánh giá mô hình dự báo rủi ro hiện đo trên tập kiểm thử mô phỏng; mặc định vận hành chỉ dùng bộ quy tắc chỉ số sức khỏe đồ án tất định cho tới khi đủ dữ liệu gán nhãn thực tế.
              </p>

              <div className="mt-4 space-y-1 text-xs text-ink-muted">
                <p><span className="font-semibold text-ink-soft">Kiến trúc:</span> {data.riskModelInfo.architecture}</p>
                <p><span className="font-semibold text-ink-soft">Tăng cường dữ liệu:</span> {data.riskModelInfo.augmentation}</p>
                <p>
                  <span className="font-semibold text-ink-soft">Bộ đặc trưng:</span>{' '}
                  <span className="ai-telemetry-code">{data.riskModelInfo.featureVersion}</span>
                  {data.riskModelInfo.onnxSizeKb ? ` · Dung lượng ${data.riskModelInfo.onnxSizeKb} KB` : ''}
                  {data.riskModelInfo.brierScore != null ? ` · Brier ${data.riskModelInfo.brierScore.toFixed(4)}` : ''}
                </p>
              </div>

              {data.riskModelInfo.topShapFeatures.length > 0 && (() => {
                const topFeatures = data.riskModelInfo.topShapFeatures.slice(0, 6)
                const maxWeight = Math.max(0.01, ...topFeatures.map(x => x.normalizedWeight))
                return (
                  <div className="mt-5">
                    <h3 className="text-sm font-semibold text-ink">Đặc trưng ảnh hưởng chính (Tập kiểm thử mô phỏng)</h3>
                    <ul className="mt-2 space-y-2">
                      {topFeatures.map(f => {
                        const pct = Math.min(100, Math.round(f.normalizedWeight * 100))
                        const barPct = Math.min(100, Math.max(6, Math.round((f.normalizedWeight / maxWeight) * 100)))
                        return (
                          <li key={f.feature} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-ink-soft">{f.labelVi}</span>
                              <span className="font-semibold tabular-nums text-ink">{pct}%</span>
                            </div>
                            <div className="ai-telemetry-bar-track">
                              <div className="ai-telemetry-bar-fill" style={{ width: `${barPct}%` }} />
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )
              })()}
            </section>

            <section className="ui-tactile-card flex h-full flex-col p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary">Hệ thống tra cứu tri thức</p>
                  <h2 className="mt-1 font-heading text-lg font-semibold text-ink">
                    Tìm kiếm ngữ nghĩa đa ngôn ngữ
                  </h2>
                </div>
                <StatusBadge
                  tone={data.embeddingRuntime.isSemanticActive ? 'success' : 'warning'}
                  label={data.embeddingRuntime.isSemanticActive ? 'Tìm kiếm ngữ nghĩa bật' : 'Tìm kiếm từ khóa dự phòng'}
                />
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3">
                <MetricBox label="Mô hình trích xuất ngữ nghĩa" value={data.embeddingRuntime.modelId} compact />
                <MetricBox label="Số chiều đặc trưng" value={`${data.embeddingRuntime.dimension} chiều`} />
                <MetricBox label="Chế độ triển khai" value={data.embeddingRuntime.providerMode} />
                <MetricBox
                  label="Tài liệu đã đánh chỉ mục"
                  value={`${data.vectorIndexHealth.embeddedChunks} / ${data.vectorIndexHealth.publishedChunks}`}
                />
              </dl>

              <div className="mt-5 flex-1">
                <h3 className="text-sm font-semibold text-ink">Phân bố theo Tính năng AI ({windowDays} ngày)</h3>
                <div className="mt-2 space-y-2.5">
                  {data.byFeatureKind.length === 0 ? (
                    <p className="text-sm text-ink-muted">Chưa ghi nhận lượt chạy trong khung thời gian này.</p>
                  ) : (
                    data.byFeatureKind.map(item => (
                      <div key={item.featureKind} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-ink">{item.labelVi}</span>
                          <span className="tabular-nums text-ink-muted">
                            {item.totalRuns} lượt · Hoàn tất {formatPct(item.completionRate)} · P50 {formatMs(item.latencyP50Ms)}
                          </span>
                        </div>
                        <div className="ai-telemetry-bar-track">
                          <div
                            className={`ai-telemetry-bar-fill ${item.completionRate >= 0.8 ? 'ai-telemetry-bar-fill--success' : 'ai-telemetry-bar-fill--warning'}`}
                            style={{ width: `${Math.max(4, Math.round(item.completionRate * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Golden Eval Runs & CI Quality Gates */}
          <section className="ui-tactile-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-semibold text-ink">Lịch sử kiểm định chất lượng mô hình</h2>
                <p className="mt-0.5 text-sm text-ink-muted">
                  Kết quả định lượng so sánh mô hình mới với mức cơ sở trên tập dữ liệu kiểm thử chuẩn.
                </p>
              </div>
              <StatusBadge tone="info" label={`${data.recentEvalRuns.length} đợt đánh giá`} />
            </div>
            {data.recentEvalRuns.length === 0 ? (
              <p className="mt-4 text-sm text-ink-muted">Chưa có bản ghi kiểm định chất lượng nào được lưu.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Hạng mục kiểm định</TableHeaderCell>
                      <TableHeaderCell>Phiên bản mô hình</TableHeaderCell>
                      <TableHeaderCell>Chỉ số chính</TableHeaderCell>
                      <TableHeaderCell>Mức cơ sở</TableHeaderCell>
                      <TableHeaderCell>Cải thiện</TableHeaderCell>
                      <TableHeaderCell>Chi tiết đa tiêu chí</TableHeaderCell>
                      <TableHeaderCell>Trạng thái</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {evalRunsPagination.paginatedItems.map(run => (
                      <TableRow key={run.id}>
                        <TableCell>
                          <div className="font-medium text-ink">{EVAL_KIND_LABELS[run.evalKind] ?? run.evalKind}</div>
                          <div className="text-xs text-ink-muted">{run.datasetVersion} · {formatDateTime(run.createdAtUtc)}</div>
                        </TableCell>
                        <TableCell><span className="ai-telemetry-code text-ink-soft">{run.modelVersion}</span></TableCell>
                        <TableCell className="tabular-nums font-semibold text-ink">
                          {run.primaryMetricName}: {run.primaryMetricValue != null ? run.primaryMetricValue.toFixed(4) : '—'}
                        </TableCell>
                        <TableCell className="tabular-nums text-ink-muted">
                          {run.baselineMetricValue != null ? run.baselineMetricValue.toFixed(4) : '—'}
                        </TableCell>
                        <TableCell className={`tabular-nums font-semibold ${run.gainOverBaseline != null && run.gainOverBaseline < 0 ? 'text-status-error-text' : 'text-status-success-text'}`}>
                          {run.gainOverBaseline != null ? `${run.gainOverBaseline >= 0 ? '+' : ''}${(run.gainOverBaseline * 100).toFixed(1)}%` : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-ink-soft">{parseEvalExtra(run) || '—'}</TableCell>
                        <TableCell>
                          <StatusBadge tone={run.status === 'PASSED' ? 'success' : 'danger'} label={displayLabel(run.status)} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {evalRunsPagination.showPagination && (
                  <div className="mt-3">
                    <Pagination
                      page={evalRunsPagination.page}
                      pages={evalRunsPagination.pages}
                      total={evalRunsPagination.total}
                      pageSize={evalRunsPagination.pageSize}
                      onPage={evalRunsPagination.setPage}
                      onPageSizeChange={evalRunsPagination.setPageSize}
                    />
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Model Version Performance Breakdown */}
          <section className="ui-tactile-card p-5">
            <h2 className="font-heading text-lg font-semibold text-ink">Hiệu năng thực tế theo phiên bản mô hình</h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              Tổng hợp trực tiếp từ nhật ký vận hành AI và lịch sử tra cứu tri thức học vụ trong phạm vi quyền truy cập.
            </p>
            <div className="mt-4 overflow-x-auto">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Phiên bản mô hình</TableHeaderCell>
                    <TableHeaderCell>Tổng lượt</TableHeaderCell>
                    <TableHeaderCell>Hoàn tất</TableHeaderCell>
                    <TableHeaderCell>Dự phòng</TableHeaderCell>
                    <TableHeaderCell>Tỉ lệ thành công</TableHeaderCell>
                    <TableHeaderCell>Độ trễ P50 / P95</TableHeaderCell>
                    <TableHeaderCell>Hài lòng / Chưa hài lòng</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {modelVersionPagination.paginatedItems.map(row => (
                    <TableRow key={row.modelVersion}>
                      <TableCell><span className="ai-telemetry-code font-semibold text-ink">{row.modelVersion}</span></TableCell>
                      <TableCell className="tabular-nums">{row.totalRuns}</TableCell>
                      <TableCell className="tabular-nums">{row.completedRuns}</TableCell>
                      <TableCell className="tabular-nums">{row.fallbackRuns}</TableCell>
                      <TableCell className="tabular-nums font-medium">{formatPct(row.completionRate)}</TableCell>
                      <TableCell className="tabular-nums text-ink-soft">
                        {formatMs(row.latencyP50Ms)} / {formatMs(row.latencyP95Ms)}
                      </TableCell>
                      <TableCell className="tabular-nums">{row.positiveFeedback} / {row.negativeFeedback}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {modelVersionPagination.showPagination && (
                <div className="mt-3">
                  <Pagination
                    page={modelVersionPagination.page}
                    pages={modelVersionPagination.pages}
                    total={modelVersionPagination.total}
                    pageSize={modelVersionPagination.pageSize}
                    onPage={modelVersionPagination.setPage}
                    onPageSizeChange={modelVersionPagination.setPageSize}
                  />
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function AiSafetyFlagsCard({ snapshot }: { snapshot?: AiSafetyFlagsSnapshot | null }) {
  const liveFlags = resolveLiveSafetyFlags(snapshot)
  const allCompliant = liveFlags
    ? liveFlags.every((flag) => flag.expectedEnabled == null || flag.enabled === flag.expectedEnabled)
    : null

  return (
    <section
      aria-labelledby="ai-safety-flags-heading"
      className="ui-tactile-card p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Chính sách An toàn Học thuật (Chỉ đọc)
          </p>
          <h2 id="ai-safety-flags-heading" className="mt-1 font-heading text-lg font-semibold text-ink">
            Cấu hình An toàn Học thuật AI
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Giám sát cấu hình bảo vệ chống chấm điểm tự động (5 cờ chấm điểm luôn tắt) và duy trì cảnh báo rủi ro tiến độ luôn bật.
          </p>
        </div>
        {liveFlags ? (
          <StatusBadge
            tone={allCompliant ? 'success' : 'danger'}
            label={allCompliant ? 'Đạt chuẩn an toàn học thuật' : 'Phát hiện lệch cấu hình an toàn'}
          />
        ) : (
          <StatusBadge tone="warning" label="Chờ dữ liệu máy chủ" />
        )}
      </div>

      {!liveFlags ? (
        <div
          role="status"
          className="rounded-lg border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-status-warning-text space-y-1.5"
        >
          <p className="font-semibold">
            Chưa nhận được cấu hình cờ an toàn trực tiếp từ máy chủ để xác minh trạng thái bật/tắt.
          </p>
          <p className="text-ink-soft">
            Trang giám sát chỉ hiển thị trạng thái thực tế khi nhận được dữ liệu xác minh từ hệ thống.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {snapshot?.verifiedAtUtc && (
            <p className="text-xs text-ink-muted">
              Xác minh trực tiếp từ máy chủ lúc: <strong>{formatDateTime(snapshot.verifiedAtUtc)}</strong>
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {liveFlags.map((flag) => {
              const matchesExpected = flag.expectedEnabled == null || flag.enabled === flag.expectedEnabled
              return (
                <div
                  key={flag.key}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-hairline bg-canvas p-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{flag.labelVi || flag.key}</span>
                      <StatusBadge
                        tone={matchesExpected ? 'success' : 'danger'}
                        label={flag.enabled ? 'Đang bật' : 'Đang tắt'}
                      />
                    </div>
                    {flag.description && (
                      <p className="text-xs text-ink-muted">{flag.description}</p>
                    )}
                  </div>
                  {flag.expectedEnabled != null && (
                    <p className="text-xs text-ink-muted">
                      Mức quy chuẩn: <strong className="text-ink-soft">{flag.expectedEnabled ? 'Bật' : 'Tắt'}</strong>
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

function MetricBox({ label, value, compact = false }: { label: string; value: string; compact?: boolean }) {
  return (
    <div className="rounded-lg border border-hairline bg-canvas p-3">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className={`mt-1 font-bold tabular-nums text-ink ${compact ? 'ai-telemetry-code break-all' : 'text-base'}`}>
        {value}
      </dd>
    </div>
  )
}
