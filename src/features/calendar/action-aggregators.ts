import type { BadgeTone } from '../../components/ui/status-badge-tone'
import type { ActionAggregatorItem, ActionAggregatorKind } from './action-aggregators-api'
import type { AttentionItem } from './calendar-types'

const kinds: Record<ActionAggregatorKind, { label: string; icon: string }> = {
  TASK: { label: 'Công việc', icon: 'checklist' },
  MILESTONE: { label: 'Mốc đồ án', icon: 'flag' },
  REVIEW_GATE: { label: 'Phiên đánh giá Chặng', icon: 'flag_circle' },
  PROGRESS_REPORT: { label: 'Báo cáo tiến độ', icon: 'assignment' },
  PROGRESS_REVIEW: { label: 'Phản hồi báo cáo', icon: 'rate_review' },
  MEETING_SIGN_OFF: { label: 'Xác nhận biên bản', icon: 'event_note' },
  REVIEWER_ASSIGNMENT: { label: 'Phân công phản biện Chặng', icon: 'assignment_ind' },
  SUPERVISOR_REQUEST: { label: 'Đề nghị hướng dẫn', icon: 'school' },
  APPEAL: { label: 'Phúc khảo', icon: 'feedback' },
  EVALUATION_ASSIGNMENT: { label: 'Phân công đánh giá', icon: 'grading' },
  TASK_BLOCKED_48H: { label: 'Công việc bị chặn > 48h', icon: 'warning' },
  FINAL_LOCK_APPROVAL: { label: 'Xác nhận phiên bản cuối', icon: 'verified' },
  FINAL_MENTOR_CHECK: { label: 'Kiểm tra chuyên ngành bản cuối', icon: 'fact_check' },
  GATE_REVIEW_ASSIGNMENT: { label: 'Phản biện Chặng (1–3)', icon: 'fact_check' },
  DEFENSE_COMMITTEE: { label: 'Hội đồng bảo vệ', icon: 'groups' },
  DOCUMENT_ANNOTATION: { label: 'Góp ý trên tài liệu', icon: 'border_color' },
  DOCUMENT_ANNOTATION_OPEN: { label: 'Góp ý tài liệu cần sửa', icon: 'border_color' },
  ANNOTATION_REVISION_READY: { label: 'Kiểm tra tài liệu đã sửa', icon: 'fact_check' },
  SUPERVISOR_BROADCAST: { label: 'Mốc kiểm tra chung', icon: 'campaign' },
  SUPERVISOR_BROADCAST_PENDING: { label: 'Mốc kiểm tra cần phản hồi', icon: 'campaign' },
  PROJECT_ACTION_ITEM: { label: 'Đầu việc cần theo dõi', icon: 'assignment_ind' },
  ACTION_ITEM_OPEN: { label: 'Đầu việc cần hoàn tất', icon: 'assignment_ind' },
  BROADCAST_VERIFY: { label: 'Xác nhận mốc kiểm tra', icon: 'verified' },
  BROADCAST_SUBMISSION_REVIEW: { label: 'Duyệt phản hồi mốc kiểm tra', icon: 'verified' },
}

/** A leading slash alone is insufficient: //host and /\\host are external navigations. */
export function safeInternalDeepLink(link: string | null | undefined): string | null {
  if (!link?.startsWith('/') || link.startsWith('//')) return null
  try {
    const decoded = decodeURIComponent(link)
    const hasControl = [...decoded].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
    if (decoded.startsWith('//') || decoded.includes('\\') || /\s/.test(decoded) || hasControl) return null
    return new URL(link, 'https://ai-pms.invalid').origin === 'https://ai-pms.invalid' ? link : null
  } catch { return null }
}

export function aggregatorAttention(item: ActionAggregatorItem): AttentionItem {
  const meta = Object.hasOwn(kinds, item.kind) ? kinds[item.kind as ActionAggregatorKind] : null
  const tone: BadgeTone = meta ? item.severity === 'HIGH' ? 'warning' : 'neutral' : 'neutral'
  const isWeeklyFocus = Boolean(item.isWeeklyFocus)
  return {
    code: item.kind, source: 'PROJECT', sourceId: item.id, title: item.title,
    description: meta?.label ?? 'Mục cần chú ý chưa xác định loại',
    icon: meta?.icon ?? 'info', tone, severity: item.severity,
    isWeeklyFocus: isWeeklyFocus || undefined,
    dueAt: item.dueAt ?? undefined, status: item.status,
    presentationPriority: item.severity === 'HIGH' ? (isWeeklyFocus ? 5 : 10) : (isWeeklyFocus ? 15 : 20),
    deepLink: safeInternalDeepLink(item.deepLink),
  }
}
