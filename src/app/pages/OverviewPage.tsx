import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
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
  { label: 'Lập nhóm & Đề cương', weeks: 'Tuần 1–2', detail: 'Thành lập nhóm & duyệt đề cương', icon: 'description', route: '/team' },
  { label: 'Chặng 1 & 2', weeks: 'Tuần 4–9', detail: 'Thực thi & góp ý Chặng', icon: 'flag', route: '/project/stages' },
  { label: 'Chặng 3', weeks: 'Tuần 11', detail: 'Xét điều kiện bảo vệ', icon: 'fact_check', route: '/project/stages' },
  { label: 'Mốc 4 & Đánh giá chéo', weeks: 'Tuần 12', detail: 'Phân bổ đóng góp nội bộ', icon: 'groups', route: '/project/peer-contribution' },
  { label: 'Xác nhận cuối', weeks: 'Tuần 13', detail: 'Cố vấn MKT → GVHD chính', icon: 'verified', route: '/project/final-handover' },
  { label: 'EduNext & FAP', weeks: 'Tuần 14–15', detail: 'Nộp EduNext & xem kết quả FAP', icon: 'workspace_premium', route: '/project/result' },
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
    <WorkspacePage
      size="wide"
      className="space-y-5"
      title="Tổng quan lộ trình"
      eyebrow="Không gian đồ án"
      description="Theo dõi hành trình đồ án 15 tuần, cảnh báo rủi ro tiến độ từ AI và bước ưu tiên tiếp theo của nhóm."
    >
      {/* Giữ đúng cấu trúc trang Tổng quan gốc: Hero + Cảnh báo thực thi + Summary + Lộ trình V5.2 */}
      <StudentJourneyHero />

      {riskAnalysis && topRiskMessage && (
        <section
          aria-label="Cảnh báo rủi ro tiến độ từ AI"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-assistant-border bg-assistant-subtle px-4 py-3.5 text-sm"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <StatusBadge
              tone={riskTone(riskAnalysis.riskLevel)}
              label={`Gợi ý AI · Rủi ro ${displayLabel(riskAnalysis.riskLevel)}`}
            />
            <p className="min-w-0 text-sm text-ink">{topRiskMessage}</p>
          </div>
          <Link
            to="/project/ai"
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-assistant-border bg-card px-3 py-1.5 text-xs font-semibold text-assistant-primary hover:bg-assistant-subtle"
          >
            <span>Xem phân tích AI</span>
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
          </Link>
        </section>
      )}

      {needsEdunextReceipt && (
        <section
          aria-label="Nhắc nộp bài lên EduNext"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg px-4 py-3.5 text-sm"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-semibold text-status-warning-text">Nhắc nộp bài chính thức trên cổng EduNext</p>
            <p className="text-xs text-ink-soft">
              Hồ sơ cuối kỳ của nhóm chưa ghi nhận mã biên nhận EduNext. Hãy tải gói đã xác nhận, nộp lên EduNext và dán mã biên nhận vào hệ thống.
            </p>
          </div>
          <Link
            to="/project/final-handover"
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
          >
            <span>Cập nhật biên nhận EduNext →</span>
          </Link>
        </section>
      )}

      {projectId > 0 && (
        <StudentBroadcastChecklistCard projectId={projectId} projectStatus={normalizedStatus} />
      )}

      <StudentDashboardSummary />

      {!error && (
        <section className="workspace-surface p-4 sm:p-5 space-y-4" aria-labelledby="journey-15w-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="journey-15w-heading" className="font-heading text-sm font-bold text-ink">
              Hành trình đồ án 15 tuần
            </h2>
            <StatusBadge tone="info" label={`Đang ở: ${currentStep.label}`} />
          </div>
          <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6" aria-label="Sáu chặng hành trình đồ án 15 tuần">
            {journey15WeekSteps.map((step, index) => {
              const done = index < stepIndex
              const active = index === stepIndex
              return (
                <li key={step.label}>
                  <Link
                    to={step.route}
                    className={`flex h-full flex-col justify-between gap-1.5 rounded-lg border p-3 transition-colors ${
                      active
                        ? 'border-primary bg-primary-subtle/60 text-primary'
                        : done
                          ? 'border-status-success-border bg-status-success-bg/60 text-status-success-text'
                          : 'border-hairline bg-canvas text-ink-muted hover:border-line-strong hover:text-ink'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 font-mono text-xs font-semibold">
                      <span>{step.weeks}</span>
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        {done ? 'check_circle' : step.icon}
                      </span>
                    </div>
                    <strong className="block text-xs font-bold leading-snug text-ink">{step.label}</strong>
                    <span className="block text-xs leading-snug text-ink-muted">{step.detail}</span>
                  </Link>
                </li>
              )
            })}
          </ol>

          <div className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary-subtle/30 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-primary">Việc ưu tiên tiếp theo</p>
              <h3 className="mt-0.5 text-sm font-bold text-ink">{nextAction.label}</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{nextAction.detail}</p>
            </div>
            <Button onClick={() => navigate(nextAction.route)} icon="arrow_forward" className="flex-row-reverse shrink-0">
              Tiếp tục
            </Button>
          </div>
        </section>
      )}
    </WorkspacePage>
  )
}
