import type { ReactNode } from 'react'
import { BackLink } from '../../components/ui/BackLink'
import { ListLoading } from '../../components/ui/ListLoading'
import { reportStatusLabels, type ReportStatus } from './report-types'
import { splitProjectDisplayTitle } from '../../utils/projectDisplayTitle'
import './reports.css'

export function ReportBadge({ status }: { status: ReportStatus }) {
  return <span className={`report-badge report-badge--${status.toLowerCase()}`}>{reportStatusLabels[status] ?? status}</span>
}

export function ReportShell({ title, description, projectTitle, backTo, backLabel = 'Quay lại', children, action }: {
  title: string; description: string; projectTitle: string; backTo?: string; backLabel?: string; children: ReactNode; action?: ReactNode
}) {
  const displayTitle = splitProjectDisplayTitle(projectTitle)
  return (
    <section className="workspace-page workspace-flat workspace-page--wide reports">
      <header className="ui-canvas-header">
        <div className="ui-canvas-header__left">
          {backTo && (
            <BackLink fallback={backTo} exact className="report-back">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
              <span>{backLabel}</span>
            </BackLink>
          )}
          <div className="ui-canvas-header__meta">
            <span>Theo dõi thực hiện</span>
            <span aria-hidden="true">·</span>
            <span className="max-w-lg truncate text-ink-soft" title={displayTitle.fullTitle}>{displayTitle.shortTitle}</span>
          </div>
          <h1 className="ui-canvas-header__title">{title}</h1>
          {description && <p className="report-description">{description}</p>}
        </div>
        {action && <div className="ui-canvas-header__actions">{action}</div>}
      </header>
      <div className="space-y-5">
        {children}
      </div>
    </section>
  )
}

export function ReportLoading() {
  return <ListLoading label="Đang tải báo cáo…" />
}

export function ReportError({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="report-notice report-notice--error" role="alert"><p>{message}</p>{retry && <button className="report-button report-button--secondary" type="button" onClick={retry}>Tải lại</button>}</div>
}
