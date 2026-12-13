import { useEffect, useMemo, useState } from 'react'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { HttpError } from '../../../services/http/http-client'
import { getAiRun, getProjectAiRuns, type AiRunDto, type AiRunKind } from '../ai-api'
import { EvidenceReferences } from './EvidenceReferences'

const kindLabel: Record<string, string> = { PROJECT_ASK: 'Hỏi trợ lý', REPORT_SUMMARY: 'Tóm tắt báo cáo', PROGRESS_ANALYSIS: 'Phân tích tiến độ', DELIVERABLE_REVIEW: 'Rà soát hạng mục theo Rubric' }
const statusLabel: Record<string, string> = { RUNNING: 'Đang xử lý', COMPLETED: 'Hoàn tất', FAILED: 'Lỗi', INSUFFICIENT_EVIDENCE: 'Chưa đủ chứng cứ', FALLBACK: 'Phản hồi dự phòng' }
const describeKind = (kind: AiRunKind) => kindLabel[kind] ?? kind
const describeStatus = (status: string) => statusLabel[status] ?? status
const statusTone = (status: string): 'success' | 'danger' | 'warning' | 'info' | 'neutral' => {
  if (status === 'COMPLETED') return 'success'
  if (status === 'FAILED') return 'danger'
  if (status === 'INSUFFICIENT_EVIDENCE' || status === 'FALLBACK') return 'warning'
  if (status === 'RUNNING') return 'info'
  return 'neutral'
}
const formatDateTime = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(date)
}

