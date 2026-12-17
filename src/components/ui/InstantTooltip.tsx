import { createContext, useContext, type ReactElement, type ReactNode } from 'react'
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
 * Safely degrades to plain children when rendered outside AppLayout (e.g., isolated unit tests).
 */
export function InstantTooltip({
  content,
  children,
  side = 'top',
  sideOffset = 6,
  disabled = false,
}: InstantTooltipProps) {
  const hasProvider = useContext(InstantTooltipProviderContext)
  if (!hasProvider || disabled || !content.trim()) {
    return children
  }

  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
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
