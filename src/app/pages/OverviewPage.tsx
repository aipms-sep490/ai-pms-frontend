import { useCallback, useEffect, useMemo, useState } from 'react'
import { StudentJourneyHero, type HeroKpiMetrics, type Journey15WeekStep } from '../../features/dashboard/components'
import { StudentDashboardSummary } from '../../features/dashboard/components/StudentDashboardSummary'
import { StudentBroadcastChecklistCard } from '../../features/dashboard/components/StudentBroadcastChecklistCard'
import { useStudentJourney } from '../context'
import { PageLoading } from '../../components/ui/PageLoading'
import { env } from '../config/env'
import { getProjectProgressAnalysis, type ProjectProgressAnalysis } from '../../features/ai/ai-api'
import { getFinalHandoverLockStatus, type FinalHandoverLockStatusDto } from '../../features/final-submission/final-submission-api'
import { getStudentReviewTimeline } from '../../features/review-gates/api/review-gates-api'
import type { StudentReviewTimelineDto } from '../../features/review-gates/types/review-gates.types'
import '../../features/dashboard/components/student-home-v4.css'

const journey15WeekSteps: readonly Journey15WeekStep[] = [
  { label: 'Lập nhóm & Đề cương', weeks: 'T1–2', detail: 'Thành lập nhóm & duyệt đề cương', route: '/team' },
  { label: 'Chặng 1 & 2', weeks: 'T4–9', detail: 'Thực thi & góp ý Chặng', route: '/project/stages' },
  { label: 'Chặng 3', weeks: 'T11', detail: 'Xét điều kiện bảo vệ', route: '/project/stages' },
  { label: 'Mốc 4 & Đánh giá chéo', weeks: 'T12', detail: 'Phân bổ đóng góp nội bộ', route: '/project/peer-contribution' },
  { label: 'Xác nhận cuối', weeks: 'T13', detail: 'Cố vấn chuyên ngành → GVHD chính', route: '/project/final-handover' },
  { label: 'Nộp EduNext & FAP', weeks: 'T14–15', detail: 'Nộp EduNext & xem kết quả FAP', route: '/project/result' },
] as const

