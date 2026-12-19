import { useEffect, useRef, useState } from 'react'
import { useChatPopover } from './useChatPopover'
import { CHAT_EMOJIS } from './chat-attachments'

interface ChatMessageMenuProps {
  onReply?: () => void
  onReact?: (emoji: string) => void
  onEdit?: () => void
  onRecall?: () => void
  onPromoteTask?: () => void
  onPromoteDecision?: () => void
  onPromoteEvidence?: () => void
}

export function ChatMessageMenu({
  onReply,
  onReact,
  onEdit,
  onRecall,
  onPromoteTask,
  onPromoteDecision,
  onPromoteEvidence,
}: ChatMessageMenuProps) {
  const [open, setOpen] = useState(false)
  const [reactionOpen, setReactionOpen] = useState(false)
  const root = useRef<HTMLDetailsElement>(null)
  const trigger = useRef<HTMLElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = () => {
    if (root.current) root.current.open = false
    setOpen(false)
    setReactionOpen(false)
  }
  useChatPopover(open, trigger, menu, reactionOpen)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const hasChatActions = Boolean(onReply || onReact || onEdit || onRecall)
  const hasWorkflowActions = Boolean(onPromoteTask || onPromoteDecision || onPromoteEvidence)

  return (
    <details
      ref={root}
      className="chat-message-more"
      onToggle={event => {
        setOpen(event.currentTarget.open)
        if (!event.currentTarget.open) setReactionOpen(false)
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.preventDefault()
          event.stopPropagation()
          close()
          trigger.current?.focus()
        }
      }}
    >
      <summary ref={trigger} aria-label="Thêm thao tác với tin nhắn" title="Thêm thao tác">
        <span className="material-symbols-outlined" aria-hidden="true">more_horiz</span>
      </summary>
      <div ref={menu} className="chat-message-menu">
        {onReply && (
          <button type="button" className="chat-menu-item" onClick={() => { close(); onReply() }}>
            <span className="material-symbols-outlined chat-menu-icon" aria-hidden="true">reply</span>
            <span>Trả lời</span>
          </button>
        )}
        {onReact && (
          <div className="chat-message-react-action">
            <button
              type="button"
              className="chat-menu-item chat-menu-item--split"
              aria-expanded={reactionOpen}
              onClick={() => setReactionOpen(value => !value)}
            >
              <span className="chat-menu-item-lead">
                <span className="material-symbols-outlined chat-menu-icon" aria-hidden="true">add_reaction</span>
                <span>Thả cảm xúc</span>
              </span>
              <span className="material-symbols-outlined chat-menu-chevron" aria-hidden="true">
                {reactionOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>
            {reactionOpen && (
              <div className="chat-message-emoji-picker" role="group" aria-label="Chọn cảm xúc">
                {CHAT_EMOJIS.map(emoji => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`Thả ${emoji}`}
                    onClick={() => { close(); trigger.current?.focus(); onReact(emoji) }}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {onEdit && (
          <button type="button" className="chat-menu-item" onClick={() => { close(); onEdit() }}>
            <span className="material-symbols-outlined chat-menu-icon" aria-hidden="true">edit</span>
            <span>Sửa tin nhắn</span>
          </button>
        )}
        {onRecall && (
          <button type="button" className="chat-menu-item chat-menu-item--danger" onClick={() => { close(); onRecall() }}>
            <span className="material-symbols-outlined chat-menu-icon" aria-hidden="true">undo</span>
            <span>Thu hồi tin nhắn</span>
          </button>
        )}

        {hasChatActions && hasWorkflowActions && (
          <div className="chat-menu-section-label" role="separator">
            <span>Thao tác đồ án</span>
          </div>
        )}

        {onPromoteTask && (
          <button type="button" className="chat-menu-item chat-menu-item--workflow" onClick={() => { close(); onPromoteTask() }}>
            <span className="material-symbols-outlined chat-menu-icon" aria-hidden="true">add_task</span>
            <span>Tạo Công việc từ tin nhắn</span>
          </button>
        )}
        {onPromoteDecision && (
          <button type="button" className="chat-menu-item chat-menu-item--workflow" onClick={() => { close(); onPromoteDecision() }}>
            <span className="material-symbols-outlined chat-menu-icon" aria-hidden="true">gavel</span>
            <span>Chốt vào Sổ Quyết định</span>
          </button>
        )}
        {onPromoteEvidence && (
          <button type="button" className="chat-menu-item chat-menu-item--workflow" onClick={() => { close(); onPromoteEvidence() }}>
            <span className="material-symbols-outlined chat-menu-icon" aria-hidden="true">attach_file</span>
            <span>Đẩy vào Minh chứng Task</span>
          </button>
        )}
      </div>
    </details>
  )
}
