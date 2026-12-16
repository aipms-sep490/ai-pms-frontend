import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { AuthSessionContext } from '../../features/auth/context/auth-session-context'
import {
  createDocumentAnnotation,
  getDocumentRevisionChecklist,
  listDocumentAnnotations,
  type AnnotationRectDto,
  type AnnotationSeverity,
  type AnnotationTargetType,
  type DocumentAnnotationDto,
  type DocumentAnnotationListDto,
  type RevisionChecklistDto,
} from '../../services/api/document-annotations.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import { AnnotationComposerPopover, type PendingAnnotationDraft } from './AnnotationComposerPopover'
import { AnnotationSidebarPanel } from './AnnotationSidebarPanel'
import { AreaBoxSelector } from './AreaBoxSelector'
import { PdfPageCanvas } from './PdfPageCanvas'
import { ensurePdfJsWorker } from './pdfjs-runtime'
import { captureTextSelectionOnPage } from './rect-selection'
import { useVisiblePages } from './useVisiblePages'
import './document-annotation.css'

export interface DocumentAnnotationContext {
  projectId: number
  targetType: AnnotationTargetType
  targetId: number
  fileVersion: number
  gateCode?: string | null
  initialAnnotationId?: number | null
}

export function AnnotatableDocumentViewer({
  mode,
  blob,
  fileName,
  annotationContext,
  fillHeight = false,
}: {
  mode: 'pdf' | 'image'
  blob: Blob
  fileName: string
  annotationContext?: DocumentAnnotationContext
  fillHeight?: boolean
}) {
  const auth = useContext(AuthSessionContext)
  const roles = (auth?.session?.user?.roles ?? []).map(r => r.toUpperCase())
  const canAnnotate = Boolean(annotationContext && roles.includes('LECTURER'))
  const isStudent = Boolean(annotationContext && roles.includes('STUDENT'))
  const currentUserId = auth?.session?.user?.id

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null)
  const [pageDims, setPageDims] = useState<Array<{ width: number; height: number }>>([])
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [scale, setScale] = useState(1.1)
  const [toolMode, setToolMode] = useState<'text' | 'area'>(mode === 'image' ? 'area' : 'text')
  const [hideHighlights, setHideHighlights] = useState(false)

  const [annList, setAnnList] = useState<DocumentAnnotationListDto | null>(null)
  const [revisionChecklist, setRevisionChecklist] = useState<RevisionChecklistDto | null>(null)
  const [refreshSeq, setRefreshSeq] = useState(0)
  const [pendingDraft, setPendingDraft] = useState<PendingAnnotationDraft | null>(null)
  const [savingDraft, setSavingDraft] = useState(false)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [activeAnnotationId, setActiveAnnotationId] = useState<number | null>(
    annotationContext?.initialAnnotationId ?? null,
  )
  const [pulsingAnnotationId, setPulsingAnnotationId] = useState<number | null>(null)

  const visiblePages = useVisiblePages(pageDims.length, scrollContainerRef)

  // Load PDF document via self-hosted pdfjs-dist worker OR Object URL for image
  useEffect(() => {
    let active = true
    setPdfError(null)
    if (mode === 'image') {
      const nextUrl = URL.createObjectURL(blob)
      setImageUrl(nextUrl)
      setPdfDoc(null)
      setPageDims([])
      return () => {
        URL.revokeObjectURL(nextUrl)
      }
    }

    setImageUrl(null)
    let loadingTask: { destroy: () => Promise<void> } | null = null
    const loadPdf = async () => {
      try {
        const pdfjs = ensurePdfJsWorker()
        const buffer = await blob.arrayBuffer()
        if (!active) return
        const task = pdfjs.getDocument({ data: new Uint8Array(buffer) })
        loadingTask = task
        const doc = await task.promise
        if (!active) {
          void task.destroy()
          return
        }
        const dims: Array<{ width: number; height: number }> = []
        const firstPage = await doc.getPage(1)
        const baseViewport = firstPage.getViewport({ scale: 1 })
        for (let i = 1; i <= doc.numPages; i++) {
          dims.push({ width: baseViewport.width, height: baseViewport.height })
        }
        if (active) {
          setPdfDoc(doc)
          setPageDims(dims)
        }
      } catch (err) {
        if (active) {
          setPdfError(humanizeHttpError(err, 'Không thể đọc tệp PDF trong trình xem nội bộ.'))
        }
      }
    }

    void loadPdf()
    return () => {
      active = false
      if (loadingTask) void loadingTask.destroy()
    }
  }, [mode, blob])

  // Load annotations & previous-version revision checklist when annotationContext is supplied
  useEffect(() => {
    if (!annotationContext) return
    const controller = new AbortController()
    void listDocumentAnnotations(
      annotationContext.projectId,
      {
        targetType: annotationContext.targetType,
        targetId: annotationContext.targetId,
        fileVersion: annotationContext.fileVersion,
      },
      controller.signal,
    )
      .then(res => { if (!controller.signal.aborted) setAnnList(res) })
      .catch(() => {})

    if (annotationContext.fileVersion > 1) {
      void getDocumentRevisionChecklist(
        annotationContext.projectId,
        {
          targetType: annotationContext.targetType,
          targetId: annotationContext.targetId,
          previousVersion: annotationContext.fileVersion - 1,
        },
        controller.signal,
      )
        .then(res => { if (!controller.signal.aborted) setRevisionChecklist(res) })
        .catch(() => {})
    } else {
      setRevisionChecklist(null)
    }

    return () => controller.abort()
  }, [
    annotationContext?.projectId,
    annotationContext?.targetType,
    annotationContext?.targetId,
    annotationContext?.fileVersion,
    refreshSeq,
  ])

  const scrollToPageAndPulse = useCallback((pageNumber: number, annotationId: number) => {
    setActiveAnnotationId(annotationId)
    setPulsingAnnotationId(annotationId)
    const pageEl = scrollContainerRef.current?.querySelector<HTMLElement>(`[data-page-number="${pageNumber}"]`)
    pageEl?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    window.setTimeout(() => {
      setPulsingAnnotationId(curr => (curr === annotationId ? null : curr))
    }, 1600)
  }, [])

  // Honor initial ?annotationId= deep-link once annotations load
  useEffect(() => {
    const targetId = annotationContext?.initialAnnotationId
    if (!targetId || !annList?.items.length) return
    const match = annList.items.find(a => a.id === targetId)
    if (match) scrollToPageAndPulse(match.pageNumber, match.id)
  }, [annotationContext?.initialAnnotationId, annList, scrollToPageAndPulse])

  const annotationsByPage = useMemo(() => {
    const map = new Map<number, DocumentAnnotationDto[]>()
    for (const item of annList?.items ?? []) {
      const list = map.get(item.pageNumber) ?? []
      list.push(item)
      map.set(item.pageNumber, list)
    }
    return map
  }, [annList])

  const handleMouseUpOnDocument = () => {
    if (!canAnnotate || toolMode !== 'text' || mode !== 'pdf') return
    // Defer one animation frame so browser finishes finalizing double/triple-click or drag Selection
    window.requestAnimationFrame(() => {
      const captured = captureTextSelectionOnPage(scrollContainerRef.current)
      if (!captured) return
      setDraftError(null)
      setPendingDraft({
        pageNumber: captured.pageNumber,
        anchorType: 'TEXT_HIGHLIGHT',
        rects: captured.rects,
        quoteText: captured.quoteText,
        anchorClientX: captured.anchorClientX,
        anchorClientY: captured.anchorClientY,
      })
    })
  }

  const handleAreaCaptured = (pageNumber: number, rect: AnnotationRectDto, clientX: number, clientY: number) => {
    if (!canAnnotate) return
    setDraftError(null)
    setPendingDraft({
      pageNumber,
      anchorType: 'AREA_BOX',
      rects: [rect],
      quoteText: null,
      anchorClientX: clientX,
      anchorClientY: clientY,
    })
  }

  const handleSaveDraft = async (payload: { severity: AnnotationSeverity; commentBody: string }) => {
    if (!annotationContext || !pendingDraft) return
    setSavingDraft(true)
    setDraftError(null)
    try {
      const created = await createDocumentAnnotation(annotationContext.projectId, {
        targetType: annotationContext.targetType,
        targetId: annotationContext.targetId,
        fileVersion: annotationContext.fileVersion,
        pageNumber: pendingDraft.pageNumber,
        anchorType: pendingDraft.anchorType,
        rects: pendingDraft.rects,
        quoteText: pendingDraft.quoteText ?? null,
        severity: payload.severity,
        commentBody: payload.commentBody,
        gateCode: annotationContext.gateCode ?? null,
      })
      setPendingDraft(null)
      window.getSelection()?.removeAllRanges()
      setActiveAnnotationId(created.id)
      setRefreshSeq(seq => seq + 1)
    } catch (err) {
      setDraftError(humanizeHttpError(err, 'Không thể lưu góp ý nháp.'))
    } finally {
      setSavingDraft(false)
    }
  }

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden rounded-lg border border-hairline bg-card ${fillHeight ? 'h-full flex-1' : ''}`}>
      {/* Compact viewer toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-canvas/70 px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          {mode === 'pdf' && (
            <>
              <button
                type="button"
                aria-label="Thu nhỏ"
                onClick={() => setScale(s => Math.max(0.6, Math.round((s - 0.15) * 100) / 100))}
                className="rounded border border-hairline bg-card px-2 py-1 font-semibold text-ink hover:bg-canvas"
              >
                −
              </button>
              <span className="min-w-12 text-center font-mono tabular-nums text-ink-soft">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                aria-label="Phóng to"
                onClick={() => setScale(s => Math.min(2.2, Math.round((s + 0.15) * 100) / 100))}
                className="rounded border border-hairline bg-card px-2 py-1 font-semibold text-ink hover:bg-canvas"
              >
                +
              </button>
              {pageDims.length > 0 && (
                <span className="ml-1 text-ink-muted">{pageDims.length} trang</span>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canAnnotate && (
            <div className="inline-flex rounded-md border border-hairline bg-card p-0.5" role="group" aria-label="Chế độ tạo góp ý">
              {mode === 'pdf' && (
                <button
                  type="button"
                  onClick={() => setToolMode('text')}
                  className={`rounded px-2 py-0.5 text-xs font-semibold ${toolMode === 'text' ? 'bg-primary text-white' : 'text-ink-soft'}`}
                >
                  Bôi đen chữ
                </button>
              )}
              <button
                type="button"
                onClick={() => setToolMode('area')}
                className={`rounded px-2 py-0.5 text-xs font-semibold ${toolMode === 'area' ? 'bg-primary text-white' : 'text-ink-soft'}`}
              >
                Khoanh vùng
              </button>
            </div>
          )}

          {annotationContext && (
            <button
              type="button"
              aria-pressed={hideHighlights}
              onClick={() => setHideHighlights(prev => !prev)}
              className="rounded border border-hairline bg-card px-2 py-1 text-xs font-semibold text-ink-soft hover:text-ink"
            >
              {hideHighlights ? 'Hiện màu góp ý' : 'Ẩn tạm màu'}
            </button>
          )}
        </div>
      </div>

      {/* Main split: document canvas + optional annotation sidebar */}
      <div
        className={`grid min-h-0 overflow-hidden ${fillHeight ? 'flex-1' : 'h-[68vh]'} ${
          annotationContext
            ? 'grid-cols-1 grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)]'
            : 'grid-cols-1 grid-rows-[minmax(0,1fr)]'
        }`}
      >
        <div
          ref={scrollContainerRef}
          onMouseUp={handleMouseUpOnDocument}
          className={`relative h-full min-h-0 overflow-auto bg-canvas/50 p-3 ${annotationContext ? 'lg:col-span-8' : ''}`}
          aria-label={`Nội dung tài liệu ${fileName}`}
        >
          {pendingDraft && (
            <div className="sticky top-2 z-40 h-0 overflow-visible pointer-events-none">
              <div className="pointer-events-auto mx-auto max-w-md">
                {draftError && (
                  <p role="alert" className="mb-1.5 rounded bg-status-error-bg px-2.5 py-1 text-xs text-status-error-text">
                    {draftError}
                  </p>
                )}
                <AnnotationComposerPopover
                  draft={pendingDraft}
                  busy={savingDraft}
                  onCancel={() => {
                    setPendingDraft(null)
                    window.getSelection()?.removeAllRanges()
                  }}
                  onSave={handleSaveDraft}
                />
              </div>
            </div>
          )}

          {mode === 'pdf' ? (
            pdfError ? (
              <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-3 text-xs text-status-error-text">
                {pdfError}
              </p>
            ) : !pdfDoc ? (
              <p role="status" className="py-12 text-center text-xs text-ink-muted">
                Đang hiển thị các trang PDF…
              </p>
            ) : (
              pageDims.map((dim, idx) => {
                const pageNum = idx + 1
                return (
                  <PdfPageCanvas
                    key={pageNum}
                    pdfDoc={pdfDoc}
                    pageNumber={pageNum}
                    scale={scale}
                    estimatedWidth={dim.width}
                    estimatedHeight={dim.height}
                    isVisible={visiblePages.has(pageNum)}
                    annotations={annotationsByPage.get(pageNum) ?? []}
                    hideHighlights={hideHighlights}
                    areaMode={canAnnotate && toolMode === 'area'}
                    activeAnnotationId={activeAnnotationId}
                    pulsingAnnotationId={pulsingAnnotationId}
                    pendingRects={pendingDraft?.pageNumber === pageNum ? pendingDraft.rects : undefined}
                    onSelectAnnotation={id => setActiveAnnotationId(id)}
                    onAreaCaptured={handleAreaCaptured}
                  />
                )
              })
            )
          ) : imageUrl ? (
            <div data-page-number={1} className="relative mx-auto inline-block">
              <img
                src={imageUrl}
                alt={fileName}
                className="block max-h-[62vh] rounded border border-hairline object-contain"
              />
              {!hideHighlights && (
                <div className="ann-overlay-layer">
                  {(annotationsByPage.get(1) ?? []).map(ann =>
                    ann.rects.map((rect, idx) => (
                      <div
                        key={`${ann.id}-${idx}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => setActiveAnnotationId(ann.id)}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setActiveAnnotationId(ann.id) }}
                        className={[
                          'ann-highlight-rect',
                          `ann-highlight-rect--${ann.severity}`,
                          activeAnnotationId === ann.id ? 'ann-highlight-rect--active' : '',
                          pulsingAnnotationId === ann.id ? 'ann-highlight-rect--pulse' : '',
                        ].filter(Boolean).join(' ')}
                        style={{
                          left: `${rect.x * 100}%`,
                          top: `${rect.y * 100}%`,
                          width: `${rect.w * 100}%`,
                          height: `${rect.h * 100}%`,
                        }}
                      />
                    )),
                  )}
                </div>
              )}
              <AreaBoxSelector
                active={canAnnotate && toolMode === 'area'}
                onCaptured={(rect, cx, cy) => handleAreaCaptured(1, rect, cx, cy)}
              />
            </div>
          ) : null}
        </div>

        {annotationContext && (
          <div className="h-full min-h-0 overflow-hidden lg:col-span-4">
            <AnnotationSidebarPanel
              projectId={annotationContext.projectId}
              targetType={annotationContext.targetType}
              targetId={annotationContext.targetId}
              fileVersion={annotationContext.fileVersion}
              canAnnotate={canAnnotate}
              isStudent={isStudent}
              currentUserId={currentUserId}
              annotations={annList?.items ?? []}
              draftCount={annList?.draftCount ?? 0}
              boundMilestoneId={annList?.boundMilestoneId ?? null}
              boundMilestoneTitle={annList?.boundMilestoneTitle ?? null}
              revisionChecklist={revisionChecklist}
              activeAnnotationId={activeAnnotationId}
              onSelectAnnotation={ann => scrollToPageAndPulse(ann.pageNumber, ann.id)}
              onRefresh={() => setRefreshSeq(seq => seq + 1)}
            />
          </div>
        )}
      </div>
    </div>
  )
}
