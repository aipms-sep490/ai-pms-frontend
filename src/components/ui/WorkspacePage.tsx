import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { BackLink } from './BackLink'
import { useEmbeddedWorkspace } from './EmbeddedWorkspaceContext'
import { useTour } from '../../features/onboarding/tour-context'
import './workspace-system.css'

export type WorkspacePageSize = 'wide' | 'standard' | 'narrow'

const SHORT_DESCRIPTION_LIMIT = 84

export function WorkspacePage({
  title,
  description,
  eyebrow,
  backTo,
  backLabel = 'Quay lại',
  action,
  identity,
  children,
  className = '',
  guideId,
  size = 'wide',
}: {
  title: string
  description?: string
  eyebrow?: string
  backTo?: string
  backLabel?: string
  action?: ReactNode
  identity?: ReactNode
  children: ReactNode
  className?: string
  guideId?: string
  size?: WorkspacePageSize
}) {
  const isEmbedded = useEmbeddedWorkspace()
  const { setGuideId } = useTour()
  const [helpOpen, setHelpOpen] = useState(false)
  const helpRef = useRef<HTMLDivElement | null>(null)
  const helpId = useId()

  useEffect(() => {
    if (!guideId) return
    setGuideId(guideId)
    return () => setGuideId(null)
  }, [guideId, setGuideId])

  useEffect(() => {
    if (!helpOpen) return
    const onDown = (event: MouseEvent) => {
      if (!helpRef.current?.contains(event.target as Node)) setHelpOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHelpOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [helpOpen])

  const trimmedDescription = description?.trim()
  const isLongDescription = Boolean(trimmedDescription && trimmedDescription.length > SHORT_DESCRIPTION_LIMIT)
  const contextParts = eyebrow?.split(/[•·]/).map(part => part.trim()).filter(Boolean) ?? []
  const contextDetail = contextParts.length > 1 ? contextParts.slice(1).join(' · ') : null

  if (isEmbedded) {
    return (
      <div className={`workspace-page workspace-flat workspace-page--${size} ${className}`.trim()} data-guide-id={guideId}>
        {(action || identity) && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">{identity}</div>
            {action && <div className="workspace-heading-actions">{action}</div>}
          </div>
        )}
        {children}
      </div>
    )
  }

  return (
    <div className={`workspace-page workspace-flat workspace-page--${size} ${className}`.trim()} data-guide-id={guideId}>
      <header className="workspace-heading">
        <div className="workspace-heading-copy">
          <div className="workspace-heading-title-row">
            {backTo && (
              <BackLink className="workspace-back-inline" fallback={backTo} exact={backLabel !== 'Quay lại'}>
                <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
                <span>{backLabel}</span>
              </BackLink>
            )}
            <h1>{title}</h1>
            {contextDetail && (
              <span className="workspace-context-detail" title={contextDetail}>
                {contextDetail}
              </span>
            )}
            {isLongDescription && trimmedDescription && (
              <div className="workspace-help-wrap" ref={helpRef}>
                <button
                  type="button"
                  className="workspace-help-btn"
                  aria-label="Xem mô tả chi tiết trang"
                  aria-expanded={helpOpen}
                  aria-controls={helpId}
                  title={trimmedDescription}
                  onClick={() => setHelpOpen(open => !open)}
                >
                  ?
                </button>
                {helpOpen ? (
                  <div id={helpId} role="tooltip" className="workspace-help-popover">
                    {trimmedDescription}
                  </div>
                ) : (
                  <span id={helpId} className="sr-only">
                    {trimmedDescription}
                  </span>
                )}
              </div>
            )}
          </div>
          {trimmedDescription && !isLongDescription && <p>{trimmedDescription}</p>}
        </div>
        {action && <div className="workspace-heading-actions">{action}</div>}
      </header>
      {identity}
      {children}
    </div>
  )
}
