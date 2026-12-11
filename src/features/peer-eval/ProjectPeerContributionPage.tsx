import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/Table'
import { useAuth } from '../../app/context'
import {
  getBoxVotingSummary,
  getMyPeerEvaluation,
  getPeerRounds,
  openMilestone4BoxVotingRound,
  overrideClosePeerRound,
  savePeerEvaluationDraft,
  submitPeerEvaluation,
} from './peer-eval-api'
import type { BoxVotingSummary, MyPeerEvaluation, PeerRatingInput, PeerRound } from './peer-eval-types'

interface BoxItemState {
  targetUserId: number
  fullName: string
  allocationPoints: number
  isChampionVote: boolean
  scheduleScore: number
  qualityScore: number
  collabScore: number
  comment: string
}

export function ProjectPeerContributionPage() {
  const { projectId: rawProjectId } = useParams<{ projectId: string }>()
  const projectId = Number(rawProjectId || 0)
  const { user } = useAuth()
  const myUserId = user?.id ?? 0
  const isStudent = user?.roles?.includes('STUDENT') ?? false

  const [activeTab, setActiveTab] = useState<'box-voting' | 'comparison'>('box-voting')
  const [rounds, setRounds] = useState<PeerRound[]>([])
  const [mine, setMine] = useState<MyPeerEvaluation | null>(null)
  const [summary, setSummary] = useState<BoxVotingSummary | null>(null)
  const [items, setItems] = useState<BoxItemState[]>([])
  const [overrideReason, setOverrideReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null)

  const currentRound = rounds[0] ?? null

  async function loadAll() {
    if (!projectId) return
    setLoading(true)
    setFeedback(null)
    try {
      const roundPage = await getPeerRounds(projectId, 1, 20)
      const list = roundPage.items ?? []
      setRounds(list)
      const latest = list[0] ?? null

      if (latest) {
        const sum = await getBoxVotingSummary(projectId, latest.id)
        setSummary(sum)
      } else {
        setSummary(null)
      }

      if (isStudent) {
        const myEval = await getMyPeerEvaluation(projectId, latest?.id)
        setMine(myEval)
        if (latest) {
          const peers = latest.roster.filter((m) => !m.isWaived && m.userId !== myUserId)
          const existingMap = new Map((myEval.submission?.items ?? []).map((x) => [x.targetUserId, x]))
          setItems(
            peers.map((p) => {
              const ex = existingMap.get(p.userId)
              return {
                targetUserId: p.userId,
                fullName: p.fullName,
                allocationPoints: ex?.allocationPoints ?? 0,
                isChampionVote: ex?.isChampionVote ?? false,
                scheduleScore: ex?.scheduleScore ?? 4,
                qualityScore: ex?.qualityScore ?? 4,
                collabScore: ex?.collabScore ?? 4,
                comment: ex?.comment ?? '',
              }
            }),
          )
        }
      }
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Chưa tải được dữ liệu Đánh giá chéo.' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAll()
  }, [projectId])

  const totalPoints = useMemo(() => items.reduce((s, x) => s + (Number(x.allocationPoints) || 0), 0), [items])
  const championCount = useMemo(() => items.filter((x) => x.isChampionVote).length, [items])
  const lowThreshold = items.length > 0 ? Math.floor(70 / items.length) : 0

  function distributeEvenly() {
    if (items.length === 0) return
    const base = Math.floor(100 / items.length)
    let rem = 100 - base * items.length
    setItems((prev) =>
      prev.map((item, idx) => {
        const extra = rem > 0 ? 1 : 0
        if (rem > 0) rem -= 1
        return {
          ...item,
          allocationPoints: base + extra,
          isChampionVote: prev.some((p) => p.isChampionVote) ? item.isChampionVote : idx === 0,
        }
      }),
    )
  }

  function toPayload(): PeerRatingInput[] {
    return items.map((x) => ({
      targetUserId: x.targetUserId,
      rating: Math.max(1, Math.min(5, Math.round((x.scheduleScore + x.qualityScore + x.collabScore) / 3))),
      allocationPoints: x.allocationPoints,
      isChampionVote: x.isChampionVote,
      scheduleScore: x.scheduleScore,
      qualityScore: x.qualityScore,
      collabScore: x.collabScore,
      comment: x.comment.trim() || null,
    }))
  }

  async function handleSaveAndSubmit(submitNow: boolean) {
    if (!currentRound) return
    setBusy(true)
    setFeedback(null)
    try {
      const saved = await savePeerEvaluationDraft(
        projectId,
        currentRound.id,
        toPayload(),
        mine?.submission?.concurrencyToken,
      )
      if (submitNow) {
        await submitPeerEvaluation(projectId, currentRound.id, saved.concurrencyToken)
        setFeedback({ tone: 'success', text: 'Đã gửi phiếu Đánh giá chéo (Champion Box Voting) thành công!' })
      } else {
        setFeedback({ tone: 'info', text: 'Đã lưu nháp phiếu Đánh giá chéo.' })
      }
      await loadAll()
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể lưu phiếu Đánh giá chéo.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleOpenMilestone4() {
    setBusy(true)
    setFeedback(null)
    try {
      await openMilestone4BoxVotingRound(projectId)
      setFeedback({ tone: 'success', text: 'Đã mở đợt Đánh giá chéo Mốc 4 (Champion Box Voting).' })
      await loadAll()
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể mở đợt Đánh giá chéo.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleOverrideClose() {
    if (!currentRound || overrideReason.trim().length < 10) {
      setFeedback({ tone: 'danger', text: 'Vui lòng nhập lý do đóng đợt ngoại lệ (>= 10 ký tự).' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      await overrideClosePeerRound(projectId, currentRound.id, currentRound.concurrencyToken, overrideReason.trim())
      setFeedback({ tone: 'success', text: 'Đã đóng đợt ngoại lệ (CLOSED_BY_OVERRIDE) và mở khóa nộp bản cuối.' })
      setOverrideReason('')
      await loadAll()
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : 'Không thể đóng đợt ngoại lệ.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Đánh giá chéo (Champion Box Voting) & Đóng góp"
      eyebrow="AI-PMS V5.2 · Mốc 4"
      description="Phân bổ quỹ 100 điểm đóng góp cho đồng đội, bình chọn 1 Champion tiêu biểu và đối chiếu minh chứng hệ thống (chỉ tham khảo, không chấm điểm chính thức)."
    >
      <div className="flex flex-wrap gap-2 border-b border-hairline pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('box-voting')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${activeTab === 'box-voting' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Tab 1 · Champion Box Voting
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('comparison')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${activeTab === 'comparison' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Tab 2 · Đối chiếu Đóng góp 2 cột
        </button>
      </div>

      {feedback && <InlineAlert tone={feedback.tone} title="Thông báo">{feedback.text}</InlineAlert>}
      {loading && <p className="text-sm text-ink-muted">Đang tải dữ liệu Đánh giá chéo…</p>}

      {!loading && activeTab === 'box-voting' && (
        <section className="space-y-4">
          {!currentRound && (
            <div className="rounded-xl border border-hairline bg-card p-6 space-y-3">
              <InlineAlert tone="info" title="Chưa mở đợt Đánh giá chéo Mốc 4">
                Sau khi Chặng 3 đạt (PASSED), Trưởng nhóm hoặc GVHD Chính có thể kích hoạt Đánh giá chéo (Champion Box Voting).
              </InlineAlert>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOpenMilestone4()}
                className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white"
              >
                Mở đợt Đánh giá chéo Mốc 4
              </button>
            </div>
          )}

          {currentRound && currentRound.status === 'EXEMPT' && (
            <InlineAlert tone="success" title="Miễn Đánh giá chéo (EXEMPT)">
              Nhóm có ít hơn 2 thành viên hoạt động nên được miễn tự động và không bị chặn bước Bàn giao cuối kỳ.
            </InlineAlert>
          )}

          {currentRound && currentRound.status === 'OPEN' && isStudent && mine?.status !== 'SUBMITTED' && (
            <div className="rounded-xl border border-hairline bg-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink">{currentRound.title}</h2>
                  <p className="text-xs text-ink-muted">
                    Quỹ điểm hiện tại: <strong className={totalPoints === 100 ? 'text-status-success-text' : 'text-status-error-text'}>{totalPoints}/100</strong> · Champion đã chọn: <strong>{championCount}/1</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={distributeEvenly}
                  className="min-h-9 rounded-lg border border-hairline px-3 text-xs font-semibold text-primary"
                >
                  Chia đều nháp
                </button>
              </div>

              <div className="space-y-4">
                {items.map((item) => {
                  const needsReason = item.allocationPoints < lowThreshold
                  return (
                    <div key={item.targetUserId} className="rounded-lg border border-hairline p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="font-semibold text-ink">{item.fullName}</span>
                        <label className="inline-flex items-center gap-2 text-sm font-medium text-ink cursor-pointer">
                          <input
                            type="radio"
                            name="champion-vote"
                            checked={item.isChampionVote}
                            onChange={() =>
                              setItems((prev) =>
                                prev.map((p) => ({ ...p, isChampionVote: p.targetUserId === item.targetUserId })),
                              )
                            }
                          />
                          ★ Chọn làm Champion
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <label className="grid gap-1 text-xs font-medium text-ink">
                          Phân bổ quỹ (0–100)
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={item.allocationPoints}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(100, Number(e.target.value) || 0))
                              setItems((prev) =>
                                prev.map((p) => (p.targetUserId === item.targetUserId ? { ...p, allocationPoints: val } : p)),
                              )
                            }}
                            className="min-h-9 rounded-lg border border-hairline bg-canvas px-2 text-sm"
                          />
                        </label>
                        {(['scheduleScore', 'qualityScore', 'collabScore'] as const).map((field) => (
                          <label key={field} className="grid gap-1 text-xs font-medium text-ink">
                            {field === 'scheduleScore' ? 'Đúng hạn (1–5)' : field === 'qualityScore' ? 'Chất lượng (1–5)' : 'Phối hợp (1–5)'}
                            <input
                              type="number"
                              min={1}
                              max={5}
                              value={item[field]}
                              onChange={(e) => {
                                const val = Math.max(1, Math.min(5, Number(e.target.value) || 1))
                                setItems((prev) =>
                                  prev.map((p) => (p.targetUserId === item.targetUserId ? { ...p, [field]: val } : p)),
                                )
                              }}
                              className="min-h-9 rounded-lg border border-hairline bg-canvas px-2 text-sm"
                            />
                          </label>
                        ))}
                      </div>

                      <label className="grid gap-1 text-xs font-medium text-ink">
                        <span>
                          Nhận xét / Giải trình {needsReason ? `(Bắt buộc ≥ 30 ký tự do phân bổ < ${lowThreshold} điểm — ${item.comment.trim().length}/30)` : '(tùy chọn)'}
                        </span>
                        <textarea
                          value={item.comment}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((p) => (p.targetUserId === item.targetUserId ? { ...p, comment: e.target.value } : p)),
                            )
                          }
                          className={`min-h-16 rounded-lg border p-2 text-sm bg-canvas ${needsReason ? 'border-amber-500' : 'border-hairline'}`}
                          placeholder={needsReason ? 'Nêu rõ lý do khách quan (tối thiểu 30 ký tự)...' : 'Ghi nhận đóng góp của đồng đội...'}
                        />
                      </label>
                    </div>
                  )
                })}
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveAndSubmit(false)}
                  className="min-h-10 rounded-lg border border-hairline px-4 text-sm font-semibold text-ink"
                >
                  Lưu nháp
                </button>
                <button
                  type="button"
                  disabled={busy || totalPoints !== 100 || championCount !== 1}
                  onClick={() => void handleSaveAndSubmit(true)}
                  className="min-h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Gửi phiếu Đánh giá chéo
                </button>
              </div>
            </div>
          )}

          {currentRound && isStudent && mine?.status === 'SUBMITTED' && (
            <InlineAlert tone="success" title="Bạn đã hoàn tất gửi phiếu Đánh giá chéo">
              Trạng thái đợt hiện tại: <strong>{currentRound.status}</strong> ({summary?.submittedCount ?? 0}/{summary?.activeMemberCount ?? 0} thành viên đã nộp).
            </InlineAlert>
          )}
        </section>
      )}

      {!loading && activeTab === 'comparison' && summary && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">Bảng đối chiếu 2 cột: Số liệu Hệ thống vs Champion Box Voting</h2>
              <p className="text-xs text-ink-muted">
                Đã nộp: {summary.submittedCount}/{summary.activeMemberCount}
                {summary.pendingVoterNames.length > 0 ? ` · Chưa nộp: ${summary.pendingVoterNames.join(', ')}` : ' · Đủ 100%'}
              </p>
            </div>
            <StatusBadge tone={summary.status === 'CLOSED' || summary.status === 'EXEMPT' ? 'success' : 'neutral'}>
              {summary.status}
            </StatusBadge>
          </div>

          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Thành viên</TableHeaderCell>
                <TableHeaderCell>Ngành</TableHeaderCell>
                <TableHeaderCell>Task Done / Tổng</TableHeaderCell>
                <TableHeaderCell>Minh chứng · BC tuần · Họp</TableHeaderCell>
                <TableHeaderCell>TB Quỹ 100đ</TableHeaderCell>
                <TableHeaderCell>★ Champion</TableHeaderCell>
                <TableHeaderCell>Cờ lệch pha</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {summary.members.map((m) => (
                <TableRow key={m.userId}>
                  <TableCell>
                    {m.fullName} {summary.championUserIds.includes(m.userId) ? '🏆' : ''}
                    {m.isWaived ? ' (Đã rút)' : ''}
                  </TableCell>
                  <TableCell>{m.majorCode}</TableCell>
                  <TableCell>{m.systemMetrics.tasksDone}/{m.systemMetrics.tasksTotal}</TableCell>
                  <TableCell>
                    {m.systemMetrics.evidenceCount} MC · {m.systemMetrics.weeklyReportsSubmitted} BC · {m.systemMetrics.meetingAttendancePercent}%
                  </TableCell>
                  <TableCell>{m.boxVoting.avgAllocationPoints}</TableCell>
                  <TableCell>{m.boxVoting.championVotesReceived}</TableCell>
                  <TableCell>
                    {m.boxVoting.anomalyFlags.length > 0 ? m.boxVoting.anomalyFlags.join(', ') : 'Bình thường'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {currentRound?.canManage && currentRound.status === 'OPEN' && (
            <div className="pt-4 border-t border-hairline space-y-2 max-w-xl">
              <p className="text-sm font-semibold text-ink">Van chống deadlock: Đóng đợt ngoại lệ (GVHD Chính / Khoa Chủ trì)</p>
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="Nhập lý do đóng đợt ngoại lệ (>= 10 ký tự)..."
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOverrideClose()}
                className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Đóng đợt ngoại lệ (CLOSED_BY_OVERRIDE)
              </button>
            </div>
          )}
        </section>
      )}
    </WorkspacePage>
  )
}
