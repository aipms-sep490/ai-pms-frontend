import { useRef, useState } from 'react'
import { checkSubmissionPreflight, formatAiSuiteError } from './ai-suite-api'
import type { SubmissionPreflightDto, SubmissionPreflightTarget } from './ai-suite.types'
import { AiSuiteCardShell } from './AiSuiteCardShell'

const TARGET_LABEL: Record<SubmissionPreflightTarget, string> = {
  FINAL_SUBMISSION: 'Hồ sơ bàn giao cuối kỳ',
  COLD: 'Hồ sơ tài liệu chuyên ngành',
  REVIEW_GATE: 'Hồ sơ Chặng',
}

const VERDICT_META: Record<string, { label: string; cls: string }> = {
  COMPLETE_SECTION: { label: 'Đủ mục', cls: 'ais-pill ais-pill--success' },
  NEEDS_REVIEW: { label: 'Cần rà soát', cls: 'ais-pill ais-pill--warning' },
  NOT_FOUND: { label: 'Chưa thấy', cls: 'ais-pill ais-pill--danger' },
  READY: { label: 'Đủ mục', cls: 'ais-pill ais-pill--success' },
  WARNING: { label: 'Cần rà soát', cls: 'ais-pill ais-pill--warning' },
  BLOCKING_ISSUES: { label: 'Chưa thấy', cls: 'ais-pill ais-pill--danger' },
}

const CHECK_STATUS_META: Record<string, { label: string; cls: string; group: 'ok' | 'warn' | 'missing' }> = {
  COMPLETE_SECTION: { label: 'Đủ mục', cls: 'ais-pill ais-pill--success', group: 'ok' },
  NEEDS_REVIEW: { label: 'Cần rà soát', cls: 'ais-pill ais-pill--warning', group: 'warn' },
  NOT_FOUND: { label: 'Chưa thấy', cls: 'ais-pill ais-pill--danger', group: 'missing' },
  PASS: { label: 'Đủ mục', cls: 'ais-pill ais-pill--success', group: 'ok' },
  WARN: { label: 'Cần rà soát', cls: 'ais-pill ais-pill--warning', group: 'warn' },
  FAIL: { label: 'Chưa thấy', cls: 'ais-pill ais-pill--danger', group: 'missing' },
}

export function SubmissionPreflightPanel({
  projectId,
  target,
  targetId,
}: {
  projectId: number
  target: SubmissionPreflightTarget
  targetId?: number | null
}) {
  const scopeKey = `${projectId}:${target}:${targetId ?? 'none'}`
  const [resultState, setResultState] = useState<{
    scopeKey: string
    data: SubmissionPreflightDto | null
    error: string | null
  }>({ scopeKey, data: null, error: null })
  const [loadingScopeKey, setLoadingScopeKey] = useState<string | null>(null)
  const requestSeqRef = useRef(0)

  const data = resultState.scopeKey === scopeKey ? resultState.data : null
  const error = resultState.scopeKey === scopeKey ? resultState.error : null
  const loading = loadingScopeKey === scopeKey

  const handleCheck = async () => {
    const reqId = ++requestSeqRef.current
    const capturedScope = scopeKey
    setLoadingScopeKey(capturedScope)
    setResultState((prev) => ({
      scopeKey: capturedScope,
      data: prev.scopeKey === capturedScope ? prev.data : null,
      error: null,
    }))
    try {
      const next = await checkSubmissionPreflight(projectId, { target, targetId: targetId ?? null })
      if (requestSeqRef.current === reqId) {
        setResultState({ scopeKey: capturedScope, data: next, error: null })
      }
    } catch (err) {
      if (requestSeqRef.current === reqId) {
        setResultState({
          scopeKey: capturedScope,
          data: null,
          error: formatAiSuiteError(err, 'Không thể chạy kiểm tra tiền nộp lúc này.'),
        })
      }
    } finally {
      if (requestSeqRef.current === reqId) {
        setLoadingScopeKey((current) => (current === capturedScope ? null : current))
      }
    }
  }

  const verdict = data ? VERDICT_META[data.verdict] ?? VERDICT_META.WARNING : null
  const completeCount = data
    ? data.checks.filter((chk) => (CHECK_STATUS_META[chk.status]?.group ?? 'warn') === 'ok').length
    : 0
  const reviewCount = data
    ? data.checks.filter((chk) => (CHECK_STATUS_META[chk.status]?.group ?? 'warn') === 'warn').length
    : 0
  const missingCount = data
    ? data.checks.filter((chk) => (CHECK_STATUS_META[chk.status]?.group ?? 'warn') === 'missing').length
    : 0

  return (
    <AiSuiteCardShell
      icon="verified_user"
      title={`AI Rà soát Tiền nộp · ${TARGET_LABEL[target]}`}
      badge="Rà soát định tính"
      subtitle="Đối chiếu danh mục bắt buộc, tệp đính kèm và bố cục tài liệu để phát hiện sớm mục còn thiếu trước khi gửi thẩm định."
      meta={data?.meta}
      error={error}
      actions={
        <button type="button" className="ais-btn ais-btn--primary" disabled={loading} onClick={() => void handleCheck()}>
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">fact_check</span>
          {loading ? 'Đang rà soát hồ sơ…' : data ? 'Rà soát lại' : 'Rà soát trước khi gửi'}
        </button>
      }
    >
      {data && (
        <div className="space-y-3 text-xs">
          <div className="ais-subcard space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {verdict && <span className={verdict.cls}>{verdict.label}</span>}
                <strong className="text-xs font-semibold text-ink tabular-nums">
                  {completeCount} đủ mục · {reviewCount} cần rà soát · {missingCount} chưa thấy
                </strong>
              </div>
            </div>
            <p className="leading-relaxed text-ink-soft">{data.summary}</p>
          </div>

          <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card">
            {data.checks.map((chk, idx) => {
              const st = CHECK_STATUS_META[chk.status] ?? CHECK_STATUS_META.WARN
              return (
                <li key={idx} className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-ink">{chk.item}</strong>
                    <span className={st.cls}>{st.label}</span>
                  </div>
                  <p className="mt-1 text-ink-soft">{chk.detail}</p>
                  {chk.fixSuggestion && (
                    <p className="mt-1 font-medium text-primary">Gợi ý bổ sung: {chk.fixSuggestion}</p>
                  )}
                </li>
              )
            })}
          </ul>

          {data.priorityFixes.length > 0 && (
            <div className="rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-status-warning-text">
              <p className="font-bold">Việc ưu tiên hoàn tất trước khi gửi thẩm định:</p>
              <ul className="mt-1 list-disc pl-5 space-y-0.5">
                {data.priorityFixes.map((f, i) => <li key={i}>{f}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </AiSuiteCardShell>
  )
}
