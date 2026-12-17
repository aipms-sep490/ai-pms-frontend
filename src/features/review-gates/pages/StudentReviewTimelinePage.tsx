import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { AuthSessionContext } from '../../auth/context/auth-session-context'
import { StudentJourneyContext } from '../../../app/context/StudentJourneyContext'
import { ExecutionAccessContext } from '../../execution/context/ExecutionAccessContext'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { PageLoading } from '../../../components/ui/PageLoading'
import { getDefenseReadiness, getStudentReviewTimeline, submitGateForReview, submitRevision, submitSupervisorFeedback } from '../api/review-gates-api'
import type { DefenseReadinessSummary } from '../types/review-gates.types'
import type { StudentReviewTimelineDto } from '../types/review-gates.types'
import { canUploadGateRequirement, StudentReviewTimeline } from '../components/StudentReviewTimeline'
import type { ReviewSubmissionPayload } from '../components/ReviewSubmissionModal'
import { SupervisorGateFollowupPanel } from '../components/SupervisorGateFollowupPanel'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { Button } from '../../../components/ui/Button'
import { EntityIdentityStrip } from '../../../components/ui/EntityIdentityStrip'
import { WorkspaceEmptyState } from '../../../components/ui/WorkspaceState'
import { SubmissionPreflightPanel } from '../../ai-suite/SubmissionPreflightPanel'
import { GateDeadlineChangePanel } from '../components/GateDeadlineChangePanel'
import { ProjectBlueprintSummaryCard } from '../../academic/components/ProjectBlueprintSummaryCard'
import { ProjectHubContainer } from '../../projects/components/ProjectHubContainer'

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
  const loadId = useRef(0)
  const readinessId = useRef(0)
  const routeGeneration = useRef(0)
  const [feedbackRefreshWarning, setFeedbackRefreshWarning] = useState<string | null>(null)
  const [feedbackRefreshing, setFeedbackRefreshing] = useState(false)

  const applyTimeline = useCallback((value: StudentReviewTimelineDto) => {
    setTimeline(value)
    setReadiness(null)
    const generation = ++readinessId.current
    void getDefenseReadiness(value.projectId).then(result => {
      if (generation === readinessId.current) setReadiness(result)
    }).catch(() => { /* Readiness stays unknown; no fixture conclusion. */ })
  }, [])

  const isLecturer = auth?.session?.user.roles.includes('LECTURER') ?? false
  const isStaff = (auth?.session?.user.roles.includes('DEPARTMENT_STAFF') || auth?.session?.user.roles.includes('ADMIN')) ?? false
  const rawUser = auth?.session?.user as { id?: string | number; majorId?: number | null } | undefined
  const currentUserId = rawUser?.id != null && /^\d+$/.test(String(rawUser.id)) ? Number(rawUser.id) : null
  const memberMajorId = currentUserId != null
    ? (studentJourney?.team?.members.find((m) => m.userId === currentUserId)?.majorId ?? null)
    : null
  const currentUserMajorId = typeof rawUser?.majorId === 'number' ? rawUser.majorId : memberMajorId
  const resolvedProjectStatus = timeline?.projectStatus ?? studentJourney?.project?.status ?? null
  const isProjectActive = resolvedProjectStatus ? resolvedProjectStatus.toUpperCase() === 'ACTIVE' : true

  // Leader state relies on real team/project capabilities (deny-by-default if session absent)
  const isLeader = !isLecturer && !isStaff && Boolean(auth?.session) && Boolean(
    timeline?.capabilities.isTeamLeader ?? (timeline?.capabilities.canSubmitPackage || timeline?.capabilities.canSubmitRevision),
  )

  const loadTimeline = useCallback(async (silent = false) => {
    const request = ++loadId.current
    try {
      if (!silent) setLoading(true)
      setError(null)
      const data = await getStudentReviewTimeline(effectiveProjectId)
      if (request === loadId.current) applyTimeline(data)
    } catch (err) {
      if (silent && request === loadId.current) throw err
      if (request === loadId.current) setError(timelineError(err))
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
    setFeedbackRefreshWarning(null)
    setFeedbackRefreshing(false)
    void loadTimeline()
    return invalidateLoads
  }, [loadTimeline, invalidateLoads])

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

  const currentGate = timeline?.gates.find((g) => g.code === timeline.currentGateCode) || timeline?.gates[0]
  const viewerRole: 'student' | 'lecturer' | 'staff' = isStaff ? 'staff' : isLecturer ? 'lecturer' : 'student'

  return (
    <WorkspacePage
      title="Tiến trình Đánh giá Chặng (1–3)"
      description="Theo dõi 3 chặng đánh giá học kỳ, nộp tài liệu minh chứng và cập nhật theo góp ý của hội đồng phản biện Chặng."
      action={
        <Button
          variant="secondary"
          size="sm"
          icon="refresh"
          aria-label="Làm mới"
          disabled={loading}
          onClick={() => void loadTimeline()}
        />
      }
      identity={timeline ? <EntityIdentityStrip chips={[
        { icon: 'folder_open', label: 'Đồ án', value: timeline.projectCode },
        { icon: 'account_tree', label: 'Ngành', value: timeline.major },
        { icon: 'verified', label: 'Phiên bản chính sách', value: timeline.effectivePolicyVersion },
        { icon: 'flag', label: 'Mốc hiện tại', value: timeline.currentGateCode || 'Chưa có mốc' },
      ]} /> : undefined}
    >
      {feedbackRefreshWarning && <div role="alert" className="mb-4 rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-sm text-status-warning-text">
        <p>{feedbackRefreshWarning}</p>
        <Button variant="outline" className="mt-2 min-h-11" disabled={feedbackRefreshing} onClick={() => void refreshFeedback()}>
          {feedbackRefreshing ? 'Đang tải lại nhận xét...' : 'Tải lại nhận xét'}
        </Button>
      </div>}
      {loading ? (
        <div className="py-12">
          <PageLoading label="Đang tải tiến trình thẩm định của nhóm..." />
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-6 text-center text-status-error-text">
          <p className="font-semibold">{error}</p>
          <Button variant="danger" className="mt-3 min-h-11" onClick={() => void loadTimeline()}>
            Thử lại
          </Button>
        </div>
      ) : timeline ? (
        <div className="space-y-6">
          {Number(timeline.projectId) > 0 && (
            <ProjectBlueprintSummaryCard
              projectId={Number(timeline.projectId)}
              audience={isStaff ? 'staff' : 'student'}
            />
          )}
          {isLecturer && currentGate && (
            <SupervisorGateFollowupPanel
              key={`${timeline.projectId}-${currentGate.code}`}
              projectId={timeline.projectId}
              projectName={timeline.projectName}
              projectCode={timeline.projectCode}
              currentGateCode={currentGate.code}
              gateTitle={currentGate.title}
              gateStatus={currentGate.status}
              blockerMessage={currentGate.blockingReasons[0]?.message}
              onSendFeedback={async (feedback) => {
                const generation = routeGeneration.current
                await submitSupervisorFeedback({
                  projectId: timeline.projectId,
                  gateCode: currentGate.code,
                  feedback,
                })
                // A failed refresh must not imply that an acknowledged POST failed.
                void refreshFeedback(generation)
              }}
            />
          )}

          {timeline.gates.length === 0 ? <WorkspaceEmptyState title="Chặng đánh giá chưa được công bố" message="Đồ án này chưa có Chặng đánh giá trong tiến trình. Theo dõi lại sau khi Khoa công bố kế hoạch." /> : <StudentReviewTimeline
            timeline={timeline}
            isLeader={isLeader}
            isAuthenticated={Boolean(auth?.session)}
            viewerRole={viewerRole}
            currentUserId={currentUserId}
            currentUserMajorId={currentUserMajorId}
            onSubmitRevision={handleSubmitRevision}
            readiness={readiness}
            onReload={() => loadTimeline(true)}
            onSubmitForReview={async (gateCode) => {
              const generation = routeGeneration.current
              const gate = timeline.gates.find(item => item.code === gateCode)
              const updated = await submitGateForReview({ projectId: timeline.projectId, gateCode, concurrencyToken: gate?.concurrencyToken })
              if (generation === routeGeneration.current) applyTimeline(updated)
            }}
          />}
          {Number(timeline.projectId) > 0 && timeline.gates.length > 0 && (
            <GateDeadlineChangePanel
              projectId={Number(timeline.projectId)}
              gates={timeline.gates.map(g => ({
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
          {!isStaff && Number(timeline.projectId) > 0 && (
            <SubmissionPreflightPanel
              projectId={Number(timeline.projectId)}
              target="REVIEW_GATE"
              targetId={currentGate && Number(currentGate.gateInstanceId) > 0 ? Number(currentGate.gateInstanceId) : null}
            />
          )}
          {Number(timeline.projectId) > 0 && (() => {
            const confirmedStatus = (
              executionAccess?.project?.status
              ?? timeline.projectStatus
              ?? studentJourney?.project?.status
              ?? ''
            ).replaceAll('_', '').toUpperCase()
            const canMutateComments = executionAccess
              ? (!executionAccess.readOnly && confirmedStatus === 'ACTIVE')
              : confirmedStatus === 'ACTIVE'
            return (
              <ProjectHubContainer
                projectId={Number(timeline.projectId)}
                gateCode={currentGate?.code ?? 'G1'}
                sections={['comments']}
                canCreateComment={canMutateComments}
                canResolve={canMutateComments && (isLeader || isLecturer || isStaff)}
                isStudent={viewerRole === 'student'}
                currentUserId={currentUserId}
              />
            )
          })()}
        </div>
      ) : null}
    </WorkspacePage>
  )
}
