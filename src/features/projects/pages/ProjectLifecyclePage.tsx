import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStudentJourney } from '../../../app/context'
import { services } from '../../../services/service-gateway'
import { isActionAllowed, type ProjectStatusHistoryDto } from '../../../types/backend'
import { projectStatusLabel } from '../utils/project-status'
import { PageLoading } from '../../../components/ui/PageLoading'
import { Avatar } from '../../../components/ui/Avatar'
import { Pagination, useClientPagination } from '../../../components/ui'
import { useEmbeddedWorkspace } from '../../../components/ui/EmbeddedWorkspaceContext'
import { ExecutionPage, ExState } from '../../execution/execution-ui'
import { dateTimeLabel } from '../../execution/execution-utils'
import './project-lifecycle.css'
import { ProjectResponsibilitiesPanel } from '../components/ProjectResponsibilitiesPanel'
import { StudentProfileTeamDirectTabs } from '../components/StudentProfileTeamDirectTabs'

export function ProjectLifecyclePage({ refreshNonce = 0 }: { refreshNonce?: number } = {}) {
  const isEmbedded = useEmbeddedWorkspace()
  const journey = useStudentJourney()
  const { project, team, assignments, semester } = journey
  const [history, setHistory] = useState<ProjectStatusHistoryDto[]>([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [revision, setRevision] = useState(0)
  const activeAssignments = assignments.filter((item) => !item.endedAt)
  const supervisor = activeAssignments.find((item) => item.isPrimary) ?? activeAssignments[0]
  const disciplineMentors = activeAssignments.filter((item) => !item.isPrimary)
  const historyPager = useClientPagination(history, 10)
  useEffect(() => {
    if (!project?.id) { setHistory([]); setHistoryLoading(false); return }
    let cancelled = false
    setHistoryLoading(true); setHistoryError('')
    services.project.getHistory(project.id)
      .then(items => { if (!cancelled) setHistory([...items].sort((a,b) => Date.parse(b.changedAt) - Date.parse(a.changedAt))) })
      .catch(() => { if (!cancelled) setHistoryError('Chưa tải được lịch sử đồ án. Hãy thử lại.') })
      .finally(() => { if (!cancelled) setHistoryLoading(false) })
    return () => { cancelled = true }
  }, [project?.id, revision, refreshNonce])
  if (journey.isLoading) return <PageLoading />
  if (journey.error) return <ExecutionPage title="Hồ sơ đồ án"><ExState message="Chưa tải được hồ sơ đồ án. Hãy thử lại." retry={() => void journey.refreshAll()} /></ExecutionPage>
  if (!project || !team) return <ExecutionPage title="Hồ sơ đồ án"><ExState title="Nhóm chưa có hồ sơ đồ án" message="Hoàn thiện điều kiện nhóm rồi tạo đề cương để đăng ký." action={<Link className="ex-button" to="/project/register">Tạo đề cương</Link>} /></ExecutionPage>
  const normalizedStatus = project.status.replaceAll('_', '').toUpperCase()
  const isTeamLeader = Boolean(team.members.some((member) => member.userId === journey.profile?.id && member.isLeader))
  const canEditDraft = journey.projectActions
    ? isActionAllowed(journey.projectActions.actions, 'edit_project_draft')
    : isTeamLeader && (normalizedStatus === 'DRAFT' || normalizedStatus === 'REVISIONREQUIRED')
  const latestRevision = history.find((item) => item.newStatus.replaceAll('_', '').toUpperCase() === 'REVISIONREQUIRED') ?? null
  const majorCodesSummary = project.majors.map((m) => m.majorCode).filter(Boolean).join(' · ')
  return <ExecutionPage
    title="Hồ sơ đồ án"
    eyebrow={project.code}
    description={`${project.title} · ${team.name} (${team.code})${semester?.name ? ` · ${semester.name}` : ''}`}
    action={
      isEmbedded ? undefined : (
        <div className="flex flex-wrap items-center gap-2">
          {(normalizedStatus === 'SUBMITTED' || normalizedStatus === 'UNDERREVIEW') && (
            <Link to="/project/status" className="ex-button">
              Theo dõi thẩm định
            </Link>
          )}
          <button
            type="button"
            className="ex-button ex-button-icon"
            aria-label="Làm mới"
            title="Làm mới"
            onClick={() => { void journey.refreshAll(); setRevision(value => value + 1) }}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">refresh</span>
          </button>
        </div>
      )
    }
  >
    {!isEmbedded && <StudentProfileTeamDirectTabs />}
    <div className="flex flex-col gap-4">
      {normalizedStatus === 'REVISIONREQUIRED' && (
        <section
          role="status"
          className="flex flex-col justify-between gap-4 rounded-2xl border border-status-warning-border border-l-4 border-l-[var(--color-accent-amber)] bg-status-warning-bg p-5 shadow-xs lg:flex-row lg:items-center"
        >
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined mt-0.5 text-[24px] text-status-warning-text" aria-hidden="true">edit_note</span>
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-status-warning-text">
                Bộ môn yêu cầu chỉnh sửa đề cương
              </h2>
              {latestRevision?.reason ? (
                <p className="text-xs leading-relaxed text-ink-soft">
                  <strong className="text-status-warning-text">
                    Ý kiến từ {latestRevision.changedByName || 'Bộ môn'}:
                  </strong>{' '}
                  &ldquo;{historyReasonLabel(latestRevision.reason)}&rdquo;
                </p>
              ) : (
                <p className="text-xs leading-relaxed text-status-warning-text">
                  Đề cương cần được cập nhật theo phản hồi thẩm định trước khi nộp lại cho Bộ môn.
                </p>
              )}
              {!canEditDraft && (
                <p className="text-xs font-medium text-status-warning-text">
                  Chỉ Trưởng nhóm mới có quyền chỉnh sửa và nộp lại đề cương. Hãy trao đổi với Trưởng nhóm để cập nhật theo góp ý trên.
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canEditDraft && (
              <Link
                to="/project/edit"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-primary-hover"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">edit_document</span>
                Chỉnh sửa &amp; Nộp lại đề cương
              </Link>
            )}
            <Link
              to="/project/status"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-status-warning-border bg-card px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-primary hover:text-primary"
            >
              Xem tiến trình thẩm định
            </Link>
          </div>
        </section>
      )}
      {normalizedStatus === 'DRAFT' && (
        <section
          role="status"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-hairline border-l-4 border-l-primary bg-card p-4 shadow-xs sm:flex-row sm:items-center"
        >
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-ink">Đề cương đang ở trạng thái bản nháp</h2>
            <p className="text-xs text-ink-muted">
              {canEditDraft
                ? 'Hoàn thiện nội dung đề cương và nộp lên Bộ môn thẩm định khi đủ điều kiện.'
                : 'Trưởng nhóm đang hoàn thiện bản nháp đề cương trước khi nộp lên Bộ môn.'}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canEditDraft && (
              <Link
                to="/project/edit"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-hover"
              >
                Tiếp tục chỉnh sửa đề cương
              </Link>
            )}
            <Link
              to="/project/status"
              className="inline-flex min-h-10 items-center rounded-lg border border-hairline bg-canvas px-3.5 py-2 text-xs font-semibold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            >
              Xem trạng thái đề cương
            </Link>
          </div>
        </section>
      )}
      <section className="lifecycle-summary-strip" aria-label="Tóm tắt hồ sơ đồ án">
        <div className="lifecycle-summary-strip__item">
          <span className="lifecycle-summary-strip__label">
            <span className="material-symbols-outlined" aria-hidden="true">badge</span>
            <span>Mã hồ sơ đồ án</span>
          </span>
          <span className="lifecycle-summary-strip__val-row">
            <strong className="lifecycle-summary-strip__value lifecycle-summary-strip__value--mono" title={project.code}>
              {project.code}
            </strong>
            {majorCodesSummary && (
              <span className="lifecycle-summary-strip__sub">{majorCodesSummary}</span>
            )}
          </span>
        </div>

        <div className="lifecycle-summary-strip__item">
          <span className="lifecycle-summary-strip__label">
            <span className="material-symbols-outlined" aria-hidden="true">groups</span>
            <span>Thành viên nhóm</span>
          </span>
          <span className="lifecycle-summary-strip__val-row">
            <strong className="lifecycle-summary-strip__value">{team.members.length}</strong>
            <span className="lifecycle-summary-strip__sub" title={team.name}>{team.name}</span>
          </span>
        </div>

        <div className="lifecycle-summary-strip__item">
          <span className="lifecycle-summary-strip__label">
            <span className="material-symbols-outlined" aria-hidden="true">school</span>
            <span>Phân công hướng dẫn</span>
          </span>
          <span className="lifecycle-summary-strip__val-row">
            <strong className="lifecycle-summary-strip__value">{activeAssignments.length}</strong>
            <span className="lifecycle-summary-strip__sub">
              {activeAssignments.length > 0 ? 'GV phụ trách' : 'Chưa phân công'}
            </span>
          </span>
        </div>

        <div className="lifecycle-summary-strip__item">
          <span className="lifecycle-summary-strip__label">
            <span className="material-symbols-outlined" aria-hidden="true">history</span>
            <span>Lịch sử trạng thái</span>
          </span>
          <span className="lifecycle-summary-strip__val-row">
            <strong className="lifecycle-summary-strip__value">{history.length}</strong>
            <span className="lifecycle-summary-strip__sub">mốc chuyển đổi</span>
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
        <div className="flex flex-col gap-5 xl:col-span-8">
          <section className="workspace-surface lifecycle-profile-sheet" aria-label="Thông tin đồ án">
            {isEmbedded && (
              <div className="lifecycle-profile-sheet__head">
                <h2 className="lifecycle-profile-sheet__title" title={project.title}>{project.title}</h2>
                {semester?.name && (
                  <span className="lifecycle-semester-pill">{semester.name}</span>
                )}
              </div>
            )}

            <dl className="lifecycle-facts">
              <div>
                <dt>Trạng thái</dt>
                <dd><span className={`ex-badge ex-badge-${project.status}`}>{projectStatusLabel(project.status)}</span></dd>
              </div>
              <div>
                <dt>Trưởng nhóm</dt>
                <dd>{team.members.find(member => member.isLeader)?.fullName || 'Chưa có thông tin'}</dd>
              </div>
              <div>
                <dt>Chuyên ngành</dt>
                <dd>
                  {project.majors.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {project.majors.map((major) => (
                        <span key={major.majorId} className="inline-flex items-center rounded-md border border-hairline bg-card px-2 py-0.5 text-xs font-semibold text-ink-soft">
                          {major.majorName || major.majorCode}
                        </span>
                      ))}
                    </div>
                  ) : (
                    'Chưa có thông tin'
                  )}
                </dd>
              </div>
              <div>
                <dt>Giảng viên hướng dẫn</dt>
                <dd>
                  <span>{supervisor?.supervisorName || 'Chưa phân công'}</span>
                  {disciplineMentors.length > 0 && <span className="mt-1 flex flex-col gap-0.5 text-xs font-normal text-ink-muted">
                    {disciplineMentors.map((item) => {
                      const major = item.majorId == null ? null : project.majors.find((candidate) => candidate.majorId === item.majorId)
                      return <span key={item.id} className="block">{item.supervisorName}{major ? ` · ${major.majorName || major.majorCode}` : ''}</span>
                    })}
                  </span>}
                </dd>
              </div>
            </dl>

            <div className="lifecycle-brief-grid">
              <div className="lifecycle-brief-card">
                <div className="lifecycle-subheading">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">flag</span>
                  <h3 className="lifecycle-subheading__title">Mục tiêu đồ án</h3>
                </div>
                <StructuredProse content={project.objectives} emptyText="Chưa có nội dung." />
              </div>
              <div className="lifecycle-brief-card">
                <div className="lifecycle-subheading">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">inventory_2</span>
                  <h3 className="lifecycle-subheading__title">Sản phẩm kỳ vọng</h3>
                </div>
                <StructuredProse content={project.expectedOutput} emptyText="Chưa có nội dung." />
              </div>
            </div>
          </section>

          <ProjectResponsibilitiesPanel projectId={project.id} majors={project.majors} className="flex-1" />
        </div>

        <aside className="flex flex-col gap-5 xl:col-span-4">
          <section className="workspace-surface p-5">
            <div className="mb-3 flex items-center justify-between border-b border-hairline pb-3">
              <h2 className="text-base font-bold text-ink">Thành viên nhóm</h2>
              <span className="rounded-full border border-hairline bg-canvas px-2.5 py-0.5 font-mono text-xs font-semibold text-ink-soft">
                {team.members.length} thành viên
              </span>
            </div>
            <div className="flex flex-col gap-2.5">
              {team.members.map(member => (
                <div key={member.userId} className="flex items-center justify-between gap-2.5 rounded-lg border border-hairline bg-canvas/60 px-3 py-2.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <Avatar name={member.fullName} toneSeed={member.userId} size="sm" shape="circle" />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold leading-snug text-ink" title={member.fullName}>{member.fullName}</span>
                      <span className="mt-0.5 block truncate text-xs text-ink-muted">{project.majors?.find(m => m.majorId === member.majorId)?.majorName ?? (member.isLeader ? 'Trưởng nhóm' : 'Thành viên nhóm')}</span>
                    </div>
                  </div>
                  <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
                    member.isLeader
                      ? 'border border-primary/25 bg-primary-subtle text-primary'
                      : 'border border-hairline bg-card text-ink-muted'
                  }`}>
                    {member.isLeader ? 'Trưởng nhóm' : 'Thành viên'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="workspace-surface flex flex-1 flex-col p-5">
            <div className="mb-3.5 flex items-center justify-between border-b border-hairline pb-3">
              <h2 className="text-base font-bold text-ink">Lịch sử đồ án</h2>
              {history.length > 0 && (
                <span className="font-mono text-xs font-semibold text-ink-muted">{history.length} mốc</span>
              )}
            </div>
            {historyLoading ? (
              <ExState loading />
            ) : historyError ? (
              <ExState message={historyError} retry={() => setRevision(value => value + 1)} />
            ) : history.length ? (
              <>
                <ol className="lifecycle-timeline">
                  {historyPager.paginatedItems.map(item => (
                    <li key={item.id} className="lifecycle-timeline-item">
                      <span className="lifecycle-timeline-dot" aria-hidden="true" />
                      <div className="lifecycle-history-content">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <strong className="text-sm font-semibold text-ink">
                            {item.oldStatus ? projectStatusLabel(item.oldStatus) : 'Khởi tạo'} → {projectStatusLabel(item.newStatus)}
                          </strong>
                          <time className="shrink-0 font-mono text-xs text-ink-muted">{dateTimeLabel(item.changedAt)}</time>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                          <span className="font-medium text-ink-soft">{item.changedByName || 'Hệ thống'}</span>
                          {item.reason ? ` · ${historyReasonLabel(item.reason)}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
                {historyPager.showPagination && (
                  <div className="mt-3 border-t border-hairline pt-3">
                    <Pagination
                      page={historyPager.page}
                      pages={historyPager.pages}
                      total={historyPager.total}
                      pageSize={historyPager.pageSize}
                      onPage={historyPager.setPage}
                      onPageSizeChange={historyPager.setPageSize}
                    />
                  </div>
                )}
              </>
            ) : (
              <p className="ex-muted">Chưa có lịch sử đồ án.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  </ExecutionPage>
}

const historyReasonTranslations: Record<string, string> = {
  'Primary and co-supervisor assignments were confirmed.': 'Đã xác nhận phân công giảng viên hướng dẫn chính và đồng hướng dẫn.',
  'Project moved to supervisor matching and assignment stage.': 'Đồ án chuyển sang giai đoạn ghép và phân công giảng viên hướng dẫn.',
  'Proposal satisfies multi-major capstone requirements and was approved.': 'Đề cương đáp ứng yêu cầu đồ án đa ngành và đã được phê duyệt.',
  'Department staff started proposal review.': 'Bộ môn bắt đầu thẩm định đề cương.',
  'Team completed the initial proposal and submitted it for department review.': 'Nhóm đã hoàn thiện đề cương ban đầu và gửi bộ môn thẩm định.',
  'Initial project registration created by team leader.': 'Trưởng nhóm đã khởi tạo hồ sơ đăng ký đồ án.',
  'Final package submitted': 'Đã nộp và khóa gói bàn giao cuối kỳ.',
  'Final package submitted.': 'Đã nộp và khóa gói bàn giao cuối kỳ.',
  'Confirm pre-approval supervision.': 'Đã xác nhận giảng viên hướng dẫn trước khi thẩm định đề cương.',
  'Supervision confirmed before academic approval.': 'Giảng viên hướng dẫn đã được xác nhận trước bước phê duyệt học vụ.',
  'Project submitted for review.': 'Đã nộp đề cương để bộ môn thẩm định.',
  'Project approved.': 'Đề cương đồ án đã được phê duyệt.',
  'Project rejected.': 'Đề cương đồ án chưa được chấp thuận.',
  'Revision requested.': 'Bộ môn yêu cầu chỉnh sửa đề cương.',
  'Revision submitted.': 'Nhóm đã nộp bản chỉnh sửa đề cương.',
  'Supervisor assigned.': 'Đã phân công giảng viên hướng dẫn.',
  'Project activated.': 'Đồ án đã chuyển sang giai đoạn thực hiện.',
}

function StructuredProse({ content, emptyText }: { content?: string | null; emptyText: string }) {
  const trimmed = (content ?? '').trim()
  if (!trimmed) {
    return <p className="lifecycle-prose__empty">{emptyText}</p>
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length <= 1) {
    return <p className="lifecycle-prose__p">{lines[0]}</p>
  }

  const blocks: Array<{ kind: 'list'; items: string[] } | { kind: 'p'; text: string }> = []
  for (const line of lines) {
    const bulletMatch = line.match(/^(?:[-•*–—])\s+(.+)$/)
    if (bulletMatch) {
      const prev = blocks[blocks.length - 1]
      if (prev && prev.kind === 'list') {
        prev.items.push(bulletMatch[1].trim())
      } else {
        blocks.push({ kind: 'list', items: [bulletMatch[1].trim()] })
      }
    } else {
      blocks.push({ kind: 'p', text: line })
    }
  }

  return (
    <div className="lifecycle-prose">
      {blocks.map((block, idx) =>
        block.kind === 'list' ? (
          <ul key={idx} className="lifecycle-prose__list">
            {block.items.map((item, itemIdx) => (
              <li key={itemIdx}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={idx} className="lifecycle-prose__p">
            {block.text}
          </p>
        ),
      )}
    </div>
  )
}

function historyReasonLabel(reason: string) {
  const normalized = reason.trim()
  return historyReasonTranslations[normalized] ?? normalized
}
