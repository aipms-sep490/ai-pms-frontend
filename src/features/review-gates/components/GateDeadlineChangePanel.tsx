import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { DateTimePicker } from '../../../components/ui/DateTimePicker'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { useActionConfirmation } from '../../../components/ui/useActionConfirmation'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import * as api from '../../academic/api/academic-blueprints-api'
import { dateTimeLabel, localDateTime, toUtcDateTime } from '../../execution/execution-utils'

export interface GateDeadlineOption {
  code: string
  title: string
  status?: string
  submissionDueAt?: string | null
  reviewWindowEndAt?: string | null
  revisionDueAt?: string | null
  windowEnd?: string | null
}

interface GateDeadlineChangePanelProps {
  projectId: number
  gates?: GateDeadlineOption[]
  canRequest?: boolean
  canReview?: boolean
  onChanged?: () => void
}

const GATE_STATUS_LABELS: Record<string, string> = {
  PLANNED: 'Đang mở',
  IN_REVIEW: 'Đang thẩm định',
  REVISION_REQUIRED: 'Cần chỉnh sửa',
  LOCKED: 'Chưa mở',
  PASSED: 'Đã đạt',
  FAILED: 'Không đạt',
}

function formatVnDateTime(value?: string | null): string {
  if (!value) return 'Chưa thiết lập'
  return dateTimeLabel(value)
}

function addDaysIso(baseIso: string, days: number): string {
  const ms = Date.parse(baseIso)
  if (!Number.isFinite(ms)) return baseIso
  return new Date(ms + days * 24 * 60 * 60 * 1000).toISOString()
}

