import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { StudentJourneyHero } from '../../features/dashboard/components'
import { StudentDashboardSummary } from '../../features/dashboard/components/StudentDashboardSummary'
import { StudentBroadcastChecklistCard } from '../../features/dashboard/components/StudentBroadcastChecklistCard'
import { useStudentJourney } from '../context'
import { resolveStudentNextAction } from '../../features/auth/utils/resolve-student-next-action'
import { getActivePrimaryAssignment } from '../../features/projects/utils/project-resolution.utils'
import { PageLoading } from '../../components/ui/PageLoading'
import { env } from '../config/env'
import { getProjectProgressAnalysis, type ProjectProgressAnalysis } from '../../features/ai/ai-api'
import { getFinalHandoverLockStatus, type FinalHandoverLockStatusDto } from '../../features/final-submission/final-submission-api'
import { getStudentReviewTimeline } from '../../features/review-gates/api/review-gates-api'
import type { StudentReviewTimelineDto } from '../../features/review-gates/types/review-gates.types'
import { displayLabel } from '../../components/ui/display-label'
import '../../features/dashboard/components/student-home-v4.css'

const journey15WeekSteps = [
  { label: 'Lập nhóm & Đề cương', weeks: 'T1–2', detail: 'Thành lập nhóm & duyệt đề cương', route: '/team' },
  { label: 'Chặng 1 & 2', weeks: 'T4–9', detail: 'Thực thi & góp ý Chặng', route: '/project/stages' },
  { label: 'Chặng 3', weeks: 'T11', detail: 'Xét điều kiện bảo vệ', route: '/project/stages' },
  { label: 'Mốc 4 & Đánh giá chéo', weeks: 'T12', detail: 'Phân bổ đóng góp nội bộ', route: '/project/peer-contribution' },
  { label: 'Xác nhận cuối', weeks: 'T13', detail: 'Cố vấn MKT → GVHD chính', route: '/project/final-handover' },
  { label: 'EduNext & FAP', weeks: 'T14–15', detail: 'Nộp EduNext & xem kết quả FAP', route: '/project/result' },
] as const

