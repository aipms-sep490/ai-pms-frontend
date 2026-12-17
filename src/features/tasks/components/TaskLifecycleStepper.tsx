import type { BackendTaskStatus } from '../../../types/backend'

interface TaskLifecycleStepperProps {
  status: BackendTaskStatus | string
}

const MAIN_STEPS: Array<{ key: BackendTaskStatus; label: string; currentSubtitle: string; icon: string; order: number }> = [
  { key: 'TODO', label: 'Chuẩn bị thực hiện', currentSubtitle: 'Bước hiện tại', icon: 'radio_button_unchecked', order: 1 },
  { key: 'IN_PROGRESS', label: 'Đang thực hiện', currentSubtitle: 'Đang triển khai', icon: 'pending', order: 2 },
  { key: 'IN_REVIEW', label: 'Chờ nghiệm thu', currentSubtitle: 'Đang chờ duyệt', icon: 'fact_check', order: 3 },
  { key: 'DONE', label: 'Đã hoàn thành', currentSubtitle: 'Hoàn tất', icon: 'check_circle', order: 4 },
]

export function TaskLifecycleStepper({ status }: TaskLifecycleStepperProps) {
  const isSpecial = status === 'BLOCKED' || status === 'CANCELLED'
  const currentOrder = MAIN_STEPS.find(s => s.key === status)?.order ?? 0

  return (
    <div className="task-lifecycle-stepper-container ui-tactile-card my-3 p-4" aria-label="Tiến trình công việc">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="text-xs font-semibold text-ink-muted">
          Tiến trình thực hiện công việc
        </span>
        {status === 'BLOCKED' && (
          <span className="inline-flex items-center gap-1 rounded-full border border-status-error-border bg-status-error-bg px-2.5 py-0.5 text-xs font-bold text-status-error-text">
            <span className="material-symbols-outlined text-sm" aria-hidden="true">pause_circle</span>
            Đang vướng mắc
          </span>
        )}
        {status === 'CANCELLED' && (
          <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas px-2.5 py-0.5 text-xs font-bold text-ink-muted">
            <span className="material-symbols-outlined text-sm" aria-hidden="true">cancel</span>
            Đã hủy
          </span>
        )}
      </div>

      <nav aria-label="Các bước tiến trình" className="relative">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {MAIN_STEPS.map((step) => {
            const isDoneFinal = !isSpecial && status === 'DONE' && step.key === 'DONE'
            const isCompleted = (!isSpecial && currentOrder > step.order) || isDoneFinal
            const isCurrent = !isSpecial && status === step.key

            return (
              <li
                key={step.key}
                aria-current={isCurrent ? 'step' : undefined}
                className={`relative flex items-center gap-2.5 rounded-xl border p-2.5 transition-colors ${
                  isDoneFinal
                    ? 'border-status-success-border bg-status-success-bg/60 text-status-success-text font-semibold'
                    : isCurrent
                      ? 'border-primary bg-primary-subtle/60 text-primary font-semibold'
                      : isCompleted
                        ? 'border-status-success-border/60 bg-status-success-bg/25 text-status-success-text'
                        : 'border-[var(--studio-border)] bg-[var(--studio-surface-soft)] text-ink-muted'
                }`}
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isDoneFinal || isCompleted
                      ? 'bg-status-success-text text-white'
                      : isCurrent
                        ? 'bg-primary text-white'
                        : 'bg-hairline text-ink-muted'
                  }`}
                >
                  {isCompleted ? (
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">check</span>
                  ) : (
                    step.order
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold leading-tight">
                    {step.label}
                  </p>
                  <p className="text-xs text-ink-muted leading-tight mt-0.5">
                    {isCurrent ? step.currentSubtitle : isCompleted ? 'Đã qua' : 'Chưa đến'}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      </nav>
    </div>
  )
}
