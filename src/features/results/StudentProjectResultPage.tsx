import { useEffect, useState } from 'react'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { Button } from '../../components/ui/Button'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/Table'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { StatTileRow } from '../../components/ui/StatTileRow'
import { ListLoading } from '../../components/ui/ListLoading'
import { formatPercent, formatScore } from '../../components/ui/format'
import { useStudentJourney } from '../../app/context'
import { getStudentResult } from '../../services/api/project-results.api'
import { HttpError } from '../../services/http/http-client'
import type { ProjectDto } from '../../types/backend'
import type { StudentResult } from './result-types'
import { ResultCorrectionPanel } from './ResultCorrectionPanel'
import { env } from '../../app/config/env'

export function StudentProjectResultPage() {
  const journey = useStudentJourney()
  return <WorkspacePage className="space-y-6 pb-24" title="Kết quả đồ án" eyebrow="Kết quả chính thức" description="Xem điểm cá nhân và kết luận sau khi bộ môn công bố kết quả.">
    {journey.isLoading ? <ListLoading label="Đang tải hồ sơ đồ án…" />
      : journey.error ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text"><span>Chưa tải được hồ sơ đồ án.</span><button type="button" className="min-h-11 font-semibold underline" onClick={() => void journey.refreshAll()}>Tải lại hồ sơ</button></div>
      : journey.project && journey.profile ? <PublishedStudentResult key={`${journey.project.id}:${journey.profile.id}`} project={journey.project} studentId={journey.profile.id} />
      : <p className="rounded-lg border border-hairline bg-card p-5 text-sm text-ink-muted">Không tìm thấy đồ án hoặc hồ sơ sinh viên hiện tại.</p>}
  </WorkspacePage>
}

