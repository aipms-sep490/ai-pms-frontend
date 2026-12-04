import { useEffect, useRef, useState } from 'react'

export type ChatMascotVariant = 'fab' | 'header' | 'toast'

const VARIANT_SIZE: Record<ChatMascotVariant, number> = {
  fab: 44,
  header: 32,
  toast: 28,
}

/**
 * AIPMS Green Messaging Frog ("F-Froggy", C4) Team Chat Mascot.
 * Completes the FPT tri-color mascot trio alongside the orange reload fox
 * and blue Octo-AI assistant, with full prefers-reduced-motion support.
 */
export function ChatMascot({
  variant,
  hasUnread = false,
  interactive = false,
  className = '',
}: {
  variant: ChatMascotVariant
  hasUnread?: boolean
  interactive?: boolean
  className?: string
}) {
  const size = VARIANT_SIZE[variant]
  const [hopping, setHopping] = useState(false)
  const hopTimer = useRef<number | null>(null)

  useEffect(() => () => {
    if (hopTimer.current !== null) window.clearTimeout(hopTimer.current)
  }, [])

  const triggerHop = () => {
    if (!interactive) return
    if (hopTimer.current !== null) window.clearTimeout(hopTimer.current)
    setHopping(false)
    window.requestAnimationFrame(() => setHopping(true))
    hopTimer.current = window.setTimeout(() => {
      setHopping(false)
      hopTimer.current = null
    }, 600)
  }

  const rootClass = [
    'chat-mascot-stage',
    `chat-mascot-stage--${variant}`,
    hasUnread ? 'has-unread' : '',
    interactive ? 'is-interactive' : '',
    hopping ? 'is-hopping' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <span
      className={rootClass}
      aria-hidden="true"
      onClick={interactive ? triggerHop : undefined}
      title={interactive ? 'Chạm vào F-Froggy để chào!' : undefined}
    >
      {variant === 'fab' && (
        <>
          {hasUnread && <span className="chat-froggy-sonar" />}
          <span className="chat-froggy-sparks">
            <i className="chat-froggy-drop chat-froggy-drop--1" />
            <i className="chat-froggy-drop chat-froggy-drop--2" />
            <i className="chat-froggy-drop chat-froggy-drop--3" />
          </span>
        </>
      )}

      {interactive && hopping && (
        <span className="chat-froggy-burst">
          <i className="chat-froggy-spark chat-froggy-spark--1" />
          <i className="chat-froggy-spark chat-froggy-spark--2" />
          <i className="chat-froggy-spark chat-froggy-spark--3" />
        </span>
      )}

      <img
        src="/aipms-chat-froggy.png"
        alt=""
        width={size}
        height={size}
        decoding="async"
        draggable={false}
        className={`chat-mascot chat-mascot--${variant}`}
      />
    </span>
  )
}
