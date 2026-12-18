import { localizeProjectLabelName, localizeTaskCategory } from '../../services/api/project-labels.api'
import { humanizeDisciplineTag, splitTaskBracketCode } from '../../utils/projectDisplayTitle'

export function safeOwnString(record: Record<string, string>, key: string | null | undefined): string | undefined {
  if (!key) return undefined
  if (!Object.hasOwn(record, key)) return undefined
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

const TASK_TAG_VI_MAP: Record<string, string> = {
  'pilot-data': 'Dữ liệu thử nghiệm',
  'priority-review': 'Ưu tiên rà soát',
  'g1-ready': 'Sẵn sàng Chặng 1',
  'g2-ready': 'Sẵn sàng Chặng 2',
  'g3-ready': 'Sẵn sàng Chặng 3',
  'gate-1': 'Chặng 1',
  'gate-2': 'Chặng 2',
  'gate-3': 'Chặng 3',
  g1: 'Chặng 1',
  g2: 'Chặng 2',
  g3: 'Chặng 3',
  'cold-submission': 'Hồ sơ nộp cuối',
  'final-submission': 'Bàn giao cuối kỳ',
  'defense-ready': 'Sẵn sàng bảo vệ',
  'review-needed': 'Cần rà soát',
  'needs-review': 'Cần rà soát',
  hotfix: 'Sửa lỗi gấp',
  'hotfix-g1': 'Sửa gấp Chặng 1',
  'hotfix-g2': 'Sửa gấp Chặng 2',
  'hotfix-g3': 'Sửa gấp Chặng 3',
  blocker: 'Đang vướng mắc',
  blocked: 'Đang vướng mắc',
  api: 'Tích hợp API',
  'api-integration': 'Tích hợp API',
  database: 'Cơ sở dữ liệu',
  db: 'Cơ sở dữ liệu',
  ui: 'Thiết kế giao diện',
  ux: 'Trải nghiệm người dùng',
  'ui-ux': 'Thiết kế UI/UX',
  uiux: 'Thiết kế UI/UX',
  qa: 'Kiểm thử chất lượng',
  'qa-check': 'Kiểm thử chất lượng',
  test: 'Kiểm thử',
  docs: 'Tài liệu',
  doc: 'Tài liệu',
  report: 'Báo cáo',
  deploy: 'Triển khai hệ thống',
  deployment: 'Triển khai hệ thống',
  performance: 'Tối ưu hiệu năng',
  perf: 'Tối ưu hiệu năng',
  milestone: 'Mốc đồ án',
  demo: 'Trình diễn sản phẩm',
  pitch: 'Thuyết trình sản phẩm',
  survey: 'Khảo sát thực tế',
  'research-data': 'Dữ liệu nghiên cứu',
  campaign: 'Chiến dịch truyền thông',
  seo: 'Tối ưu tìm kiếm',
  social: 'Mạng xã hội',
  media: 'Truyền thông số',
  handoff: 'Chuyển giao liên ngành',
  'core-gate': 'Công việc lõi Chặng',
  core: 'Công việc lõi',
  'sprint-carryover': 'Chuyển từ đợt trước',
  carryover: 'Chuyển từ đợt trước',
  'system-core': 'Nhãn lõi hệ thống',
  'project-wide': 'Chung toàn nhóm',
  project: 'Chung toàn nhóm',
  all: 'Chung toàn nhóm',
}

function replaceObscureScopePhrase(text: string): string {
  return text === 'Cả đồ án' ? 'Chung toàn nhóm' : text
}

function normalizeTagLookupKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[_\s]+/g, '-')
}

export function safeLocalizeTaskCategory(raw: string): string {
  const cleaned = raw.trim()
  if (!cleaned) return ''
  const customTag = safeOwnString(TASK_TAG_VI_MAP, normalizeTagLookupKey(cleaned))
  if (customTag) return customTag
  const disciplined = humanizeDisciplineTag(cleaned)
  if (typeof disciplined === 'string' && disciplined !== cleaned) return replaceObscureScopePhrase(disciplined)
  const localized = localizeTaskCategory(cleaned)
  if (typeof localized === 'string' && localized !== cleaned) return replaceObscureScopePhrase(localized)
  return replaceObscureScopePhrase(cleaned)
}

export function safeLocalizeProjectLabel(raw: string): string {
  const cleaned = raw.trim()
  if (!cleaned) return ''
  const customTag = safeOwnString(TASK_TAG_VI_MAP, normalizeTagLookupKey(cleaned))
  if (customTag) return customTag
  const disciplined = humanizeDisciplineTag(cleaned)
  if (typeof disciplined === 'string' && disciplined !== cleaned) return replaceObscureScopePhrase(disciplined)
  const localized = localizeProjectLabelName(cleaned)
  if (typeof localized === 'string' && localized !== cleaned) return replaceObscureScopePhrase(localized)
  return replaceObscureScopePhrase(cleaned)
}

