import { useEffect, useState } from 'react'
import { Avatar } from '../../../components/ui/Avatar'
import { humanizeWorkflowReason } from '../../../components/ui/workflow-action-gate'
import { displayLabel } from '../../../components/ui/display-label'
import { Pagination } from '../../../components/ui/Pagination'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { HttpError } from '../../../services/http/http-client'
import type { SupervisorCandidateDto } from '../../../types/backend'
import {
  createSupervisorRecommendationRun,
  getSupervisorRecommendationHistory,
  getSupervisorRecommendationRun,
  previewSupervisorRecommendations,
  type SupervisorRecommendationAssignmentType,
  type SupervisorRecommendationItem,
  type SupervisorRecommendationRun,
  type SupervisorRecommendationRunSummary,
} from '../api/supervisor-recommendation-api'

const scorePercent = (score: number) => `${Math.round(Math.max(0, Math.min(1, score)) * 100)}%`

const EXPERTISE_STATUS_LABEL: Record<string, string> = {
  UNKNOWN: 'Giảng viên chưa khai báo chuyên môn.',
  NO_MATCH: 'Chuyên môn hiện khai báo không khớp ngành yêu cầu.',
}

function recommendationFailure(reason: unknown): string {
  if (reason instanceof HttpError) {
    if (reason.problem?.code === 'ACADEMIC_SCOPE_UNKNOWN') return 'Chưa thể xem gợi ý vì đồ án chưa có bản chốt phạm vi học thuật. Bạn vẫn có thể chọn giảng viên ở danh sách bên dưới.'
    if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.'
    if (reason.status === 403) return 'Bạn chưa có quyền xem gợi ý giảng viên cho vị trí này.'
    if (reason.status === 409) return 'Vị trí hướng dẫn này hiện chưa mở hoặc đã được xác nhận. Bạn có thể tải lại trang để cập nhật.'
  }
  return 'Chưa tải được gợi ý giảng viên. Thử tải lại để kiểm tra.'
}

/**
 * BE-18: advisory ranking of supervisors for a project, scoped to the assignment slot the leader
 * is currently filling (PRIMARY or a specific DISCIPLINE_MENTOR major). Read-only, unpersisted
 * preview — picking a suggestion only pre-selects a candidate; the student still sends the request
 * manually. AI never creates a request or an assignment (BR-60–63).
 */