function PublishedStudentResult({ project, studentId }: { project: ProjectDto; studentId: number }) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<StudentResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void getStudentResult(project.id, studentId, controller.signal).then(value => {
      if (controller.signal.aborted) return
      if (value && (value.projectId !== project.id || value.studentId !== studentId)) throw new Error('Result context mismatch')
      setResult(value)
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof HttpError && reason.status === 403 ? 'Bạn chưa có quyền xem kết quả đồ án này.' : 'Chưa tải được kết quả. Hãy thử lại.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [project.id, studentId, revision])
  if (loading) return <ListLoading label="Đang tải kết quả…" />
  if (error) return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text"><span>{error}</span><button type="button" className="min-h-11 font-semibold underline" onClick={() => { setLoading(true); setResult(null); setError(null); setRevision(value => value + 1) }}>Tải lại</button></div>
  if (!result) {
    const projectCompleted = project.status?.toUpperCase() === 'COMPLETED'
    return <section className="grid min-h-64 place-items-center rounded-2xl border border-hairline bg-card p-8 text-center shadow-xs">
      <div className="flex flex-col items-center">
        <span className="material-symbols-outlined text-3xl text-primary" aria-hidden="true">hourglass_top</span>
        <h2 className="mt-2 text-lg font-bold text-ink">Kết quả chưa được công bố</h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-ink-muted">
          {projectCompleted
            ? 'Kết quả cấp đồ án đã được chốt, nhưng bộ môn chưa hoàn tất công bố bảng điểm cá nhân của bạn. Hãy liên hệ cán bộ bộ môn hoặc bấm tải lại sau khi bộ môn hoàn tất.'
            : 'Bạn sẽ xem được điểm và kết luận tại đây sau khi bộ môn hoàn tất quy trình công bố.'}
        </p>
        <Button
          type="button"
          variant="secondary"
          className="mt-4 min-h-11"
          onClick={() => { setLoading(true); setResult(null); setError(null); setRevision(value => value + 1) }}
        >
          Tải lại kết quả
        </Button>
      </div>
    </section>
  }
  const major = project.majors.find(item => item.majorId === result.majorId)?.majorName || 'Chuyên ngành chính'
  const schemeLabel = result.breakdown?.schemeName ? `${result.breakdown.schemeName}${result.breakdown.schemeVersion ? ` · v${result.breakdown.schemeVersion}` : ''}` : 'Phương án đánh giá đã công bố'
  const components = result.breakdown?.components ?? []
  const gradedCount = result.breakdown ? components.filter(component => component.score !== null).length : null
  const pendingCount = result.breakdown ? components.filter(component => component.score === null).length : null
  const outcomeKey = result.outcome.toUpperCase()
  const outcome = ({ PASS: 'Đạt', PASSED: 'Đạt', FAIL: 'Không đạt', FAILED: 'Không đạt' } as Record<string, string>)[outcomeKey] ?? result.outcome
  const outcomeTone = outcomeKey === 'PASS' || outcomeKey === 'PASSED' ? 'success' : outcomeKey === 'FAIL' || outcomeKey === 'FAILED' ? 'error' : 'neutral'
  const outcomeDetailKey = result.outcomeDetail ?? result.breakdown?.outcomeDetail ?? null
  const outcomeDetailNote = outcomeDetailKey ? ({
    PASSED: 'Đạt tổng điểm và không có thành phần điểm liệt (< 4.00).',
    FAILED_TOTAL: 'Không đạt — Tổng điểm thấp hơn ngưỡng đạt quy định.',
    FAILED_COMPONENT_FLOOR: 'Không đạt — Có ít nhất 1 thành phần điểm liệt (< 4.00) theo quy chế đánh giá.',
    DEFENSE_ABSENT: 'Không đạt — Ghi nhận vắng mặt bảo vệ (DEFENSE_ABSENT).',
  } as Record<string, string>)[outcomeDetailKey] ?? outcomeDetailKey : null
  const publishedFeedback = result.breakdown?.publishedFeedback ?? []
  const scorePercent = Math.min(100, Math.max(0, (result.totalScore / 10) * 100))
  const thresholdPercent = Math.min(100, Math.max(0, (result.passThreshold / 10) * 100))
  const isPass = outcomeTone === 'success'
  const isFail = outcomeTone === 'error'
  const verdictSurfaceClass = isPass
    ? 'bg-status-success-bg border-status-success-border'
    : isFail
      ? 'bg-status-error-bg border-status-error-border'
      : 'bg-canvas border-hairline'
  const verdictIconClass = isPass
    ? 'bg-card text-status-success-text border-status-success-border'
    : isFail
      ? 'bg-card text-status-error-text border-status-error-border'
      : 'bg-card text-ink-soft border-hairline'
  const verdictIconName = isPass ? 'verified' : isFail ? 'cancel' : 'fact_check'
  const scoreFillClass = isPass ? 'bg-status-success-text' : isFail ? 'bg-status-error-text' : 'bg-primary'
  const reloadResult = () => { setLoading(true); setResult(null); setError(null); setRevision(value => value + 1) }

  return <>
    <StatTileRow tiles={[
      { icon: 'score', label: 'Điểm cá nhân', value: formatScore(result.totalScore), hero: true, caption: result.version > 1 ? `Kết quả đã đính chính · Phiên bản v${result.version}` : 'Kết quả chính thức đã công bố' },
      { icon: 'rule', label: 'Ngưỡng đạt', value: formatScore(result.passThreshold), tone: 'info', caption: 'Thang điểm 10 · Điểm sàn thành phần 4,00' },
      { icon: 'task_alt', label: 'Thành phần đã chấm', value: gradedCount, tone: gradedCount !== null && pendingCount === 0 ? 'success' : 'info', caption: result.breakdown ? (components.length > 0 ? `Trên tổng số ${components.length} thành phần điểm` : 'Chưa có thành phần điểm.') : 'Chưa có chi tiết từ hệ thống.' },
      { icon: 'pending', label: 'Thành phần chờ điểm', value: pendingCount, tone: pendingCount !== null && pendingCount > 0 ? 'warning' : 'success', caption: result.breakdown ? (pendingCount === 0 ? 'Tất cả thành phần đã hoàn tất.' : 'Đang chờ hội đồng chốt điểm.') : 'Chưa có chi tiết từ hệ thống.' },
    ]} />

    <section className="overflow-hidden rounded-2xl border border-hairline bg-card shadow-xs" aria-label="Kết quả cá nhân đã công bố">
      <div className={`flex flex-col gap-5 border-b p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 ${verdictSurfaceClass}`}>
        <div className="flex min-w-0 items-start gap-4">
          <span
            aria-hidden="true"
            className={`material-symbols-outlined grid h-12 w-12 shrink-0 place-items-center rounded-2xl border text-2xl shadow-xs ${verdictIconClass}`}
          >
            {verdictIconName}
          </span>
          <div className="min-w-0">
            <dl>
              <ResultFact label="Kết luận" value={outcome} prominent tone={outcomeTone} />
            </dl>
            {outcomeDetailNote && (
              <p className={`mt-1.5 text-sm font-medium leading-relaxed ${outcomeDetailKey === 'PASSED' ? 'text-status-success-text' : 'text-status-error-text'}`}>
                {outcomeDetailNote}
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0 rounded-xl border border-hairline bg-card p-4 shadow-xs sm:min-w-72">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Tổng điểm thang 10</span>
            <span className="font-mono text-lg font-bold tabular-nums text-ink">
              {`${formatScore(result.totalScore)} / 10`}
            </span>
          </div>
          <div className="relative mt-3 h-2.5 w-full rounded-full bg-canvas border border-hairline overflow-hidden" aria-hidden="true">
            <div className={`h-full rounded-full transition-all duration-300 ${scoreFillClass}`} style={{ width: `${scorePercent}%` }} />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-ink"
              style={{ left: `${thresholdPercent}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-ink-muted tabular-nums">
            <span>0</span>
            <span className="font-medium text-ink-soft">Ngưỡng đạt: {formatScore(result.passThreshold)}</span>
            <span>10</span>
          </div>
        </div>
      </div>

      <dl className="grid gap-3 border-b border-hairline bg-card p-5 sm:grid-cols-3 sm:p-6">
        <ResultMetaTile icon="assignment_turned_in" label="Quy định đánh giá" value={schemeLabel} />
        <ResultMetaTile icon="school" label="Ngành" value={major} />
        <ResultMetaTile
          icon="schedule"
          label="Công bố lúc"
          value={new Date(result.publishedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })}
        />
      </dl>

      {result.version > 1 && (
        <div className="flex items-start gap-2.5 border-b border-hairline bg-status-warning-bg px-5 py-3.5 text-sm text-status-warning-text sm:px-6">
          <span className="material-symbols-outlined mt-0.5 text-lg shrink-0" aria-hidden="true">history</span>
          <p>Đây là kết quả đã đính chính — phiên bản {result.version}{result.supersedesVersion != null ? `, thay thế phiên bản ${result.supersedesVersion}` : ''}.</p>
        </div>
      )}

      {result.breakdown && (result.breakdown.isDemo || result.breakdown.approvalStatus !== 'APPROVED') && (
        <div className="flex items-start gap-2.5 border-b border-hairline bg-status-warning-bg px-5 py-3.5 text-sm text-status-warning-text sm:px-6">
          <span className="material-symbols-outlined mt-0.5 text-lg shrink-0" aria-hidden="true">info</span>
          <p>{result.breakdown.isLegacy ? 'Quy định đánh giá cũ, chỉ để tra cứu.' : 'Phương án đánh giá đang ở dạng thử nghiệm hoặc chưa được duyệt chính thức.'}</p>
        </div>
      )}

      {components.length > 0 && (
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-heading text-base font-bold text-ink">Chi tiết thành phần điểm</h3>
              <p className="mt-1 text-xs text-ink-muted">Thành phần chưa có điểm được đánh dấu "Chưa có điểm", không tính là 0.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {result.breakdown?.commonScore != null && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3 py-1 text-xs font-medium text-ink">
                  <span className="text-ink-muted">Khối chung:</span>
                  <strong className="font-mono tabular-nums">{formatScore(result.breakdown.commonScore)}</strong>
                </span>
              )}
              {result.breakdown?.majorAggregate != null && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3 py-1 text-xs font-medium text-ink">
                  <span className="text-ink-muted">Khối ngành:</span>
                  <strong className="font-mono tabular-nums">{formatScore(result.breakdown.majorAggregate)}</strong>
                </span>
              )}
              <span className="inline-flex items-center rounded-lg border border-hairline bg-canvas px-3 py-1 text-xs font-semibold text-ink-soft">
                {components.length} thành phần
              </span>
            </div>
          </div>

          <div className="mt-4 overflow-hidden rounded-xl border border-hairline bg-card">
            <Table stack aria-label="Chi tiết thành phần điểm">
              <TableHead>
                <TableRow head>
                  <TableHeaderCell>Thành phần</TableHeaderCell>
                  <TableHeaderCell numeric className="w-28">Trọng số</TableHeaderCell>
                  <TableHeaderCell numeric className="w-36">Điểm</TableHeaderCell>
                  <TableHeaderCell className="w-44">Trạng thái</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {components.map((component, index) => {
                  const pending = component.score === null
                  const belowFloor = !pending && component.score !== null && component.score < 4
                  const barWidth = component.score === null ? 0 : Math.min(100, Math.max(0, (component.score / 10) * 100))
                  const stageText = stageLabel(component.stage)
                  return (
                    <TableRow key={`${component.componentId}-${index}`} className="transition-colors hover:bg-canvas">
                      <TableCell label="Thành phần" className="py-3.5 font-medium text-ink">
                        <span className="block font-semibold text-ink">{component.name}</span>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center rounded-md border border-hairline bg-canvas px-2 py-0.5 text-xs font-normal text-ink-soft">
                            {scopeLabel(component.scope)}{component.majorId != null && ` · ${project.majors.find(m => m.majorId === component.majorId)?.majorName || 'Chuyên ngành khác'}`}
                          </span>
                          {stageText && (
                            <span className="inline-flex items-center rounded-md border border-hairline bg-primary-subtle px-2 py-0.5 text-xs font-medium text-primary">
                              {stageText}
                            </span>
                          )}
                          {component.isIntegration && (
                            <span className="inline-flex items-center rounded-md border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-muted">
                              Liên ngành
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell label="Trọng số" numeric className="py-3.5 align-middle">
                        <span className="inline-flex items-center rounded-md border border-hairline bg-canvas px-2.5 py-1 text-xs font-semibold tabular-nums text-ink">
                          {formatPercent(component.weightPercent)}
                        </span>
                      </TableCell>
                      <TableCell label="Điểm" numeric className="py-3.5 align-middle">
                        <div className="flex flex-col items-end gap-1">
                          <span className={`text-base font-bold tabular-nums ${belowFloor ? 'text-status-error-text' : pending ? 'text-ink-muted' : 'text-ink'}`}>
                            {formatScore(component.score)}
                          </span>
                          {!pending && (
                            <div className="h-1.5 w-20 overflow-hidden rounded-full border border-hairline bg-canvas" aria-hidden="true">
                              <div
                                className={`h-full rounded-full ${belowFloor ? 'bg-status-error-text' : 'bg-primary'}`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell label="Trạng thái" className="py-3.5 align-middle">
                        <StatusBadge
                          tone={pending ? 'warning' : belowFloor ? 'danger' : 'success'}
                          label={pending ? `Chưa có điểm (${component.finalizedEvaluators}/${component.requiredEvaluators} người chấm)` : 'Đã chấm'}
                        />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {publishedFeedback.length > 0 && (
        <div className="border-t border-hairline p-5 sm:p-6" aria-label="Nhận xét chính thức đã công bố">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-lg text-primary" aria-hidden="true">forum</span>
            <h3 className="font-heading text-base font-bold text-ink">Nhận xét từ Hội đồng & GVHD</h3>
          </div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {publishedFeedback.map((fb, idx) => (
              <li key={`${fb.source}-${idx}`} className="flex flex-col gap-2 rounded-xl border border-hairline bg-canvas p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{fb.source}</span>
                  {fb.stage && (
                    <span className="inline-flex items-center rounded-md border border-hairline bg-card px-2 py-0.5 text-xs font-medium text-ink-soft">
                      {stageLabel(fb.stage) ?? fb.stage}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-wrap leading-relaxed text-ink-soft">{fb.comments}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-canvas px-5 py-4 sm:px-6">
        <p className="text-xs leading-5 text-ink-muted">
          Điểm và kết luận lấy từ kết quả cá nhân đã công bố. {components.length === 0 && 'Chi tiết thành phần chỉ hiển thị khi hệ thống cung cấp dữ liệu được phép xem.'}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={reloadResult}>
          Tải lại kết quả
        </Button>
      </div>
    </section>
    {env.resultCorrectionEnabled && <ResultCorrectionPanel projectId={project.id} onResultChanged={() => setRevision(value => value + 1)} />}
  </>
}

function ResultFact({ label, value, prominent = false, tone = 'neutral' }: { label: string; value: string; prominent?: boolean; tone?: 'neutral' | 'success' | 'error' }) {
  const toneClass = tone === 'success' ? 'text-status-success-text' : tone === 'error' ? 'text-danger-text' : 'text-ink'
  return <div className="min-w-0"><dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt><dd className={`mt-1 break-words ${toneClass} ${prominent ? 'text-3xl font-bold sm:text-4xl' : 'text-sm font-medium'}`}>{value}</dd></div>
}

function ResultMetaTile({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-hairline bg-canvas p-3.5">
      <span
        aria-hidden="true"
        className="material-symbols-outlined grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-hairline bg-card text-lg text-primary"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
        <dd className="mt-1 break-words text-sm font-semibold text-ink">{value}</dd>
      </div>
    </div>
  )
}

function scopeLabel(scope: string) {
  return ({ COMMON: 'Điểm chung', MAJOR: 'Theo ngành', MAJOR_SPECIFIC: 'Theo ngành', INDIVIDUAL: 'Cá nhân' } as Record<string, string>)[scope.toUpperCase()] ?? scope
}

function stageLabel(stage: string | null | undefined) {
  if (!stage) return null
  return ({ COLD: 'Chấm nguội', DEFENSE: 'Bảo vệ', ON_GOING: 'Quá trình G1–G3' } as Record<string, string>)[stage.toUpperCase()] ?? stage
}
