export type BadgeTone = 'success' | 'warning' | 'neutral' | 'danger' | 'info'

export const badgeToneClass: Record<BadgeTone, string> = {
  success: 'border-status-success-border bg-status-success-bg text-status-success-text',
  warning: 'border-status-warning-border bg-status-warning-bg text-status-warning-text',
  danger: 'border-status-error-border bg-status-error-bg text-status-error-text',
  info: 'border-primary/30 bg-primary-subtle text-primary',
  neutral: 'border-hairline bg-canvas text-ink-soft',
}

/** Màu sắc trạng thái tiêu chí tham khảo. */
export function schemeStatusTone(status: string | null | undefined): BadgeTone {
  switch ((status ?? '').toUpperCase()) {
    case 'PUBLISHED': return 'success'
    case 'PROPOSED': return 'warning'
    case 'FROZEN': return 'info'
    case 'DRAFT':
    case 'RETIRED':
    case 'REVOKED': return 'neutral'
    default: return 'neutral'
  }
}

/** Màu sắc trạng thái chuẩn V5.2 (khớp hoàn toàn BE a8946af). */
export function v5StatusTone(status: string | null | undefined): BadgeTone {
  switch ((status ?? '').toUpperCase()) {
    case 'ELIGIBLE':
    case 'LOCKED':
    case 'CONFIRMED':
    case 'COMPLETE_SECTION':
    case 'APPROVED':
    case 'PASSED':
    case 'CLOSED':
    case 'CONFLICT_FREE':
    case 'PUBLISHED':
    case 'COMPLETED':
      return 'success'
    case 'PENDING_MENTOR_CHECK':
    case 'PENDING_SUPERVISOR_LOCK':
    case 'SECOND_DEFENSE':
    case 'NEEDS_REVIEW':
    case 'REVISION_REQUIRED':
    case 'PENDING':
    case 'HAS_CONFLICTS':
    case 'EXPIRED':
      return 'warning'
    case 'NOT_ELIGIBLE':
    case 'INELIGIBLE':
    case 'NOT_FOUND':
    case 'REJECTED':
    case 'FAILED':
    case 'QUARANTINED':
      return 'danger'
    case 'STAGE_REVIEW_SESSION':
    case 'OPEN':
    case 'EXPORTED':
    case 'ACTIVE':
      return 'info'
    case 'EXEMPT':
    case 'CLOSED_BY_OVERRIDE':
    case 'ARCHIVED':
    case 'DRAFT':
    default:
      return 'neutral'
  }
}
