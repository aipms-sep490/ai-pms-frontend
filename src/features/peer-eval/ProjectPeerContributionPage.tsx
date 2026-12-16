import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/Table'
import { StudentJourneyContext } from '../../app/context'
import { AuthSessionContext } from '../auth/context/auth-session-context'
import { ExecutionAccessContext } from '../execution/context/ExecutionAccessContext'
import { getStudentReviewTimeline } from '../review-gates/api/review-gates-api'
import { getAssignments } from '../../services/api/supervisors.api'
import { HttpError } from '../../services/http/http-client'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import {
  getBoxVotingSummary,
  getMyPeerEvaluation,
  getPeerRounds,
  openMilestone4BoxVotingRound,
  overrideClosePeerRound,
  savePeerEvaluationDraft,
  submitPeerEvaluation,
} from './peer-eval-api'
import type { BoxVotingSummary, MyPeerEvaluation, PeerRatingInput, PeerRound, PeerRoundStatus } from './peer-eval-types'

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

const MIN_LOW_ALLOCATION_COMMENT = 30

const roundStatusLabel: Record<PeerRoundStatus, string> = {
  SCHEDULED: 'Chưa mở',
  OPEN: 'Đang mở',
  EXPIRED: 'Đã hết hạn',
  CLOSED: 'Đã hoàn tất',
  CLOSED_BY_OVERRIDE: 'Đã đóng ngoại lệ',
  EXEMPT: 'Miễn đánh giá chéo',
}

const anomalyFlagLabel: Record<string, string> = {
  HIGH_TASK_LOW_VOTE: 'Hoàn thành nhiều việc nhưng nhận điểm chéo thấp',
  LOW_TASK_HIGH_VOTE: 'Hoàn thành ít việc nhưng nhận điểm chéo cao',
  LOW_ALLOCATION: 'Phân bổ điểm dưới 70% mức trung bình',
  EXTREME_VARIANCE: 'Đánh giá chênh lệch lớn giữa các thành viên',
  CHAMPION_LOW_SYSTEM_ACTIVITY: 'Được chọn Champion nhưng minh chứng hệ thống thấp',
}

function formatAnomalyFlag(flag: string): string {
  return anomalyFlagLabel[flag] ?? flag
}

