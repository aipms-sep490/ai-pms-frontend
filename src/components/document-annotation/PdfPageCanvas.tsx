import { useEffect, useRef } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { AnnotationRectDto, DocumentAnnotationDto } from '../../services/api/document-annotations.api'
import { AreaBoxSelector } from './AreaBoxSelector'
import { ensurePdfJsWorker } from './pdfjs-runtime'

export function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  estimatedWidth,
  estimatedHeight,
  isVisible,
  annotations,
  hideHighlights,
  areaMode,
  activeAnnotationId,
  pulsingAnnotationId,
  pendingRects,
  onSelectAnnotation,
  onAreaCaptured,
}: {
  pdfDoc: PDFDocumentProxy
  pageNumber: number
  scale: number
  estimatedWidth: number
  estimatedHeight: number
  isVisible: boolean
  annotations: DocumentAnnotationDto[]
  hideHighlights: boolean
  areaMode: boolean
  activeAnnotationId: number | null
  pulsingAnnotationId: number | null
  pendingRects?: AnnotationRectDto[]
  onSelectAnnotation: (id: number) => void
  onAreaCaptured: (pageNumber: number, rect: AnnotationRectDto, clientX: number, clientY: number) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textLayerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isVisible) return
    let cancelled = false
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null
    let textLayerInstance: { cancel: () => void } | null = null

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber)
        if (cancelled) return

        const viewport = page.getViewport({ scale })
        const canvas = canvasRef.current
        if (!canvas) return

        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = Math.floor(viewport.width * dpr)
        canvas.height = Math.floor(viewport.height * dpr)
        canvas.style.width = `${viewport.width}px`
        canvas.style.height = `${viewport.height}px`

        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

        renderTask = page.render({ canvasContext: ctx, canvas, viewport })
        await renderTask.promise
        if (cancelled) return

        const textHost = textLayerRef.current
        if (textHost) {
          textHost.innerHTML = ''
          textHost.style.setProperty('--scale-factor', String(viewport.scale))
          textHost.style.setProperty('--total-scale-factor', String(viewport.scale))
          const textContent = await page.getTextContent()
          if (cancelled) return
          const pdfjs = ensurePdfJsWorker()
          const tl = new pdfjs.TextLayer({
            textContentSource: textContent,
            container: textHost,
            viewport,
          })
          textLayerInstance = tl
          await tl.render()
          if (!cancelled && !textHost.querySelector('.endOfContent')) {
            const end = document.createElement('div')
            end.className = 'endOfContent'
            textHost.appendChild(end)
          }
        }
      } catch {
        // Render cancelled or page unmounted
      }
    }

    void renderPage()
    return () => {
      cancelled = true
      try { renderTask?.cancel() } catch { /* ignore */ }
      try { textLayerInstance?.cancel() } catch { /* ignore */ }
    }
  }, [pdfDoc, pageNumber, scale, isVisible])

  const widthPx = Math.round(estimatedWidth * scale)
  const heightPx = Math.round(estimatedHeight * scale)

  return (
    <div
      data-page-number={pageNumber}
      className="ann-pdf-page"
      style={{ width: `${widthPx}px`, height: `${heightPx}px` }}
    >
      {isVisible ? (
        <>
          <canvas ref={canvasRef} className="ann-pdf-canvas" />
          <div
            ref={textLayerRef}
            className="ann-text-layer textLayer"
            onMouseDown={() => {
              const host = textLayerRef.current
              if (!host) return
              host.classList.add('selecting')
              const clear = () => {
                host.classList.remove('selecting')
                window.removeEventListener('mouseup', clear)
              }
              window.addEventListener('mouseup', clear, { once: true })
            }}
          />
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-canvas/40 text-xs text-ink-muted">
          Trang {pageNumber}
          {pendingRects && pendingRects.length > 0 && pendingRects.map((rect, idx) => (
            <div
              key={`pending-${idx}`}
              aria-hidden="true"
              className="ann-highlight-rect ann-highlight-rect--pending"
              style={{
                left: `${rect.x * 100}%`,
                top: `${rect.y * 100}%`,
                width: `${rect.w * 100}%`,
                height: `${rect.h * 100}%`,
              }}
            />
          ))}
        </div>
      )}

      {!hideHighlights && (
        <div className="ann-overlay-layer" aria-label={`Các điểm góp ý trang ${pageNumber}`}>
          {annotations.map(ann =>
            ann.rects.map((rect, idx) => {
              const isActive = activeAnnotationId === ann.id
              const isPulsing = pulsingAnnotationId === ann.id
              return (
                <div
                  key={`${ann.id}-${idx}`}
                  role="button"
                  tabIndex={0}
                  title={`Trang ${ann.pageNumber} · ${ann.authorName}: ${ann.commentBody}`}
                  aria-label={`Góp ý #${ann.id} trang ${ann.pageNumber}: ${ann.commentBody}`}
                  onClick={e => {
                    e.stopPropagation()
                    onSelectAnnotation(ann.id)
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onSelectAnnotation(ann.id)
                    }
                  }}
                  className={[
                    'ann-highlight-rect',
                    `ann-highlight-rect--${ann.severity}`,
                    ann.visibility === 'DRAFT' ? 'ann-highlight-rect--DRAFT' : '',
                    ann.status === 'VERIFIED' ? 'ann-highlight-rect--VERIFIED' : '',
                    isActive ? 'ann-highlight-rect--active' : '',
                    isPulsing ? 'ann-highlight-rect--pulse' : '',
                  ].filter(Boolean).join(' ')}
                  style={{
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                  }}
                />
              )
            }),
          )}
          {pendingRects && pendingRects.length > 0 && pendingRects.map((rect, idx) => (
            <div
              key={`pending-${idx}`}
              aria-hidden="true"
              className="ann-highlight-rect ann-highlight-rect--pending"
              style={{
                left: `${rect.x * 100}%`,
                top: `${rect.y * 100}%`,
                width: `${rect.w * 100}%`,
                height: `${rect.h * 100}%`,
              }}
            />
          ))}
        </div>
      )}

      <AreaBoxSelector
        active={areaMode}
        onCaptured={(rect, cx, cy) => onAreaCaptured(pageNumber, rect, cx, cy)}
      />
    </div>
  )
}
