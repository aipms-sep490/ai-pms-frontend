import type { ReactNode } from 'react'
import { BackLink } from '../../components/ui/BackLink'
import { ListLoading } from '../../components/ui/ListLoading'
import { meetingStatuses, type MeetingStatus } from './meeting-types'
import { splitProjectDisplayTitle } from '../../utils/projectDisplayTitle'
import './meetings.css'

export function MeetingStatusBadge({ status }: { status: MeetingStatus }) {
  return <span className={`mtg-status mtg-status--${status.toLowerCase()}`}>{meetingStatuses[status] ?? status}</span>
}
export function MeetingShell({ title, projectTitle, backTo, backLabel = 'Quay lại', action, description = 'Sắp xếp lịch họp, ghi biên bản và thống nhất công việc sau họp.', children }: {
  title: string; projectTitle: string; backTo?: string; backLabel?: string; action?: ReactNode; description?: string; children: ReactNode
}) {
  const displayTitle = splitProjectDisplayTitle(projectTitle)
  return (
    <section className="workspace-page workspace-flat workspace-page--wide meetings mk-page-enter">
      <header className="ui-canvas-header">
        <div className="ui-canvas-header__left">
          {backTo && (
            <BackLink fallback={backTo} exact className="mtg-back">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
              <span>{backLabel}</span>
            </BackLink>
          )}
          <div className="ui-canvas-header__meta">
            <span>Trao đổi &amp; hướng dẫn</span>
            <span aria-hidden="true">·</span>
            <span className="max-w-lg truncate text-ink-soft" title={displayTitle.fullTitle}>{displayTitle.shortTitle}</span>
          </div>
          <h1 className="ui-canvas-header__title">{title}</h1>
          {description && <p className="mtg-header-desc">{description}</p>}
        </div>
        {action && <div className="ui-canvas-header__actions">{action}</div>}
      </header>
      <div className="space-y-5">
        {children}
      </div>
    </section>
  )
}
export function MeetingError({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="mtg-notice mtg-notice--error" role="alert"><p>{message}</p>{retry && <button type="button" className="mtg-button mtg-button--secondary" onClick={retry}>Tải lại</button>}</div>
}
export function MeetingLoading() {
  return <ListLoading label="Đang tải cuộc họp…" />
}