const riskTone = (level: string | undefined): 'danger' | 'warning' | 'success' | 'info' => {
  const key = (level ?? '').toUpperCase()
  if (key === 'HIGH' || key === 'CRITICAL' || key === 'SEVERE') return 'danger'
  if (key === 'MEDIUM' || key === 'MODERATE') return 'warning'
  if (key === 'LOW') return 'success'
  return 'info'
}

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
  const { journeyState, error, project, assignments, isLoading } = useStudentJourney()
  const navigate = useNavigate()
  const [riskState, setRiskState] = useState<{ projectId: number; data: ProjectProgressAnalysis | null } | null>(null)
  const [handoverState, setHandoverState] = useState<{ projectId: number; data: FinalHandoverLockStatusDto | null } | null>(null)
  const [timelineState, setTimelineState] = useState<{ projectId: number; data: StudentReviewTimelineDto | null } | null>(null)

  const projectId = project?.id ?? 0
  const normalizedStatus = (project?.status ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const riskAnalysis = projectId && riskState?.projectId === projectId ? riskState.data : null
  const handoverStatus = projectId && handoverState?.projectId === projectId ? handoverState.data : null
  const reviewTimeline = projectId && timelineState?.projectId === projectId ? timelineState.data : null

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()
    if (env.aiProgressRiskEnabled && ['ACTIVE', 'FINALSUBMISSION'].includes(normalizedStatus)) {
      void getProjectProgressAnalysis(projectId, controller.signal)
        .then((res) => { if (!controller.signal.aborted) setRiskState({ projectId, data: res }) })
        .catch(() => { if (!controller.signal.aborted) setRiskState({ projectId, data: null }) })
    }
    if (['ACTIVE', 'FINALSUBMISSION', 'EVALUATION'].includes(normalizedStatus)) {
      void getFinalHandoverLockStatus(projectId, controller.signal)
        .then((res) => { if (!controller.signal.aborted) setHandoverState({ projectId, data: res }) })
        .catch(() => { if (!controller.signal.aborted) setHandoverState({ projectId, data: null }) })
    }
    if (['ACTIVE', 'FINALSUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'].includes(normalizedStatus)) {
      void getStudentReviewTimeline(String(projectId), controller.signal)
        .then((res) => { if (!controller.signal.aborted) setTimelineState({ projectId, data: res }) })
        .catch(() => { if (!controller.signal.aborted) setTimelineState({ projectId, data: null }) })
    }
    return () => controller.abort()
  }, [projectId, normalizedStatus])

  if (isLoading) return <PageLoading />

  const stepIndex = resolveJourney15WeekStepIndex({
    journeyState,
    projectStatus: project?.status,
    timeline: reviewTimeline,
    handoverStatus,
  })

  const hasActivePrimarySupervisor = Boolean(getActivePrimaryAssignment(assignments))
  const nextAction = resolveStudentNextAction({
    journeyState,
    projectStatus: project?.status,
    hasActivePrimarySupervisor,
  })

  const currentStep = journey15WeekSteps[Math.min(stepIndex, journey15WeekSteps.length - 1)]
  const needsEdunextReceipt = Boolean(
    projectId
    && (normalizedStatus === 'FINALSUBMISSION' || handoverStatus?.lockWorkflowStatus === 'LOCKED')
    && !handoverStatus?.edunextReceipt?.receiptCode
    && !handoverStatus?.edunextReceipt?.submissionUrl,
  )

  const topRiskMessage =
    riskAnalysis?.recommendations?.[0]
    ?? riskAnalysis?.factors?.[0]?.explanation
    ?? riskAnalysis?.summary
    ?? null

  return (
    <div className="workspace-page workspace-flat workspace-page--wide sh-page">
      {/* Canvas-first Executive Project Header (ZERO white box wrapper) */}
      <StudentJourneyHero />

      {/* Quiet contextual alert strips — only rendered when an action is needed */}
      {needsEdunextReceipt && (
        <section
          aria-label="Nhắc nộp bài lên EduNext"
          className="sh-notice-bar border border-status-warning-border bg-status-warning-bg text-status-warning-text"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">warning</span>
            <strong className="font-semibold">Nhắc nộp bài chính thức trên cổng EduNext:</strong>
            <span className="text-ink-soft">Chưa ghi nhận mã biên nhận sau khi chốt hồ sơ cuối kỳ.</span>
          </div>
          <Link
            to="/project/final-handover"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-white hover:bg-primary-hover"
          >
            <span>Cập nhật biên nhận</span>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </section>
      )}

      {riskAnalysis && topRiskMessage && (
        <section
          aria-label="Cảnh báo rủi ro tiến độ từ AI"
          className="sh-notice-bar border border-assistant-border bg-assistant-subtle"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <StatusBadge
              tone={riskTone(riskAnalysis.riskLevel)}
              label={`Gợi ý AI · Rủi ro ${displayLabel(riskAnalysis.riskLevel)}`}
            />
            <p className="m-0 min-w-0 text-sm text-ink">{topRiskMessage}</p>
          </div>
          <Link
            to="/project/ai"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-assistant-border bg-card px-3 text-sm font-semibold text-assistant-primary hover:bg-assistant-subtle"
          >
            <span>Phân tích AI</span>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </section>
      )}

      {projectId > 0 && (
        <StudentBroadcastChecklistCard projectId={projectId} projectStatus={normalizedStatus} />
      )}

      {/* ONE Unified Progress & KPI Sheet + Spacious 65/35 Workbench */}
      <div className="sh-overview-flow">
        {!error && (
          <section className="sh-journey-sheet" aria-labelledby="journey-15w-heading">
            <div className="sh-journey-sheet__head">
              <div className="sh-journey-sheet__left">
                <h2 id="journey-15w-heading" className="ui-sheet__title">
                  Hành trình đồ án 15 tuần
                </h2>
                <StatusBadge tone="info" label={`Đang ở: ${currentStep.label}`} />
                {reviewTimeline?.currentGateCode && (
                  <span className="sh-meta-chip sh-meta-chip--mono">
                    {reviewTimeline.currentGateCode}
                  </span>
                )}
              </div>

              <div className="sh-journey-sheet__right">
                <span className="sh-next-step-hint" title={`${nextAction.label}: ${nextAction.detail}`}>
                  Ưu tiên: <strong>{nextAction.label}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => navigate(nextAction.route)}
                  className="sh-next-step-btn"
                >
                  <span>Tiếp tục</span>
                  <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
                </button>
              </div>
            </div>

            <ol className="ui-progress-track sh-progress-list" aria-label="Sáu chặng hành trình đồ án 15 tuần">
              {journey15WeekSteps.map((step, index) => {
                const done = index < stepIndex
                const active = index === stepIndex
                const state = done ? 'done' : active ? 'current' : 'upcoming'
                return (
                  <li key={step.label} className="ui-progress-node" data-state={state}>
                    <Link
                      to={step.route}
                      title={step.detail}
                      aria-current={active ? 'step' : undefined}
                      className="sh-progress-node"
                    >
                      <span className="ui-progress-node__bar" aria-hidden="true" />
                      <span className="sh-progress-node__meta">
                        <span className="ui-progress-node__week">{step.weeks}</span>
                        {done && (
                          <span className="material-symbols-outlined sh-progress-node__check" aria-hidden="true">
                            check_circle
                          </span>
                        )}
                      </span>
                      <span className="ui-progress-node__label">{step.label}</span>
                    </Link>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        <StudentDashboardSummary fusedWithJourney={!error} />
      </div>
    </div>
  )
}
