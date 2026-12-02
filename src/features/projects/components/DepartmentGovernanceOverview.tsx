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
const linkClass = 'inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary hover:bg-primary-subtle'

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
  const blockers = [...new Set(data.blockers ?? [])]
  const unfinishedCount = blockers.filter(reason => reason.startsWith('EVALUATION_NOT_FINALIZED:')).length
  const visibleBlockers = blockers.filter(reason => !reason.startsWith('EVALUATION_NOT_FINALIZED:'))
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
  const steps = [
    { step: 1, title: 'Thẩm định đề cương', ready: knownScope, status: scopeLabel, to: `/department/projects/review/${data.projectId}`, link: 'Đối chiếu hồ sơ thẩm định' },
    { step: 2, title: 'Review Gates G1–G3', ready: data.readiness?.hasPrimarySupervisor, status: gateSummaryStatus, to: `${base}/review-gates`, link: 'Xem tiến trình Gate G1–G3', gates },
    { step: 3, title: 'Khóa Final & Cold', ready: data.readiness?.canSubmitFinal, status: publicationLabel(data.finalSubmissionStatus), to: `${base}/final-submission`, link: 'Xem hồ sơ bàn giao' },
    { step: 4, title: 'Phương án & Hội đồng', ready: data.readiness?.canEvaluate, status: data.evaluators ? `${data.evaluators.length} phân công người chấm` : 'Chưa có dữ liệu phân công', to: `${base}/evaluation-schemes`, link: 'Kiểm tra phương án đánh giá' },
    { step: 5, title: 'Công bố & Phúc khảo', ready: data.readiness?.canPublishResult, status: publicationLabel(data.resultPublicationStatus), to: `${base}/result`, link: 'Xem preview và kết quả' },
    { step: 6, title: 'Hồ sơ lưu trữ', ready: data.resultPublicationStatus === 'PUBLISHED', status: data.resultPublicationStatus === 'PUBLISHED' ? 'Sẵn sàng đối chiếu lưu trữ' : 'Chờ công bố kết quả', to: `${base}/archive-view`, link: 'Xem hồ sơ lưu trữ 7 phần' },
  ]
  return <section className="workspace-surface space-y-5 p-4 sm:p-6" aria-labelledby="governance-overview-title">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Sơ đồ điều hành đồ án (6 chặng V4)</p><h2 id="governance-overview-title" className="mt-1 font-heading text-lg font-semibold text-ink">Phạm vi học thuật và điều kiện đánh giá</h2><p className="mt-2 max-w-3xl text-sm text-ink-muted">Đối chiếu phạm vi khoa, tiến độ cổng G1–G3, hồ sơ bàn giao và kết quả trước khi xử lý. Điều kiện sẵn sàng không thay thế quyền thao tác trên từng màn hình.</p></div><Badge variant={knownScope ? 'info' : 'warning'} className="text-xs">{displayLabel(data.projectStatus)}</Badge></div>
    <dl className="grid gap-4 rounded-lg border border-hairline bg-canvas p-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
      <div><dt className="text-ink-muted">Khoa chủ trì</dt><dd className="mt-1 break-words font-semibold">{data.leadDepartment?.name ?? 'Chưa xác định'}</dd></div>
      <div><dt className="text-ink-muted">Khoa tham gia</dt><dd className="mt-1 break-words">{data.participatingDepartments?.map(item => item.name).join(', ') || 'Chưa có dữ liệu'}</dd></div>
      <div><dt className="text-ink-muted">Phạm vi tài khoản</dt><dd className="mt-1">{data.actorScope.isAdmin ? 'Quản trị viên' : data.actorScope.departmentId ? actorDepartment : 'Chưa xác định'}{data.actorScope.majorIds?.length ? ` · ${data.actorScope.majorIds.length} ngành` : ''}</dd></div>
      <div><dt className="text-ink-muted">Hướng dẫn chính</dt><dd className="mt-1">{data.readiness ? data.readiness.hasPrimarySupervisor ? 'Đã có phân công' : 'Chưa có phân công' : 'Chưa có kết luận'}</dd></div>
    </dl>
    {data.blockers?.length ? <div className="rounded-lg border border-status-warning-border bg-status-warning-bg p-4 text-sm text-status-warning-text"><h3 className="font-semibold">Điều kiện cần xử lý</h3><ul className="mt-2 list-disc space-y-2 pl-5">{visibleBlockers.map(reason => <li className="break-words" key={reason}>{explain(reason)}</li>)}</ul>{!knownScope && <p className="mt-3">Cần người phụ trách kiểm tra hồ sơ đăng ký và phạm vi khoa/ngành. Các thao tác học thuật vẫn bị khóa theo quyền hiện tại.</p>}</div> : null}
    <div className="grid items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">{steps.map(step => <article key={step.title} className="flex h-full flex-col items-start justify-between gap-3 rounded-lg border border-hairline p-4"><div className="space-y-2"><span className="text-xs font-bold uppercase tracking-wide text-primary">Chặng {step.step}</span><h3 className="font-semibold">{step.title}</h3><p className="break-words text-sm text-ink-muted">{step.status}</p>{step.gates && step.gates.length > 0 && <div className="flex flex-wrap gap-1.5">{step.gates.map(g => <span key={g.gateInstanceId} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${gateChipClass(g.status)}`}>{g.code}: {gateStatusLabels[g.status] ?? g.status}</span>)}</div>}<Badge variant={step.ready === true ? 'success' : 'neutral'} className="text-xs">{step.ready === undefined ? 'Chưa có kết luận' : step.ready ? 'Đủ điều kiện theo kiểm tra hiện tại' : 'Chưa sẵn sàng'}</Badge></div><Link className={`${linkClass} mt-auto`} to={step.to}>{step.link}</Link></article>)}</div>
    <div className="flex flex-wrap gap-2 border-t border-hairline pt-3"><Link to={`${base}/review-gates#process-scores`} className={linkClass}>Xem điểm quá trình 20% (G1–G3)</Link><Link to={`${base}/defense`} className={linkClass}>Quản lý hội đồng bảo vệ</Link><Link to={`${base}/evaluators`} className={linkClass}>Xem phân công người chấm</Link><Link to={`${base}/cold-reports`} className={linkClass}>Xem hồ sơ Chấm nguội</Link></div>
  </section>
}
