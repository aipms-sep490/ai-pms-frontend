import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/Table'
import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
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
const MIN_CHAMPION_COMMENT = 10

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

function formatPeerRoundTitle(rawTitle: string | null | undefined): string {
  const cleaned = (rawTitle ?? '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return 'Đánh giá chéo thành viên'
  const normalized = cleaned
    .replace(/Đánh giá chéo(?:\s+nội bộ)?\s+Mốc\s*4/gi, 'Đánh giá chéo thành viên')
    .replace(/\bMốc\s*4\b/gi, 'cuối kỳ')
    .replace(/\s*\(Champion Box Voting\)\s*/gi, '')
    .trim()
  return normalized || 'Đánh giá chéo thành viên'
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
  const [savedItemsSnapshot, setSavedItemsSnapshot] = useState('[]')
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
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
              'Không thể kiểm tra điều kiện Chặng 3 lúc này. Vui lòng thử tải lại để mở đợt Đánh giá chéo.',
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
          const nextItems: BoxItemState[] = peers.map((p) => {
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
          })
          setItems(nextItems)
          setSavedItemsSnapshot(JSON.stringify(nextItems))
        } else {
          setItems([])
          setSavedItemsSnapshot('[]')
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
  const isSinglePeer = peerCount === 1
  const isPointsValid = isSinglePeer ? (totalPoints >= 0 && totalPoints <= 100) : totalPoints === 100
  const isChampionValid = isSinglePeer ? championCount <= 1 : championCount === 1
  // Exact integer parity with BE rule: allocationPoints * peerCount < 70 requires >= 30 chars reason.
  const lowThresholdDisplay = peerCount > 0 ? Math.ceil(70 / peerCount) : 0
  const needsLowReason = (points: number) => peerCount > 0 && points * peerCount < 70
  const hasIncompleteLowReasons = useMemo(
    () => items.some((x) => peerCount > 0 && x.allocationPoints * peerCount < 70 && x.comment.trim().length < MIN_LOW_ALLOCATION_COMMENT),
    [items, peerCount],
  )
  const selectedChampionItem = useMemo(() => items.find((x) => x.isChampionVote) ?? null, [items])
  const hasIncompleteChampionNote = Boolean(
    selectedChampionItem && selectedChampionItem.comment.trim().length < MIN_CHAMPION_COMMENT,
  )
  const missingFormBlockers = useMemo(() => {
    const reasons: string[] = []
    if (!isPointsValid) {
      reasons.push(isSinglePeer ? 'Điểm đánh giá phải từ 0 đến 100' : `Tổng điểm ${totalPoints}/100`)
    }
    if (!isChampionValid) {
      reasons.push('Chưa chọn 1 Champion')
    } else if (hasIncompleteChampionNote) {
      reasons.push(`Thiếu lời ghi nhận Champion (>=${MIN_CHAMPION_COMMENT} ký tự)`)
    }
    if (hasIncompleteLowReasons) {
      reasons.push(`Thiếu giải trình điểm thấp (<${lowThresholdDisplay}đ, >=${MIN_LOW_ALLOCATION_COMMENT} ký tự)`)
    }
    return reasons
  }, [isPointsValid, isSinglePeer, totalPoints, isChampionValid, hasIncompleteChampionNote, hasIncompleteLowReasons, lowThresholdDisplay])
  const canSubmitPeerForm = peerCount > 0 && isPointsValid && isChampionValid && !hasIncompleteChampionNote && !hasIncompleteLowReasons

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
    if (submitNow && hasIncompleteChampionNote) {
      setFeedback({
        tone: 'error',
        text: `Thành viên được bình chọn Champion bắt buộc có lời ghi nhận đóng góp tối thiểu ${MIN_CHAMPION_COMMENT} ký tự.`,
      })
      return
    }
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
        setFeedback({ tone: 'success', text: 'Đã gửi phiếu Đánh giá chéo thành viên thành công!' })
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
      setFeedback({ tone: 'success', text: 'Đã mở đợt Đánh giá chéo thành viên.' })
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
  const hasUnsavedChanges = useMemo(() => {
    if (!isStudent || !currentRound || currentRound.status !== 'OPEN' || mine?.status === 'SUBMITTED') {
      return false
    }
    return JSON.stringify(items) !== savedItemsSnapshot
  }, [isStudent, currentRound, mine?.status, items, savedItemsSnapshot])

  async function handleRefresh() {
    if (hasUnsavedChanges) {
      const decision = await requestConfirmation({
        title: 'Tải lại dữ liệu và bỏ thay đổi chưa lưu?',
        description: 'Bạn đang có thay đổi chưa lưu nháp (phân bổ điểm, bình chọn Champion hoặc nhận xét). Tải lại từ máy chủ sẽ thay thế toàn bộ chỉnh sửa này.',
        confirmLabel: 'Tải lại',
        danger: true,
      })
      if (decision === null) return
    }
    await loadAll()
  }

  return (
    <div className="workspace-page workspace-flat workspace-page--wide space-y-5">
      {confirmationDialog}
      <header className="ui-canvas-header">
        <div className="ui-canvas-header__left">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="ui-canvas-header__title">Đánh giá chéo thành viên</h1>
            {currentRound && <StatusBadge tone={currentRound.status === 'CLOSED' || currentRound.status === 'CLOSED_BY_OVERRIDE' || currentRound.status === 'EXEMPT' ? 'success' : currentRound.status === 'OPEN' ? 'info' : 'neutral'} label={currentStatusLabel} />}
          </div>
          <p className="text-sm text-ink-muted">
            {mine?.submission?.affectsOfficialResult === false
              ? 'Đánh giá mức độ đóng góp giữa các thành viên trong nhóm bằng quỹ 100 điểm, bình chọn 1 thành viên tiêu biểu (Champion) và đối chiếu minh chứng hệ thống (chỉ tham khảo nội bộ, không ảnh hưởng điểm học phần).'
              : 'Đánh giá mức độ đóng góp giữa các thành viên trong nhóm bằng quỹ 100 điểm, bình chọn 1 thành viên tiêu biểu (Champion) và đối chiếu minh chứng hệ thống theo quy chế học kỳ hiện tại.'}
          </p>
        </div>
        {projectId > 0 && (
          <div className="ui-canvas-header__actions">
            <IconActionButton
              icon="refresh"
              label="Làm mới"
              bordered
              disabled={loading || busy}
              onClick={() => void handleRefresh()}
            />
          </div>
        )}
      </header>

      {!isStudent && (
        <div className="ws-subnav-tabs" role="group" aria-label="Phân mục đánh giá chéo">
          <button
            type="button"
            aria-pressed={activeTab === 'box-voting'}
            onClick={() => setActiveTab('box-voting')}
            className={`ws-subnav-tab ${activeTab === 'box-voting' ? 'is-active' : ''}`}
          >
            <span className="material-symbols-outlined" aria-hidden="true">how_to_vote</span>
            <span>Trạng thái đợt bình chọn</span>
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'comparison'}
            onClick={() => setActiveTab('comparison')}
            className={`ws-subnav-tab ${activeTab === 'comparison' ? 'is-active' : ''}`}
          >
            <span className="material-symbols-outlined" aria-hidden="true">compare</span>
            <span>Đối chiếu Đóng góp 2 cột</span>
          </button>
        </div>
      )}

      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}
      {loading && <p role="status" className="text-sm text-ink-muted">Đang tải dữ liệu Đánh giá chéo…</p>}

      {!loading && !projectId && (
        <InlineAlert tone="info">
          Không tìm thấy đồ án đang hoạt động để thực hiện Đánh giá chéo thành viên.
        </InlineAlert>
      )}

      {!loading && projectId > 0 && activeTab === 'box-voting' && (
        <section className="space-y-4">
          {!currentRound && (
            <div className="ui-tactile-card p-6 space-y-4">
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
                  <p className="font-semibold">Chưa thể xác minh điều kiện Chặng 3</p>
                  <p className="mt-1">{timelineLookupError}</p>
                </InlineAlert>
              ) : (
                <InlineAlert tone="info">
                  <p className="font-semibold">Chưa mở đợt Đánh giá chéo thành viên</p>
                  <p className="mt-1">
                    {canOpenMilestone4
                      ? 'Chặng 3 đã đạt yêu cầu. Bạn có thể kích hoạt đợt Đánh giá chéo thành viên cho nhóm.'
                      : (isTeamLeader || isPrimarySupervisor)
                        ? 'Chặng 3 chưa đạt điều kiện. Đợt Đánh giá chéo thành viên chỉ có thể mở sau khi Chặng 3 đạt yêu cầu.'
                        : 'Sau khi Chặng 3 đạt yêu cầu, Trưởng nhóm hoặc Giảng viên hướng dẫn chính sẽ kích hoạt đợt Đánh giá chéo thành viên.'}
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
                  Mở đợt Đánh giá chéo thành viên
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
              <p className="font-semibold">Đợt hiện tại: {formatPeerRoundTitle(currentRound.title)} — {currentStatusLabel}</p>
              <p className="mt-1">
                Phiếu đánh giá chéo do sinh viên trong nhóm tự điền ẩn danh. Chuyển sang <strong>Đối chiếu Đóng góp 2 cột</strong> để xem tổng hợp minh chứng hệ thống và kết quả đánh giá chéo thành viên.
              </p>
            </InlineAlert>
          )}

          {currentRound && currentRound.status === 'OPEN' && isStudent && mine?.status !== 'SUBMITTED' && (
            <div className="ui-tactile-card overflow-clip">
              <div className="border-b border-hairline bg-canvas/40 px-6 py-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-base font-bold text-ink">{formatPeerRoundTitle(currentRound.title)}</h2>
                    <p className="mt-0.5 text-sm text-ink-soft">
                      {isSinglePeer ? 'Điểm đánh giá đồng đội: ' : 'Quỹ điểm hiện tại: '}
                      <strong className={isPointsValid ? 'text-status-success-text' : 'text-status-error-text'}>
                        {totalPoints}/100
                      </strong>{' '}
                      · Champion đã chọn: <strong>{championCount}/1</strong>
                      {isSinglePeer && (
                        <span className="ml-1 text-xs text-ink-muted">
                          (Nhóm 2 thành viên: chấm linh hoạt 0–100đ; dưới 70đ bắt buộc ghi lý do ≥ {MIN_LOW_ALLOCATION_COMMENT} ký tự)
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={distributeEvenly}
                    className="min-h-9 rounded-lg border border-hairline bg-card px-3.5 text-xs font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary-subtle"
                  >
                    Chia đều nháp
                  </button>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-hairline/70" aria-hidden="true">
                  <div
                    className={`h-full rounded-full transition-all ${isPointsValid ? 'bg-academic-emerald' : totalPoints > 100 ? 'bg-danger-strong' : 'bg-primary'}`}
                    style={{ width: `${Math.min(100, Math.max(0, totalPoints))}%` }}
                  />
                </div>
              </div>

              <div className="divide-y divide-hairline px-6">
                {items.map((item) => {
                  const requiresReason = needsLowReason(item.allocationPoints)
                  const requiresChampionNote = item.isChampionVote
                  const trimmedLen = item.comment.trim().length
                  const lowReasonError = requiresReason && trimmedLen < MIN_LOW_ALLOCATION_COMMENT
                  const championNoteError = requiresChampionNote && !requiresReason && trimmedLen < MIN_CHAMPION_COMMENT
                  const minRequiredChars = requiresReason
                    ? MIN_LOW_ALLOCATION_COMMENT
                    : requiresChampionNote
                      ? MIN_CHAMPION_COMMENT
                      : 0
                  return (
                    <div key={item.targetUserId} className="py-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="font-semibold text-ink">{item.fullName}</span>
                        <label className="inline-flex items-center gap-2 text-sm font-medium text-ink cursor-pointer">
                          <input
                            type={isSinglePeer ? 'checkbox' : 'radio'}
                            name="champion-vote"
                            checked={item.isChampionVote}
                            onChange={() =>
                              setItems((prev) =>
                                prev.map((p) => ({
                                  ...p,
                                  isChampionVote: isSinglePeer
                                    ? !p.isChampionVote
                                    : p.targetUserId === item.targetUserId,
                                })),
                              )
                            }
                          />
                          <span className="material-symbols-outlined text-[16px] text-status-warning-text" aria-hidden="true">star</span>
                          <span>{isSinglePeer ? 'Chọn làm Champion (tùy chọn)' : 'Chọn làm Champion'}</span>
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
                          {requiresChampionNote ? 'Lời ghi nhận Champion' : 'Nhận xét / Giải trình'}{' '}
                          {requiresReason ? (
                            <>
                              <span className="text-status-error-text" aria-hidden="true">*</span>{' '}
                              (Bắt buộc ≥ {MIN_LOW_ALLOCATION_COMMENT} ký tự do phân bổ dưới {lowThresholdDisplay} điểm — {trimmedLen}/{MIN_LOW_ALLOCATION_COMMENT})
                            </>
                          ) : requiresChampionNote ? (
                            <>
                              <span className="text-status-error-text" aria-hidden="true">*</span>{' '}
                              (Bắt buộc ≥ {MIN_CHAMPION_COMMENT} ký tự — {trimmedLen}/{MIN_CHAMPION_COMMENT})
                            </>
                          ) : (
                            '(tùy chọn)'
                          )}
                        </span>
                        <textarea
                          value={item.comment}
                          aria-required={minRequiredChars > 0 || undefined}
                          aria-invalid={lowReasonError || championNoteError || undefined}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((p) => (p.targetUserId === item.targetUserId ? { ...p, comment: e.target.value } : p)),
                            )
                          }
                          className={`min-h-16 rounded-lg border p-2 text-sm bg-canvas ${
                            lowReasonError || championNoteError
                              ? 'border-status-error-border'
                              : requiresReason || requiresChampionNote
                                ? 'border-status-warning-border'
                                : 'border-hairline'
                          }`}
                          placeholder={
                            requiresReason
                              ? 'Nêu rõ lý do khách quan (tối thiểu 30 ký tự)...'
                              : requiresChampionNote
                                ? 'Ghi nhận điểm nổi bật của thành viên Champion (tối thiểu 10 ký tự)...'
                                : 'Ghi nhận đóng góp của đồng đội...'
                          }
                        />
                        {lowReasonError && (
                          <span role="alert" className="text-xs font-medium text-status-error-text">
                            Cần thêm ít nhất {MIN_LOW_ALLOCATION_COMMENT - trimmedLen} ký tự giải trình khách quan.
                          </span>
                        )}
                        {championNoteError && (
                          <span role="alert" className="text-xs font-medium text-status-error-text">
                            Vui lòng nhập lời ghi nhận Champion tối thiểu {MIN_CHAMPION_COMMENT} ký tự (còn thiếu {MIN_CHAMPION_COMMENT - trimmedLen} ký tự).
                          </span>
                        )}
                      </label>
                    </div>
                  )
                })}
              </div>

              {/* Sticky Bottom Form Action Bar */}
              <div
                className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-card px-6 py-4"
                role="region"
                aria-label="Thanh hành động gửi phiếu đánh giá chéo"
              >
                <div className="min-w-0 flex-1 text-xs">
                  {missingFormBlockers.length > 0 ? (
                    <p className="font-semibold text-status-error-text" role="status">
                      {missingFormBlockers.join(' · ')}
                    </p>
                  ) : (
                    <p className="inline-flex items-center gap-1.5 font-semibold text-status-success-text" role="status">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                      <span>Đủ điều kiện gửi phiếu Đánh giá chéo (100/100 điểm · 1 Champion)</span>
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveAndSubmit(false)}
                    className="min-h-10 rounded-lg border border-hairline bg-card px-4 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-50"
                  >
                    Lưu nháp
                  </button>
                  <button
                    type="button"
                    disabled={busy || !canSubmitPeerForm}
                    onClick={() => void handleSaveAndSubmit(true)}
                    className="min-h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
                  >
                    Gửi phiếu Đánh giá chéo
                  </button>
                </div>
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

          {currentRound && isStudent && (currentRound.status === 'CLOSED' || currentRound.status === 'CLOSED_BY_OVERRIDE') && (() => {
            const isExplicitlyNonOfficial = mine?.submission?.affectsOfficialResult === false
            const myChampionTargetId = mine?.submission?.items?.find((it) => it.isChampionVote)?.targetUserId ?? null
            const myChampionName = myChampionTargetId != null
              ? currentRound.roster.find((r) => r.userId === myChampionTargetId)?.fullName ?? null
              : null
            return (
              <section
                aria-label="Kết quả ẩn danh đợt Đánh giá chéo"
                className="ui-tactile-card p-6 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">workspace_premium</span>
                    <h2 className="text-base font-bold text-ink">Kết quả Đánh giá chéo (Bảo mật ẩn danh)</h2>
                  </div>
                  <StatusBadge
                    tone="success"
                    label={currentRound.status === 'CLOSED_BY_OVERRIDE' ? 'Đã đóng ngoại lệ' : 'Đã hoàn tất'}
                  />
                </div>
                <p className="text-sm text-ink-soft">
                  Đợt <strong>{formatPeerRoundTitle(currentRound.title)}</strong> đã khép lại và mở khóa điều kiện chuyển sang bước <strong>Nộp hồ sơ cuối kỳ</strong>.
                </p>
                {myChampionName && (
                  <div className="rounded-lg border border-hairline bg-canvas px-3.5 py-2.5 text-xs text-ink-soft">
                    Ghi nhận cá nhân của bạn: Bạn đã bình chọn <strong className="text-ink">{myChampionName}</strong> làm Champion của nhóm. Toàn bộ phiếu bầu của các thành viên khác được giữ ẩn danh tuyệt đối.
                  </div>
                )}
                <div className="rounded-lg border border-primary/25 bg-primary-subtle px-3.5 py-2.5 text-xs text-primary flex items-start gap-2">
                  <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5" aria-hidden="true">info</span>
                  <span>
                    {isExplicitlyNonOfficial
                      ? 'Minh bạch chính sách: Kết quả đánh giá chéo thành viên chỉ mang tính ghi nhận tinh thần và tham khảo nội bộ — KHÔNG ảnh hưởng đến điểm số tốt nghiệp chính thức trên cổng FAP.'
                      : 'Kết quả đánh giá chéo được ghi nhận theo quy chế học kỳ hiện tại.'}
                  </span>
                </div>
              </section>
            )
          })()}

          {currentRound && isStudent && currentRound.status !== 'OPEN' && currentRound.status !== 'EXEMPT' && currentRound.status !== 'CLOSED' && currentRound.status !== 'CLOSED_BY_OVERRIDE' && mine?.status !== 'SUBMITTED' && (
            <InlineAlert tone="info">
              <p className="font-semibold">Đợt Đánh giá chéo: {currentStatusLabel}</p>
              <p className="mt-1">Đợt đánh giá này hiện không còn nhận phiếu mới.</p>
            </InlineAlert>
          )}
        </section>
      )}

      {!loading && projectId > 0 && !isStudent && activeTab === 'comparison' && (
        summary ? (
          <section className="ui-tactile-card overflow-hidden">
            <div className="ui-sheet__bar">
              <div>
                <h2 className="ui-sheet__title">Bảng đối chiếu 2 cột: Số liệu hệ thống và Đánh giá chéo thành viên</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Đã nộp: {summary.submittedCount}/{summary.activeMemberCount}
                  {summary.pendingVoterNames.length > 0 ? ` · Chưa nộp: ${summary.pendingVoterNames.join(', ')}` : ' · Đủ 100%'}
                </p>
              </div>
              <StatusBadge
                tone={summary.status === 'CLOSED' || summary.status === 'CLOSED_BY_OVERRIDE' || summary.status === 'EXEMPT' ? 'success' : 'neutral'}
                label={roundStatusLabel[summary.status] ?? summary.status}
              />
            </div>

            <div className="ui-table-wrap">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Thành viên</TableHeaderCell>
                    <TableHeaderCell>Ngành</TableHeaderCell>
                    <TableHeaderCell>Công việc hoàn thành / Tổng</TableHeaderCell>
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
                        <span className="inline-flex items-center gap-1.5">
                          <span className="font-semibold text-ink">{m.fullName}</span>
                          {summary.championUserIds.includes(m.userId) && (
                            <span
                              className="material-symbols-outlined text-[16px] text-status-warning-text"
                              title="Champion của nhóm"
                              aria-label="Champion"
                            >
                              emoji_events
                            </span>
                          )}
                          {m.isWaived && <span className="text-ink-muted">(Đã rút)</span>}
                        </span>
                      </TableCell>
                      <TableCell><span className="ui-code-pill">{m.majorCode}</span></TableCell>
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
            </div>

            {currentRound?.canManage && currentRound.status === 'OPEN' && (
              <div className="border-t border-hairline px-6 py-4 space-y-2 max-w-xl">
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
            Chưa có dữ liệu tổng hợp Đánh giá chéo thành viên cho đồ án này.
          </InlineAlert>
        )
      )}
    </div>
  )
}
