import { useLayoutEffect, type RefObject } from 'react'

/** Keep a message popup cleanly inside the scrollable history without clipping or horizontal overflow. */
export function useChatPopover(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  popup: RefObject<HTMLElement | null>,
  contentExpanded = false,
) {
  useLayoutEffect(() => {
    const trigger = anchor.current
    const content = popup.current
    const history = trigger?.closest('.chat-history')
    if (!open || !trigger || !content || !history) return

    const position = () => {
      const bounds = history.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return
      const target = trigger.getBoundingClientRect()
      const maxAllowedWidth = Math.max(180, Math.min(286, bounds.width - 12))
      content.style.setProperty('max-width', `${maxAllowedWidth}px`)
      content.style.setProperty('max-height', 'none')
      content.style.setProperty('left', '0px')
      content.style.setProperty('right', 'auto')

      const measured = content.getBoundingClientRect()
      const height = measured.height
      const width = Math.min(measured.width, maxAllowedWidth)

      const above = Math.max(0, target.top - bounds.top - 6)
      const below = Math.max(0, bounds.bottom - target.bottom - 6)
      const upwards = above >= height || above > below
      content.style.setProperty('max-height', `${Math.max(120, upwards ? above : below)}px`)

      const finalRect = content.getBoundingClientRect()
      const parent = content.offsetParent?.getBoundingClientRect()
      if (!parent) return

      const isOwn = Boolean(trigger.closest('article.own'))
      // Align own-message popups toward the right side of trigger; received-message popups toward the left.
      const preferredLeft = isOwn ? target.right - width : target.left
      const clampedLeft = Math.max(
        bounds.left + 6,
        Math.min(preferredLeft, bounds.right - width - 6),
      )

      content.style.setProperty('left', `${clampedLeft - parent.left}px`)
      content.style.setProperty('right', 'auto')
      content.style.setProperty('bottom', 'auto')
      content.style.setProperty(
        'top',
        `${(upwards ? target.top - finalRect.height - 6 : target.bottom + 6) - parent.top}px`,
      )
    }

    position()
    history.addEventListener('scroll', position, { passive: true })
    window.addEventListener('resize', position)
    window.visualViewport?.addEventListener('resize', position)
    return () => {
      history.removeEventListener('scroll', position)
      window.removeEventListener('resize', position)
      window.visualViewport?.removeEventListener('resize', position)
    }
  }, [open, anchor, popup, contentExpanded])
}
