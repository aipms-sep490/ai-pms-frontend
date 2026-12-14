import { useEffect, useState } from 'react'

/**
 * Tracks which PDF pages are within the viewport (+/- 600px margin)
 * so multi-hundred-page documents only mount <canvas> elements for visible pages.
 */
export function useVisiblePages(
  pageCount: number,
  containerRef: React.RefObject<HTMLElement | null>,
): Set<number> {
  const [visiblePages, setVisiblePages] = useState<Set<number>>(() => new Set(pageCount > 0 ? [1, 2] : []))

  useEffect(() => {
    if (pageCount <= 0) {
      setVisiblePages(new Set())
      return
    }
    const root = containerRef.current
    if (!root || typeof IntersectionObserver === 'undefined') {
      const fallback = new Set<number>()
      for (let i = 1; i <= Math.min(pageCount, 10); i++) fallback.add(i)
      setVisiblePages(fallback)
      return
    }

    const observer = new IntersectionObserver(
      entries => {
        setVisiblePages(prev => {
          const next = new Set(prev)
          let changed = false
          for (const entry of entries) {
            const pageNum = Number((entry.target as HTMLElement).dataset.pageNumber)
            if (!Number.isInteger(pageNum) || pageNum < 1) continue
            if (entry.isIntersecting) {
              for (const p of [pageNum - 1, pageNum, pageNum + 1]) {
                if (p >= 1 && p <= pageCount && !next.has(p)) {
                  next.add(p)
                  changed = true
                }
              }
            }
          }
          return changed ? next : prev
        })
      },
      { root, rootMargin: '600px 0px', threshold: 0.01 },
    )

    const pageNodes = root.querySelectorAll<HTMLElement>('[data-page-number]')
    pageNodes.forEach(node => observer.observe(node))
    return () => observer.disconnect()
  }, [pageCount, containerRef])

  return visiblePages
}
