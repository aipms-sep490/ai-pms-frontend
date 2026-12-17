import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { AuthSessionContext } from '../../auth/context/auth-session-context'
import { StudentJourneyContext } from '../../../app/context/StudentJourneyContext'
import { ExecutionAccessContext } from '../../execution/context/ExecutionAccessContext'
import { PageLoading } from '../../../components/ui/PageLoading'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { getDefenseReadiness, getStudentReviewTimeline, submitGateForReview, submitRevision, submitSupervisorFeedback } from '../api/review-gates-api'
import type { DefenseReadinessSummary, StudentReviewTimelineDto } from '../types/review-gates.types'
import {
  canUploadGateRequirement,
  defenseReadinessLabel,
  formatStagePct,
  StudentReviewTimeline,
  toSafeExternalUrl,
} from '../components/StudentReviewTimeline'
import type { ReviewSubmissionPayload } from '../components/ReviewSubmissionModal'
import { SupervisorGateFollowupPanel } from '../components/SupervisorGateFollowupPanel'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { Button } from '../../../components/ui/Button'
import { WorkspaceEmptyState } from '../../../components/ui/WorkspaceState'
import { SubmissionPreflightPanel } from '../../ai-suite/SubmissionPreflightPanel'
import { GateDeadlineChangePanel } from '../components/GateDeadlineChangePanel'
import { ProjectBlueprintSummaryCard } from '../../academic/components/ProjectBlueprintSummaryCard'
import { ProjectHubContainer } from '../../projects/components/ProjectHubContainer'
import { getProjectExternalPortals } from '../../../services/api/external-portals.api'
import '../components/student-review-timeline.css'

function timelineError(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 404) return 'Chưa có tiến trình đánh giá Chặng cho đồ án trong phạm vi của bạn.'
    if (error.status === 403) return 'Bạn chưa có quyền xem tiến trình đánh giá Chặng của đồ án này.'
    if (error.status === 401) return 'Phiên đăng nhập chưa sẵn sàng. Vui lòng đăng nhập lại.'
    if (error.status === 429) return 'Hệ thống đang giới hạn lượt truy cập. Vui lòng thử lại sau.'
  }
  return humanizeHttpError(error, 'Không thể tải tiến trình đánh giá Chặng của nhóm.')
}

