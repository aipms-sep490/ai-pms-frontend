import { useEffect, type ReactNode } from 'react'
import { BackLink } from './BackLink'
import { useEmbeddedWorkspace } from './EmbeddedWorkspaceContext'
import { useTour } from '../../features/onboarding/tour-context'
import './workspace-system.css'

export type WorkspacePageSize = 'wide' | 'standard' | 'narrow'

export function WorkspacePage({
  title,
  description,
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
  /** Deprecated: kept optional for caller compatibility; breadcrumb in TopHeader already conveys section hierarchy. */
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

  useEffect(() => {
    if (!guideId) return
    setGuideId(guideId)
    return () => setGuideId(null)
  }, [guideId, setGuideId])

  const trimmedDescription = description?.trim()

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
          </div>
          {trimmedDescription && <p className="workspace-heading-subtitle">{trimmedDescription}</p>}
        </div>
        {action && <div className="workspace-heading-actions">{action}</div>}
      </header>
      {identity}
      {children}
    </div>
  )
}
