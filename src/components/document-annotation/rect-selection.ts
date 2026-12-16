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
 * Coalesces adjacent/overlapping normalized rects that lie on the same visual text line
 * (e.g. Vietnamese diacritic or multi-font PDF spans) into clean single-line highlight bars
 * without bridging across multi-column page gutters.
 */
export function mergeLineRects(rects: AnnotationRectDto[], maxRects = 30): AnnotationRectDto[] {
  if (rects.length <= 1) return rects.slice(0, maxRects)

  const merged: AnnotationRectDto[] = []
  for (const r of rects) {
    const rRight = r.x + r.w
    const rBottom = r.y + r.h
    const rCenterY = r.y + r.h / 2

    let combined = false
    for (let i = merged.length - 1; i >= 0; i--) {
      const m = merged[i]
      const mRight = m.x + m.w
      const mBottom = m.y + m.h
      const mCenterY = m.y + m.h / 2

      const overlapY = Math.min(rBottom, mBottom) - Math.max(r.y, m.y)
      const minH = Math.min(r.h, m.h)
      const sameLine = overlapY >= minH * 0.45 || Math.abs(rCenterY - mCenterY) <= Math.max(r.h, m.h) * 0.4
      if (!sameLine) continue

      // Horizontal gap <= 1.8% of page width merges words/diacritics within a column
      // without accidentally bridging across 2-column academic journal gutters (~3-5%).
      const horizGap = Math.max(r.x - mRight, m.x - rRight)
      if (horizGap <= 0.018) {
        const nextX = Math.min(m.x, r.x)
        const nextY = Math.min(m.y, r.y)
        const nextRight = Math.max(mRight, rRight)
        const nextBottom = Math.max(mBottom, rBottom)
        merged[i] = {
          x: round4(nextX),
          y: round4(nextY),
          w: round4(nextRight - nextX),
          h: round4(nextBottom - nextY),
        }
        combined = true
        break
      }
    }

    if (!combined) {
      merged.push(r)
    }
  }

  return merged.slice(0, maxRects)
}

function resolvePageElement(node: Node | null, container: HTMLElement): HTMLElement | null {
  if (!node) return null
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement
  const pageEl = el?.closest<HTMLElement>('[data-page-number]') ?? null
  return pageEl && container.contains(pageEl) ? pageEl : null
}

/**
 * Captures the active browser text Selection inside a `[data-page-number]` container
 * and normalizes + coalesces all visible client rects into [0..1] coordinates.
 */
export function captureTextSelectionOnPage(
  container: HTMLElement | null,
  selection: Selection | null = typeof window !== 'undefined' ? window.getSelection() : null,
): NormalizedSelectionCapture | null {
  if (!container || !selection || selection.rangeCount === 0 || selection.isCollapsed) return null
  const quoteText = selection.toString().replace(/\s+/g, ' ').trim().slice(0, 1000)
  if (!quoteText) return null

  const range = selection.getRangeAt(0)
  const rawRects = Array.from(range.getClientRects()).filter(r => r.width >= 1.5 && r.height >= 2)
  if (rawRects.length === 0) return null

  const pageEl =
    resolvePageElement(range.startContainer, container)
    ?? resolvePageElement(range.endContainer, container)
    ?? resolvePageElement(range.commonAncestorContainer, container)
  if (!pageEl) return null

  const pageNumber = Number(pageEl.dataset.pageNumber)
  if (!Number.isInteger(pageNumber) || pageNumber < 1) return null

  const pageBox = pageEl.getBoundingClientRect()
  const rawNormalized: AnnotationRectDto[] = []
  for (const r of rawRects) {
    // Only collect rects overlapping this page vertically
    if (r.bottom < pageBox.top - 2 || r.top > pageBox.bottom + 2) continue
    const norm = normalizeClientRectToPage(r, pageBox)
    if (norm) rawNormalized.push(norm)
  }

  const normalized = mergeLineRects(rawNormalized, 30)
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
