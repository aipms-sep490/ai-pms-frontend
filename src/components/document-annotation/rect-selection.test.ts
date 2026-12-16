import { describe, expect, it } from 'vitest'
import { mergeLineRects, normalizeAreaBox, normalizeClientRectToPage } from './rect-selection'

describe('rect-selection coordinate normalization (V5.3 Pillar 1)', () => {
  it('normalizes client rect into [0..1] page-relative coordinates rounded to 4 decimals', () => {
    const pageBox = { left: 100, top: 200, width: 500, height: 1000 }
    const rect = { left: 150, top: 350, width: 200, height: 40 }
    const norm = normalizeClientRectToPage(rect, pageBox)
    expect(norm).toEqual({ x: 0.1, y: 0.15, w: 0.4, h: 0.04 })
  })

  it('filters out tiny rects smaller than 2px and clamps out-of-bounds edges cleanly', () => {
    const pageBox = { left: 0, top: 0, width: 400, height: 800 }
    expect(normalizeClientRectToPage({ left: 10, top: 10, width: 1.5, height: 10 }, pageBox)).toBeNull()
    const clamped = normalizeClientRectToPage({ left: -20, top: 760, width: 500, height: 100 }, pageBox)
    expect(clamped).toEqual({ x: 0, y: 0.95, w: 1, h: 0.05 })
  })

  it('normalizes drag area boxes in reverse direction and rejects tiny drags (<8px)', () => {
    expect(normalizeAreaBox(50, 50, 54, 54, 500, 500)).toBeNull()
    const box = normalizeAreaBox(250, 400, 50, 100, 500, 1000)
    expect(box).toEqual({ x: 0.1, y: 0.1, w: 0.4, h: 0.3 })
  })

  it('merges fragmented same-line Vietnamese spans into clean line bars without bridging column gutters', () => {
    const spans = [
      // 3 fragmented spans on line 1 (left column)
      { x: 0.1, y: 0.2, w: 0.08, h: 0.02 },
      { x: 0.185, y: 0.201, w: 0.11, h: 0.02 },
      { x: 0.30, y: 0.199, w: 0.12, h: 0.021 },
      // Separate right-column span at same y (gutter gap = 0.08 > 0.018)
      { x: 0.50, y: 0.2, w: 0.20, h: 0.02 },
      // Line 2 (left column)
      { x: 0.1, y: 0.23, w: 0.30, h: 0.02 },
    ]
    const merged = mergeLineRects(spans)
    expect(merged).toHaveLength(3)
    expect(merged[0]).toEqual({ x: 0.1, y: 0.199, w: 0.32, h: 0.022 })
    expect(merged[1]).toEqual({ x: 0.5, y: 0.2, w: 0.2, h: 0.02 })
    expect(merged[2]).toEqual({ x: 0.1, y: 0.23, w: 0.3, h: 0.02 })
  })
})
