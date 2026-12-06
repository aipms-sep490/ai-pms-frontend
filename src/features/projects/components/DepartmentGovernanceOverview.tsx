import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { getEvaluationSchemes, type ProjectIndividualProcessScores } from '../../../services/api/evaluations.api'
import { Badge } from '../../../components/ui/Badge'
import { displayLabel } from '../../../components/ui/display-label'
import type { StudentReviewTimelineDto } from '../../review-gates/types/review-gates.types'
import { gateStatusLabels } from '../../review-gates/utils/review-gate-labels'
import type { ProjectGovernance } from '../api/project-governance-api'

// Display the service's conclusions; readiness never grants a mutation permission.
const blockerLabels: Record<string, string> = {
  DEMO_SCHEME_NOT_OFFICIAL: 'Phương án đang ở chế độ demo. Chưa đủ điều kiện công bố điểm chính thức; vẫn có thể phân công và chấm thử.',
  ACADEMIC_SCOPE_UNKNOWN: 'Chưa xác minh được phạm vi khoa và ngành của hồ sơ đăng ký.',
  PRIMARY_SUPERVISOR_REQUIRED: 'Cần có giảng viên hướng dẫn chính.',
  PROJECT_READ_ONLY: 'Đồ án đã kết thúc; dữ liệu chỉ được xem.',
  RESULT_NOT_READY: 'Kết quả chưa đủ điều kiện để xem xét công bố.',
  RESULT_PUBLICATION_FORBIDDEN: 'Tài khoản hiện tại chưa có quyền công bố kết quả này.',
  ADMIN_REQUIRED_FOR_CROSS_DEPARTMENT_PUBLICATION: 'Chỉ Bộ môn chủ trì mới có thẩm quyền công bố kết quả đồ án liên ngành.',
}
const publicationLabel = (value?: string | null) => value === 'NOT_PUBLISHED' ? 'Chưa công bố' : value ? displayLabel(value) : 'Chưa có'
const quickLinkClass = 'inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/40 hover:bg-primary-subtle hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'

type StepState = 'completed' | 'ready' | 'pending' | 'unknown'

function gateChipClass(status: string): string {
  switch (status) {
    case 'PASSED':
      return 'border-status-success-border bg-status-success-bg text-status-success-text'
    case 'IN_REVIEW':
      return 'border-primary/25 bg-primary-subtle text-primary'
    case 'REVISION_REQUIRED':
    case 'FAILED':
      return 'border-status-error-border bg-status-error-bg text-status-error-text'
    default:
      return 'border-hairline bg-canvas text-ink-muted'
  }
}