export function StudentReviewTimelinePage() {
  const auth = useContext(AuthSessionContext)
  const studentJourney = useContext(StudentJourneyContext)
  const executionAccess = useContext(ExecutionAccessContext)
  const params = useParams<{ projectId?: string }>()
  const [searchParams] = useSearchParams()
  const effectiveProjectId = params.projectId || searchParams.get('projectId') || undefined

  const [timeline, setTimeline] = useState<StudentReviewTimelineDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [readiness, setReadiness] = useState<DefenseReadinessSummary | null>(null)
  const [flmPortal, setFlmPortal] = useState<{ projectId: number; url: string | null } | null>(null)
  const [selectedGate, setSelectedGate] = useState<{ projectId: string; code: string } | null>(null)
  const [defenseModalOpen, setDefenseModalOpen] = useState(false)
  const loadId = useRef(0)
  const readinessId = useRef(0)
  const routeGeneration = useRef(0)
  const [feedbackRefreshWarning, setFeedbackRefreshWarning] = useState<string | null>(null)
  const [feedbackRefreshing, setFeedbackRefreshing] = useState(false)

  const applyTimeline = useCallback((value: StudentReviewTimelineDto) => {
    setTimeline(value)
    setSelectedGate((prev) => {
      if (prev && prev.projectId === value.projectId && value.gates.some((g) => g.code === prev.code)) {
        return prev
      }
      return { projectId: value.projectId, code: value.currentGateCode || value.gates[0]?.code || '' }
    })
    setReadiness(null)
    const generation = ++readinessId.current
    void getDefenseReadiness(value.projectId).then((result) => {
      if (generation === readinessId.current) setReadiness(result)
    }).catch(() => { /* Readiness stays unknown; no fixture conclusion. */ })
  }, [])

  const isLecturer = auth?.session?.user.roles.includes('LECTURER') ?? false
  const isStaff = (auth?.session?.user.roles.includes('DEPARTMENT_STAFF') || auth?.session?.user.roles.includes('ADMIN')) ?? false
  const isMentor = executionAccess?.actor === 'mentor'
  const mentorMajorName = isMentor && executionAccess?.supervisor?.majorId
    ? executionAccess.project.majors?.find((m) => m.majorId === executionAccess.supervisor?.majorId)?.majorName
    : null
  const rawUser = auth?.session?.user as { id?: string | number; majorId?: number | null } | undefined
  const currentUserId = rawUser?.id != null && /^\d+$/.test(String(rawUser.id)) ? Number(rawUser.id) : null
  const memberMajorId = currentUserId != null
    ? (studentJourney?.team?.members.find((m) => m.userId === currentUserId)?.majorId ?? null)
    : null
  const currentUserMajorId = typeof rawUser?.majorId === 'number' ? rawUser.majorId : memberMajorId
  const resolvedProjectStatus = timeline?.projectStatus ?? studentJourney?.project?.status ?? null
  const isProjectActive = resolvedProjectStatus ? resolvedProjectStatus.toUpperCase() === 'ACTIVE' : true

  const isLeader = !isLecturer && !isStaff && Boolean(auth?.session) && Boolean(
    timeline?.capabilities.isTeamLeader ?? (timeline?.capabilities.canSubmitPackage || timeline?.capabilities.canSubmitRevision),
  )

  const loadTimeline = useCallback(async (silent = false) => {
    const request = ++loadId.current
    try {
      if (!silent) {
        setLoading(true)
        setDefenseModalOpen(false)
      }
      setError(null)
      const data = await getStudentReviewTimeline(effectiveProjectId)
      if (request === loadId.current) applyTimeline(data)
    } catch (err) {
      if (silent && request === loadId.current) throw err
      if (request === loadId.current) {
        setTimeline(null)
        setReadiness(null)
        setDefenseModalOpen(false)
        setError(timelineError(err))
      }
    } finally {
      if (!silent && request === loadId.current) setLoading(false)
    }
  }, [effectiveProjectId, applyTimeline])

  const invalidateLoads = useCallback(() => {
    loadId.current++
    readinessId.current++
    routeGeneration.current++
  }, [])

  useEffect(() => {
    setTimeline(null)
    setReadiness(null)
    setDefenseModalOpen(false)
    setFeedbackRefreshWarning(null)
    setFeedbackRefreshing(false)
    void loadTimeline()
    return invalidateLoads
  }, [loadTimeline, invalidateLoads])

  const numericProjectId = Number(timeline?.projectId ?? 0)

  useEffect(() => {
    if (!Number.isInteger(numericProjectId) || numericProjectId <= 0) {
      return
    }
    const controller = new AbortController()
    void getProjectExternalPortals(numericProjectId, controller.signal)
      .then((portals) => {
        if (!controller.signal.aborted) {
          setFlmPortal({ projectId: numericProjectId, url: portals?.flmUrl?.trim() || null })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFlmPortal({ projectId: numericProjectId, url: null })
        }
      })
    return () => controller.abort()
  }, [numericProjectId])
  const flmUrl = flmPortal?.projectId === numericProjectId ? flmPortal.url : null
  const safeFlmUrl = toSafeExternalUrl(flmUrl)

  const refreshFeedback = async (generation = routeGeneration.current) => {
    if (generation !== routeGeneration.current) return
    setFeedbackRefreshing(true)
    try {
      await loadTimeline(true)
      if (generation === routeGeneration.current) setFeedbackRefreshWarning(null)
    } catch {
      if (generation === routeGeneration.current) setFeedbackRefreshWarning('Nhận xét đã được lưu nhưng chưa tải lại được tiến trình. Nội dung đang nhập được giữ lại.')
    } finally {
      if (generation === routeGeneration.current) setFeedbackRefreshing(false)
    }
  }

  const handleSubmitRevision = async (
    gateCode: string,
    requirementId: string,
    payload: ReviewSubmissionPayload,
  ) => {
    if (!timeline) return
    const generation = routeGeneration.current
    const targetGate = timeline.gates.find((g) => g.code === gateCode)
    const targetReq = targetGate?.requirements.find((r) => r.id === requirementId)
    const expectedVersion = targetReq?.latestArtifact?.version ?? 0
    const uploadAllowed = targetReq
      ? canUploadGateRequirement(targetReq, {
          isAuthenticated: Boolean(auth?.session),
          isLeader,
          currentUserId,
          currentUserMajorId,
          gateStatus: targetGate?.status,
          isCurrentGate: targetGate?.code === timeline.currentGateCode,
        }).allowed
      : isLeader

    const updated = await submitRevision(
      {
        projectId: timeline.projectId,
        gateCode,
        requirementId,
        artifactName: payload.artifactName,
        notes: payload.notes,
        mode: payload.mode,
        file: payload.file || undefined,
        linkUrl: payload.linkUrl,
        expectedVersion,
        concurrencyToken: targetGate?.concurrencyToken,
      },
      uploadAllowed,
    )
    if (generation === routeGeneration.current) applyTimeline(updated)
  }

  const selectedGateCode = timeline && selectedGate?.projectId === timeline.projectId
    ? selectedGate.code
    : (timeline?.currentGateCode || timeline?.gates[0]?.code || '')
  const activeGate = timeline?.gates.find((g) => g.code === selectedGateCode)
    || timeline?.gates.find((g) => g.code === timeline.currentGateCode)
    || timeline?.gates[0]
  const viewerRole: 'student' | 'lecturer' | 'staff' = isStaff ? 'staff' : isLecturer ? 'lecturer' : 'student'
  const isWideViewport = typeof window !== 'undefined' ? window.innerWidth > 1366 : false

  const confirmedStatus = (
    executionAccess?.project?.status
    ?? timeline?.projectStatus
    ?? studentJourney?.project?.status
    ?? ''
  ).replaceAll('_', '').toUpperCase()
  const canMutateComments = executionAccess
    ? (!executionAccess.readOnly && confirmedStatus === 'ACTIVE')
    : confirmedStatus === 'ACTIVE'

  const visibleTimeline = !loading && !error ? timeline : null
  const completedGatesCount = visibleTimeline ? visibleTimeline.gates.filter((g) => g.status === 'PASSED').length : 0
  const totalGatesCount = visibleTimeline?.gates.length ?? 0
  const isDefenseReady = readiness?.isReady ?? visibleTimeline?.isDefenseReady
  const roleLabel = viewerRole === 'staff'
    ? 'Khoa / Bộ môn'
    : viewerRole === 'lecturer'
      ? 'Giảng viên hướng dẫn'
      : isLeader
        ? 'Trưởng nhóm'
        : auth?.session
          ? 'Thành viên nhóm'
          : 'Chưa xác thực'

  const rightAside = timeline && numericProjectId > 0 ? (
    <>
      <ProjectHubContainer
        projectId={numericProjectId}
        gateCode={activeGate?.code ?? 'G1'}
        sections={['comments']}
        canCreateComment={canMutateComments}
        canResolve={canMutateComments && (isLeader || isLecturer || isStaff)}
        isStudent={viewerRole === 'student'}
        currentUserId={currentUserId}
      />
      {!isStaff && (
        <SubmissionPreflightPanel
          key={`${numericProjectId}:${activeGate?.gateInstanceId ?? 'none'}`}
          projectId={numericProjectId}
          target="REVIEW_GATE"
          targetId={activeGate && Number(activeGate.gateInstanceId) > 0 ? Number(activeGate.gateInstanceId) : null}
        />
      )}
      <ProjectBlueprintSummaryCard
        projectId={numericProjectId}
        audience={isStaff ? 'staff' : 'student'}
        collapsible
        defaultExpanded={isWideViewport}
      />
    </>
  ) : undefined

  return (
    <div className="workspace-page workspace-flat workspace-page--wide srt-page">
      {/* Canvas-first Header directly on canvas (ZERO boxed title card, ZERO 3-card metadata grid!) */}
      <header className="ui-canvas-header !mb-0">
        <div className="ui-canvas-header__left">
          <h1 className="ui-canvas-header__title">Tiến trình Chặng (1–3)</h1>
          {visibleTimeline && (
            <ul className="srt-meta-list" aria-label="Thông tin định danh">
              {visibleTimeline.projectCode && (
                <li>
                  <span className="srt-pill srt-pill--mono">{visibleTimeline.projectCode}</span>
                </li>
              )}
              {visibleTimeline.projectName && (
                <li>
                  <span className="srt-project-name">{visibleTimeline.projectName}</span>
                </li>
              )}
              {visibleTimeline.major && (
                <li className="srt-meta-sep">
                  <span>{visibleTimeline.major}</span>
                </li>
              )}
              <li className="srt-meta-sep">
                <span>
                  {visibleTimeline.projectMode === 'SINGLE_MAJOR' ? 'Đơn ngành' : 'Liên ngành'}
                </span>
              </li>
              <li className="srt-meta-sep">
                <span>
                  Vai trò: <strong className={isLeader || viewerRole === 'staff' ? 'text-primary' : 'text-ink'}>{roleLabel}</strong>
                </span>
              </li>
              {totalGatesCount > 0 && (
                <li className="srt-meta-sep">
                  <span title="Tiến độ học vụ (chặng đã đạt)">
                    Học vụ <strong className="text-ink tabular-nums">{visibleTimeline.academicProgress != null ? formatStagePct(visibleTimeline.academicProgress) : '—'}</strong> ({completedGatesCount}/{totalGatesCount})
                  </span>
                </li>
              )}
              {visibleTimeline.taskProgress != null && (
                <li className="srt-meta-sep">
                  <span title="Tiến độ công việc">
                    Công việc <strong className="text-ink tabular-nums">{formatStagePct(visibleTimeline.taskProgress)}</strong>
                  </span>
                </li>
              )}
              {visibleTimeline.effectivePolicyVersion && (
                <li>
                  <span className="srt-pill srt-pill--success">
                    Chính sách: {/^v/i.test(visibleTimeline.effectivePolicyVersion) ? visibleTimeline.effectivePolicyVersion : `v${visibleTimeline.effectivePolicyVersion}`} (Đã ban hành)
                  </span>
                </li>
              )}
              {totalGatesCount > 0 && (
                <li>
                  <button
                    type="button"
                    onClick={() => setDefenseModalOpen(true)}
                    className={`srt-pill-btn ${
                      isDefenseReady === true
                        ? 'srt-pill-btn--success'
                        : isDefenseReady === false
                          ? 'srt-pill-btn--warning'
                          : ''
                    }`}
                    title="Xem chi tiết điều kiện bảo vệ"
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">gavel</span>
                    <span>{defenseReadinessLabel(visibleTimeline.defenseReadinessStatus, isDefenseReady)}</span>
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>

        <div className="ui-canvas-header__actions">
          {visibleTimeline && safeFlmUrl && (
            <a
              href={safeFlmUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="srt-flm-btn"
              title="Mở tài liệu hướng dẫn trên cổng FLM"
            >
              <span>Mở FLM</span>
              <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
            </a>
          )}
          <IconActionButton
            bordered
            icon="refresh"
            label="Tải lại"
            loading={loading}
            disabled={loading}
            onClick={() => void loadTimeline()}
          />
        </div>
      </header>

      {feedbackRefreshWarning && (
        <div role="alert" className="srt-notice border border-status-warning-border bg-status-warning-bg text-status-warning-text">
          <span>{feedbackRefreshWarning}</span>
          <Button variant="outline" size="sm" disabled={feedbackRefreshing} onClick={() => void refreshFeedback()}>
            {feedbackRefreshing ? 'Đang tải lại...' : 'Tải lại nhận xét'}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="py-10">
          <PageLoading label="Đang tải tiến trình thẩm định của nhóm..." />
        </div>
      ) : error ? (
        <div role="alert" className="ui-sheet border-status-error-border bg-status-error-bg p-6 text-center text-status-error-text">
          <p className="font-semibold">{error}</p>
          <Button variant="danger" size="sm" className="mt-3" onClick={() => void loadTimeline()}>
            Thử lại
          </Button>
        </div>
      ) : timeline ? (
        <div className="space-y-5">
          {isLecturer && activeGate && (
            <SupervisorGateFollowupPanel
              key={`${timeline.projectId}-${activeGate.code}`}
              projectId={timeline.projectId}
              projectName={timeline.projectName}
              projectCode={timeline.projectCode}
              currentGateCode={activeGate.code}
              gateTitle={activeGate.title}
              gateStatus={activeGate.status}
              blockerMessage={activeGate.blockingReasons[0]?.message}
              isMentor={isMentor}
              mentorMajorName={mentorMajorName}
              onSendFeedback={async (feedback) => {
                const generation = routeGeneration.current
                await submitSupervisorFeedback({
                  projectId: timeline.projectId,
                  gateCode: activeGate.code,
                  feedback,
                })
                void refreshFeedback(generation)
              }}
            />
          )}

          {timeline.gates.length === 0 ? (
            <WorkspaceEmptyState
              title="Chặng đánh giá chưa được công bố"
              message="Đồ án này chưa có Chặng đánh giá trong tiến trình. Theo dõi lại sau khi Khoa công bố kế hoạch."
            />
          ) : (
            <StudentReviewTimeline
              timeline={timeline}
              isLeader={isLeader}
              isAuthenticated={Boolean(auth?.session)}
              viewerRole={viewerRole}
              currentUserId={currentUserId}
              currentUserMajorId={currentUserMajorId}
              onSubmitRevision={handleSubmitRevision}
              readiness={readiness}
              onReload={() => loadTimeline(true)}
              selectedGateCode={activeGate?.code}
              onSelectedGateChange={(code) => setSelectedGate({ projectId: timeline.projectId, code })}
              flmUrl={flmUrl}
              aside={rightAside}
              hideContextHeader
              defenseModalOpen={defenseModalOpen}
              onDefenseModalOpenChange={setDefenseModalOpen}
              onSubmitForReview={async (gateCode) => {
                const generation = routeGeneration.current
                const gate = timeline.gates.find((item) => item.code === gateCode)
                const updated = await submitGateForReview({ projectId: timeline.projectId, gateCode, concurrencyToken: gate?.concurrencyToken })
                if (generation === routeGeneration.current) applyTimeline(updated)
              }}
            />
          )}

          {numericProjectId > 0 && timeline.gates.length > 0 && (
            <GateDeadlineChangePanel
              projectId={numericProjectId}
              gates={timeline.gates.map((g) => ({
                code: g.code,
                title: g.title,
                status: g.status,
                submissionDueAt: g.submissionDueAt ?? g.windowEnd,
                reviewWindowEndAt: g.reviewWindowEndAt ?? g.windowEnd,
                revisionDueAt: g.revisionDueAt ?? g.windowEnd,
                windowEnd: g.windowEnd,
              }))}
              canRequest={isProjectActive && (isLeader || isLecturer)}
              canReview={isStaff}
              onChanged={() => void loadTimeline(true)}
            />
          )}
        </div>
      ) : null}
    </div>
  )
}
