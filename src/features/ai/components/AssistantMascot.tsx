import { useEffect, useRef, useState } from 'react'

export type AssistantMascotVariant = 'fab' | 'header' | 'welcome' | 'badge' | 'typing'
export type AssistantMascotMood = 'idle' | 'happy' | 'thinking' | 'celebrate' | 'oops'

const VARIANT_CONFIG: Record<
  AssistantMascotVariant,
  { src: string; size: number }
> = {
  fab: { src: '/aipms-bot-avatar.png', size: 44 },
  header: { src: '/aipms-bot-avatar.png', size: 34 },
  welcome: { src: '/aipms-bot-mascot.png', size: 84 },
  badge: { src: '/aipms-bot-avatar.png', size: 18 },
  typing: { src: '/aipms-bot-avatar.png', size: 24 },
}

const WELCOME_QUIPS = [
  'Sẵn sàng đa nhiệm cùng bạn!',
  'Gửi PDF hay ảnh mình đọc giúp nhé!',
  'Gõ / để mở lệnh nhanh cực tiện!',
  'Cùng hoàn thành Chặng đánh giá nào!',
] as const

/**
 * AIPMS Blue Multitask Octopus ("Octo-AI", M4) Assistant Mascot.
 * Implements playful aquatic motion layers (swim-float, squash-stretch, ocean bubbles,
 * orbiting FPT tri-color thinking particles, and interactive poke-cheer bursts) with
 * full prefers-reduced-motion compliance.
 */
export function AssistantMascot({
  variant,
  mood = 'idle',
  interactive = false,
  className = '',
}: {
  variant: AssistantMascotVariant
  mood?: AssistantMascotMood
  interactive?: boolean
  className?: string
}) {
  const { src, size } = VARIANT_CONFIG[variant]
  const [cheering, setCheering] = useState(false)
  const [quipIndex, setQuipIndex] = useState<number | null>(null)
  const cheerTimer = useRef<number | null>(null)
  const quipTimer = useRef<number | null>(null)

  useEffect(() => () => {
    if (cheerTimer.current !== null) window.clearTimeout(cheerTimer.current)
    if (quipTimer.current !== null) window.clearTimeout(quipTimer.current)
  }, [])

  const triggerCheer = () => {
    if (!interactive) return
    if (cheerTimer.current !== null) window.clearTimeout(cheerTimer.current)
    setCheering(false)
    window.requestAnimationFrame(() => setCheering(true))
    cheerTimer.current = window.setTimeout(() => {
      setCheering(false)
      cheerTimer.current = null
    }, 640)

    if (variant === 'welcome') {
      if (quipTimer.current !== null) window.clearTimeout(quipTimer.current)
      setQuipIndex(prev => (prev === null ? 0 : (prev + 1) % WELCOME_QUIPS.length))
      quipTimer.current = window.setTimeout(() => {
        setQuipIndex(null)
        quipTimer.current = null
      }, 2800)
    }
  }

  const effectiveMood: AssistantMascotMood = cheering ? 'celebrate' : mood
  const rootClass = [
    'assistant-mascot-stage',
    `assistant-mascot-stage--${variant}`,
    `is-mood-${effectiveMood}`,
    interactive ? 'is-interactive' : '',
    cheering ? 'is-cheering' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <span
      className={rootClass}
      aria-hidden="true"
      onClick={interactive ? triggerCheer : undefined}
      title={interactive ? 'Chạm vào Octo-AI để chào!' : undefined}
    >
      {variant === 'fab' && (
        <>
          <span className="assistant-octo-sonar" />
          <span className="assistant-octo-bubbles">
            <i className="assistant-octo-bubble assistant-octo-bubble--1" />
            <i className="assistant-octo-bubble assistant-octo-bubble--2" />
            <i className="assistant-octo-bubble assistant-octo-bubble--3" />
          </span>
        </>
      )}

      {variant === 'welcome' && (
        <>
          <span className="assistant-welcome-halo" />
          <span className="assistant-octo-bubbles assistant-octo-bubbles--welcome">
            <i className="assistant-octo-bubble assistant-octo-bubble--1" />
            <i className="assistant-octo-bubble assistant-octo-bubble--2" />
            <i className="assistant-octo-bubble assistant-octo-bubble--3" />
          </span>
          <span className="assistant-octo-twinkles">
            <i className="assistant-octo-twinkle assistant-octo-twinkle--blue" />
            <i className="assistant-octo-twinkle assistant-octo-twinkle--orange" />
            <i className="assistant-octo-twinkle assistant-octo-twinkle--green" />
          </span>
          <span className="assistant-octo-shadow" />
        </>
      )}

      {variant === 'typing' && (
        <span className="assistant-octo-orbit">
          <i className="assistant-octo-orbit-dot assistant-octo-orbit-dot--blue" />
          <i className="assistant-octo-orbit-dot assistant-octo-orbit-dot--orange" />
          <i className="assistant-octo-orbit-dot assistant-octo-orbit-dot--green" />
        </span>
      )}

      {interactive && cheering && (
        <span className="assistant-octo-burst">
          <i className="assistant-octo-spark assistant-octo-spark--1" />
          <i className="assistant-octo-spark assistant-octo-spark--2" />
          <i className="assistant-octo-spark assistant-octo-spark--3" />
        </span>
      )}

      <img
        src={src}
        alt=""
        width={size}
        height={size}
        decoding="async"
        draggable={false}
        className={`assistant-mascot assistant-mascot--${variant}`}
      />

      {variant === 'welcome' && quipIndex !== null && (
        <span className="assistant-octo-quip">{WELCOME_QUIPS[quipIndex]}</span>
      )}
    </span>
  )
}
