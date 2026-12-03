import { useCallback, useContext, useEffect, useState } from 'react'
import { AuthSessionContext } from '../../auth/context/auth-session-context'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import * as api from '../api/project-checklists-api'

interface ProjectChecklistPanelProps {
  projectId: number
  gateCode: string
  canTailor?: boolean
  canAdvise?: boolean
  canScore?: boolean
  hideOnNotFound?: boolean
}

const CONSENSUS_LABELS: Record<api.ProjectGateChecklistDto['review3ConsensusStatus'], string> = {
  PENDING_RECOMMENDATIONS: 'Chờ đủ xác nhận GVHD & Phản biện',
  AGREE: 'Đồng thuận Bảo vệ',
  DISAGREE: 'Không đồng thuận',
}

interface TailorDraftRow {
  isApplicable: boolean
  naReason: string
  tailoredCheckpoints: string
  tailoredEvidence: string
  reviewerFocusPrompt: string
}

export function ProjectChecklistPanel({
  projectId,
  gateCode,
  canTailor = false,
  canAdvise = false,
  canScore = false,
  hideOnNotFound = false,
}: ProjectChecklistPanelProps) {
  const auth = useContext(AuthSessionContext)
  const currentUserId = auth?.session?.user.id ?? null

  const [checklist, setChecklist] = useState<api.ProjectGateChecklistDto | null>(null)
  const [diff, setDiff] = useState<api.ChecklistDiffPreviewDto | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tailorEditing, setTailorEditing] = useState(false)
  const [tailorDraft, setTailorDraft] = useState<Record<string, TailorDraftRow>>({})
  const [advisoryDraft, setAdvisoryDraft] = useState<Record<string, { status: string; notes: string }>>({})
  const [advisorRec, setAdvisorRec] = useState<'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED'>('PENDING')
  const [reviewerDraft, setReviewerDraft] = useState<Record<string, { score: 0 | 0.5 | 1; notes: string }>>({})
  const [reviewerRec, setReviewerRec] = useState<'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED'>('PENDING')
  const [availableTemplates, setAvailableTemplates] = useState<api.MasterChecklistTemplateDto[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('')

  const hydrateDrafts = useCallback((data: api.ProjectGateChecklistDto) => {
    setAdvisorRec(data.advisorRecommendation)
    const ownDecision = currentUserId != null
      ? data.reviewerDecisions?.find(d => d.reviewerUserId === currentUserId)
      : undefined
    setReviewerRec(ownDecision?.recommendation ?? data.reviewerRecommendation)

    const adv: Record<string, { status: string; notes: string }> = {}
    const rev: Record<string, { score: 0 | 0.5 | 1; notes: string }> = {}
    const tlr: Record<string, TailorDraftRow> = {}

    for (const item of data.items) {
      adv[item.itemCode] = { status: item.advisoryStatus ?? 'READY', notes: item.advisoryNotes ?? '' }
      const ownEval = currentUserId != null
        ? item.reviewerEvaluations?.find(e => e.reviewerUserId === currentUserId)
        : undefined
      const rawScore = ownEval ? ownEval.score : item.reviewerScore
      rev[item.itemCode] = {
        score: rawScore === 1 ? 1 : rawScore === 0.5 ? 0.5 : 0,
        notes: ownEval ? (ownEval.notes ?? '') : (item.reviewerNotes ?? ''),
      }
      tlr[item.itemCode] = {
        isApplicable: item.isApplicable,
        naReason: item.naReason ?? '',
        tailoredCheckpoints: item.tailoredCheckpoints ?? '',
        tailoredEvidence: item.tailoredEvidence ?? '',
        reviewerFocusPrompt: item.reviewerFocusPrompt ?? '',
      }
    }
    setAdvisoryDraft(adv)
    setReviewerDraft(rev)
    setTailorDraft(tlr)
  }, [currentUserId])

  const load = useCallback(async () => {
    try {
      const data = await api.getProjectGateChecklist(projectId, gateCode)
      setChecklist(data)
      hydrateDrafts(data)
      setNotFound(false)
      setError(null)
    } catch (reason) {
      if (reason instanceof HttpError && (reason.status === 404 || reason.status === 403)) {
        setNotFound(true)
        setError(null)
        if (canTailor && reason.status === 404 && typeof api.listChecklistTemplates === 'function') {
          void api.listChecklistTemplates()
            .then(list => {
              const pub = (Array.isArray(list) ? list : []).filter(t => t.status === 'PUBLISHED')
              setAvailableTemplates(pub)
              if (pub[0]) setSelectedTemplateId(String(pub[0].id))
            })
            .catch(() => { /* optional template lookup */ })
        }
        return
      }
      setError(humanizeHttpError(reason, 'Không thể tải Bảng kiểm cổng thẩm định.'))
    }
  }, [projectId, gateCode, canTailor, hydrateDrafts])

  useEffect(() => {
    void load()
  }, [load])

  const initFromTemplate = async () => {
    const tid = Number(selectedTemplateId)
    if (!tid) return
    setBusy(true); setNotice(null); setError(null)
    try {
      const created = await api.createProjectChecklistFromTemplate(projectId, gateCode, tid)
      setChecklist(created)
      hydrateDrafts(created)
      setNotFound(false)
      setNotice(`Đã khởi tạo Bảng kiểm cổng ${created.gateCode} (v${created.version}) từ mẫu Master.`)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể khởi tạo Bảng kiểm từ mẫu Master.'))
    } finally {
      setBusy(false)
    }
  }

  const saveTailoring = async () => {
    if (!checklist) return
    for (const item of checklist.items) {
      const draft = tailorDraft[item.itemCode]
      if (draft && !draft.isApplicable && !draft.naReason.trim()) {
        setError(`Tiêu chí ${item.itemCode} đánh dấu N/A bắt buộc phải nhập lý do.`)
        return
      }
    }
    setBusy(true); setNotice(null); setError(null)
    try {
      const next = await api.tailorProjectChecklist(projectId, checklist.id, {
        concurrencyToken: checklist.concurrencyToken,
        items: checklist.items.map(item => {
          const d = tailorDraft[item.itemCode]
          return {
            itemCode: item.itemCode,
            isApplicable: d ? d.isApplicable : item.isApplicable,
            naReason: d && !d.isApplicable ? d.naReason.trim() : null,
            tailoredCheckpoints: d?.tailoredCheckpoints.trim() || null,
            tailoredEvidence: d?.tailoredEvidence.trim() || null,
            reviewerFocusPrompt: d?.reviewerFocusPrompt.trim() || null,
            sourceRef: item.sourceRef ?? null,
          }
        }),
      })
      setChecklist(next)
      hydrateDrafts(next)
      setTailorEditing(false)
      setNotice('Đã lưu tùy chỉnh Bảng kiểm (Lớp 2). Bấm "Xem Diff" hoặc "Phát hành Checklist" để công bố.')
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể lưu tùy chỉnh Bảng kiểm.'))
    } finally {
      setBusy(false)
    }
  }

  const previewDiff = async () => {
    if (!checklist) return
    setBusy(true); setNotice(null)
    try {
      setDiff(await api.getChecklistDiffPreview(projectId, checklist.id))
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể xem so sánh khác biệt.')
    } finally {
      setBusy(false)
    }
  }

  const publish = async () => {
    if (!checklist) return
    setBusy(true); setNotice(null)
    try {
      const next = await api.publishProjectChecklist(projectId, checklist.id)
      setChecklist(next)
      hydrateDrafts(next)
      setDiff(null)
      setError(null)
      setNotice('Đã phát hành Bảng kiểm cổng.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể phát hành Bảng kiểm.')
    } finally {
      setBusy(false)
    }
  }

  const saveAdvisory = async () => {
    if (!checklist) return
    setBusy(true); setNotice(null)
    try {
      const items = checklist.items
        .filter(i => i.isApplicable)
        .map(i => ({
          itemCode: i.itemCode,
          status: advisoryDraft[i.itemCode]?.status ?? 'READY',
          notes: advisoryDraft[i.itemCode]?.notes?.trim() || null,
        }))
      const next = await api.submitChecklistAdvisory(projectId, checklist.id, { items, advisorRecommendation: advisorRec })
      setChecklist(next)
      hydrateDrafts(next)
      setError(null)
      setNotice('Đã lưu góp ý kiểm tra của GVHD/Cố vấn.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể lưu góp ý GVHD.')
    } finally {
      setBusy(false)
    }
  }

  const saveReviewerScore = async () => {
    if (!checklist) return
    setBusy(true); setNotice(null)
    try {
      const items = checklist.items
        .filter(i => i.isApplicable)
        .map(i => ({
          itemCode: i.itemCode,
          score: reviewerDraft[i.itemCode]?.score ?? 0,
          notes: reviewerDraft[i.itemCode]?.notes?.trim() || null,
        }))
      const next = await api.submitChecklistReviewerScore(projectId, checklist.id, { items, reviewerRecommendation: reviewerRec })
      setChecklist(next)
      hydrateDrafts(next)
      setError(null)
      setNotice('Đã lưu đánh giá độc lập của Phản biện.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể lưu điểm Bảng kiểm của Phản biện.')
    } finally {
      setBusy(false)
    }
  }

  if (notFound) {
    if (canTailor && availableTemplates.length > 0) {
      return (
        <section className="rounded-xl border border-hairline bg-card p-4 space-y-3" aria-label="Khởi tạo Bảng kiểm cổng">
          <h3 className="text-sm font-semibold text-ink">Bảng kiểm Cổng {gateCode} chưa được khởi tạo</h3>
          <p className="text-xs text-ink-muted">Chọn mẫu Bảng kiểm Master đã phát hành để khởi tạo phiên bản cá nhân hóa (Lớp 2) cho đồ án này.</p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Chọn mẫu Bảng kiểm Master"
              value={selectedTemplateId}
              onChange={e => setSelectedTemplateId(e.target.value)}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
            >
              {availableTemplates.map(t => (
                <option key={t.id} value={String(t.id)}>{t.code} — {t.name} ({t.trackCode})</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !selectedTemplateId}
              onClick={() => void initFromTemplate()}
              className="min-h-10 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
            >
              Khởi tạo Bảng kiểm từ Master
            </button>
          </div>
          {error && <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-text">{error}</div>}
        </section>
      )
    }
    if (hideOnNotFound) return null
  }
  if (error && !checklist) {
    return <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-text">{error}</div>
  }
  if (!checklist) {
    return <div className="text-xs text-ink-muted">Đang tải Bảng kiểm cổng thẩm định...</div>
  }

  return (
    <section className="rounded-xl border border-hairline bg-card p-5 space-y-4" aria-label="Project Gate Review Checklist">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Bảng kiểm Cổng {checklist.gateCode} · v{checklist.version} ({checklist.status === 'PUBLISHED' ? 'Đã phát hành' : 'Bản nháp'})
          </h3>
          <p className="text-xs text-ink-muted">
            Khuyến nghị Tiền bảo vệ: <strong>{CONSENSUS_LABELS[checklist.review3ConsensusStatus]}</strong>
            {checklist.reviewerDecisions && checklist.reviewerDecisions.length > 0 && (
              <span className="ml-2">
                ({checklist.reviewerDecisions.map(d => `${d.reviewerName ?? `#${d.reviewerUserId}`}: ${d.recommendation}`).join(' · ')})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {checklist.scoreSummary?.normalizedScoreOutOf10 != null && (
            <span className="rounded-full border border-primary/25 bg-primary-subtle px-3 py-1 text-xs font-semibold text-primary" data-testid="checklist-normalized-score">
              Điểm chuẩn hóa: {checklist.scoreSummary.normalizedScoreOutOf10.toFixed(2)}/10 · {checklist.scoreSummary.ratingBand} (N/A: {checklist.scoreSummary.naCount})
            </span>
          )}
          {canTailor && checklist.status === 'DRAFT' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setTailorEditing(prev => !prev)}
                className="rounded-md border border-hairline bg-card px-2.5 py-1 text-xs font-medium text-ink-soft hover:bg-canvas"
              >
                {tailorEditing ? 'Đóng chỉnh sửa Tailor' : 'Tùy chỉnh (Tailor)'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void previewDiff()}
                className="rounded-md border border-hairline bg-card px-2.5 py-1 text-xs font-medium text-ink-soft hover:bg-canvas"
              >
                Xem Diff Master vs Nhóm
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void publish()}
                className="rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-white hover:bg-primary-hover"
              >
                Phát hành Checklist
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-text">{error}</div>}
      {notice && <p role="status" className="rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">{notice}</p>}

      {diff && (
        <div className="rounded-lg border border-primary/25 bg-primary-subtle p-3 text-xs text-ink" data-testid="checklist-diff-preview">
          Tổng {diff.totalItems} mục · Áp dụng: {diff.applicableItems} · N/A (Conditional): {diff.naItems} · Đã cá nhân hóa: {diff.tailoredItems}
        </div>
      )}

      <div className="divide-y divide-hairline text-xs">
        {checklist.items.map(item => (
          <div key={item.id} className="py-2.5 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold text-ink">{item.itemCode}</span>
              <span className="rounded bg-canvas px-1.5 py-0.5 text-ink-soft">{item.trackScope}</span>
              <span className="rounded bg-canvas px-1.5 py-0.5 text-ink-soft">{item.priority} · trọng số {item.weight}</span>
              {!item.isApplicable && <span className="rounded border border-status-warning-border bg-status-warning-bg px-1.5 py-0.5 font-medium text-status-warning-text">N/A: {item.naReason}</span>}
              {item.advisoryStatus && <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 font-medium text-ink-soft">GVHD: {item.advisoryStatus}</span>}
              {item.reviewerScore != null && <span className="rounded border border-primary/25 bg-primary-subtle px-1.5 py-0.5 font-semibold text-primary">Phản biện TB: {item.reviewerScore}</span>}
              {item.reviewerEvaluations && item.reviewerEvaluations.length > 0 && item.reviewerEvaluations.map(ev => (
                <span key={ev.reviewerUserId} className="rounded border border-hairline bg-canvas px-1.5 py-0.5 text-ink-muted">
                  {ev.reviewerName ?? `PB #${ev.reviewerUserId}`}: {ev.score}
                </span>
              ))}
            </div>
            <div className="text-ink">{item.coreQuestion}</div>
            {item.tailoredCheckpoints && <div className="text-ink-soft">Gợi ý kiểm tra: {item.tailoredCheckpoints}</div>}
            {item.tailoredEvidence && <div className="text-primary">Minh chứng mong đợi: {item.tailoredEvidence}</div>}
            {item.advisoryNotes && <div className="text-ink-muted">Ghi chú GVHD: {item.advisoryNotes}</div>}
            {item.reviewerNotes && <div className="whitespace-pre-line text-ink-soft">Nhận xét Phản biện: {item.reviewerNotes}</div>}

            {canTailor && tailorEditing && checklist.status === 'DRAFT' && (
              <div className="mt-2 space-y-2 rounded-lg border border-hairline bg-canvas p-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  {item.priority === 'Conditional' && (
                    <label className="inline-flex items-center gap-1.5 font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={tailorDraft[item.itemCode]?.isApplicable ?? item.isApplicable}
                        onChange={e => setTailorDraft(prev => ({
                          ...prev,
                          [item.itemCode]: { ...(prev[item.itemCode] ?? { isApplicable: true, naReason: '', tailoredCheckpoints: '', tailoredEvidence: '', reviewerFocusPrompt: '' }), isApplicable: e.target.checked },
                        }))}
                      />
                      <span>Áp dụng cho đồ án này (bỏ chọn = N/A)</span>
                    </label>
                  )}
                  {item.priority === 'Conditional' && !(tailorDraft[item.itemCode]?.isApplicable ?? item.isApplicable) && (
                    <input
                      aria-label={`Lý do N/A ${item.itemCode}`}
                      placeholder="Lý do đánh dấu N/A (bắt buộc)…"
                      value={tailorDraft[item.itemCode]?.naReason ?? ''}
                      onChange={e => setTailorDraft(prev => ({
                        ...prev,
                        [item.itemCode]: { ...(prev[item.itemCode] ?? { isApplicable: false, naReason: '', tailoredCheckpoints: '', tailoredEvidence: '', reviewerFocusPrompt: '' }), naReason: e.target.value },
                      }))}
                      className="flex-1 min-w-[200px] rounded border border-hairline bg-card px-2 py-1 text-xs text-ink"
                    />
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    aria-label={`Gợi ý kiểm tra ${item.itemCode}`}
                    placeholder="Gợi ý kiểm tra theo đề tài (tailored checkpoints)…"
                    value={tailorDraft[item.itemCode]?.tailoredCheckpoints ?? ''}
                    onChange={e => setTailorDraft(prev => ({
                      ...prev,
                      [item.itemCode]: { ...(prev[item.itemCode] ?? { isApplicable: item.isApplicable, naReason: '', tailoredCheckpoints: '', tailoredEvidence: '', reviewerFocusPrompt: '' }), tailoredCheckpoints: e.target.value },
                    }))}
                    className="rounded border border-hairline bg-card px-2 py-1 text-xs text-ink"
                  />
                  <input
                    aria-label={`Minh chứng mong đợi ${item.itemCode}`}
                    placeholder="Minh chứng mong đợi cụ thể (tailored evidence)…"
                    value={tailorDraft[item.itemCode]?.tailoredEvidence ?? ''}
                    onChange={e => setTailorDraft(prev => ({
                      ...prev,
                      [item.itemCode]: { ...(prev[item.itemCode] ?? { isApplicable: item.isApplicable, naReason: '', tailoredCheckpoints: '', tailoredEvidence: '', reviewerFocusPrompt: '' }), tailoredEvidence: e.target.value },
                    }))}
                    className="rounded border border-hairline bg-card px-2 py-1 text-xs text-ink"
                  />
                </div>
              </div>
            )}

            {canAdvise && checklist.status === 'PUBLISHED' && item.isApplicable && (
              <div className="mt-1.5 grid gap-2 rounded-lg border border-hairline bg-canvas p-2 sm:grid-cols-3">
                <select
                  aria-label={`Trạng thái GVHD ${item.itemCode}`}
                  value={advisoryDraft[item.itemCode]?.status ?? 'READY'}
                  onChange={e => setAdvisoryDraft(prev => ({ ...prev, [item.itemCode]: { ...(prev[item.itemCode] ?? { notes: '' }), status: e.target.value } }))}
                  className="rounded border border-hairline bg-card px-2 py-1 text-xs text-ink"
                >
                  <option value="READY">Sẵn sàng</option>
                  <option value="NEEDS_WORK">Cần bổ sung</option>
                  <option value="BLOCKED">Đang vướng mắc</option>
                </select>
                <input
                  aria-label={`Ghi chú GVHD ${item.itemCode}`}
                  placeholder="Ghi chú tư vấn của GVHD…"
                  value={advisoryDraft[item.itemCode]?.notes ?? ''}
                  onChange={e => setAdvisoryDraft(prev => ({ ...prev, [item.itemCode]: { ...(prev[item.itemCode] ?? { status: 'READY' }), notes: e.target.value } }))}
                  className="sm:col-span-2 rounded border border-hairline bg-card px-2 py-1 text-xs text-ink"
                />
              </div>
            )}

            {canScore && checklist.status === 'PUBLISHED' && item.isApplicable && (
              <div className="mt-1.5 grid gap-2 rounded-lg border border-hairline bg-canvas p-2 sm:grid-cols-3">
                <select
                  aria-label={`Điểm phản biện ${item.itemCode}`}
                  value={String(reviewerDraft[item.itemCode]?.score ?? 0)}
                  onChange={e => setReviewerDraft(prev => ({ ...prev, [item.itemCode]: { ...(prev[item.itemCode] ?? { notes: '' }), score: Number(e.target.value) as 0 | 0.5 | 1 } }))}
                  className="rounded border border-hairline bg-card px-2 py-1 text-xs text-ink"
                >
                  <option value="1">1.0 — Đạt đầy đủ</option>
                  <option value="0.5">0.5 — Đạt một phần</option>
                  <option value="0">0.0 — Chưa đạt</option>
                </select>
                <input
                  aria-label={`Nhận xét phản biện ${item.itemCode}`}
                  placeholder="Nhận xét độc lập của Phản biện…"
                  value={reviewerDraft[item.itemCode]?.notes ?? ''}
                  onChange={e => setReviewerDraft(prev => ({ ...prev, [item.itemCode]: { ...(prev[item.itemCode] ?? { score: 0 }), notes: e.target.value } }))}
                  className="sm:col-span-2 rounded border border-hairline bg-card px-2 py-1 text-xs text-ink"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {canTailor && tailorEditing && checklist.status === 'DRAFT' && (
        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => setTailorEditing(false)}
            className="min-h-9 rounded-lg border border-hairline bg-card px-3 text-xs font-medium text-ink-soft"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void saveTailoring()}
            className="min-h-9 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
          >
            Lưu tùy chỉnh (Tailor)
          </button>
        </div>
      )}

      {canAdvise && checklist.status === 'PUBLISHED' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
          <select
            aria-label="Khuyến nghị bảo vệ của GVHD"
            value={advisorRec}
            onChange={e => setAdvisorRec(e.target.value as typeof advisorRec)}
            className="min-h-9 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
          >
            <option value="PENDING">Chưa đưa ra khuyến nghị</option>
            <option value="RECOMMEND_DEFENSE">Đề nghị cho ra bảo vệ</option>
            <option value="NOT_RECOMMENDED">Chưa đề nghị bảo vệ</option>
          </select>
          <button type="button" disabled={busy} onClick={() => void saveAdvisory()} className="min-h-9 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
            Lưu kiểm tra GVHD
          </button>
        </div>
      )}

      {canScore && checklist.status === 'PUBLISHED' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
          <select
            aria-label="Khuyến nghị bảo vệ của Phản biện"
            value={reviewerRec}
            onChange={e => setReviewerRec(e.target.value as typeof reviewerRec)}
            className="min-h-9 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
          >
            <option value="PENDING">Chưa đưa ra khuyến nghị</option>
            <option value="RECOMMEND_DEFENSE">Đề nghị cho ra bảo vệ</option>
            <option value="NOT_RECOMMENDED">Chưa đề nghị bảo vệ</option>
          </select>
          <button type="button" disabled={busy} onClick={() => void saveReviewerScore()} className="min-h-9 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
            Lưu chấm Bảng kiểm Phản biện
          </button>
        </div>
      )}
    </section>
  )
}
