import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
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

const journey15WeekSteps = [
  { label: 'Lập nhóm & Đề cương', weeks: 'T1–2', detail: 'Thành lập nhóm & duyệt đề cương', icon: 'description', route: '/team' },
  { label: 'Chặng 1 & 2', weeks: 'T4–9', detail: 'Thực thi & góp ý Chặng', icon: 'flag', route: '/project/stages' },
  { label: 'Chặng 3', weeks: 'T11', detail: 'Xét điều kiện bảo vệ', icon: 'fact_check', route: '/project/stages' },
  { label: 'Mốc 4 & Đánh giá chéo', weeks: 'T12', detail: 'Phân bổ đóng góp nội bộ', icon: 'groups', route: '/project/peer-contribution' },
  { label: 'Xác nhận cuối', weeks: 'T13', detail: 'Cố vấn MKT → GVHD chính', icon: 'verified', route: '/project/final-handover' },
  { label: 'EduNext & FAP', weeks: 'T14–15', detail: 'Nộp EduNext & xem kết quả FAP', icon: 'workspace_premium', route: '/project/result' },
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
    <div className="workspace-page workspace-flat workspace-page--wide space-y-3.5">
      {/* Compact ~68px Identity Header Strip */}
      <StudentJourneyHero />

      {/* Crisp Inline 15-week Journey Rail right below identity strip */}
      {!error && (
        <section className="ws-journey-rail" aria-labelledby="journey-15w-heading">
          <div className="ws-journey-rail__head">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2 id="journey-15w-heading" className="ws-h2">
                Hành trình đồ án 15 tuần
              </h2>
              <StatusBadge tone="info" label={`Đang ở: ${currentStep.label}`} />
              {reviewTimeline?.currentGateCode && (
                <span className="ws-page-header__pill font-mono">
                  {reviewTimeline.currentGateCode}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-xs text-ink-muted truncate max-w-[320px]" title={`${nextAction.label}: ${nextAction.detail}`}>
                Ưu tiên: <strong className="font-semibold text-ink">{nextAction.label}</strong>
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => navigate(nextAction.route)}
                icon="arrow_forward"
                className="flex-row-reverse shrink-0"
              >
                Tiếp tục
              </Button>
            </div>
          </div>

          <ol className="ws-journey-rail__steps" aria-label="Sáu chặng hành trình đồ án 15 tuần">
            {journey15WeekSteps.map((step, index) => {
              const done = index < stepIndex
              const active = index === stepIndex
              return (
                <li key={step.label}>
                  <Link
                    to={step.route}
                    title={step.detail}
                    aria-current={active ? 'step' : undefined}
                    className={`ws-journey-step ${active ? 'ws-journey-step--active' : done ? 'ws-journey-step--done' : ''}`}
                  >
                    <div className="ws-journey-step__top">
                      <span>{step.weeks}</span>
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        {done ? 'check_circle' : step.icon}
                      </span>
                    </div>
                    <strong className="ws-journey-step__label">{step.label}</strong>
                  </Link>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {/* Compact single-line notices (shown only when active) */}
      {needsEdunextReceipt && (
        <section
          aria-label="Nhắc nộp bài lên EduNext"
          className="ws-inline-notice border border-status-warning-border bg-status-warning-bg text-status-warning-text"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">warning</span>
            <strong className="font-semibold">Nhắc nộp bài chính thức trên cổng EduNext:</strong>
            <span className="text-ink-soft">Chưa ghi nhận mã biên nhận EduNext sau khi chốt hồ sơ cuối kỳ.</span>
          </div>
          <Link
            to="/project/final-handover"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover"
          >
            <span>Cập nhật biên nhận</span>
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </section>
      )}

      {riskAnalysis && topRiskMessage && (
        <section
          aria-label="Cảnh báo rủi ro tiến độ từ AI"
          className="ws-inline-notice border border-assistant-border bg-assistant-subtle"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <StatusBadge
              tone={riskTone(riskAnalysis.riskLevel)}
              label={`Gợi ý AI · Rủi ro ${displayLabel(riskAnalysis.riskLevel)}`}
            />
            <p className="m-0 min-w-0 text-xs text-ink">{topRiskMessage}</p>
          </div>
          <Link
            to="/project/ai"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-assistant-border bg-card px-2.5 text-xs font-semibold text-assistant-primary hover:bg-assistant-subtle"
          >
            <span>Phân tích AI</span>
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </section>
      )}

      {projectId > 0 && (
        <StudentBroadcastChecklistCard projectId={projectId} projectStatus={normalizedStatus} />
      )}

      {/* Slim Metric Strip + Asymmetric 65/35 Flat Workbench */}
      <StudentDashboardSummary />
    </div>
  )
}
