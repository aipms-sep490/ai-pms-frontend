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
      return 'border-hairline bg-canvas text-ink-soft'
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
          return (
            <button
              key={`${link.linkType}-${link.targetId}`}
              type="button"
              onClick={() => onOpenTask(link.targetId)}
              title={link.targetLabel ?? code}
              className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-opacity hover:opacity-85 ${taskToneClasses(link.liveStatus)}`}
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">assignment</span>
              <span className="truncate">
                {code} · {taskStatusLabelShort(link.liveStatus)}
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
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning-text transition-opacity hover:opacity-85"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">push_pin</span>
              <span className="truncate">Đã chốt vào Sổ Quyết định</span>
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
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/25 bg-primary-subtle/70 px-2.5 py-0.5 text-xs font-semibold text-primary transition-opacity hover:opacity-85"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">attach_file</span>
              <span className="truncate">Đã gắn minh chứng cho {code}</span>
            </button>
          )
        }
        return null
      })}
    </div>
  )
}