export function resolveJourney15WeekStepIndex(params: {
  journeyState: string
  projectStatus?: string | null
  timeline?: StudentReviewTimelineDto | null
  handoverStatus?: FinalHandoverLockStatusDto | null
}): number {
  const normalizedStatus = (params.projectStatus ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const lockStatus = (params.handoverStatus?.lockWorkflowStatus ?? '').toUpperCase()
  const boxVotingStatus = (params.handoverStatus?.boxVotingStatus ?? '').toUpperCase()

  if (normalizedStatus === 'ARCHIVED' || normalizedStatus === 'COMPLETED' || lockStatus === 'LOCKED') {
    return 5
  }

  if (
    normalizedStatus === 'FINALSUBMISSION'
    || normalizedStatus === 'EVALUATION'
    || lockStatus === 'PENDING_MENTOR_CHECK'
    || lockStatus === 'PENDING_SUPERVISOR_LOCK'
    || lockStatus === 'REOPENED'
  ) {
    return 4
  }

  const isActiveExecution = normalizedStatus === 'ACTIVE' || params.journeyState === 'ACTIVE'
  if (!isActiveExecution) {
    return 0
  }

  const gates = params.timeline?.gates ?? []
  const g1 = gates.find((g) => g.code.toUpperCase() === 'G1')
  const g2 = gates.find((g) => g.code.toUpperCase() === 'G2')
  const g3 = gates.find((g) => g.code.toUpperCase() === 'G3')
  const g3Passed = g3?.status === 'PASSED' || (gates.length >= 3 && gates.every((g) => g.status === 'PASSED'))

  const boxVotingClosed = ['CLOSED', 'CLOSED_BY_OVERRIDE', 'EXEMPT'].includes(boxVotingStatus)
  if (g3Passed && boxVotingClosed) {
    return 4
  }
  if (g3Passed || boxVotingStatus === 'OPEN') {
    return 3
  }

  const currentGateCode = (params.timeline?.currentGateCode ?? '').trim().toUpperCase()
  if (currentGateCode === 'G3' || (g1?.status === 'PASSED' && g2?.status === 'PASSED')) {
    return 2
  }
  if (currentGateCode === 'G1' || currentGateCode === 'G2') {
    return 1
  }

  return 1
}

export function OverviewPage() {
  const { journeyState, error, project, team, semester, profile, isLoading } = useStudentJourney()
  const [refreshSeq, setRefreshSeq] = useState(0)
  const [riskState, setRiskState] = useState<{ requestKey: string; data: ProjectProgressAnalysis | null } | null>(null)
  const [handoverState, setHandoverState] = useState<{ requestKey: string; data: FinalHandoverLockStatusDto | null } | null>(null)
  const [timelineState, setTimelineState] = useState<{
    requestKey: string
    loaded: boolean
    data: StudentReviewTimelineDto | null
  } | null>(null)
  const [summaryMetrics, setSummaryMetrics] = useState<{ projectId: number; metrics: HeroKpiMetrics } | null>(null)

  const projectId = project?.id ?? 0
  const normalizedStatus = (project?.status ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const shouldFetchTimeline = Boolean(
    projectId && ['ACTIVE', 'FINALSUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'].includes(normalizedStatus),
  )
  const requestKey = `${projectId}:${normalizedStatus}:${refreshSeq}`

  const riskAnalysis = projectId && riskState?.requestKey === requestKey ? riskState.data : null
  const handoverStatus = projectId && handoverState?.requestKey === requestKey ? handoverState.data : null
  const reviewTimeline = projectId && timelineState?.requestKey === requestKey ? timelineState.data : null
  const timelineLoaded = !shouldFetchTimeline || Boolean(projectId && timelineState?.requestKey === requestKey && timelineState.loaded)

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()
    if (env.aiProgressRiskEnabled && ['ACTIVE', 'FINALSUBMISSION'].includes(normalizedStatus)) {
      void getProjectProgressAnalysis(projectId, controller.signal)
        .then((res) => { if (!controller.signal.aborted) setRiskState({ requestKey, data: res }) })
        .catch(() => { if (!controller.signal.aborted) setRiskState({ requestKey, data: null }) })
    }
    if (['ACTIVE', 'FINALSUBMISSION', 'EVALUATION'].includes(normalizedStatus)) {
      void getFinalHandoverLockStatus(projectId, controller.signal)
        .then((res) => { if (!controller.signal.aborted) setHandoverState({ requestKey, data: res }) })
        .catch(() => { if (!controller.signal.aborted) setHandoverState({ requestKey, data: null }) })
    }
    if (shouldFetchTimeline) {
      void getStudentReviewTimeline(String(projectId), controller.signal)
        .then((res) => { if (!controller.signal.aborted) setTimelineState({ requestKey, loaded: true, data: res }) })
        .catch(() => { if (!controller.signal.aborted) setTimelineState({ requestKey, loaded: true, data: null }) })
    }
    return () => controller.abort()
  }, [projectId, normalizedStatus, shouldFetchTimeline, requestKey])

  const handleRefreshExternal = useCallback(() => {
    setRefreshSeq((seq) => seq + 1)
  }, [])

  const handleMetricsComputed = useCallback(
    (metrics: HeroKpiMetrics) => {
      if (!projectId) return
      setSummaryMetrics({ projectId, metrics })
    },
    [projectId],
  )

  const heroKpiMetrics = useMemo<HeroKpiMetrics | null>(() => {
    if (!projectId) return null
    const gates = reviewTimeline?.gates ?? []
    const allRequirements = gates.flatMap((g) => g.requirements ?? [])
    const acceptedRequirements = allRequirements.filter((r) => r.verificationStatus === 'ACCEPTED').length
    const totalRequirements = allRequirements.length
    const reported = summaryMetrics?.projectId === projectId ? summaryMetrics.metrics : null

    const currentGateCode = reviewTimeline?.currentGateCode ?? reported?.currentGateCode ?? null
    const normalizedGateCode = (currentGateCode ?? '').trim().toUpperCase()
    const isCurrentGatePassed = gates.length > 0
      ? (normalizedGateCode
          ? gates.some((g) => g.code.toUpperCase() === normalizedGateCode && g.status === 'PASSED')
          : gates.every((g) => g.status === 'PASSED'))
      : Boolean(reported?.isCurrentGatePassed)

    return {
      taskProgress: reviewTimeline?.taskProgress ?? reported?.taskProgress ?? null,
      academicProgress: reviewTimeline?.academicProgress ?? reported?.academicProgress ?? null,
      currentGateCode,
      isCurrentGatePassed,
      acceptedRequirements: totalRequirements > 0 ? acceptedRequirements : (reported?.acceptedRequirements ?? 0),
      totalRequirements: totalRequirements > 0 ? totalRequirements : (reported?.totalRequirements ?? 0),
    }
  }, [projectId, reviewTimeline, summaryMetrics])

  if (isLoading) return <PageLoading />

  const stepIndex = resolveJourney15WeekStepIndex({
    journeyState,
    projectStatus: project?.status,
    timeline: reviewTimeline,
    handoverStatus,
  })

  const isTeamLeader = Boolean(
    team?.members.some((member) => member.userId === profile?.id && member.isLeader)
    || reviewTimeline?.capabilities?.isTeamLeader === true,
  )

  const needsEdunextReceipt = Boolean(
    projectId
    && handoverStatus
    && (normalizedStatus === 'FINALSUBMISSION' || handoverStatus.lockWorkflowStatus === 'LOCKED')
    && !handoverStatus.edunextReceipt?.receiptCode
    && !handoverStatus.edunextReceipt?.submissionUrl,
  )

  return (
    <div className="workspace-page workspace-flat workspace-page--wide sh-page">
      {/* Unified Sunlit Light Command Card (Hero + KPIs + Single Cobalt CTA + Integrated 15-week Journey Track) */}
      <StudentJourneyHero
        kpiMetrics={heroKpiMetrics}
        needsEdunextReceipt={needsEdunextReceipt}
        canUpdateEdunextReceipt={isTeamLeader}
        journeySteps={journey15WeekSteps}
        journeyStepIndex={stepIndex}
        showJourneyTrack={!error}
      />

      {/* Actionable lecturer broadcast checklists — only rendered when an unread/pending broadcast exists */}
      {projectId > 0 && (
        <StudentBroadcastChecklistCard projectId={projectId} projectStatus={normalizedStatus} />
      )}

      {/* Middle 60/40 Workbench + Bottom Recent Project Files Strip */}
      <StudentDashboardSummary
        fusedWithJourney={!error}
        semesterId={semester?.id}
        expectedProjectId={projectId || undefined}
        useExternalTimeline
        externalTimeline={reviewTimeline}
        externalTimelineLoaded={timelineLoaded}
        handoverStatus={handoverStatus}
        needsEdunextReceipt={needsEdunextReceipt}
        canUpdateEdunextReceipt={isTeamLeader}
        riskAnalysis={riskAnalysis}
        projectMajors={project?.majors ?? null}
        currentStudentName={profile?.fullName ?? null}
        refreshNonce={refreshSeq}
        onRefreshExternal={handleRefreshExternal}
        onMetricsComputed={handleMetricsComputed}
      />
    </div>
  )
}
