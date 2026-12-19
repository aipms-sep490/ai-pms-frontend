import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { HealthPulseBadge } from '../../../components/ui/HealthPulseBadge'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { classifyMajorDiscipline, isInterdisciplinaryMajors } from '../../../shared/discipline-filter'
import { humanizeDisciplineTag, splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'
import { ProjectProgressAnalysisPanel } from '../../ai/components/ProjectProgressAnalysisPanel'
import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { formatMeetingTime } from '../../meetings/meeting-utils'
import { projectStatusLabel } from '../../projects/utils/project-status'
import { getPreDefenseLockStatus } from '../../review-gates/api/project-checklists-api'
import { getAssignedReviewPage } from '../../review-gates/api/review-gates-api'
import { ProjectChecklistPanel } from '../../review-gates/components/ProjectChecklistPanel'
import { getProjectHealthPulse, type ProjectHealthPulse } from '../../projects/api/project-hub-api'
import { ProjectHubContainer } from '../../projects/components/ProjectHubContainer'
import { useSupervisorOperationalSummary, type SupervisorOperationalResource } from '../hooks/useSupervisorOperationalSummary'
import { useSupervisorProgressReview } from '../hooks/useSupervisorProgressReview'

/** Assignment-scoped, evidence-first cockpit. It does not invent a supervisor role or a write capability. */
export function SupervisorProjectWorkspacePage() {
  const access = useExecutionAccess()
  const operational = useSupervisorOperationalSummary(access.project.id)
  const progress = useSupervisorProgressReview(access.project.id)
  const [lockWorkflowStatus, setLockWorkflowStatus] = useState<string | null>(null)
  const [healthPulse, setHealthPulse] = useState<ProjectHealthPulse | null>(null)
  const [hasGateReviewAssignment, setHasGateReviewAssignment] = useState(false)
  const [checklistGateCode, setChecklistGateCode] = useState<'G1' | 'G2' | 'G3'>('G1')

  useEffect(() => {
    let active = true
    void getPreDefenseLockStatus(access.project.id)
      .then(st => { if (active) setLockWorkflowStatus(st.lockWorkflowStatus ?? null) })
      .catch(() => { if (active) setLockWorkflowStatus(null) })
    void getProjectHealthPulse(access.project.id)
      .then(pulse => { if (active) setHealthPulse(pulse) })
      .catch(() => { if (active) setHealthPulse(null) })
    void getAssignedReviewPage(1, 50)
      .then(page => {
        if (!active) return
        const items = Array.isArray(page?.items) ? page.items : []
        setHasGateReviewAssignment(items.some(item => Number(item.projectId) === Number(access.project.id)))
      })
      .catch(() => { if (active) setHasGateReviewAssignment(false) })
    return () => { active = false }
  }, [access.project.id])
  const pendingFinalLock = lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK'
  const pendingMentorCheck = lockWorkflowStatus === 'PENDING_MENTOR_CHECK'

  const progressSummary = progress.summary?.state === 'ready' ? progress.summary.data : null
  const overdueTasks = progress.attention.state === 'ready' ? progress.attention.data.overdueTasks : []
  const blockedTasks = progress.attention.state === 'ready' ? progress.attention.data.blockedTasks : []
  const normalizedStatus = access.project.status.replaceAll('_', '').toUpperCase()
  const projectMajors = access.project.majors ?? []
  const hasCntt = projectMajors.some(m => classifyMajorDiscipline(m) === 'CNTT')
  const hasMkt = projectMajors.some(m => classifyMajorDiscipline(m) === 'MKT')
  const isInterdisciplinary = isInterdisciplinaryMajors(projectMajors) || (hasCntt && hasMkt)
  const displayTitle = splitProjectDisplayTitle(access.project.title)
  const canManageBoxVoting = Boolean(
    access.supervisor?.assignmentType === 'PRIMARY'
    && access.supervisor.isPrimary
    && !access.supervisor.endedAt
    && ['ACTIVE', 'FINALSUBMISSION'].includes(normalizedStatus),
  )

  return (
    <WorkspacePage
      size="wide"
      eyebrow={`Giảng viên hướng dẫn · ${access.project.code}`}
      title="Tổng quan & AI"
      description="Theo dõi tiến độ, phân tích rủi ro AI và các nội dung cần phản hồi của nhóm được phân công."
      action={
        <IconActionButton
          icon="refresh"
          label="Làm mới dữ liệu"
          bordered
          onClick={() => { progress.reload(); void operational.reload() }}
        />
      }
      className="pb-12"
    >
      <div className="space-y-6">
        {pendingMentorCheck && (
          <InlineAlert
            tone="warning"
            action={<Link to={`${access.routeBase}/final-submission`} className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover">Xem hồ sơ bàn giao</Link>}
          >
            <strong>Đang chờ Cố vấn chuyên ngành kiểm tra:</strong> Hồ sơ bàn giao cuối kỳ đang ở bước kiểm tra phần chuyên ngành trước khi chuyển sang GVHD chính xác nhận.
          </InlineAlert>
        )}
        {pendingFinalLock && (
          <InlineAlert
            tone="warning"
            action={<Link to={`${access.routeBase}/final-submission`} className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover">Rà soát &amp; Xác nhận</Link>}
          >
            <strong>Chờ GVHD chính xác nhận phiên bản cuối:</strong> Trưởng nhóm đã gửi hồ sơ bàn giao cuối kỳ. Hãy kiểm tra và xác nhận phiên bản cuối hoặc trả về chỉnh sửa.
          </InlineAlert>
        )}
        {(hasGateReviewAssignment || (operational.evaluator.state === 'ready' && operational.evaluator.data)) && (
          <InlineAlert
            tone="info"
            action={<Link to="/lecturer/stage-reviews" className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover">Mở Phản biện Chặng</Link>}
          >
            <strong>Phân công Phản biện Chặng:</strong> Bạn có nhiệm vụ phản biện Chặng (Chặng 1–3) liên quan trong kỳ hiện tại.
          </InlineAlert>
        )}
        <section className="ui-tactile-card overflow-hidden" aria-labelledby="supervision-project-summary">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--studio-border)] px-6 py-5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span className="ui-code-pill">{access.project.code}</span>
                {hasCntt && (
                  <span className="inline-flex items-center rounded-full border border-tag-se/25 bg-tag-se-bg px-2.5 py-0.5 text-xs font-semibold text-tag-se">
                    CNTT
                  </span>
                )}
                {hasMkt && (
                  <span className="inline-flex items-center rounded-full border border-tag-mkt/25 bg-tag-mkt-bg px-2.5 py-0.5 text-xs font-semibold text-tag-mkt">
                    Marketing
                  </span>
                )}
                {isInterdisciplinary && (
                  <span className="inline-flex items-center rounded-full border border-tag-qa/25 bg-tag-qa-bg px-2.5 py-0.5 text-xs font-semibold text-tag-qa">
                    {humanizeDisciplineTag('INTEGRATION')}
                  </span>
                )}
              </div>
              <h2
                id="supervision-project-summary"
                className="line-clamp-2 break-words font-heading text-2xl font-bold leading-snug tracking-tight text-ink"
                title={displayTitle.fullTitle}
              >
                {displayTitle.shortTitle}
              </h2>
              {displayTitle.subtitle && (
                <p className="line-clamp-2 text-sm text-ink-soft" title={displayTitle.fullTitle}>
                  {displayTitle.subtitle}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <StatusBadge
                tone={normalizedStatus === 'ACTIVE' ? 'success' : normalizedStatus === 'FINALSUBMISSION' ? 'info' : 'neutral'}
                label={projectStatusLabel(access.project.status)}
              />
              {progressSummary && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary-subtle px-3 py-1 font-mono text-xs font-bold text-primary">
                  {progressSummary.progressPercentage}% công việc
                </span>
              )}
              {healthPulse ? (
                <HealthPulseBadge
                  healthPulseStatus={healthPulse.status}
                  signals={healthPulse.signals}
                />
              ) : progress.attention.state === 'ready' ? (
                <HealthPulseBadge
                  healthPulseStatus={blockedTasks.length >= 2 ? 'RED' : blockedTasks.length === 1 || overdueTasks.length > 0 ? 'YELLOW' : 'GREEN'}
                />
              ) : null}
            </div>
          </div>
          <dl className="grid divide-y divide-hairline bg-card/85 sm:grid-cols-2 lg:grid-cols-5 sm:divide-x sm:divide-y-0">
            <Metric label="Trạng thái" value={projectStatusLabel(access.project.status)} />
            <Metric label="Nhóm" value={access.project.teamName ?? 'Chưa có thông tin'} />
            <Metric label="GVHD" value={access.supervisor?.supervisorName ?? 'Chưa có thông tin'} />
            <ResourceMetric label="Mốc đang thực hiện" resource={operational.milestone} render={(data) => data.current?.title ?? (data.count ? 'Chưa có mốc đang thực hiện' : 'Chưa có mốc')} />
            <ResourceMetric label="Hạng mục bàn giao" resource={operational.deliverables} render={(data) => `${data.count} hạng mục`} />
          </dl>
        </section>

        <section className="ui-tactile-card overflow-hidden" aria-labelledby="supervision-attention">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-5 py-4 sm:px-6">
            <div>
              <h2 id="supervision-attention" className="font-heading text-base font-bold text-ink">Cần chú ý ngay</h2>
              <p className="mt-0.5 text-sm text-ink-muted">Các mục cần theo dõi hoặc phản hồi trong tiến độ hiện tại của đồ án.</p>
            </div>
          </div>
          <div className="grid divide-y divide-hairline sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-3">
            <AttentionItem
              icon="assignment_late"
              title="Báo cáo chờ phản hồi"
              link={`${access.routeBase}/reports`}
              resource={operational.pendingReports}
              render={(data) => data.count ? `${data.count} báo cáo chờ phản hồi` : 'Không có báo cáo chờ phản hồi'}
            />
            <AttentionItem
              icon="warning"
              title="Việc quá hạn / vướng mắc"
              link={`${access.routeBase}/tasks?overdue=true`}
              resource={progress.attention}
              render={(data) => `${data.overdueTasks.length} quá hạn · ${data.blockedTasks.length} vướng mắc`}
            />
            <AttentionItem
              icon="videocam"
              title="Cuộc họp sắp tới"
              link={operational.meeting.state === 'ready' && operational.meeting.data.next ? `${access.routeBase}/meetings/${operational.meeting.data.next.id}` : `${access.routeBase}/meetings`}
              resource={operational.meeting}
              render={(data) => data.next ? `${data.next.title} · ${formatMeetingTime(data.next.startAt)}` : 'Chưa có lịch họp sắp tới'}
            />
          </div>
          {(overdueTasks.length > 0 || blockedTasks.length > 0) && (
            <div className="border-t border-hairline bg-canvas/60 px-5 py-3.5 sm:px-6">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">Công việc cần nhắc nhóm</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[...overdueTasks.slice(0, 3), ...blockedTasks.slice(0, 2)].map((task) => (
                  <Link
                    key={task.id}
                    to={`${access.routeBase}/tasks/${task.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-status-warning-border bg-card px-2.5 py-1.5 text-xs font-medium text-ink hover:border-primary hover:text-primary"
                  >
                    <span className="max-w-[260px] truncate">{task.title || `Công việc #${task.id}`}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        <div className="grid gap-6 xl:grid-cols-2 xl:items-stretch">
          {(env.aiAdvisoryEnabled || env.aiProgressRiskEnabled) && <ProjectProgressAnalysisPanel projectId={access.project.id} compact />}
          <section
            aria-labelledby="box-voting-card-heading"
            className="ui-tactile-card flex h-full flex-col justify-between gap-4 p-5"
          >
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">groups</span>
                  <span>Đánh giá nội bộ</span>
                </span>
                <StatusBadge
                  tone={canManageBoxVoting ? 'info' : 'neutral'}
                  label={canManageBoxVoting ? 'Có quyền điều phối' : 'Chế độ theo dõi'}
                />
              </div>
              <h2 id="box-voting-card-heading" className="font-heading text-base font-bold text-ink">
                Đánh giá chéo nội bộ
              </h2>
              <p className="text-sm leading-relaxed text-ink-soft">
                Sinh viên phân bổ điểm đóng góp nội bộ và đề cử Thành viên nổi bật sau khi đạt Chặng 3.{' '}
                {canManageBoxVoting
                  ? 'GVHD chính theo dõi tỷ lệ hoàn tất và có thể đóng đợt ngoại lệ khi quá hạn để nhóm chuyển sang bước xác nhận cuối kỳ.'
                  : 'Theo dõi kết quả tổng hợp đánh giá chéo nội bộ của nhóm trong phạm vi phân công.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
              <span className="text-xs text-ink-muted">Ghi nhận đóng góp định tính giữa các thành viên nhóm.</span>
              <Link
                to={`${access.routeBase}/peer-contribution`}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>Mở Đánh giá chéo nội bộ</span>
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
              </Link>
            </div>
          </section>
        </div>

        <section className="ui-tactile-card space-y-4 p-5 sm:p-6" aria-labelledby="supervision-checklist-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="supervision-checklist-heading" className="font-heading text-base font-bold text-ink">
                Bảng kiểm Chặng đánh giá (Chặng 1–3)
              </h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                Tư vấn tiêu chí cho từng Chặng đánh giá và rà soát điều kiện bảo vệ ở Chặng 3.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-hairline bg-canvas p-0.5 text-xs" role="group" aria-label="Chọn Chặng Bảng kiểm">
              {(['G1', 'G2', 'G3'] as const).map(code => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={checklistGateCode === code}
                  onClick={() => setChecklistGateCode(code)}
                  className={`min-h-9 rounded-md px-3 font-semibold ${checklistGateCode === code ? 'bg-primary text-white' : 'text-ink-soft hover:text-ink'}`}
                >
                  {code.replace(/^G/, 'Chặng ')}
                </button>
              ))}
            </div>
          </div>
          <ProjectChecklistPanel
            projectId={access.project.id}
            gateCode={checklistGateCode}
            canAdvise={!access.readOnly}
            isPrimarySupervisor
          />
        </section>

        <ProjectHubContainer
          projectId={access.project.id}
          gateCode={checklistGateCode}
          canPin={!access.readOnly}
          canChat={!access.readOnly}
          canCreateComment={!access.readOnly}
          canResolve={!access.readOnly}
          isStudent={false}
          currentUserId={access.currentUserId ?? null}
        />
      </div>
    </WorkspacePage>
  )
}

function AttentionItem<T>({ icon, title, link, resource, render }: { icon: string; title: string; link: string; resource: SupervisorOperationalResource<T>; render: (data: T) => string }) {
  const content = resource.state === 'loading' ? 'Đang tải…' : resource.state === 'error' ? resource.message : render(resource.data)
  return (
    <div className="min-w-0 px-5 py-4 sm:px-6">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
        <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">{icon}</span>
        {title}
      </p>
      {resource.state === 'error' ? (
        <p role="alert" className="mt-1 break-words text-sm leading-6 text-status-error-text">{content}</p>
      ) : (
        <Link className="mt-1 inline-flex min-h-11 items-center break-words text-sm font-semibold leading-6 text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" to={link}>{content}</Link>
      )}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="px-5 py-4 sm:px-6"><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-1 break-words text-sm font-semibold text-ink">{value}</dd></div>
}

function ResourceMetric<T>({ label, resource, render }: { label: string; resource: SupervisorOperationalResource<T>; render: (data: T) => string }) {
  return <div className="px-5 py-4 sm:px-6"><dt className="text-xs text-ink-muted">{label}</dt><dd className={resource.state === 'error' ? 'mt-1 break-words text-sm text-status-error-text' : 'mt-1 break-words text-sm font-semibold text-ink'}>{resource.state === 'loading' ? 'Đang tải…' : resource.state === 'error' ? resource.message : render(resource.data)}</dd></div>
}
