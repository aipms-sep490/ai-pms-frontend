import { useEffect, useState } from 'react'

interface UndoableToastProps {
  message: string
  durationMs?: number
  onUndo: () => Promise<void> | void
  onExpire?: () => void
}

export function UndoableToast({ message, durationMs = 5000, onUndo, onExpire }: UndoableToastProps) {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVisible(false)
      onExpire?.()
    }, durationMs)
    return () => window.clearTimeout(timer)
  }, [durationMs, onExpire])

  if (!visible) return null

  return (
    <div role="status" className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-lg bg-slate-900 px-4 py-3 text-xs text-white shadow-xl">
      <span>{message}</span>
      <button
        type="button"
        onClick={() => {
          setVisible(false)
          void onUndo()
        }}
        className="rounded bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-500"
      >
        Hoàn tác (5s)
      </button>
    </div>
  )
}
