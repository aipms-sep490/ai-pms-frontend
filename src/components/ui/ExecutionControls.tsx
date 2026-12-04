import { useEffect, useRef, useState } from 'react'

interface UndoableToastProps {
  message: string
  durationMs?: number
  onUndo: () => Promise<void> | void
  onExpire?: () => void
}

export function UndoableToast({ message, durationMs = 5000, onUndo, onExpire }: UndoableToastProps) {
  const [visible, setVisible] = useState(true)
  const onExpireRef = useRef(onExpire)

  useEffect(() => {
    onExpireRef.current = onExpire
  }, [onExpire])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVisible(false)
      onExpireRef.current?.()
    }, durationMs)
    return () => window.clearTimeout(timer)
  }, [durationMs])

  if (!visible) return null

  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[var(--z-index-modal)] flex items-center gap-3 rounded-lg border border-brand-navy-raised bg-brand-navy px-4 py-2.5 text-xs text-on-navy shadow-xl"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={() => {
          setVisible(false)
          void onUndo()
        }}
        className="min-h-11 rounded-md bg-primary px-3 py-1.5 font-semibold text-white transition-colors hover:bg-primary-hover"
      >
        Hoàn tác (5s)
      </button>
    </div>
  )
}
