import type { ReactNode } from 'react'

type StateProps = {
  title: string
  message: string
  action?: ReactNode
  icon?: string
  tone?: 'neutral' | 'warning' | 'danger' | 'info'
}

const iconToneClass: Record<NonNullable<StateProps['tone']>, string> = {
  neutral: 'bg-canvas text-ink-soft border-hairline',
  info: 'bg-primary-subtle text-primary border-primary/20',
  warning: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
  danger: 'bg-status-error-bg text-status-error-text border-status-error-border',
}

function StatePanel({ title, message, action, icon, tone = 'neutral' }: StateProps) {
  return (
    <section
      className="flex flex-col items-start gap-3 rounded-xl border border-hairline bg-card p-5 text-sm text-ink-soft"
      aria-label={title}
    >
      <div className="flex items-start gap-3">
        {icon && (
          <span
            aria-hidden="true"
            className={`material-symbols-outlined grid h-9 w-9 shrink-0 place-items-center rounded-lg border text-[18px] ${iconToneClass[tone]}`}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="font-heading text-base font-semibold text-ink">{title}</h2>
          <p className="mt-1 max-w-[65ch] leading-6 text-ink-muted">{message}</p>
        </div>
      </div>
      {action ? <div className="mt-1 flex flex-wrap items-center gap-2">{action}</div> : null}
    </section>
  )
}

export function WorkspaceLoadingState({ label = 'Đang tải không gian làm việc…' }: { label?: string }) {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-label={label}
      className="space-y-4 rounded-xl border border-hairline bg-card p-5"
    >
      <span className="sr-only">{label}</span>
      <div className="flex items-center justify-between gap-4">
        <div className="h-6 w-52 animate-pulse rounded-md bg-skeleton" />
        <div className="h-9 w-32 animate-pulse rounded-lg bg-skeleton" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="space-y-2 rounded-xl border border-hairline bg-canvas/50 p-4">
            <div className="h-3.5 w-24 animate-pulse rounded bg-skeleton" />
            <div className="h-7 w-16 animate-pulse rounded bg-skeleton" />
          </div>
        ))}
      </div>
      <div className="space-y-2.5 pt-2">
        <div className="h-10 w-full animate-pulse rounded-lg bg-skeleton" />
        <div className="h-10 w-full animate-pulse rounded-lg bg-skeleton/80" />
        <div className="h-10 w-4/5 animate-pulse rounded-lg bg-skeleton/65" />
      </div>
    </section>
  )
}

export const WorkspaceEmptyState = (props: StateProps) => <StatePanel icon="inbox" tone="info" {...props} />
export const WorkspaceForbiddenState = (props: StateProps) => <StatePanel icon="lock" tone="warning" {...props} />
export const WorkspaceUnavailableState = (props: StateProps) => <StatePanel icon="cloud_off" tone="warning" {...props} />
export const WorkspaceErrorState = (props: StateProps) => <div role="alert"><StatePanel icon="error" tone="danger" {...props} /></div>
export const WorkspaceReadOnlyState = (props: StateProps) => <StatePanel icon="visibility" tone="neutral" {...props} />
export const WorkspaceArchivedState = (props: StateProps) => <StatePanel icon="inventory_2" tone="neutral" {...props} />
export const WorkspaceAttentionState = (props: StateProps) => <StatePanel icon="priority_high" tone="warning" {...props} />
