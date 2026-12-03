import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { displayLabel } from '../../components/ui/display-label'
import { HistoryTimeline } from '../../components/ui/HistoryTimeline'
import * as results from '../../services/api/project-results.api'
import type { PagedResult } from '../../types/backend'
import type { ProjectResult, ResultRevisionSummary, StudentResult } from './result-types'
import { ProjectResultBreakdown } from './ProjectResultBreakdown'
import { appealError, AppealPaging } from './appeal-ui'

export function ResultHistoryPanel({ projectId, studentId }: { projectId: number; studentId?: number }) {
  const [history, setHistory] = useState<PagedResult<ResultRevisionSummary> | null>(null), [page, setPage] = useState(1)
  const [result, setResult] = useState<ProjectResult | StudentResult | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0)
  const generation = useRef(0)
  useEffect(() => {
    const abort = new AbortController(), current = ++generation.current
    setBusy(true); setHistory(null); setResult(null); setError('')
    const read = studentId == null ? results.getProjectResultHistory(projectId, page, 10, abort.signal) : results.getStudentResultHistory(projectId, studentId, page, 10, abort.signal)
    read.then(value => { if (current === generation.current) setHistory(value) }).catch(cause => { if (current === generation.current) setError(appealError(cause)) }).finally(() => { if (current === generation.current) setBusy(false) })
    return () => { abort.abort(); generation.current++ }
  }, [projectId, studentId, page, revision])
  async function select(version: number) {
    const current = ++generation.current
    setBusy(true); setError(''); setResult(null)
    try {
      const next = studentId == null ? await results.getProjectResultVersion(projectId, version) : await results.getStudentResultVersion(projectId, studentId, version)
      if (current === generation.current) {
        if (next.projectId !== projectId || next.version !== version || (studentId != null && (!('studentId' in next) || next.studentId !== studentId))) throw new Error('Result context mismatch')
        setResult(next)
      }
    } catch (cause) { if (current === generation.current) setError(appealError(cause)) }
    finally { if (current === generation.current) setBusy(false) }
  }
  return (
    <section className="overflow-hidden rounded-2xl border border-hairline bg-card shadow-xs" aria-label="Lịch sử phiên bản kết quả">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline p-5 sm:px-6">
        <div>
          <h2 className="font-heading text-base font-bold text-ink">Lịch sử phiên bản kết quả</h2>
          <p className="mt-0.5 text-xs text-ink-muted">Chọn một phiên bản để đối chiếu cấu thành điểm đã lưu theo thời điểm công bố.</p>
        </div>
        <Button variant="secondary" size="sm" className="min-h-10 shrink-0" disabled={busy} onClick={() => setRevision(value => value + 1)}>
          Tải lại lịch sử
        </Button>
      </div>
      <div className="space-y-4 p-5 sm:p-6">
        {error && <p role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-3.5 text-sm text-status-error-text">{error}</p>}
        {busy && <p role="status" className="text-sm text-ink-muted">Đang tải phiên bản…</p>}
        {history && (
          <>
            <HistoryTimeline
              emptyLabel="Chưa có phiên bản kết quả đã công bố."
              items={history.items.map(item => ({
                at: item.publishedAt,
                actor: item.publishedByName ?? 'Cán bộ bộ môn',
                action: (
                  <button
                    type="button"
                    disabled={busy}
                    className="inline-flex min-h-10 items-center rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-left text-sm font-semibold text-primary underline transition hover:border-primary hover:bg-primary-subtle"
                    onClick={() => void select(item.version)}
                  >
                    v{item.version} · {item.totalScore} · {displayLabel(item.outcome)}{item.supersedesVersion != null && ` · thay v${item.supersedesVersion}`}
                  </button>
                ),
                note: item.reason,
              }))}
            />
            <AppealPaging page={page} totalCount={history.totalCount} busy={busy} onChange={setPage} />
          </>
        )}
        {result && (
          <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-4">
            <p className="text-sm font-semibold text-ink">Phiên bản đã chọn: v{result.version} · {result.totalScore} · {displayLabel(result.outcome)}</p>
            <ProjectResultBreakdown target={studentId == null ? 'project' : 'student'} breakdown={result.breakdown} contributions={'contributions' in result ? result.contributions : undefined} />
          </div>
        )}
      </div>
    </section>
  )
}