export function humanizeTaskChip(raw: string): { label: string; tone: 'se' | 'mkt' | 'integration' | 'neutral' } {
  const cleaned = raw.trim()
  const lookupKey = normalizeTagLookupKey(cleaned)
  const customTag = safeOwnString(TASK_TAG_VI_MAP, lookupKey)
  const disciplined = customTag ? cleaned : humanizeDisciplineTag(cleaned)
  let label = customTag ?? (typeof disciplined === 'string' ? replaceObscureScopePhrase(disciplined) : cleaned)
  if (!customTag && label === cleaned) {
    const localizedCategory = safeLocalizeTaskCategory(cleaned)
    label = localizedCategory !== cleaned ? localizedCategory : safeLocalizeProjectLabel(cleaned)
  }
  const upper = cleaned.toUpperCase().replace(/[\s-]+/g, '_')
  if (
    upper === 'INTEGRATION' ||
    upper === 'INTERDISCIPLINARY' ||
    upper === 'COMMON' ||
    upper === 'SHARED' ||
    upper === 'G1_READY' ||
    upper === 'G2_READY' ||
    upper === 'G3_READY' ||
    upper === 'DEFENSE_READY' ||
    /liên ngành|tích hợp|sẵn sàng chặng|sẵn sàng bảo vệ/i.test(label)
  ) {
    return { label: upper === 'INTEGRATION' ? 'Liên ngành' : label, tone: 'integration' }
  }
  if (
    upper === 'SE' ||
    upper === 'IT' ||
    upper === 'CNTT' ||
    upper === 'SOFTWARE_ENGINEERING' ||
    upper === 'BACKEND' ||
    upper === 'FRONTEND' ||
    upper === 'API' ||
    upper === 'API_INTEGRATION' ||
    upper === 'DATABASE' ||
    upper === 'DB' ||
    /cntt|backend|frontend|tích hợp api|cơ sở dữ liệu/i.test(label)
  ) {
    return { label, tone: 'se' }
  }
  if (
    upper === 'MKT' ||
    upper === 'MARKETING' ||
    upper === 'DIGITAL_MARKETING' ||
    upper === 'CAMPAIGN' ||
    upper === 'SEO' ||
    upper === 'SOCIAL' ||
    upper === 'MEDIA' ||
    /marketing|chiến dịch|nội dung|truyền thông/i.test(label)
  ) {
    return { label, tone: 'mkt' }
  }
  return { label, tone: 'neutral' }
}

const SUB_STATUS_OVERRIDES: Record<string, string> = {
  'Đã mở PR': 'Đã mở yêu cầu hợp nhất',
  'Đã merge/deploy': 'Đã hợp nhất và triển khai',
  'Chờ Mentor duyệt': 'Chờ Cố vấn duyệt',
}

/**
 * Strips trailing raw English enum suffixes like "(CODING)" or "(WAITING_FOR_MKT)"
 * from taxonomy dropdowns and read-only displays so no raw enums leak to users.
 */
export function cleanTaxonomyOptionLabel(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  const withoutEnum = cleaned.replace(/\s*\([A-Z][A-Z0-9_]{2,}\)\s*$/u, '').trim()
  return safeOwnString(SUB_STATUS_OVERRIDES, withoutEnum) ?? withoutEnum
}

/**
 * Formats raw backend sprint names (e.g. "Sprint 9: Hoàn thiện sản phẩm và G3")
 * into natural Vietnamese ("Đợt 9: Hoàn thiện sản phẩm và Chặng 3").
 */
export function formatSprintDisplayName(rawName: string | null | undefined): string {
  const normalized = (rawName ?? '').replace(/\s+/g, ' ').trim()
  if (!normalized) return 'Đợt thực hiện'
  return normalized
    .replace(/^sprint\b/i, 'Đợt')
    .replace(/(^|[\s(\-—–:,/])G([1-4])\b/g, '$1Chặng $2')
}

export function formatVnShortDate(iso?: string | null): string {
  if (!iso) return '—'
  const datePart = iso.slice(0, 10)
  const isoMatch = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
}

export function formatVnDayMonth(iso?: string | null): string {
  if (!iso) return '—'
  const datePart = iso.slice(0, 10)
  const isoMatch = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}`
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit' }).format(date)
}

export interface TaskDisplayIdentity {
  code: string | null
  title: string
}

/**
 * Resolves task display code & clean title consistently across ALL 4 task views
 * (Bảng, Danh sách, Trạng thái, Đợt thực hiện) as well as Task Detail:
 * - Extracts structured issue keys like `[GB-M3-30]` over noisy auto-generated `TASK-68178` codes.
 * - Preserves non-code bracket tags like `[FE]` inside the title when a persisted `taskCode` (e.g. `TASK-42`) exists.
 */
export function resolveTaskDisplayIdentity(
  rawTitle: string | null | undefined,
  persistedCode?: string | null,
  _mode: 'board' | 'sprint' = 'board',
): TaskDisplayIdentity {
  const normalizedTitle = (rawTitle ?? '').replace(/\s+/g, ' ').trim()
  const normalizedPersisted = persistedCode?.trim() || null
  const parsed = splitTaskBracketCode(normalizedTitle, normalizedPersisted)
  const bracketExtracted = Boolean(parsed.code && parsed.title !== normalizedTitle)

  if (!bracketExtracted) {
    return { code: normalizedPersisted, title: normalizedTitle }
  }

  const matchesPersisted = Boolean(
    normalizedPersisted && parsed.code && parsed.code.toUpperCase() === normalizedPersisted.toUpperCase(),
  )

  const looksLikeStructuredKey = Boolean(parsed.code && /\d/.test(parsed.code))
  if (matchesPersisted || looksLikeStructuredKey || !normalizedPersisted) {
    return { code: parsed.code, title: parsed.title }
  }

  return { code: normalizedPersisted, title: normalizedTitle }
}