function RunDetail({ projectId, runId }: { projectId: number; runId: number }) {
  const [run, setRun] = useState<AiRunDto | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void getAiRun(projectId, runId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setRun(data) })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [projectId, runId])
  if (error) return <p className="mt-2 text-sm text-status-error-text">Chưa tải được chi tiết lần phân tích.</p>
  if (!run) return <p className="mt-2 text-sm text-ink-muted">Đang tải chi tiết…</p>
  // The backend re-scopes evidence on every read: a run saved under a scope the actor no
  // longer holds comes back with this errorCode and emptied evidence/result, not a hard failure.
  if (run.errorCode === 'AI_HISTORY_SCOPE_CHANGED') return <p className="mt-2 text-sm text-ink-muted">Minh chứng của lần phân tích này không còn hiển thị trong phạm vi hiện tại của bạn.</p>
  if (run.answer) return <div className="mt-2 space-y-2"><p className="whitespace-pre-wrap text-sm leading-6 text-ink-soft">{run.answer.answer}</p>{run.answer.limitationNote && <p className="text-sm text-ink-soft"><span className="font-semibold">Giới hạn:</span> {run.answer.limitationNote}</p>}<EvidenceReferences items={run.answer.evidence} /></div>
  if (run.reportSummary) return <dl className="mt-2 space-y-2 text-sm">{([['Đã hoàn thành', run.reportSummary.summary.completed], ['Đang thực hiện', run.reportSummary.summary.inProgress], ['Vướng mắc', run.reportSummary.summary.blockers], ['Rủi ro', run.reportSummary.summary.risks], ['Việc tiếp theo', run.reportSummary.summary.nextActions]] as const).map(([label, value]) => <div key={label}><dt className="font-semibold text-ink">{label}</dt><dd className="mt-1 whitespace-pre-wrap text-ink-soft">{value || 'Không có nội dung.'}</dd></div>)}</dl>
  if (run.progressAnalysis) {
    const analysis = run.progressAnalysis
    return <div className="mt-2 space-y-2 text-sm">
      {analysis.contextScope === 'MAJOR' && <p className="rounded-lg border border-status-warning-border bg-status-warning-bg p-2 text-status-warning-text">Phạm vi ngành: rủi ro toàn đồ án không khả dụng. Không có dữ liệu cho: {analysis.unavailableMetrics.join(', ')}.</p>}
      <p className="text-ink-soft">Tiến độ: {analysis.progressSummary.progressPercentage}% · Quá hạn: {analysis.progressSummary.overdueTasks} · Vướng mắc: {analysis.progressSummary.blockedTasks}</p>
      {analysis.limitations && <p className="text-ink-soft"><span className="font-semibold">Giới hạn:</span> {analysis.limitations}</p>}
    </div>
  }
  if (run.deliverableReview) {
    const rev = run.deliverableReview
    const items = rev.criteria ?? rev.findings ?? []
    const readinessLabel: Record<string, string> = {
      COMPLETE_SECTION: 'Đầy đủ mục',
      NEEDS_REVIEW: 'Cần rà soát thêm',
      NOT_FOUND: 'Chưa thấy',
      READY: 'Đầy đủ mục',
      NEEDS_REVISION: 'Cần rà soát thêm',
      NEEDS_WORK: 'Cần rà soát thêm',
      NOT_READY: 'Chưa thấy',
      INSUFFICIENT_EVIDENCE: 'Chưa thấy',
    }
    const criterionStatusLabel: Record<string, string> = {
      COMPLETE_SECTION: 'Đầy đủ mục',
      NEEDS_REVIEW: 'Cần rà soát thêm',
      NOT_FOUND: 'Chưa thấy',
      MET: 'Đầy đủ mục',
      PARTIAL: 'Cần rà soát thêm',
      PARTIALLY_MET: 'Cần rà soát thêm',
      MISSING: 'Chưa thấy',
      UNMET: 'Chưa thấy',
      INSUFFICIENT_EVIDENCE: 'Chưa thấy',
    }
    return (
      <div className="mt-2 space-y-2 text-sm">
        {(rev.rubricName || rev.readiness || typeof rev.readinessPercent === 'number') && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink">
            {rev.rubricName && <span className="font-semibold">Bộ tiêu chí: {rev.rubricName}</span>}
            {rev.readiness && (
              <span className="rounded-full border border-hairline bg-canvas px-2 py-0.5 font-medium text-ink">
                Mức sẵn sàng: {readinessLabel[rev.readiness] ?? rev.readiness}
                {typeof rev.readinessPercent === 'number' ? ` (${rev.readinessPercent}%)` : ''}
              </span>
            )}
          </div>
        )}
        {rev.summary && <p className="whitespace-pre-wrap leading-6 text-ink-soft">{rev.summary}</p>}
        {items.length > 0 && (
          <ul className="list-disc space-y-2 pl-5 text-xs text-ink-soft">
            {items.slice(0, 10).map((f, idx) => (
              <li key={idx} className="space-y-0.5">
                <div>
                  {f.criterionName ? <strong className="text-ink">{f.criterionName}</strong> : null}
                  {f.status ? ` · ${criterionStatusLabel[f.status] ?? f.status}` : ''}
                  {f.detail ? `: ${f.detail}` : ''}
                </div>
                {f.findings && f.findings.length > 0 && (
                  <p className="text-ink-soft"><span className="font-medium text-ink">Nhận xét:</span> {f.findings.join('; ')}</p>
                )}
                {f.missingEvidence && f.missingEvidence.length > 0 && (
                  <p className="text-status-warning-text"><span className="font-medium">Thiếu minh chứng:</span> {f.missingEvidence.join('; ')}</p>
                )}
                {f.suggestions && f.suggestions.length > 0 && (
                  <p className="text-ink-muted"><span className="font-medium text-ink">Gợi ý cải thiện:</span> {f.suggestions.join('; ')}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        {rev.limitationNote && <p className="text-xs text-ink-muted"><span className="font-semibold">Giới hạn:</span> {rev.limitationNote}</p>}
      </div>
    )
  }
  return <p className="mt-2 text-sm text-ink-muted">Không có nội dung chi tiết cho lần phân tích này.</p>
}

/** BE-15: history of saved AI runs for a project. Read-only; AI never changes
 * state or assigns people, and runs are shown exactly as the backend returns them. */
export function AiAnalysisRunsPanel({ projectId }: { projectId: number }) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [result, setResult] = useState<{ items: AiRunDto[]; totalPages: number; totalCount: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [openId, setOpenId] = useState<number | null>(null)
  const [kindFilter, setKindFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    void getProjectAiRuns(projectId, page, pageSize, controller.signal)
      .then(data => { if (!controller.signal.aborted) { setResult({ items: data.items, totalPages: data.totalPages, totalCount: data.totalCount ?? data.items.length }); setError(false) } })
      .catch(reason => {
        if (controller.signal.aborted) return
        if (reason instanceof HttpError && reason.status === 404) { setResult({ items: [], totalPages: 0, totalCount: 0 }); setError(false) }
        else setError(true)
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [projectId, page, pageSize, revision])

  const retry = () => { setLoading(true); setError(false); setResult(null); setRevision(value => value + 1) }

  const filteredItems = useMemo(() => {
    const items = result?.items ?? []
    const q = search.trim().toLowerCase()
    return items.filter(run => {
      if (kindFilter && run.kind !== kindFilter) return false
      if (statusFilter && run.status !== statusFilter) return false
      if (q) {
        const hay = `${describeKind(run.kind)} ${describeStatus(run.status)} ${formatDateTime(run.startedAt)}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [result, kindFilter, statusFilter, search])

  const hasFilters = Boolean(kindFilter || statusFilter || search.trim())
  const clearFilters = () => { setKindFilter(''); setStatusFilter(''); setSearch('') }

  return <section className="rounded-xl border border-hairline bg-card shadow-xs overflow-hidden">
    <div className="border-b border-hairline px-5 py-4">
      <h2 className="font-heading text-lg font-semibold text-ink">Lịch sử phân tích AI</h2>
      <p className="mt-1 text-sm text-ink-muted">Các lần phân tích đã lưu của đồ án. Kết quả mang tính tham khảo; AI không đổi trạng thái hay phân công.</p>
    </div>
    {!loading && !error && result && result.items.length > 0 && (
      <FilterToolbar
        embedded
        tabs={[
          { value: '', label: 'Tất cả' },
          ...Object.entries(kindLabel).map(([value, label]) => ({ value, label })),
        ]}
        activeTab={kindFilter}
        onTabChange={setKindFilter}
        search={search}
        onSearchChange={setSearch}
        searchLabel="Tìm trong lịch sử AI"
        searchPlaceholder="Tìm loại phân tích, trạng thái hoặc ngày…"
        controls={
          <select aria-label="Trạng thái phân tích" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        }
        hasActiveFilters={hasFilters}
        onClearAll={clearFilters}
        resultSummary={`${filteredItems.length} / ${result.items.length} lần phân tích`}
      />
    )}
    <div className="p-5">
      {loading && <p role="status" className="text-sm text-ink-muted">Đang tải lịch sử…</p>}
      {!loading && error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-error-border bg-status-error-bg p-3 text-sm text-status-error-text"><span>Chưa tải được lịch sử phân tích AI.</span><button type="button" className="min-h-11 font-semibold underline" onClick={retry}>Tải lại</button></div>}
      {!loading && !error && result && result.items.length === 0 && <p className="text-sm text-ink-muted">Chưa có lần phân tích nào được lưu.</p>}
      {!loading && !error && result && result.items.length > 0 && filteredItems.length === 0 && (
        <div className="rounded-lg border border-hairline bg-canvas p-4 text-center text-sm text-ink-muted">
          <p>Không có lần phân tích nào khớp bộ lọc hiện tại.</p>
          <button type="button" className="mt-2 font-semibold text-primary underline" onClick={clearFilters}>Xóa bộ lọc</button>
        </div>
      )}
      {!loading && !error && result && filteredItems.length > 0 && <ul className="space-y-2">
        {filteredItems.map(run => {
          const open = openId === run.id
          const scopeChanged = run.errorCode === 'AI_HISTORY_SCOPE_CHANGED'
          return <li key={run.id} className="rounded-lg border border-hairline bg-card transition-colors hover:border-primary/30">
            <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : run.id)} className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{describeKind(run.kind)}</span>
                <StatusBadge tone={statusTone(run.status)} label={describeStatus(run.status)} />
                {scopeChanged && <StatusBadge tone="warning" label="Ngoài phạm vi hiện tại" />}
              </span>
              <span className="text-xs tabular-nums text-ink-muted">{formatDateTime(run.startedAt)}</span>
            </button>
            {open && <div className="border-t border-hairline px-3 pb-3 pt-2"><RunDetail projectId={projectId} runId={run.id} /></div>}
          </li>
        })}
      </ul>}
      {!loading && !error && result && result.totalPages > 1 && (
        <div className="mt-4">
          <Pagination
            page={page}
            pages={result.totalPages}
            total={result.totalCount}
            pageSize={pageSize}
            onPage={setPage}
            onPageSizeChange={nextSize => { setPageSize(nextSize); setPage(1) }}
          />
        </div>
      )}
    </div>
  </section>
}