export function DepartmentGovernanceOverview({
  governance: data,
  gateTimeline,
  processScores,
}: {
  governance: ProjectGovernance
  gateTimeline?: StudentReviewTimelineDto | null
  processScores?: ProjectIndividualProcessScores | null
}) {
  const [componentNames, setComponentNames] = useState<Record<string, string>>({})
  useEffect(() => {
    setComponentNames({})
    if (!data.blockers?.some(reason => reason.startsWith('MISSING_EVALUATOR:'))) return
    const controller = new AbortController()
    void getEvaluationSchemes(data.projectId, controller.signal).then(schemes => {
      if (!controller.signal.aborted) setComponentNames(Object.fromEntries(schemes.flatMap(scheme => scheme.components.map(component => [String(component.id), component.name]))))
    }).catch(() => { /* Keep the actionable fallback if scheme details are unavailable. */ })
    return () => controller.abort()
  }, [data.projectId, data.blockers])
  function explain(reason: string) {
    if (reason.startsWith('MISSING_EVALUATOR:')) {
      const name = componentNames[reason.split(':')[1]]
      return name ? `Chưa đủ người chấm cho phần “${name}”. Vào Phân công người chấm để bổ sung.` : 'Một thành phần đánh giá chưa đủ người chấm. Vào Phân công người chấm để kiểm tra.'
    }
    return blockerLabels[reason] ?? reason
  }
  const base = `/department/projects/${data.projectId}`
  const normalizedProjectStatus = (data.projectStatus ?? '').toUpperCase()
  const isCompleted = normalizedProjectStatus === 'COMPLETED'
  const isArchived = normalizedProjectStatus === 'ARCHIVED'
  const isFinalizedProject = isCompleted || isArchived
  const isPublished = data.resultPublicationStatus === 'PUBLISHED'
  const blockers = [...new Set(data.blockers ?? [])]
  const unfinishedCount = blockers.filter(reason => reason.startsWith('EVALUATION_NOT_FINALIZED:')).length
  const visibleBlockers = blockers.filter(reason => {
    if (reason.startsWith('EVALUATION_NOT_FINALIZED:')) return false
    if (isFinalizedProject && reason === 'PROJECT_READ_ONLY') return false
    return true
  })
  if (unfinishedCount) visibleBlockers.push(`Còn ${unfinishedCount} bài chấm chưa được chốt. Người chấm cần hoàn tất và chốt bài trước khi tổng hợp kết quả.`)
  const actorDepartment = [data.leadDepartment, ...(data.participatingDepartments ?? [])].find(department => department?.departmentId === data.actorScope.departmentId)?.name ?? 'Khoa của tài khoản'
  const knownScope = ['FROZEN_REGISTRATION_SNAPSHOT', 'CURRENT_CONFIGURATION'].includes(data.academicScopeProvenance ?? '')
  const scopeLabel = data.academicScopeProvenance === 'FROZEN_REGISTRATION_SNAPSHOT' ? 'Đã khóa theo hồ sơ đăng ký' : data.academicScopeProvenance === 'CURRENT_CONFIGURATION' ? 'Cấu hình hiện tại của bản nháp' : 'Chưa xác minh'
  const gates = gateTimeline?.gates ?? []
  const passedGateCount = gates.filter(g => g.status === 'PASSED').length
  const processStudents = processScores?.students ?? []
  const processGateCount = processScores?.gateStatuses?.length ?? Math.min(3, gates.length)
  const expectedProcessCells = processStudents.length * processGateCount
  const finalizedProcessCells = processStudents.reduce(
    (sum, s) => sum + s.gateScores.filter(gs => gs.status === 'FINALIZED').length,
    0,
  )
  const gateSummaryStatus = gates.length > 0
    ? `Đã đạt ${passedGateCount}/${gates.length} cổng${expectedProcessCells > 0 ? ` · Điểm quá trình 20%: đã chốt ${finalizedProcessCells}/${expectedProcessCells} lượt` : ''}`
    : data.readiness?.hasPrimarySupervisor
      ? 'Đã có GVHD chính điều phối'
      : 'Chưa chốt GVHD chính'

  const activeEvaluatorsCount = data.evaluators ? data.evaluators.filter(e => e.status === 'ACTIVE').length : 0
  const revokedEvaluatorsCount = data.evaluators ? data.evaluators.filter(e => e.status === 'REVOKED').length : 0
  const evaluatorSummaryStatus = data.evaluators
    ? activeEvaluatorsCount > 0
      ? `${activeEvaluatorsCount} phân công hiệu lực${revokedEvaluatorsCount > 0 ? ` · ${revokedEvaluatorsCount} đã thu hồi` : ''}`
      : revokedEvaluatorsCount > 0
        ? `${revokedEvaluatorsCount} phân công (đã thu hồi)`
        : 'Chưa phân công người chấm'
    : 'Chưa có dữ liệu phân công'

  const isFinalLocked = (data.finalSubmissionStatus ?? '').toUpperCase() === 'LOCKED'
  const stage1State: StepState = data.academicScopeProvenance === 'FROZEN_REGISTRATION_SNAPSHOT'
    ? 'completed'
    : knownScope ? 'ready' : 'pending'
  const stage2State: StepState = (gates.length > 0 && passedGateCount === gates.length) || isFinalLocked || isFinalizedProject
    ? 'completed'
    : data.readiness === undefined
      ? 'unknown'
      : data.readiness.hasPrimarySupervisor ? 'ready' : 'pending'
  const stage3State: StepState = isFinalLocked || isFinalizedProject
    ? 'completed'
    : data.readiness === undefined
      ? 'unknown'
      : data.readiness.canSubmitFinal ? 'ready' : 'pending'
  const stage4State: StepState = isPublished || isFinalizedProject
    ? 'completed'
    : data.readiness === undefined
      ? 'unknown'
      : data.readiness.canEvaluate ? 'ready' : 'pending'
  const stage5State: StepState = isPublished
    ? 'completed'
    : data.readiness === undefined
      ? 'unknown'
      : data.readiness.canPublishResult ? 'ready' : 'pending'
  const stage6State: StepState = isArchived || isPublished ? 'completed' : 'pending'

  const steps: Array<{
    step: number
    title: string
    state: StepState
    badgeLabel?: string
    status: string
    to: string
    link: string
    icon: string
    gates?: StudentReviewTimelineDto['gates']
  }> = [
    {
      step: 1,
      title: 'Thẩm định đề cương',
      state: stage1State,
      status: scopeLabel,
      to: `/department/projects/review/${data.projectId}`,
      link: 'Đối chiếu hồ sơ thẩm định',
      icon: 'fact_check',
    },
    {
      step: 2,
      title: 'Review Gates G1–G3',
      state: stage2State,
      status: gateSummaryStatus,
      to: `${base}/review-gates`,
      link: 'Xem tiến trình Gate G1–G3',
      icon: 'flag',
      gates,
    },
    {
      step: 3,
      title: 'Khóa Final & Cold',
      state: stage3State,
      status: publicationLabel(data.finalSubmissionStatus),
      to: `${base}/final-submission`,
      link: 'Xem hồ sơ bàn giao',
      icon: 'lock',
    },
    {
      step: 4,
      title: 'Phương án & Hội đồng',
      state: stage4State,
      status: evaluatorSummaryStatus,
      to: `${base}/evaluation-schemes`,
      link: 'Kiểm tra phương án đánh giá',
      icon: 'schema',
    },
    {
      step: 5,
      title: 'Công bố & Phúc khảo',
      state: stage5State,
      badgeLabel: isPublished ? 'Đã công bố' : undefined,
      status: publicationLabel(data.resultPublicationStatus),
      to: `${base}/result`,
      link: 'Xem preview và kết quả',
      icon: 'verified',
    },
    {
      step: 6,
      title: 'Hồ sơ lưu trữ',
      state: stage6State,
      badgeLabel: isArchived ? 'Đã lưu trữ' : isPublished ? 'Sẵn sàng lưu trữ' : undefined,
      status: isArchived ? 'Đã đóng gói lưu trữ' : isPublished ? 'Sẵn sàng đối chiếu lưu trữ' : 'Chờ công bố kết quả',
      to: `${base}/archive-view`,
      link: 'Xem hồ sơ lưu trữ 7 phần',
      icon: 'inventory',
    },
  ]

  const completedStepsCount = steps.filter(s => s.state === 'completed').length
  const nextActionStepNumber = !isFinalizedProject ? (steps.find(s => s.state === 'ready')?.step ?? null) : null

  function stepBadge(step: (typeof steps)[number]): { variant: 'success' | 'info' | 'neutral'; label: string; icon?: string } {
    if (step.state === 'completed') {
      return { variant: 'success', label: step.badgeLabel ?? 'Đã hoàn tất', icon: 'check_circle' }
    }
    if (step.state === 'ready') {
      return { variant: 'success', label: 'Đủ điều kiện theo kiểm tra hiện tại' }
    }
    if (step.state === 'unknown') {
      return { variant: 'neutral', label: 'Chưa có kết luận' }
    }
    return { variant: 'neutral', label: 'Chưa sẵn sàng' }
  }

  return <section className="workspace-surface space-y-5 p-4 sm:p-6" aria-labelledby="governance-overview-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Sơ đồ điều hành đồ án (6 chặng V4)</p>
        <h2 id="governance-overview-title" className="mt-1 font-heading text-lg font-semibold text-ink">Phạm vi học thuật và điều kiện đánh giá</h2>
        <p className="mt-2 max-w-3xl text-sm text-ink-muted">Đối chiếu phạm vi khoa, tiến độ cổng G1–G3, hồ sơ bàn giao và kết quả trước khi xử lý. Điều kiện sẵn sàng không thay thế quyền thao tác trên từng màn hình.</p>
      </div>
      <Badge variant={isFinalizedProject ? 'success' : knownScope ? 'info' : 'warning'} icon={isFinalizedProject ? 'verified' : undefined} className="text-xs">
        {displayLabel(data.projectStatus)}
      </Badge>
    </div>

    <dl className="grid gap-4 rounded-lg border border-hairline bg-canvas p-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
      <div><dt className="text-ink-muted">Khoa chủ trì</dt><dd className="mt-1 break-words font-semibold">{data.leadDepartment?.name ?? 'Chưa xác định'}</dd></div>
      <div><dt className="text-ink-muted">Khoa tham gia</dt><dd className="mt-1 break-words">{data.participatingDepartments?.map(item => item.name).join(', ') || 'Chưa có dữ liệu'}</dd></div>
      <div><dt className="text-ink-muted">Phạm vi tài khoản</dt><dd className="mt-1">{data.actorScope.isAdmin ? 'Quản trị viên' : data.actorScope.departmentId ? actorDepartment : 'Chưa xác định'}{data.actorScope.majorIds?.length ? ` · ${data.actorScope.majorIds.length} ngành` : ''}</dd></div>
      <div><dt className="text-ink-muted">Hướng dẫn chính</dt><dd className="mt-1">{data.readiness ? data.readiness.hasPrimarySupervisor ? 'Đã có phân công' : 'Chưa có phân công' : 'Chưa có kết luận'}</dd></div>
    </dl>

    {isFinalizedProject && visibleBlockers.length === 0 && (
      <div role="status" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-status-success-border bg-status-success-bg p-4 text-sm text-status-success-text">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="material-symbols-outlined mt-0.5 text-[22px] shrink-0" aria-hidden="true">verified</span>
          <div className="space-y-0.5">
            <h3 className="font-semibold">
              {isArchived ? 'Đồ án đã hoàn thành & đóng gói lưu trữ' : 'Đồ án đã hoàn thành & công bố kết quả cho sinh viên'}
            </h3>
            <p className="text-xs leading-relaxed">
              Toàn bộ quy trình đánh giá đã hoàn tất. Dữ liệu đang ở chế độ chỉ xem để đối chiếu và lưu trữ học vụ.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`${base}/result`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-primary-hover"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">verified</span>
            <span>Xem kết quả đã công bố</span>
          </Link>
          <Link
            to={`${base}/archive-view`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-status-success-border bg-card px-3.5 py-2 text-xs font-semibold text-status-success-text transition-colors hover:bg-canvas"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">inventory</span>
            <span>Hồ sơ lưu trữ</span>
          </Link>
        </div>
      </div>
    )}

    {visibleBlockers.length > 0 ? (
      <div className="rounded-lg border border-status-warning-border bg-status-warning-bg p-4 text-sm text-status-warning-text">
        <h3 className="font-semibold">Điều kiện cần xử lý</h3>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          {visibleBlockers.map(reason => <li className="break-words" key={reason}>{explain(reason)}</li>)}
        </ul>
        {!knownScope && <p className="mt-3">Cần người phụ trách kiểm tra hồ sơ đăng ký và phạm vi khoa/ngành. Các thao tác học thuật vẫn bị khóa theo quyền hiện tại.</p>}
      </div>
    ) : null}

    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-ink-soft">
          Tiến độ quy trình 6 chặng: <strong className="font-mono text-ink">{completedStepsCount}/6</strong> chặng hoàn tất
        </span>
        {nextActionStepNumber && (
          <span className="font-medium text-primary">
            Đang cần xử lý: Chặng {nextActionStepNumber}
          </span>
        )}
      </div>
      <div className="grid grid-cols-6 gap-1.5" aria-hidden="true">
        {steps.map(step => (
          <div
            key={step.step}
            className={`h-1.5 rounded-full transition-colors ${
              step.state === 'completed'
                ? 'bg-status-success-text'
                : step.step === nextActionStepNumber
                  ? 'bg-primary'
                  : step.state === 'ready'
                    ? 'bg-primary/45'
                    : 'bg-hairline'
            }`}
          />
        ))}
      </div>
    </div>

    <div className="grid items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {steps.map(step => {
        const badge = stepBadge(step)
        const isCurrentNext = step.step === nextActionStepNumber
        return (
          <article
            key={step.title}
            className={`flex h-full flex-col justify-between gap-3 rounded-xl border p-4 transition-colors ${
              isCurrentNext
                ? 'border-primary/45 bg-primary-subtle/20 ring-1 ring-primary/15'
                : step.state === 'completed'
                  ? 'border-status-success-border/70 bg-card'
                  : 'border-hairline bg-card'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${
                  step.state === 'completed' ? 'text-status-success-text' : 'text-primary'
                }`}>
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {step.state === 'completed' ? 'check_circle' : step.icon}
                  </span>
                  <span>Chặng {step.step}</span>
                </span>
                <Badge variant={badge.variant} size="sm" icon={badge.icon}>
                  {badge.label}
                </Badge>
              </div>
              <h3 className="font-semibold text-ink">{step.title}</h3>
              <p className="break-words text-sm text-ink-muted">{step.status}</p>
              {step.gates && step.gates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {step.gates.map(g => (
                    <span key={g.gateInstanceId} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${gateChipClass(g.status)}`}>
                      {g.code}: {gateStatusLabels[g.status] ?? g.status}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <Link
              to={step.to}
              className={`mt-auto inline-flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                isCurrentNext
                  ? 'border-primary bg-primary text-white hover:bg-primary-hover'
                  : 'border-hairline bg-canvas text-ink-soft hover:border-primary/40 hover:bg-primary-subtle hover:text-primary'
              }`}
            >
              <span>{step.link}</span>
              <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">arrow_forward</span>
            </Link>
          </article>
        )
      })}
    </div>

    <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3.5">
      <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Truy cập nhanh:</span>
      <Link to={`${base}/review-gates#process-scores`} className={quickLinkClass}>
        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">analytics</span>
        <span>Xem điểm quá trình 20% (G1–G3)</span>
      </Link>
      <Link to={`${base}/defense`} className={quickLinkClass}>
        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">groups</span>
        <span>Quản lý hội đồng bảo vệ</span>
      </Link>
      <Link to={`${base}/evaluators`} className={quickLinkClass}>
        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">assignment_ind</span>
        <span>Xem phân công người chấm</span>
      </Link>
      <Link to={`${base}/cold-reports`} className={quickLinkClass}>
        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">inventory_2</span>
        <span>Xem hồ sơ Chấm nguội</span>
      </Link>
    </div>
  </section>
}
