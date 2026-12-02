import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { Button } from '../../components/ui/Button'
import { StudentJourneyHero } from '../../features/dashboard/components'
import { StudentDashboardSummary } from '../../features/dashboard/components/StudentDashboardSummary'
import { useStudentJourney } from '../context'
import { useNavigate } from 'react-router-dom'
import { resolveStudentNextAction } from '../../features/auth/utils/resolve-student-next-action'
import { getActivePrimaryAssignment } from '../../features/projects/utils/project-resolution.utils'
import { PageLoading } from '../../components/ui/PageLoading'

const lifecycleStages = [
  { label: 'Thành lập nhóm', detail: 'Đội hình & N1', icon: 'group_add', route: '/team' },
  { label: 'Soạn đề cương', detail: 'Chọn đề tài / tự đề xuất', icon: 'description', route: '/project/register' },
  { label: 'Thẩm định 2 Khoa', detail: 'Duyệt liên khoa', icon: 'fact_check', route: '/project/status' },
  { label: 'GVHD & Cam kết', detail: 'Chốt hướng dẫn + ký', icon: 'handshake', route: '/project/supervisor' },
  { label: 'Thực thi & Gate G1–G3', detail: 'Sprint · 20% GVHD', icon: 'rocket_launch', route: '/project/timeline' },
  { label: 'Khóa Final & Cold', detail: 'Khóa tiền bảo vệ 2 bước', icon: 'inventory_2', route: '/project/final-submission' },
  { label: 'Hội đồng & Công bố', detail: 'Chấm 80% · N6', icon: 'workspace_premium', route: '/project/result' },
  { label: 'Phúc khảo & Lưu trữ', detail: 'Đính chính & Hồ sơ gốc', icon: 'archive', route: '/project/result' },
] as const

export function OverviewPage() {
  const { journeyState, error, project, assignments, isLoading } = useStudentJourney()
  const navigate = useNavigate()
  if (isLoading) return <PageLoading />

  const normalizedStatus = (project?.status ?? '').toUpperCase()
  const stageIndex = normalizedStatus === 'ARCHIVED'
    ? 7
    : normalizedStatus === 'COMPLETED'
      ? 6
      : normalizedStatus === 'EVALUATION' || normalizedStatus === 'FINAL_SUBMISSION'
        ? 5
        : {
            NO_TEAM: 0,
            TEAM_FORMING: 0,
            TEAM_ELIGIBLE: 1,
            PROJECT_PENDING: 2,
            REVISION_REQUIRED: 2,
            PROJECT_REJECTED: 2,
            SUPERVISOR_PENDING: 3,
            ACTIVE: 4,
            FINAL_SUBMISSION: 5,
            COMPLETED: 6,
          }[journeyState]

  const hasActivePrimarySupervisor = Boolean(getActivePrimaryAssignment(assignments))
  const nextAction = resolveStudentNextAction({
    journeyState,
    projectStatus: project?.status,
    hasActivePrimarySupervisor,
  })

  const currentStage = lifecycleStages[Math.min(stageIndex, lifecycleStages.length - 1)]
  const isExecutionPhase = stageIndex >= 4
  const phaseSummaryLabel = normalizedStatus === 'ARCHIVED'
    ? 'Đã lưu trữ bất biến (Chặng 8/8)'
    : normalizedStatus === 'COMPLETED'
      ? 'Đã hoàn thành & công bố kết quả (Chặng 7/8)'
      : normalizedStatus === 'FINAL_SUBMISSION' || normalizedStatus === 'EVALUATION'
        ? 'Đang ở chặng Tiền-Defense & Hội đồng (Chặng 6/8)'
        : 'Đang thực thi & thẩm định Gate G1–G3 (Chặng 5/8)'

  const renderStages = () => (
    <ol className="grid grid-cols-2 gap-px bg-canvas sm:grid-cols-4 xl:grid-cols-8" aria-label="Sơ đồ vòng đời đồ án 8 chặng">
      {lifecycleStages.map((step, index) => {
        const done = index < stageIndex
        const current = index === stageIndex
        return (
          <li
            key={step.label}
            className={`px-3.5 py-3 transition-colors ${
              current
                ? 'bg-primary-subtle/70 text-primary ring-1 ring-inset ring-primary/30'
                : done
                  ? 'bg-card text-status-success-text'
                  : 'bg-card text-ink-muted'
            }`}
          >
            <div className="flex items-start gap-2">
              <span
                className={`material-symbols-outlined mt-0.5 shrink-0 text-[18px] ${
                  current ? 'text-primary' : done ? 'text-status-success-text' : 'text-ink-muted'
                }`}
                aria-hidden="true"
              >
                {done ? 'check_circle' : step.icon}
              </span>
              <div className="min-w-0">
                <span className="block text-xs font-bold leading-snug">
                  {index + 1}. {step.label}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">{step.detail}</span>
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )

  return (
    <WorkspacePage size="wide" className="space-y-5" title="Tổng quan lộ trình" eyebrow="Không gian đồ án" description="Theo dõi toàn bộ vòng đời đồ án 8 chặng, việc cần ưu tiên và bước tiếp theo của nhóm.">
      {/* Dynamic Student Journey Banner */}
      <StudentJourneyHero />

      <StudentDashboardSummary />

      {!error ? (
        isExecutionPhase ? (
          <details open className="workspace-surface group" aria-labelledby="journey-next-step">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-canvas/70 px-5 py-3.5 transition-colors hover:bg-canvas [&::-webkit-details-marker]:hidden">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="material-symbols-outlined shrink-0 text-[20px] text-primary" aria-hidden="true">account_tree</span>
                <span id="journey-next-step" className="text-sm font-bold text-ink">Sơ đồ vòng đời đồ án (8 chặng V4)</span>
                <span className="inline-flex items-center rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text">
                  {phaseSummaryLabel}
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
                <span>Thu gọn / Mở rộng</span>
                <span className="material-symbols-outlined text-[18px] transition-transform group-open:rotate-180" aria-hidden="true">expand_more</span>
              </span>
            </summary>
            <div className="border-t border-hairline">
              {renderStages()}
              <div className="flex flex-col gap-3 border-t border-hairline bg-canvas/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-ink">{nextAction.label}</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{nextAction.detail}</p>
                </div>
                <Button onClick={() => navigate(nextAction.route)} icon="arrow_forward" className="flex-row-reverse shrink-0">
                  Tiếp tục · {currentStage.label}
                </Button>
              </div>
            </div>
          </details>
        ) : (
          <section className="workspace-surface" aria-labelledby="journey-next-step">
            <div className="border-b border-hairline bg-canvas/70 px-5 py-3.5 sm:px-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Sơ đồ vòng đời đồ án (8 chặng V4)</p>
              <h2 id="journey-next-step" className="mt-0.5 text-base font-bold tracking-tight text-ink">Bước tiếp theo của nhóm</h2>
            </div>
            {renderStages()}
            <div className="flex flex-col gap-3 border-t border-hairline bg-canvas/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <h3 className="text-sm font-bold text-ink">{nextAction.label}</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{nextAction.detail}</p>
              </div>
              <Button onClick={() => navigate(nextAction.route)} icon="arrow_forward" className="flex-row-reverse shrink-0">
                Tiếp tục
              </Button>
            </div>
          </section>
        )
      ) : null}
    </WorkspacePage>
  )
}