export function ProjectPeerContributionPage() {
  const { projectId: rawProjectId } = useParams<{ projectId: string }>()
  const auth = useContext(AuthSessionContext)
  const journey = useContext(StudentJourneyContext)
  const executionAccess = useContext(ExecutionAccessContext)

  const user = auth?.session?.user ?? null
  const myUserId = user?.id ?? journey?.profile?.id ?? 0
  const normalizedRoles = useMemo(() => (user?.roles ?? []).map((r) => r.toUpperCase()), [user?.roles])
  const isStudent = normalizedRoles.includes('STUDENT') && !normalizedRoles.some((r) =>
    r === 'LECTURER' || r === 'DEPARTMENT_STAFF' || r === 'ADMIN')

  const routeProjectId = Number(rawProjectId || 0)
  const projectId = (Number.isSafeInteger(routeProjectId) && routeProjectId > 0)
    ? routeProjectId
    : (journey?.project?.id ?? 0)

  const [activeTab, setActiveTab] = useState<'box-voting' | 'comparison'>(isStudent ? 'box-voting' : 'comparison')
  const [rounds, setRounds] = useState<PeerRound[]>([])
  const [mine, setMine] = useState<MyPeerEvaluation | null>(null)
  const [summary, setSummary] = useState<BoxVotingSummary | null>(null)
  const [items, setItems] = useState<BoxItemState[]>([])
  const [gate3Passed, setGate3Passed] = useState(false)
  const [timelineLookupError, setTimelineLookupError] = useState<string | null>(null)
  const [timelineIsLeader, setTimelineIsLeader] = useState<boolean | null>(null)
  const [resolvedPrimarySupervisor, setResolvedPrimarySupervisor] = useState<boolean | null>(null)
  const [overrideReason, setOverrideReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)

  const currentRound = rounds[0] ?? null

  useEffect(() => {
    if (isStudent && activeTab === 'comparison') {
      setActiveTab('box-voting')
    }
  }, [isStudent, activeTab])

  const loadAll = useCallback(async () => {
    if (!projectId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setFeedback(null)
    try {
      const roundPage = await getPeerRounds(projectId, 1, 20)
      const list = roundPage.items ?? []
      setRounds(list)
      const latest = list[0] ?? null

      // Backend strictly enforces anonymity by returning 403 to STUDENT on /summary.
      // Only non-student reviewers (GVHD, Mentor, Khoa) load the 2-column summary table.
      if (latest && !isStudent) {
        try {
          const sum = await getBoxVotingSummary(projectId, latest.id)
          setSummary(sum)
        } catch (err) {
          if (err instanceof HttpError && err.status === 403) {
            setSummary(null)
          } else {
            throw err
          }
        }
      } else {
        setSummary(null)
      }

      if (!latest) {
        let timelineData: Awaited<ReturnType<typeof getStudentReviewTimeline>> | null = null
        try {
          timelineData = await getStudentReviewTimeline(String(projectId))
          setTimelineLookupError(null)
        } catch (timelineErr) {
          setTimelineLookupError(
            humanizeHttpError(
              timelineErr,
              'Không thể kiểm tra điều kiện Chặng 3 (G3) lúc này. Vui lòng thử tải lại để mở đợt Đánh giá chéo.',
            ),
          )
        }
        const g3 = timelineData?.gates?.find((g) => g.code.toUpperCase() === 'G3')
        setGate3Passed(g3?.status === 'PASSED')
        setTimelineIsLeader(
          typeof timelineData?.capabilities?.isTeamLeader === 'boolean'
            ? timelineData.capabilities.isTeamLeader
            : null,
        )
        if (!isStudent && !executionAccess && normalizedRoles.includes('LECTURER')) {
          const assignmentPage = await Promise.resolve(getAssignments(projectId, { page: 1, pageSize: 50 })).catch(() => null)
          const isPrimary = Boolean(
            assignmentPage?.items?.some(
              (a) => Number(a.supervisorUserId) === Number(myUserId)
                && !a.endedAt
                && a.isPrimary === true
                && a.assignmentType !== 'DISCIPLINE_MENTOR',
            ),
          )
          setResolvedPrimarySupervisor(isPrimary)
        } else {
          setResolvedPrimarySupervisor(null)
        }
      } else {
        setTimelineLookupError(null)
        setGate3Passed(false)
        setTimelineIsLeader(null)
        setResolvedPrimarySupervisor(null)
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
        } else {
          setItems([])
        }
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: humanizeHttpError(err, 'Chưa tải được dữ liệu Đánh giá chéo.'),
      })
    } finally {
      setLoading(false)
    }
  }, [projectId, isStudent, myUserId, executionAccess, normalizedRoles])

  const isTeamLeader = Boolean(
    isStudent && (
      timelineIsLeader !== null
        ? timelineIsLeader
        : journey?.team?.members?.some((m) => Number(m.userId) === Number(myUserId) && m.isLeader)
    ),
  )
  const isPrimarySupervisor = Boolean(
    !isStudent && (
      executionAccess
        ? (executionAccess.actor === 'supervisor'
            && executionAccess.supervisor?.assignmentType !== 'DISCIPLINE_MENTOR')
        : resolvedPrimarySupervisor === true
    ),
  )
  const isConfirmedNonLeaderStudent = Boolean(
    isStudent
    && journey?.team?.members?.length
    && !journey.team.members.some((m) => Number(m.userId) === Number(myUserId) && m.isLeader),
  )
  const mayBeEligibleToOpenM4 = isTeamLeader || isPrimarySupervisor || (isStudent && !isConfirmedNonLeaderStudent)
  const canOpenMilestone4 = !timelineLookupError && (isTeamLeader || isPrimarySupervisor) && gate3Passed

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const totalPoints = useMemo(() => items.reduce((s, x) => s + (Number(x.allocationPoints) || 0), 0), [items])
  const championCount = useMemo(() => items.filter((x) => x.isChampionVote).length, [items])
  const peerCount = items.length
  // Exact integer parity with BE rule: allocationPoints * peerCount < 70 requires >= 30 chars reason.
  const lowThresholdDisplay = peerCount > 0 ? Math.ceil(70 / peerCount) : 0
  const needsLowReason = (points: number) => peerCount > 0 && points * peerCount < 70
  const hasIncompleteLowReasons = useMemo(
    () => items.some((x) => peerCount > 0 && x.allocationPoints * peerCount < 70 && x.comment.trim().length < MIN_LOW_ALLOCATION_COMMENT),
    [items, peerCount],
  )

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
    if (submitNow && hasIncompleteLowReasons) {
      setFeedback({
        tone: 'error',
        text: `Thành viên có điểm phân bổ dưới ${lowThresholdDisplay} điểm bắt buộc kèm lý do khách quan tối thiểu ${MIN_LOW_ALLOCATION_COMMENT} ký tự.`,
      })
      return
    }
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
      setFeedback({
        tone: 'error',
        text: humanizeHttpError(err, 'Không thể lưu phiếu Đánh giá chéo.'),
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleOpenMilestone4() {
    if (!canOpenMilestone4) return
    setBusy(true)
    setFeedback(null)
    try {
      await openMilestone4BoxVotingRound(projectId)
      setFeedback({ tone: 'success', text: 'Đã mở đợt Đánh giá chéo Mốc 4 (Champion Box Voting).' })
      await loadAll()
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: humanizeHttpError(err, 'Không thể mở đợt Đánh giá chéo.'),
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleOverrideClose() {
    if (!currentRound || overrideReason.trim().length < 10) {
      setFeedback({ tone: 'error', text: 'Vui lòng nhập lý do đóng đợt ngoại lệ (tối thiểu 10 ký tự).' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      await overrideClosePeerRound(projectId, currentRound.id, currentRound.concurrencyToken, overrideReason.trim())
      setFeedback({ tone: 'success', text: 'Đã xác nhận đóng đợt ngoại lệ và mở khóa bước Bàn giao cuối kỳ.' })
      setOverrideReason('')
      await loadAll()
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: humanizeHttpError(err, 'Không thể đóng đợt ngoại lệ.'),
      })
    } finally {
      setBusy(false)
    }
  }

  const currentStatusLabel = currentRound ? (roundStatusLabel[currentRound.status] ?? currentRound.status) : ''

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
        {!isStudent && (
          <button
            type="button"
            onClick={() => setActiveTab('comparison')}
            className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${activeTab === 'comparison' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
          >
            Tab 2 · Đối chiếu Đóng góp 2 cột
          </button>
        )}
      </div>

      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}
      {loading && <p role="status" className="text-sm text-ink-muted">Đang tải dữ liệu Đánh giá chéo…</p>}

      {!loading && !projectId && (
        <InlineAlert tone="info">
          Không tìm thấy đồ án đang hoạt động để thực hiện Đánh giá chéo Mốc 4.
        </InlineAlert>
      )}

      {!loading && projectId > 0 && activeTab === 'box-voting' && (
        <section className="space-y-4">
          {!currentRound && (
            <div className="rounded-xl border border-hairline bg-card p-6 space-y-3">
              {timelineLookupError && mayBeEligibleToOpenM4 ? (
                <InlineAlert
                  tone="warning"
                  action={
                    <button
                      type="button"
                      disabled={loading || busy}
                      onClick={() => void loadAll()}
                      className="min-h-9 rounded-lg border border-hairline bg-card px-3 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50"
                    >
                      Thử tải lại
                    </button>
                  }
                >
                  <p className="font-semibold">Chưa thể xác minh điều kiện Chặng 3 (G3)</p>
                  <p className="mt-1">{timelineLookupError}</p>
                </InlineAlert>
              ) : (
                <InlineAlert tone="info">
                  <p className="font-semibold">Chưa mở đợt Đánh giá chéo Mốc 4</p>
                  <p className="mt-1">
                    {canOpenMilestone4
                      ? 'Chặng 3 đã đạt yêu cầu. Bạn có thể kích hoạt đợt Đánh giá chéo (Champion Box Voting) cho nhóm.'
                      : (isTeamLeader || isPrimarySupervisor)
                        ? 'Chặng 3 (G3) chưa đạt điều kiện. Đợt Đánh giá chéo Mốc 4 chỉ có thể mở sau khi Chặng 3 đạt (PASSED).'
                        : 'Sau khi Chặng 3 đạt yêu cầu, Trưởng nhóm hoặc Giảng viên hướng dẫn chính sẽ kích hoạt đợt Đánh giá chéo (Champion Box Voting).'}
                  </p>
                </InlineAlert>
              )}
              {canOpenMilestone4 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOpenMilestone4()}
                  className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Mở đợt Đánh giá chéo Mốc 4
                </button>
              )}
            </div>
          )}

          {currentRound && currentRound.status === 'EXEMPT' && (
            <InlineAlert tone="success">
              <p className="font-semibold">Được miễn Đánh giá chéo</p>
              <p className="mt-1">
                Nhóm có ít hơn 2 thành viên hoạt động nên được miễn tự động và không bị chặn bước Bàn giao cuối kỳ.
              </p>
            </InlineAlert>
          )}

          {currentRound && !isStudent && currentRound.status !== 'EXEMPT' && (
            <InlineAlert tone="info">
              <p className="font-semibold">Đợt hiện tại: {currentRound.title} — {currentStatusLabel}</p>
              <p className="mt-1">
                Phiếu đánh giá chéo do sinh viên trong nhóm tự điền ẩn danh. Chuyển sang <strong>Tab 2 · Đối chiếu Đóng góp 2 cột</strong> để xem tổng hợp minh chứng hệ thống và kết quả Champion Box Voting.
              </p>
            </InlineAlert>
          )}

          {currentRound && currentRound.status === 'OPEN' && isStudent && mine?.status !== 'SUBMITTED' && (
            <div className="rounded-xl border border-hairline bg-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink">{currentRound.title}</h2>
                  <p className="text-xs text-ink-muted">
                    Quỹ điểm hiện tại:{' '}
                    <strong className={totalPoints === 100 ? 'text-status-success-text' : 'text-status-error-text'}>
                      {totalPoints}/100
                    </strong>{' '}
                    · Champion đã chọn: <strong>{championCount}/1</strong>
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
                  const requiresReason = needsLowReason(item.allocationPoints)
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
                          Nhận xét / Giải trình{' '}
                          {requiresReason
                            ? `(Bắt buộc ≥ ${MIN_LOW_ALLOCATION_COMMENT} ký tự do phân bổ dưới ${lowThresholdDisplay} điểm — ${item.comment.trim().length}/${MIN_LOW_ALLOCATION_COMMENT})`
                            : '(tùy chọn)'}
                        </span>
                        <textarea
                          value={item.comment}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((p) => (p.targetUserId === item.targetUserId ? { ...p, comment: e.target.value } : p)),
                            )
                          }
                          className={`min-h-16 rounded-lg border p-2 text-sm bg-canvas ${requiresReason ? 'border-status-warning-border' : 'border-hairline'}`}
                          placeholder={requiresReason ? 'Nêu rõ lý do khách quan (tối thiểu 30 ký tự)...' : 'Ghi nhận đóng góp của đồng đội...'}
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
                  className="min-h-10 rounded-lg border border-hairline px-4 text-sm font-semibold text-ink disabled:opacity-50"
                >
                  Lưu nháp
                </button>
                <button
                  type="button"
                  disabled={busy || totalPoints !== 100 || championCount !== 1 || hasIncompleteLowReasons}
                  onClick={() => void handleSaveAndSubmit(true)}
                  className="min-h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Gửi phiếu Đánh giá chéo
                </button>
              </div>
            </div>
          )}

          {currentRound && isStudent && mine?.status === 'SUBMITTED' && (
            <InlineAlert tone="success">
              <p className="font-semibold">Bạn đã hoàn tất gửi phiếu Đánh giá chéo</p>
              <p className="mt-1">
                Trạng thái đợt hiện tại: <strong>{currentStatusLabel}</strong>. Phiếu đánh giá của bạn được bảo mật ẩn danh với các thành viên khác và chỉ tổng hợp cho Giảng viên hướng dẫn và Khoa tham khảo.
              </p>
            </InlineAlert>
          )}

          {currentRound && isStudent && currentRound.status !== 'OPEN' && currentRound.status !== 'EXEMPT' && mine?.status !== 'SUBMITTED' && (
            <InlineAlert tone="info">
              <p className="font-semibold">Đợt Đánh giá chéo: {currentStatusLabel}</p>
              <p className="mt-1">Đợt đánh giá này hiện không còn nhận phiếu mới.</p>
            </InlineAlert>
          )}
        </section>
      )}

      {!loading && projectId > 0 && !isStudent && activeTab === 'comparison' && (
        summary ? (
          <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink">Bảng đối chiếu 2 cột: Số liệu Hệ thống vs Champion Box Voting</h2>
                <p className="text-xs text-ink-muted">
                  Đã nộp: {summary.submittedCount}/{summary.activeMemberCount}
                  {summary.pendingVoterNames.length > 0 ? ` · Chưa nộp: ${summary.pendingVoterNames.join(', ')}` : ' · Đủ 100%'}
                </p>
              </div>
              <StatusBadge
                tone={summary.status === 'CLOSED' || summary.status === 'CLOSED_BY_OVERRIDE' || summary.status === 'EXEMPT' ? 'success' : 'neutral'}
                label={roundStatusLabel[summary.status] ?? summary.status}
              />
            </div>

            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Thành viên</TableHeaderCell>
                  <TableHeaderCell>Ngành</TableHeaderCell>
                  <TableHeaderCell>Task hoàn thành / Tổng</TableHeaderCell>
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
                      {m.boxVoting.anomalyFlags.length > 0
                        ? m.boxVoting.anomalyFlags.map(formatAnomalyFlag).join('; ')
                        : 'Bình thường'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {currentRound?.canManage && currentRound.status === 'OPEN' && (
              <div className="pt-4 border-t border-hairline space-y-2 max-w-xl">
                <p className="text-sm font-semibold text-ink">Xác nhận thay khi quá hạn (Giảng viên hướng dẫn chính / Khoa Chủ trì)</p>
                <input
                  type="text"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="Nhập lý do đóng đợt ngoại lệ (tối thiểu 10 ký tự)..."
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOverrideClose()}
                  className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Xác nhận thay (Quá hạn) &amp; Đóng đợt
                </button>
              </div>
            )}
          </section>
        ) : (
          <InlineAlert tone="info">
            Chưa có dữ liệu tổng hợp Đánh giá chéo Mốc 4 cho đồ án này.
          </InlineAlert>
        )
      )}
    </WorkspacePage>
  )
}
