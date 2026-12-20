import type { Ref } from 'react'
import { unreadLabel } from './chat-view'
import { ChatMascot } from './ChatMascot'

export function ChatLauncher({
  count,
  known,
  expanded,
  minimized,
  connected = true,
  hideTeaser = false,
  pingKey = 0,
  onClick,
  buttonRef,
}: {
  count: number
  known: boolean
  expanded: boolean
  minimized: boolean
  connected?: boolean
  hideTeaser?: boolean
  pingKey?: number
  onClick: () => void
  buttonRef: Ref<HTMLButtonElement>
}) {
  const hasUnread = known && count > 0
  const action = expanded ? 'Thu nhỏ tin nhắn' : minimized ? 'Mở lại tin nhắn' : 'Mở tin nhắn'
  const teaserText = hasUnread ? `Tin nhắn nhóm (${unreadLabel(count)} mới)` : 'Tin nhắn nhóm!'

  return (
    <div className={`chat-launcher-wrap${expanded ? ' is-open' : ''}`}>
      <button
        ref={buttonRef}
        type="button"
        className={`chat-launcher${hasUnread ? ' chat-launcher--has-unread' : ''}`}
        onClick={onClick}
        aria-label={`${action}${hasUnread ? `, ${count} tin chưa đọc` : ''}${!known ? ', đang đồng bộ' : ''}`}
        aria-expanded={expanded}
        aria-controls="chat-dock-panel"
      >
        {expanded ? (
          <span className="material-symbols-outlined" aria-hidden="true">expand_more</span>
        ) : (
          <span key={pingKey} className={pingKey > 0 ? 'chat-launcher-ping' : undefined}>
            <ChatMascot variant="fab" hasUnread={hasUnread} />
          </span>
        )}
        {hasUnread && (
          <span className="chat-launcher-badge" aria-hidden="true">
            {unreadLabel(count)}
          </span>
        )}
        {!expanded && (
          <span
            className={`chat-launcher-online${connected ? '' : ' is-syncing'}`}
            aria-hidden="true"
          />
        )}
      </button>
      {!expanded && !hideTeaser && (
        <span className="chat-launcher-teaser" aria-hidden="true">
          {teaserText}
        </span>
      )}
    </div>
  )
}
