import { useCallback, useEffect, useState } from 'react'
import { HttpError } from '../../../services/http/http-client'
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

export function ProjectChecklistPanel({
  projectId,
  gateCode,
  canTailor = false,
  canAdvise = false,
  canScore = false,
  hideOnNotFound = false,
}: ProjectChecklistPanelProps) {
  const [checklist, setChecklist] = useState<api.ProjectGateChecklistDto | null>(null)
  const [diff, setDiff] = useState<api.ChecklistDiffPreviewDto | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [advisoryDraft, setAdvisoryDraft] = useState<Record<string, { status: string; notes: string }>>({})
  const [advisorRec, setAdvisorRec] = useState<'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED'>('PENDING')
  const [reviewerDraft, setReviewerDraft] = useState<Record<string, { score: 0 | 0.5 | 1; notes: string }>>({})
  const [reviewerRec, setReviewerRec] = useState<'PENDING' | 'RECOMMEND_DEFENSE' | 'NOT_RECOMMENDED'>('PENDING')

  const hydrateDrafts = (data: api.ProjectGateChecklistDto) => {
    setAdvisorRec(data.advisorRecommendation)
    setReviewerRec(data.reviewerRecommendation)
    const adv: Record<string, { status: string; notes: string }> = {}
    const rev: Record<string, { score: 0 | 0.5 | 1; notes: string }> = {}
    for (const item of data.items) {
      adv[item.itemCode] = { status: item.advisoryStatus ?? 'READY', notes: item.advisoryNotes ?? '' }
      const rawScore = item.reviewerScore
      rev[item.itemCode] = {
        score: rawScore === 1 ? 1 : rawScore === 0.5 ? 0.5 : 0,
        notes: item.reviewerNotes ?? '',
      }
    }
    setAdvisoryDraft(adv)
    setReviewerDraft(rev)
  }

  const load = useCallback(async () => {
    try {
      const data = await api.getProjectGateChecklist(projectId, gateCode)
      setChecklist(data)
      hydrateDrafts(data)
      setNotFound(false)
      setError(null)
    } catch (reason) {
      if (hideOnNotFound && reason instanceof HttpError && (reason.status === 404 || reason.status === 403)) {
        setNotFound(true)
        setError(null)
        return
      }
      setError(reason instanceof Error ? reason.message : 'Không thể tải Bảng kiểm cổng thẩm định.')
    }
  }, [projectId, gateCode, hideOnNotFound])

  useEffect(() => {
    void load()
  }, [load])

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

  if (notFound && hideOnNotFound) {
    return null
  }
  if (error) {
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

      {notice && <p role="status" className="rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">{notice}</p>}

      {diff && (
        <div className="rounded-lg border border-status-info-border bg-status-info-bg p-3 text-xs text-status-info-text" data-testid="checklist-diff-preview">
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
              {item.advisoryStatus && <span className="rounded border border-status-info-border bg-status-info-bg px-1.5 py-0.5 font-medium text-status-info-text">GVHD: {item.advisoryStatus}</span>}
              {item.reviewerScore != null && <span className="rounded border border-primary/25 bg-primary-subtle px-1.5 py-0.5 font-semibold text-primary">Phản biện: {item.reviewerScore}</span>}
            </div>
            <div className="text-ink">{item.coreQuestion}</div>
            {item.tailoredCheckpoints && <div className="text-status-info-text">Gợi ý kiểm tra: {item.tailoredCheckpoints}</div>}
            {item.tailoredEvidence && <div className="text-primary">Minh chứng mong đợi: {item.tailoredEvidence}</div>}
            {item.advisoryNotes && <div className="text-ink-muted">Ghi chú GVHD: {item.advisoryNotes}</div>}
            {item.reviewerNotes && <div className="whitespace-pre-line text-ink-soft">Nhận xét Phản biện: {item.reviewerNotes}</div>}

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
