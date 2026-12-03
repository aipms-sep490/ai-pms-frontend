import { useEffect, useRef, useState } from 'react'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'

export function useRegistrationAutosave<T>(
  draft: T,
  onSave: (value: T) => Promise<void>,
  intervalMs = 15000,
  enabled = true,
) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const latestDraft = useRef(draft)
  const onSaveRef = useRef(onSave)
  const halted = useRef(false)
  const inFlight = useRef(false)

  useEffect(() => {
    latestDraft.current = draft
    halted.current = false
  }, [draft])

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  useEffect(() => {
    if (!enabled) return
    const timer = window.setInterval(() => {
      if (halted.current || inFlight.current) return
      inFlight.current = true
      setStatus('saving')
      void onSaveRef.current(latestDraft.current)
        .then(() => {
          setStatus('saved')
          setErrorMessage(null)
          setLastSavedAt(new Date())
        })
        .catch(reason => {
          // Preserve local draft and stop hammering backend after 403/409/network error
          halted.current = true
          setStatus('error')
          setErrorMessage(humanizeHttpError(reason, 'Lỗi tự động lưu nháp.'))
        })
        .finally(() => {
          inFlight.current = false
        })
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [enabled, intervalMs])

  return { status, errorMessage, lastSavedAt, preservedDraft: draft }
}
