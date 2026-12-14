import { useRef, useState } from 'react'
import type { AnnotationRectDto } from '../../services/api/document-annotations.api'
import { normalizeAreaBox } from './rect-selection'

export function AreaBoxSelector({
  active,
  onCaptured,
}: {
  active: boolean
  onCaptured: (rect: AnnotationRectDto, clientX: number, clientY: number) => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ startX: number; startY: number; curX: number; curY: number } | null>(null)

  if (!active) return null

  const getLocalCoords = (clientX: number, clientY: number) => {
    const box = hostRef.current?.getBoundingClientRect()
    if (!box) return { x: 0, y: 0, width: 0, height: 0 }
    return {
      x: Math.max(0, Math.min(box.width, clientX - box.left)),
      y: Math.max(0, Math.min(box.height, clientY - box.top)),
      width: box.width,
      height: box.height,
    }
  }

  return (
    <div
      ref={hostRef}
      role="presentation"
      aria-label="Kéo để khoanh vùng nhận xét"
      className="absolute inset-0 z-30 cursor-crosshair select-none"
      onPointerDown={e => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        const { x, y } = getLocalCoords(e.clientX, e.clientY)
        setDrag({ startX: x, startY: y, curX: x, curY: y })
      }}
      onPointerMove={e => {
        if (!drag) return
        const { x, y } = getLocalCoords(e.clientX, e.clientY)
        setDrag(prev => (prev ? { ...prev, curX: x, curY: y } : null))
      }}
      onPointerUp={e => {
        if (!drag) return
        const { x, y, width, height } = getLocalCoords(e.clientX, e.clientY)
        const rect = normalizeAreaBox(drag.startX, drag.startY, x, y, width, height)
        setDrag(null)
        if (rect) onCaptured(rect, e.clientX, e.clientY)
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {drag && (
        <div
          className="pointer-events-none absolute rounded border-2 border-primary bg-primary/15"
          style={{
            left: `${Math.min(drag.startX, drag.curX)}px`,
            top: `${Math.min(drag.startY, drag.curY)}px`,
            width: `${Math.abs(drag.curX - drag.startX)}px`,
            height: `${Math.abs(drag.curY - drag.startY)}px`,
          }}
        />
      )}
    </div>
  )
}
