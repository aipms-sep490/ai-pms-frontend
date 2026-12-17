/**
 * Clean display-name helpers for real-world academic project titles, task prefixes,
 * and backend enum labels so long database titles never bloat UI headers or cards.
 */

export interface SplitProjectTitle {
  /** Concise primary display title (e.g. "GreenBite"). */
  shortTitle: string
  /** Optional descriptive remainder after ":" / "—" / " - ", or null if title is already short. */
  subtitle: string | null
  /** Full original normalized title (used for tooltips and accessible labels). */
  fullTitle: string
}

const TITLE_SEPARATOR = /^([^:—–-]{2,42}?)\s*(?::|—|–|\s-\s)\s*(.+)$/

export function splitProjectDisplayTitle(rawTitle: string | null | undefined, fallback = 'Đồ án tốt nghiệp'): SplitProjectTitle {
  const fullTitle = (rawTitle ?? '').replace(/\s+/g, ' ').trim()
  if (!fullTitle) {
    return { shortTitle: fallback, subtitle: null, fullTitle: fallback }
  }
  const match = fullTitle.match(TITLE_SEPARATOR)
  if (match) {
    const prefix = match[1].trim()
    const rest = match[2].trim()
    if (prefix.length >= 2 && rest.length >= 6) {
      return { shortTitle: prefix, subtitle: rest, fullTitle }
    }
  }
  return { shortTitle: fullTitle, subtitle: null, fullTitle }
}

/**
 * Extracts a leading bracketed task code like "[GB-M3-30] Nghiệm thu..."
 * so cards render a crisp mono key chip separately from clean Vietnamese prose.
 */
export function splitTaskBracketCode(rawTitle: string | null | undefined, fallbackCode?: string | null): {
  code: string | null
  title: string
} {
  const normalized = (rawTitle ?? '').replace(/\s+/g, ' ').trim()
  const match = normalized.match(/^\[([A-Za-z0-9][A-Za-z0-9._-]{1,22})\]\s*(.+)$/)
  if (match) {
    return { code: match[1].toUpperCase(), title: match[2].trim() }
  }
  return {
    code: fallbackCode?.trim() || null,
    title: normalized,
  }
}

const DISCIPLINE_LABELS: Record<string, string> = {
  INTEGRATION: 'Liên ngành',
  INTERDISCIPLINARY: 'Liên ngành',
  SHARED: 'Phạm vi chung',
  COMMON: 'Phạm vi chung',
  PROJECT: 'Cả đồ án',
  PROJECT_WIDE: 'Cả đồ án',
  ALL: 'Cả đồ án',
  SE: 'CNTT',
  SOFTWARE_ENGINEERING: 'CNTT',
  IT: 'CNTT',
  MKT: 'Marketing',
  MARKETING: 'Marketing',
  DIGITAL_MARKETING: 'Marketing',
  UIUX: 'Thiết kế UI/UX',
  DESIGN: 'Thiết kế',
  AI: 'Trí tuệ nhân tạo',
  QA: 'Kiểm thử',
  IS: 'Hệ thống thông tin',
  IB: 'Kinh doanh quốc tế',
  BA: 'Quản trị kinh doanh',
  DELIVERY: 'Bàn giao',
  DELIVERABLE: 'Hạng mục bàn giao',
  FILE: 'Tệp tài liệu',
  DOCUMENT: 'Tài liệu',
  EVIDENCE: 'Minh chứng',
  REPORT: 'Báo cáo',
  MEETING: 'Biên bản họp',
  PRIMARY: 'Ngành chính',
  SUPPORTING: 'Ngành phối hợp',
}

export function humanizeDisciplineTag(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim()
  if (!cleaned) return ''
  const upper = cleaned.toUpperCase().replace(/[\s-]+/g, '_')
  if (DISCIPLINE_LABELS[upper]) return DISCIPLINE_LABELS[upper]
  return cleaned
}