export function GateDeadlineChangePanel({
  projectId,
  gates = [],
  canRequest = false,
  canReview = false,
  onChanged,
}: GateDeadlineChangePanelProps) {
  const [requests, setRequests] = useState<api.GateDeadlineChangeRequestDto[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [touched, setTouched] = useState(false)

  const [gateCode, setGateCode] = useState('')
  const [submissionDue, setSubmissionDue] = useState('')
  const [reviewEnd, setReviewEnd] = useState('')
  const [revisionDue, setRevisionDue] = useState('')
  const [reason, setReason] = useState('')
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({})
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()

  // Q-X-18: Hide PASSED and FAILED gates from deadline-change dropdown
  const eligibleGates = useMemo(
    () => gates.filter(g => g.status !== 'PASSED' && g.status !== 'FAILED'),
    [gates],
  )

  const pendingGateCodes = useMemo(
    () => new Set(requests.filter(r => r.status === 'PENDING').map(r => r.gateCode.toUpperCase())),
    [requests],
  )

  const selectableGates = useMemo(
    () => eligibleGates.filter(g => !pendingGateCodes.has(g.code.toUpperCase())),
    [eligibleGates, pendingGateCodes],
  )

  const selectedGate = useMemo(
    () => eligibleGates.find(g => g.code === gateCode) ?? eligibleGates[0] ?? null,
    [eligibleGates, gateCode],
  )

  const load = useCallback(async (options?: { preserveError?: boolean }) => {
    if (!Number.isInteger(projectId) || projectId <= 0) {
      setLoading(false)
      return
    }
    try {
      const list = await api.listGateDeadlineChangeRequests(projectId)
      setRequests(Array.isArray(list) ? list : [])
      if (!options?.preserveError) setError(null)
    } catch {
      // Non-blocking in views where blueprint deadline changes have not been initialized or are mocked
      setRequests([])
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])

  const prefillFromGate = useCallback((gate: GateDeadlineOption | null) => {
    if (!gate) {
      setSubmissionDue('')
      setReviewEnd('')
      setRevisionDue('')
      return
    }
    const rawSub = gate.submissionDueAt ?? gate.windowEnd ?? null
    const rawRev = gate.reviewWindowEndAt ?? gate.windowEnd ?? null
    const rawFix = gate.revisionDueAt ?? gate.windowEnd ?? null

    const subMs = rawSub ? Date.parse(rawSub) : Number.NaN
    const revMs = rawRev ? Date.parse(rawRev) : Number.NaN
    const fixMs = rawFix ? Date.parse(rawFix) : Number.NaN

    const effectiveSub = rawSub
    const effectiveRev =
      Number.isFinite(subMs) && (!Number.isFinite(revMs) || revMs <= subMs)
        ? addDaysIso(effectiveSub!, 3)
        : rawRev
    const effectiveRevMs = effectiveRev ? Date.parse(effectiveRev) : Number.NaN
    const effectiveFix =
      Number.isFinite(effectiveRevMs) && (!Number.isFinite(fixMs) || fixMs <= effectiveRevMs)
        ? addDaysIso(effectiveRev!, 5)
        : rawFix

    setSubmissionDue(localDateTime(effectiveSub))
    setReviewEnd(localDateTime(effectiveRev))
    setRevisionDue(localDateTime(effectiveFix))
  }, [])

  useEffect(() => {
    if (eligibleGates.length === 0) {
      setGateCode('')
      return
    }
    if (!eligibleGates.some(g => g.code === gateCode)) {
      const preferred = selectableGates[0] ?? eligibleGates[0]
      setGateCode(preferred.code)
    }
  }, [eligibleGates, selectableGates, gateCode])

  const handleToggleForm = () => {
    setError(null)
    setNotice(null)
    setTouched(false)
    if (!formOpen) {
      const preferred = selectableGates[0] ?? eligibleGates[0] ?? null
      if (preferred) {
        setGateCode(preferred.code)
        prefillFromGate(preferred)
      }
    }
    setFormOpen(v => !v)
  }

  const handleGateChange = (nextCode: string) => {
    setGateCode(nextCode)
    setError(null)
    const nextGate = eligibleGates.find(g => g.code === nextCode) ?? null
    prefillFromGate(nextGate)
  }

  // Inline live validation
  const validation = useMemo(() => {
    const subIso = toUtcDateTime(submissionDue)
    const revIso = toUtcDateTime(reviewEnd)
    const fixIso = toUtcDateTime(revisionDue)
    const gateHasPending = selectedGate ? pendingGateCodes.has(selectedGate.code.toUpperCase()) : false

    let datesError: string | null = null
    if (!subIso || !revIso || !fixIso) {
      datesError = 'Vui lòng nhập đầy đủ cả 3 mốc hạn mới (Hạn nộp, Hạn chấm, Hạn sửa).'
    } else if (subIso >= revIso || revIso >= fixIso) {
      datesError = 'Thứ tự mốc hạn chưa hợp lệ: bắt buộc Hạn nộp < Hạn chấm < Hạn sửa.'
    }

    const trimmedReason = reason.trim()
    const reasonError = !trimmedReason
      ? 'Vui lòng nhập lý do đề nghị dời hạn Chặng.'
      : trimmedReason.length > 2000
        ? 'Lý do đề nghị không được vượt quá 2000 ký tự.'
        : null

    return {
      subIso,
      revIso,
      fixIso,
      gateHasPending,
      datesError,
      reasonError,
      isValid: !gateHasPending && !datesError && !reasonError && Boolean(selectedGate),
    }
  }, [submissionDue, reviewEnd, revisionDue, reason, selectedGate, pendingGateCodes])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    setError(null)
    setNotice(null)

    if (!selectedGate) {
      setError('Không còn Chặng hợp lệ để gửi đề nghị dời hạn.')
      return
    }
    if (validation.gateHasPending) {
      setError(`Chặng ${selectedGate.code} đang có 1 đề nghị chờ Khoa duyệt. Vui lòng hủy đề nghị cũ hoặc chờ Khoa xử lý.`)
      return
    }
    if (validation.datesError) {
      setError(validation.datesError)
      return
    }
    if (validation.reasonError) {
      setError(validation.reasonError)
      return
    }

    setBusy(true)
    try {
      await api.createGateDeadlineChangeRequest(projectId, selectedGate.code, {
        requestedSubmissionDueAt: validation.subIso!,
        requestedReviewEndAt: validation.revIso!,
        requestedRevisionDueAt: validation.fixIso!,
        reason: reason.trim(),
      })
      setReason('')
      setSubmissionDue('')
      setReviewEnd('')
      setRevisionDue('')
      setTouched(false)
      setFormOpen(false)
      setNotice(`Đã gửi đề nghị dời hạn Chặng ${selectedGate.code} tới Khoa chủ trì.`)
      await load()
      onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể gửi đề nghị dời hạn Chặng.'))
    } finally {
      setBusy(false)
    }
  }

  const handleCancel = async (req: api.GateDeadlineChangeRequestDto) => {
    const confirmed = await requestConfirmation({
      title: `Hủy đề nghị dời hạn Chặng ${req.gateCode}?`,
      description: 'Đề nghị đang chờ Khoa duyệt sẽ bị xóa khỏi danh sách và bạn có thể tạo đề nghị mới nếu cần.',
      confirmLabel: 'Xác nhận hủy',
      danger: true,
    })
    if (confirmed === null) return

    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await api.cancelGateDeadlineChangeRequest(projectId, req.id)
      setNotice(`Đã hủy đề nghị dời hạn Chặng ${req.gateCode}.`)
      await load()
      onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể hủy đề nghị dời hạn Chặng.'))
      await load({ preserveError: true })
    } finally {
      setBusy(false)
    }
  }

  const handleReview = async (req: api.GateDeadlineChangeRequestDto, decision: 'APPROVED' | 'REJECTED') => {
    const noteText = reviewNotes[req.id]?.trim() || ''
    if (noteText.length > 2000) {
      setError('Ghi chú xử lý không được vượt quá 2000 ký tự.')
      return
    }
    const confirmed = await requestConfirmation({
      title: decision === 'APPROVED'
        ? `Phê duyệt dời hạn Chặng ${req.gateCode}?`
        : `Từ chối đề nghị dời hạn Chặng ${req.gateCode}?`,
      description: decision === 'APPROVED'
        ? 'Các mốc hạn mới sẽ được áp dụng ngay cho Chặng đánh giá của đồ án này và thông báo tới nhóm.'
        : 'Đề nghị sẽ được đánh dấu từ chối và giữ nguyên mốc hạn hiện tại của Chặng.',
      confirmLabel: decision === 'APPROVED' ? 'Xác nhận phê duyệt' : 'Xác nhận từ chối',
      danger: decision === 'REJECTED',
    })
    if (confirmed === null) return

    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await api.reviewGateDeadlineChangeRequest(projectId, req.id, {
        decision,
        reviewNotes: noteText || undefined,
        concurrencyToken: req.concurrencyToken,
      })
      setNotice(decision === 'APPROVED' ? `Đã chấp thuận dời hạn Chặng ${req.gateCode}.` : `Đã từ chối đề nghị dời hạn Chặng ${req.gateCode}.`)
      await load()
      onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        setError(humanizeHttpError(err, 'Đơn đề nghị vừa được cập nhật đồng thời. Danh sách mới đã được tải lại.'))
        await load({ preserveError: true })
      } else {
        setError(humanizeHttpError(err, 'Không thể xử lý đơn đề nghị dời hạn.'))
      }
    } finally {
      setBusy(false)
    }
  }

  if (!canRequest && !canReview && requests.length === 0) return null

  const pendingCount = requests.filter(r => r.status === 'PENDING').length
  const showDatesInlineError = Boolean(
    validation.datesError && (touched || (submissionDue && reviewEnd && revisionDue)),
  )
  const showReasonInlineError = Boolean(touched && validation.reasonError)

  return (
    <section aria-label="Đề nghị điều chỉnh hạn Chặng đánh giá" className="rounded-xl border border-hairline bg-card p-5 shadow-xs space-y-4">
      {confirmationDialog}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink">Đề nghị điều chỉnh hạn Chặng đánh giá</h2>
            {pendingCount > 0 && (
              <StatusBadge tone="warning" label={`${pendingCount} chờ Khoa duyệt`} />
            )}
          </div>
          <p className="text-xs text-ink-muted">
            Khung kế hoạch học vụ đã công bố là bất biến; điều chỉnh 3 mốc hạn của từng đồ án thực hiện qua quy trình đề nghị và Khoa chủ trì phê duyệt.
          </p>
        </div>
        {canRequest && eligibleGates.length > 0 && (
          <Button
            size="sm"
            variant={formOpen ? 'secondary' : 'primary'}
            disabled={busy || (!formOpen && selectableGates.length === 0)}
            onClick={handleToggleForm}
          >
            {formOpen ? 'Đóng biểu mẫu' : 'Đề nghị dời hạn Chặng'}
          </Button>
        )}
      </div>

      {canRequest && gates.length > 0 && eligibleGates.length === 0 && (
        <p className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink-muted">
          Tất cả các Chặng đánh giá của đồ án đã đạt hoặc đã kết thúc — không còn Chặng đủ điều kiện gửi đề nghị dời hạn.
        </p>
      )}

      {canRequest && eligibleGates.length > 0 && selectableGates.length === 0 && !formOpen && (
        <p className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
          Tất cả các Chặng chưa đạt hiện đều đã có đề nghị đang chờ Khoa duyệt. Bạn có thể hủy đề nghị cũ bên dưới nếu muốn điều chỉnh lại thời gian.
        </p>
      )}

      {error && <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-xs font-medium text-status-error-text">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs font-medium text-status-success-text">{notice}</div>}

      {canRequest && formOpen && eligibleGates.length > 0 && (
        <form onSubmit={e => void handleSubmit(e)} noValidate className="space-y-4 rounded-xl border border-hairline bg-canvas p-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-12">
            <label className="sm:col-span-12">
              <span className="font-semibold text-ink">Chặng đánh giá (chỉ hiển thị Chặng chưa đạt)</span>
              <select
                aria-label="Chọn Chặng đánh giá"
                value={selectedGate?.code ?? ''}
                disabled={busy}
                onChange={e => handleGateChange(e.target.value)}
                className="mt-1 block w-full min-h-10 rounded-lg border border-hairline bg-card px-3 text-sm text-ink"
              >
                {eligibleGates.map(g => {
                  const hasPending = pendingGateCodes.has(g.code.toUpperCase())
                  const statusText = g.status ? GATE_STATUS_LABELS[g.status] ?? g.status : null
                  return (
                    <option key={g.code} value={g.code} disabled={hasPending}>
                      {g.code} — {g.title}{statusText ? ` (${statusText})` : ''}{hasPending ? ' · Đang có đơn chờ duyệt' : ''}
                    </option>
                  )
                })}
              </select>
            </label>
          </div>

          {selectedGate && (
            <div className="rounded-lg border border-hairline bg-card p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-ink">Hạn hiện tại của Chặng {selectedGate.code} (giờ VN · UTC+7)</span>
                <span className="text-xs text-ink-muted">Đối chiếu trước khi nhập hạn mới</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-3 text-xs">
                <div className="rounded-md bg-canvas px-2.5 py-1.5">
                  <span className="block text-xs text-ink-muted">Hạn nộp hiện tại</span>
                  <strong className="tabular-nums text-ink">{formatVnDateTime(selectedGate.submissionDueAt ?? selectedGate.windowEnd)}</strong>
                </div>
                <div className="rounded-md bg-canvas px-2.5 py-1.5">
                  <span className="block text-xs text-ink-muted">Hạn chấm hiện tại</span>
                  <strong className="tabular-nums text-ink">{formatVnDateTime(selectedGate.reviewWindowEndAt ?? selectedGate.windowEnd)}</strong>
                </div>
                <div className="rounded-md bg-canvas px-2.5 py-1.5">
                  <span className="block text-xs text-ink-muted">Hạn sửa hiện tại</span>
                  <strong className="tabular-nums text-ink">{formatVnDateTime(selectedGate.revisionDueAt ?? selectedGate.windowEnd)}</strong>
                </div>
              </div>
            </div>
          )}

          {validation.gateHasPending && selectedGate && (
            <p role="alert" className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs font-semibold text-status-warning-text">
              Chặng {selectedGate.code} đã có một đề nghị đang chờ Khoa duyệt. Hãy hủy đề nghị cũ nếu cần gửi lại.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className="font-semibold text-ink">Hạn nộp mới (giờ VN) *</span>
              <DateTimePicker
                aria-label="Hạn nộp mới (giờ VN)"
                required
                disablePast
                delegatePastValidation
                value={submissionDue}
                max={reviewEnd || undefined}
                disabled={busy || validation.gateHasPending}
                aria-invalid={showDatesInlineError || undefined}
                onChange={setSubmissionDue}
                className="mt-1"
              />
            </label>
            <label>
              <span className="font-semibold text-ink">Hạn chấm mới (giờ VN) *</span>
              <DateTimePicker
                aria-label="Hạn chấm mới (giờ VN)"
                required
                disablePast
                delegatePastValidation
                value={reviewEnd}
                min={submissionDue || undefined}
                max={revisionDue || undefined}
                disabled={busy || validation.gateHasPending}
                aria-invalid={showDatesInlineError || undefined}
                onChange={setReviewEnd}
                className="mt-1"
              />
            </label>
            <label>
              <span className="font-semibold text-ink">Hạn sửa mới (giờ VN) *</span>
              <DateTimePicker
                aria-label="Hạn sửa mới (giờ VN)"
                required
                disablePast
                delegatePastValidation
                value={revisionDue}
                min={reviewEnd || undefined}
                disabled={busy || validation.gateHasPending}
                aria-invalid={showDatesInlineError || undefined}
                onChange={setRevisionDue}
                className="mt-1"
              />
            </label>
            <div className="sm:col-span-3">
              {showDatesInlineError ? (
                <p className="text-xs font-semibold text-status-error-text" role="alert">{validation.datesError}</p>
              ) : (
                <p className="text-xs text-ink-muted">Quy tắc bắt buộc: Hạn nộp mới &lt; Hạn chấm mới &lt; Hạn sửa mới (hiển thị theo giờ Việt Nam UTC+7).</p>
              )}
            </div>
          </div>

          <label className="block">
            <span className="font-semibold text-ink">Lý do đề nghị *</span>
            <textarea
              rows={2}
              required
              maxLength={2000}
              aria-label="Lý do đề nghị"
              value={reason}
              disabled={busy || validation.gateHasPending}
              onChange={e => setReason(e.target.value)}
              placeholder="Nêu rõ lý do bất khả kháng cần dời mốc Chặng..."
              className={`mt-1 block w-full rounded-lg border bg-card p-2.5 text-sm ${showReasonInlineError ? 'border-status-error-border' : 'border-hairline'}`}
            />
            {showReasonInlineError && (
              <p className="mt-1 text-xs font-semibold text-status-error-text" role="alert">{validation.reasonError}</p>
            )}
          </label>

          <div className="flex justify-end gap-2 border-t border-hairline pt-3">
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setFormOpen(false)}>Đóng</Button>
            <Button type="submit" size="sm" disabled={busy || validation.gateHasPending || Boolean(showDatesInlineError)}>
              {busy ? 'Đang gửi…' : 'Gửi đề nghị'}
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-xs text-ink-muted">Đang tải danh sách đề nghị dời hạn…</p>
      ) : requests.length === 0 ? (
        <p className="text-xs text-ink-muted">Chưa có đề nghị dời hạn Chặng nào cho đồ án này.</p>
      ) : (
        <ul className="space-y-3 text-xs">
          {requests.map(req => {
            const isPending = req.status === 'PENDING'
            const isApproved = req.status === 'APPROVED'
            const canDecide = canReview && req.canReview !== false
            const fallbackGate = gates.find(g => g.code.toUpperCase() === req.gateCode.toUpperCase())
            const oldSub = req.currentSubmissionDueAt ?? fallbackGate?.submissionDueAt ?? fallbackGate?.windowEnd ?? null
            const oldRev = req.currentReviewEndAt ?? fallbackGate?.reviewWindowEndAt ?? fallbackGate?.windowEnd ?? null
            const oldFix = req.currentRevisionDueAt ?? fallbackGate?.revisionDueAt ?? fallbackGate?.windowEnd ?? null
            const showOldDiff = isPending

            return (
              <li key={req.id} className="rounded-xl border border-hairline bg-canvas/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm text-ink">Chặng {req.gateCode}</strong>
                    <StatusBadge
                      tone={isApproved ? 'success' : req.status === 'REJECTED' ? 'danger' : 'warning'}
                      label={isApproved ? 'Đã chấp thuận' : req.status === 'REJECTED' ? 'Từ chối' : 'Chờ Khoa duyệt'}
                    />
                    {req.requestedByName && (
                      <span className="text-ink-muted">· Người gửi: <strong className="font-medium text-ink-soft">{req.requestedByName}</strong></span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs tabular-nums text-ink-muted">
                      Gửi lúc: {formatVnDateTime(req.createdAt)}
                    </span>
                    {canRequest && isPending && (
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => void handleCancel(req)}
                      >
                        Hủy đề nghị
                      </Button>
                    )}
                  </div>
                </div>

                {/* Old -> New deadline comparison grid (Vietnam time dd/MM/yyyy HH:mm) */}
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    { label: 'Hạn nộp bài', oldVal: oldSub, newVal: req.requestedSubmissionDueAt },
                    { label: 'Hạn kết thúc chấm', oldVal: oldRev, newVal: req.requestedReviewEndAt },
                    { label: 'Hạn nộp bản sửa', oldVal: oldFix, newVal: req.requestedRevisionDueAt },
                  ].map(item => (
                    <div key={item.label} className="rounded-lg border border-hairline bg-card px-3 py-2 space-y-1">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">{item.label}</span>
                      {showOldDiff && item.oldVal ? (
                        <div className="space-y-0.5 tabular-nums">
                          <div className="text-xs text-ink-muted line-through">{formatVnDateTime(item.oldVal)}</div>
                          <div className="flex items-center gap-1 text-xs font-bold text-primary">
                            <span aria-hidden="true">→</span>
                            <span>{formatVnDateTime(item.newVal)}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs font-bold tabular-nums text-ink">{formatVnDateTime(item.newVal)}</div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <p className="text-ink-soft"><strong className="text-ink">Lý do:</strong> {req.reason}</p>
                  {req.reviewNotes && (
                    <p className="text-ink-muted">
                      <strong className="text-ink-soft">Ghi chú Khoa{req.reviewedByName ? ` (${req.reviewedByName})` : ''}:</strong> {req.reviewNotes}
                    </p>
                  )}
                  {req.reviewedAt && (
                    <p className="text-xs text-ink-muted">Xử lý lúc: {formatVnDateTime(req.reviewedAt)}</p>
                  )}
                </div>

                {canDecide && isPending && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2.5">
                    <input
                      type="text"
                      maxLength={2000}
                      placeholder="Ghi chú duyệt / từ chối (tùy chọn)"
                      value={reviewNotes[req.id] ?? ''}
                      disabled={busy}
                      onChange={e => setReviewNotes(prev => ({ ...prev, [req.id]: e.target.value }))}
                      className="min-h-9 flex-1 rounded-lg border border-hairline bg-card px-2.5 text-xs"
                    />
                    <Button size="sm" disabled={busy} onClick={() => void handleReview(req, 'APPROVED')}>Phê duyệt</Button>
                    <Button size="sm" variant="danger" disabled={busy} onClick={() => void handleReview(req, 'REJECTED')}>Từ chối</Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
