import type { AnnotationRectDto } from '../../services/api/document-annotations.api'

export interface NormalizedSelectionCapture {
  pageNumber: number
  rects: AnnotationRectDto[]
  quoteText: string
  anchorClientX: number
  anchorClientY: number
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000
}

/**
 * Normalizes a DOMRect (or plain box) relative to its page container box into [0..1] coordinates.
 */
export function normalizeClientRectToPage(
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  pageBox: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
): AnnotationRectDto | null {
  if (pageBox.width <= 0 || pageBox.height <= 0) return null
  if (rect.width < 2 || rect.height < 2) return null

  const x = clamp01((rect.left - pageBox.left) / pageBox.width)
  const y = clamp01((rect.top - pageBox.top) / pageBox.height)
  const right = clamp01((rect.left + rect.width - pageBox.left) / pageBox.width)
  const bottom = clamp01((rect.top + rect.height - pageBox.top) / pageBox.height)
  const w = right - x
  const h = bottom - y

  if (w <= 0.001 || h <= 0.001) return null
  return {
    x: round4(x),
    y: round4(y),
    w: round4(w),
    h: round4(h),
  }
}

/**
 * Captures the active browser text Selection inside a `[data-page-number]` container
 * and normalizes all visible client rects into [0..1] coordinates.
 */
export function captureTextSelectionOnPage(
  container: HTMLElement | null,
  selection: Selection | null = typeof window !== 'undefined' ? window.getSelection() : null,
): NormalizedSelectionCapture | null {
  if (!container || !selection || selection.rangeCount === 0 || selection.isCollapsed) return null
  const quoteText = selection.toString().trim().slice(0, 1000)
  if (!quoteText) return null

  const range = selection.getRangeAt(0)
  const rawRects = Array.from(range.getClientRects()).filter(r => r.width >= 2 && r.height >= 2)
  if (rawRects.length === 0) return null

  const startEl = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? (range.startContainer as HTMLElement)
    : range.startContainer.parentElement
  const pageEl = startEl?.closest<HTMLElement>('[data-page-number]')
  if (!pageEl || !container.contains(pageEl)) return null

  const pageNumber = Number(pageEl.dataset.pageNumber)
  if (!Number.isInteger(pageNumber) || pageNumber < 1) return null

  const pageBox = pageEl.getBoundingClientRect()
  const normalized: AnnotationRectDto[] = []
  for (const r of rawRects) {
    // Only collect rects overlapping this page vertically
    if (r.bottom < pageBox.top - 2 || r.top > pageBox.bottom + 2) continue
    const norm = normalizeClientRectToPage(r, pageBox)
    if (norm) normalized.push(norm)
    if (normalized.length >= 30) break
  }

  if (normalized.length === 0) return null
  const lastRect = rawRects[rawRects.length - 1]
  return {
    pageNumber,
    rects: normalized,
    quoteText,
    anchorClientX: lastRect.right,
    anchorClientY: lastRect.bottom,
  }
}

/**
 * Normalizes a drag box drawn by the user (in page-local pixel coordinates) to [0..1].
 */
export function normalizeAreaBox(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  width: number,
  height: number,
): AnnotationRectDto | null {
  if (width <= 0 || height <= 0) return null
  const left = Math.min(startX, endX)
  const top = Math.min(startY, endY)
  const boxW = Math.abs(endX - startX)
  const boxH = Math.abs(endY - startY)
  if (boxW < 8 || boxH < 8) return null

  const x = clamp01(left / width)
  const y = clamp01(top / height)
  const right = clamp01((left + boxW) / width)
  const bottom = clamp01((top + boxH) / height)
  const w = right - x
  const h = bottom - y
  if (w <= 0.005 || h <= 0.005) return null

  return { x: round4(x), y: round4(y), w: round4(w), h: round4(h) }
}
