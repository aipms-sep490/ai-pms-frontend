import type { ChatMessageLink } from './chat-api'

function taskStatusLabelShort(status?: string | null): string {
  switch ((status ?? '').toUpperCase()) {
    case 'DONE':
    case 'COMPLETED':
      return 'Hoàn thành ✓'
    case 'IN_PROGRESS':
      return 'Đang làm'
    case 'IN_REVIEW':
      return 'Chờ nghiệm thu'
    case 'BLOCKED':
      return 'Bị chặn'
    case 'CANCELLED':
      return 'Đã hủy'
    case 'DELETED':
      return 'Đã xóa'
    default:
      return 'Chưa bắt đầu'
  }
}

function taskToneClasses(status?: string | null): string {
  switch ((status ?? '').toUpperCase()) {
    case 'DONE':
    case 'COMPLETED':
      return 'border-status-success-border bg-status-success-bg text-status-success-text'
    case 'IN_PROGRESS':
    case 'IN_REVIEW':
      return 'border-primary/30 bg-primary-subtle text-primary'
    case 'BLOCKED':
      return 'border-status-error-border bg-status-error-bg text-status-error-text'
    default:
      return 'border-hairline bg-card text-ink-soft'
  }
}

function taskStatusIcon(status?: string | null): string {
  switch ((status ?? '').toUpperCase()) {
    case 'DONE':
    case 'COMPLETED':
      return 'task_alt'
    case 'IN_PROGRESS':
    case 'IN_REVIEW':
      return 'pending_actions'
    case 'BLOCKED':
      return 'error_outline'
    default:
      return 'assignment'
  }
}

export function ChatMessageLiveCards({
  links,
  onOpenTask,
  onOpenDecisions,
}: {
  links: ChatMessageLink[]
  onOpenTask: (taskId: number) => void
  onOpenDecisions: () => void
}) {
  if (!links.length) return null

  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Liên kết thực thi từ tin nhắn">
      {links.map(link => {
        if (link.linkType === 'TASK') {
          const code = link.targetCode ?? `TASK-${link.targetId}`
          const statusLabel = taskStatusLabelShort(link.liveStatus)
          return (
            <button
              key={`${link.linkType}-${link.targetId}`}
              type="button"
              onClick={() => onOpenTask(link.targetId)}
              title={link.targetLabel ? `${code}: ${link.targetLabel}` : code}
              className={`inline-flex max-w-full items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-semibold shadow-2xs transition-all hover:opacity-90 hover:shadow-xs ${taskToneClasses(link.liveStatus)}`}
            >
              <span className="material-symbols-outlined shrink-0 text-[15px]" aria-hidden="true">
                {taskStatusIcon(link.liveStatus)}
              </span>
              <span className="shrink-0 font-mono">
                {code} · {statusLabel}
              </span>
              {link.targetLabel && (
                <span className="max-w-[160px] truncate font-normal opacity-85">
                  — {link.targetLabel}
                </span>
              )}
              <span className="material-symbols-outlined shrink-0 text-[14px] opacity-70" aria-hidden="true">
                open_in_new
              </span>
            </button>
          )
        }
        if (link.linkType === 'DECISION') {
          return (
            <button
              key={`${link.linkType}-${link.targetId}`}
              type="button"
              onClick={onOpenDecisions}
              title={link.targetLabel ?? 'Quyết định đã chốt'}
              className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-status-warning-border bg-status-warning-bg px-2.5 py-1 text-xs font-semibold text-status-warning-text shadow-2xs transition-all hover:opacity-90"
            >
              <span className="material-symbols-outlined shrink-0 text-[15px]" aria-hidden="true">gavel</span>
              <span className="truncate">Đã chốt vào Sổ Quyết định</span>
              <span className="material-symbols-outlined shrink-0 text-[14px] opacity-70" aria-hidden="true">
                open_in_new
              </span>
            </button>
          )
        }
        if (link.linkType === 'TASK_EVIDENCE') {
          const taskId = link.secondaryTaskId ?? link.targetId
          const code = link.targetCode ?? `TASK-${taskId}`
          return (
            <button
              key={`${link.linkType}-${link.targetId}`}
              type="button"
              onClick={() => onOpenTask(taskId)}
              title={link.targetLabel ?? code}
              className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-primary/25 bg-primary-subtle/80 px-2.5 py-1 text-xs font-semibold text-primary shadow-2xs transition-all hover:opacity-90"
            >
              <span className="material-symbols-outlined shrink-0 text-[15px]" aria-hidden="true">attach_file</span>
              <span className="truncate">Đã gắn minh chứng cho {code}</span>
              <span className="material-symbols-outlined shrink-0 text-[14px] opacity-70" aria-hidden="true">
                open_in_new
              </span>
            </button>
          )
        }
        return null
      })}
    </div>
  )
}
