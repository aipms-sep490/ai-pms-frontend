import { StatusBadge } from '../../../components/ui/StatusBadge'
import { taskStatusLabel } from '../../projects/utils/collaboration-workspace'
import type { WeeklyFocusComparisonDto } from '../../../services/api/weekly-focus.api'

export interface WeeklyFocusComparisonCardProps {
  comparison: WeeklyFocusComparisonDto
  frozen?: boolean
  onApplyCarryOverToBlockers?: (text: string) => void
}

function roleBadgeText(role: string): string | null {
  if (role === 'PRIMARY') return 'GVHD ghim'
  if (role === 'DISCIPLINE_MENTOR') return 'Cố vấn ghim'
  return null
}

export function WeeklyFocusComparisonCard({
  comparison,
  frozen = false,
  onApplyCarryOverToBlockers,
}: WeeklyFocusComparisonCardProps) {
  if (!comparison || comparison.totalCommitted === 0) return null

  const incompleteItems = comparison.items.filter(item => !item.isCompleted)
  const carryOverSuggestion = incompleteItems
    .map(item => `- ${item.taskCode ? `[${item.taskCode}] ` : ''}${item.title} (${taskStatusLabel(item.statusAtSnapshot)}): Chuyển tiếp sang tuần sau — `)
    .join('\n')

  return (
    <section
      aria-label="Đối chiếu Việc trọng tâm Đầu tuần và Kết quả Cuối tuần"
      className="rounded-xl border border-hairline bg-card p-4 shadow-xs space-y-3"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-sm font-bold text-ink">
              <span aria-hidden="true" className="text-status-warning-text">★</span>
              <span>Đối chiếu Trọng tâm tuần ({comparison.weekStartDate})</span>
            </span>
            <StatusBadge
              tone={comparison.carryOverCount === 0 ? 'success' : 'warning'}
              label={`Hoàn thành ${comparison.completedCount}/${comparison.totalCommitted}`}
            />
            {frozen && (
              <StatusBadge tone="neutral" label="Đã đóng băng lúc nộp" />
            )}
          </div>
          <p className="text-xs text-ink-muted">
            So khớp tự động giữa công việc trọng tâm đã cam kết đầu tuần và kết quả thực tế kèm minh chứng.
          </p>
        </div>

        {!frozen && incompleteItems.length > 0 && onApplyCarryOverToBlockers && (
          <button
            type="button"
            onClick={() => onApplyCarryOverToBlockers(carryOverSuggestion)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-1 text-xs font-semibold text-status-warning-text hover:opacity-90"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">edit_note</span>
            <span>Điền {incompleteItems.length} việc chưa xong vào Vướng mắc</span>
          </button>
        )}
      </header>

      <div className="grid grid-cols-1 gap-2">
        <div className="hidden sm:grid sm:grid-cols-12 sm:gap-3 px-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          <span className="sm:col-span-7">Cam kết đầu tuần</span>
          <span className="sm:col-span-5">Kết quả thực tế</span>
        </div>

        <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-canvas/30">
          {comparison.items.map(item => {
            const supLabel = roleBadgeText(item.pinnedByRole)
            const tone: 'success' | 'danger' | 'warning' = item.isCompleted
              ? 'success'
              : item.statusAtSnapshot === 'BLOCKED'
                ? 'danger'
                : 'warning'
            return (
              <li
                key={item.taskId}
                className="grid grid-cols-1 gap-2 px-3 py-2.5 sm:grid-cols-12 sm:items-center sm:gap-3"
              >
                <div className="sm:col-span-7 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.taskCode && (
                      <span className="rounded bg-canvas px-1.5 py-0.5 font-mono text-xs font-semibold text-ink-soft">
                        {item.taskCode}
                      </span>
                    )}
                    <span className="text-sm font-medium text-ink break-words">{item.title}</span>
                    {supLabel && (
                      <span className="inline-flex items-center rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
                        ★ {supLabel}
                      </span>
                    )}
                  </div>
                  {item.pinNote && (
                    <p className="text-xs text-ink-muted">Ghi chú: {item.pinNote}</p>
                  )}
                </div>

                <div className="sm:col-span-5 flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                  <StatusBadge
                    tone={tone}
                    label={
                      item.isCompleted
                        ? `Đã xong · ${item.evidenceCount} minh chứng`
                        : `Chưa xong · ${taskStatusLabel(item.statusAtSnapshot)}`
                    }
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
