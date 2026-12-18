import { cloneElement, createContext, useCallback, useContext, useState, type ReactElement, type ReactNode } from 'react'
import * as Tooltip from '@radix-ui/react-tooltip'

const InstantTooltipProviderContext = createContext(false)

export function InstantTooltipProvider({
  children,
  delayDuration = 110,
}: {
  children: ReactNode
  delayDuration?: number
}) {
  return (
    <InstantTooltipProviderContext.Provider value={true}>
      <Tooltip.Provider delayDuration={delayDuration} skipDelayDuration={180}>
        {children}
      </Tooltip.Provider>
    </InstantTooltipProviderContext.Provider>
  )
}

export interface InstantTooltipProps {
  content: string
  children: ReactElement
  side?: 'top' | 'right' | 'bottom' | 'left'
  sideOffset?: number
  disabled?: boolean
}

/**
 * Crisp instant light-mode tooltip powered by @radix-ui/react-tooltip.
 * - Portals into the closest open `<dialog>` when rendered inside a native top-layer modal,
 *   preventing tooltips from hiding behind `dialog::backdrop`.
 * - Strips native `title` attribute on the trigger when active to eliminate double OS + Radix tooltips.
 * - Safely degrades to plain children when rendered outside AppLayout (e.g., isolated unit tests).
 */
export function InstantTooltip({
  content,
  children,
  side = 'top',
  sideOffset = 6,
  disabled = false,
}: InstantTooltipProps) {
  const hasProvider = useContext(InstantTooltipProviderContext)
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null)

  const syncPortalContainer = useCallback((el: HTMLElement | null) => {
    const openDialog = el?.closest('dialog[open]') as HTMLElement | null
    setPortalContainer((prev) => (prev === openDialog ? prev : openDialog))
  }, [])

  if (!hasProvider || typeof ResizeObserver === 'undefined' || disabled || !content.trim()) {
    return children
  }

  const triggerChild = cloneElement(children as ReactElement<{ title?: string }>, { title: undefined })

  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        asChild
        onPointerEnter={(event) => syncPortalContainer(event.currentTarget)}
        onFocus={(event) => syncPortalContainer(event.currentTarget)}
      >
        {triggerChild}
      </Tooltip.Trigger>
      <Tooltip.Portal container={portalContainer ?? undefined}>
        <Tooltip.Content
          side={side}
          sideOffset={sideOffset}
          collisionPadding={8}
          className="ui-instant-tooltip"
        >
          {content}
          <Tooltip.Arrow className="ui-instant-tooltip__arrow" width={10} height={5} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