export function SupervisorRecommendationPanel({ projectId, assignmentType = 'PRIMARY', majorId, majorNames = {}, candidateIds, onPick, onPickCandidate }: {
  projectId: number
  assignmentType?: SupervisorRecommendationAssignmentType
  /** Required for a DISCIPLINE_MENTOR slot; must stay unset for PRIMARY. */
  majorId?: number
  majorNames?: Record<number, string>
  /** Supervisor profile ids that are selectable in the current flow. */
  candidateIds?: ReadonlySet<number>
  onPick?: (supervisorId: number) => void
  onPickCandidate?: (candidate: SupervisorCandidateDto) => void
}) {
  const [items, setItems] = useState<SupervisorRecommendationItem[]>([])
  const [serverPage, setServerPage] = useState(1)
  const [serverPageSize, setServerPageSize] = useState(10)
  const [serverTotal, setServerTotal] = useState(0)
  const [serverTotalPages, setServerTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  // History & run saving state
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyRuns, setHistoryRuns] = useState<SupervisorRecommendationRunSummary[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [runError, setRunError] = useState('')
  const [selectedRun, setSelectedRun] = useState<SupervisorRecommendationRun | null>(null)
  const [savingRun, setSavingRun] = useState(false)
  const [saveRunSuccess, setSaveRunSuccess] = useState('')
  const [saveRunError, setSaveRunError] = useState('')

  useEffect(() => {
    setServerPage(1)
  }, [projectId, assignmentType, majorId])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setErrorMessage(null)
    void previewSupervisorRecommendations(projectId, { assignmentType, majorId, page: serverPage, pageSize: serverPageSize }, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) {
          setItems(data.candidates.items)
          setServerTotal(data.candidates.totalCount ?? data.candidates.items.length)
          setServerTotalPages(Math.max(1, data.candidates.totalPages ?? Math.ceil((data.candidates.totalCount ?? data.candidates.items.length) / serverPageSize)))
          setErrorMessage(null)
        }
      })
      .catch(reason => {
        if (controller.signal.aborted) return
        setItems([])
        setServerTotal(0)
        setServerTotalPages(1)
        setErrorMessage(recommendationFailure(reason))
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [projectId, assignmentType, majorId, serverPage, serverPageSize, revision])

  const retry = () => setRevision(value => value + 1)

  async function openHistory() {
    setHistoryOpen(true)
    setLoadingHistory(true)
    setHistoryRuns([])
    setHistoryError('')
    try {
      const res = await getSupervisorRecommendationHistory(projectId, 1, 10)
      setHistoryRuns(res.items)
    } catch (reason) {
      setHistoryError(recommendationFailure(reason))
    } finally {
      setLoadingHistory(false)
    }
  }

  async function loadRunDetail(runId: number) {
    setRunError('')
    try {
      const run = await getSupervisorRecommendationRun(projectId, runId)
      setSelectedRun(run)
    } catch (reason) {
      setRunError(recommendationFailure(reason))
    }
  }

  async function handleSaveRun() {
    setSavingRun(true)
    setSaveRunSuccess('')
    setSaveRunError('')
    try {
      const run = await createSupervisorRecommendationRun(projectId, { assignmentType, majorId })
      setSaveRunSuccess(`Đã lưu lượt gợi ý (${run.items.length} giảng viên).`)
      setSelectedRun(run)
    } catch (err) {
      setSaveRunError(recommendationFailure(err))
    } finally {
      setSavingRun(false)
    }
  }

  const activeItems = selectedRun ? selectedRun.items : items
  const recPager = useClientPagination(activeItems, 10)

  return <section className="rounded-xl border border-hairline bg-card p-5 shadow-xs">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="font-heading text-lg font-semibold text-ink">Gợi ý giảng viên hướng dẫn</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-muted">Danh sách xếp hạng theo chuyên môn và năng lực tiếp nhận. Đây chỉ là gợi ý tham khảo; bạn vẫn tự chọn và gửi lời mời.</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={savingRun || loading || items.length === 0}
          className="text-xs font-semibold text-primary underline underline-offset-4 disabled:opacity-50"
          onClick={() => void handleSaveRun()}
        >
          {savingRun ? 'Đang lưu…' : 'Lưu kết quả gợi ý'}
        </button>
        <button
          type="button"
          className="text-xs font-semibold text-ink-muted hover:text-ink underline underline-offset-4"
          onClick={() => void openHistory()}
        >
          Lịch sử gợi ý
        </button>
      </div>
    </div>

    {saveRunSuccess && <p role="status" className="mt-2 text-xs text-status-success-text">{saveRunSuccess}</p>}
    {saveRunError && <p role="alert" className="mt-2 text-xs text-status-error-text">{saveRunError}</p>}
    {runError && <p role="alert" className="mt-2 text-xs text-status-error-text">{runError}</p>}

    {selectedRun && (
      <div className="mt-3 flex items-center justify-between rounded-lg bg-canvas p-3 border border-hairline">
        <p className="text-xs text-ink-soft">
          Đang xem kết quả lịch sử <strong>{displayLabel(selectedRun.assignmentType)}</strong> (Tạo lúc: {new Date(selectedRun.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })})
        </p>
        <button
          type="button"
          className="text-xs font-semibold text-primary underline"
          onClick={() => setSelectedRun(null)}
        >
          Quay lại gợi ý trực tiếp
        </button>
      </div>
    )}

    {historyOpen && (
      <div className="mt-3 rounded-lg border border-hairline bg-canvas p-3 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-ink uppercase tracking-wide">Lịch sử các phiên gợi ý đã lưu</h3>
          <button
            type="button"
            className="text-xs text-ink-muted hover:underline"
            onClick={() => setHistoryOpen(false)}
          >
            Đóng
          </button>
        </div>
        {loadingHistory && <p className="text-xs text-ink-muted">Đang tải lịch sử…</p>}
        {historyError && <p role="alert" className="text-xs text-status-error-text">{historyError}</p>}
        {!loadingHistory && !historyError && historyRuns.length === 0 && (
          <p className="text-xs text-ink-muted">Chưa có phiên gợi ý nào được lưu cho đồ án này.</p>
        )}
        {historyRuns.length > 0 && (
          <ul className="space-y-1.5">
            {historyRuns.map((r, idx) => (
              <li key={r.id} className="flex items-center justify-between text-xs rounded bg-card p-2 border border-hairline">
                <span>
                  <strong>Lượt {historyRuns.length - idx}</strong> · {displayLabel(r.assignmentType)}{r.majorId && majorNames[r.majorId] ? ` (${majorNames[r.majorId]})` : ''} · {new Date(r.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                </span>
                <button
                  type="button"
                  className="font-semibold text-primary hover:underline"
                  onClick={() => void loadRunDetail(r.id)}
                >
                  Xem ({r.itemCount} GV)
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )}

    {loading && !selectedRun && <p role="status" className="mt-4 text-sm text-ink-muted">Đang tải gợi ý…</p>}
    {!loading && errorMessage && !selectedRun && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-error-border bg-status-error-bg p-3 text-sm text-status-error-text"><span>{errorMessage}</span><button type="button" className="min-h-11 font-semibold underline" onClick={retry}>Tải lại</button></div>}
    {!loading && !errorMessage && activeItems.length === 0 && <p className="mt-4 text-sm text-ink-muted">Chưa có gợi ý nào cho vị trí này.</p>}
    {!loading && !errorMessage && activeItems.length > 0 && (
      <>
        <ol className="mt-4 space-y-3">
          {(selectedRun ? recPager.paginatedItems : items).map((item, index) => <RecommendationRow key={item.candidate.id} item={item} rank={((selectedRun ? recPager.page : serverPage) - 1) * (selectedRun ? recPager.pageSize : serverPageSize) + index + 1}
            selectable={item.currentlyEligible !== false && (!candidateIds || candidateIds.has(item.candidate.id))} onPick={onPick} onPickCandidate={onPickCandidate} />)}
        </ol>
        {selectedRun ? (
          recPager.showPagination && (
            <div className="mt-4 border-t border-hairline pt-3">
              <Pagination
                page={recPager.page}
                pages={recPager.pages}
                total={recPager.total}
                pageSize={recPager.pageSize}
                onPage={recPager.setPage}
                onPageSizeChange={recPager.setPageSize}
              />
            </div>
          )
        ) : (
          (serverTotalPages > 1 || serverTotal > serverPageSize) && (
            <div className="mt-4 border-t border-hairline pt-3">
              <Pagination
                page={serverPage}
                pages={serverTotalPages}
                total={serverTotal}
                pageSize={serverPageSize}
                onPage={setServerPage}
                onPageSizeChange={(nextSize) => { setServerPageSize(nextSize); setServerPage(1) }}
              />
            </div>
          )
        )}
      </>
    )}
  </section>
}

const RECOMMENDATION_REASON_LABELS: Record<string, string> = {
  ELIGIBLE_AT_GENERATION: 'Đủ điều kiện lúc gợi ý',
  EXPERTISE_MATCHED: 'Chuyên môn phù hợp',
  EXPERTISE_NO_MATCH: 'Chuyên môn chưa khớp',
  EXPERTISE_UNKNOWN: 'Chưa khai báo chuyên môn',
  CAPACITY_AVAILABLE: 'Còn suất hướng dẫn',
  ADVISORY_ONLY: 'Gợi ý tham khảo',
  ELIGIBILITY_CHANGED: 'Điều kiện tiếp nhận đã thay đổi',
  SELECTION_NOT_AVAILABLE: 'Đợt chọn giảng viên hiện không mở',
  CAPACITY_EXCEEDED: 'Đã đạt giới hạn nhóm hướng dẫn',
  SUPERVISOR_ROLE_CONFLICT: 'Đã có vai trò hướng dẫn khác trong đồ án này',
}

function recommendationReasonLabel(code: string): string {
  const key = code.trim().toUpperCase()
  if (Object.hasOwn(RECOMMENDATION_REASON_LABELS, key)) {
    return RECOMMENDATION_REASON_LABELS[key]
  }
  return humanizeWorkflowReason(code)
}

function RecommendationRow({ item, rank, selectable, onPick, onPickCandidate }: {
  item: SupervisorRecommendationItem; rank: number; selectable: boolean; onPick?: (supervisorId: number) => void; onPickCandidate?: (candidate: SupervisorCandidateDto) => void
}) {
  const { candidate } = item
  const hasPicker = Boolean(onPick || onPickCandidate)
  const handlePick = () => {
    if (onPickCandidate) onPickCandidate(candidate)
    else onPick?.(candidate.id)
  }
  return <li className="rounded-xl border border-hairline bg-card p-4 shadow-xs">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-xs font-bold text-primary">{rank}</span>
          <Avatar name={candidate.fullName} size="sm" />
          <h3 className="text-base font-bold text-ink">{candidate.fullName}</h3>
        </div>
        {candidate.departmentName?.trim() && <p className="mt-1 text-xs text-ink-muted">{candidate.departmentName}</p>}
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="rounded-full border border-primary/20 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary">Phù hợp {scorePercent(item.score)}</span>
        <span className="text-xs text-ink-muted">Còn nhận {candidate.remainingSlots} nhóm</span>
      </div>
    </div>
    {item.matchedExpertise.length > 0
      ? <div className="mt-3 flex flex-wrap gap-1.5">
        {item.matchedExpertise.map(tag => <span key={tag} className="rounded-full border border-hairline bg-canvas px-2.5 py-0.5 text-xs text-ink-soft">{tag}</span>)}
      </div>
      : EXPERTISE_STATUS_LABEL[item.expertiseStatus] && <p className="mt-3 text-xs text-ink-muted">{EXPERTISE_STATUS_LABEL[item.expertiseStatus]}</p>}

    {/* Generation reasons & criteria */}
    {item.reasons.length > 0 && (
      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-ink-muted">
        <span className="font-semibold text-ink-soft">Tiêu chí:</span>
        {item.reasons.map((r) => (
          <span key={r} className="rounded bg-canvas px-1.5 py-0.5 border border-hairline">{recommendationReasonLabel(r)}</span>
        ))}
      </div>
    )}

    {/* Current eligibility check vs generation time */}
    {item.currentlyEligible === false && (
      <div className="mt-2 rounded-md border border-status-error-border bg-status-error-bg p-2 text-xs text-status-error-text">
        <span className="inline-flex items-center gap-1 font-semibold"><span className="material-symbols-outlined text-[15px]" aria-hidden="true">warning</span>Cảnh báo:</span> Giảng viên này hiện không còn đủ điều kiện tiếp nhận (đã thay đổi sau thời điểm gợi ý).
        {item.currentReasons.length > 0 && (
          <span className="block mt-0.5">Lý do: {item.currentReasons.map(recommendationReasonLabel).join(', ')}</span>
        )}
      </div>
    )}

    {hasPicker && selectable && <button type="button" onClick={handlePick} className="mt-3 min-h-11 rounded-lg border border-primary px-4 text-sm font-semibold text-primary hover:bg-primary-subtle">Chọn giảng viên này</button>}
    {hasPicker && !selectable && <p className="mt-3 text-xs text-ink-muted">Giảng viên này hiện không nằm trong danh sách có thể mời.</p>}
  </li>
}
