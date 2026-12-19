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
  SHARED: 'Chung toàn nhóm',
  COMMON: 'Chung toàn nhóm',
  PROJECT: 'Chung toàn nhóm',
  PROJECT_WIDE: 'Chung toàn nhóm',
  ALL: 'Chung toàn nhóm',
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

const DEFAULT_GATE_TITLES: Record<string, string> = {
  G1: 'Khởi tạo & Đề cương',
  G2: 'Hiện thực & Thử nghiệm',
  G3: 'Tiền bảo vệ & Kiểm định',
}

/**
 * Replaces raw English database titles like "Review Gate 1" / "Gate 3" with natural
 * Vietnamese academic stage titles suitable for capstone defense presentations.
 */
export function formatGateDisplayTitle(code: string | null | undefined, rawTitle: string | null | undefined): string {
  const normalizedCode = (code ?? '').trim().toUpperCase()
  const cleaned = (rawTitle ?? '').replace(/\s+/g, ' ').trim()
  const fallback = DEFAULT_GATE_TITLES[normalizedCode] || (normalizedCode ? `Thẩm định ${normalizedCode.replace(/^G/i, 'Chặng ')}` : 'Thẩm định Chặng')

  if (!cleaned) return fallback

  // Pure "Review Gate 1" / "Gate 2" / "Review Gate 3" with no extra Vietnamese description
  if (/^(?:review\s*gate|gate)\s*\d*$/i.test(cleaned)) {
    return fallback
  }

  // Strip leading English prefix "Review Gate 1:" / "Review Gate 2 —" while keeping the Vietnamese subtitle
  const stripped = cleaned.replace(/^(?:review\s*gate|gate)\s*\d*\s*(?:[:—–·-]\s*)?/i, '').trim()
  if (stripped && stripped !== cleaned) {
    return stripped
  }

  return cleaned.replace(/\bReview\s+Gate\b/gi, 'Thẩm định Chặng')
}

const TRIVIAL_DECISION_NOTES = new Set([
  'dat',
  'dat yeu cau',
  'tot',
  'ok',
  'oke',
  'okay',
  'good',
  'pass',
  'passed',
  'accept',
  'accepted',
  'approved',
  'chap thuan',
  'da duyet',
  'dong y',
])

/**
 * Suppresses redundant 1-word decision echoes ("đạt", "dạt", "Đạt", "ok", "tốt") or single-char placeholder
 * notes ("1", ".") so reviewer verdict chips never display awkward duplicates like
 * "Chấp thuận · dạt" or "Đã duyệt · Đạt". Also capitalizes the leading character of substantive notes.
 */
export function normalizeSubstantiveNote(rawNote: string | null | undefined): string | null {
  const cleaned = (rawNote ?? '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  // Ignore trivial 1–2 char placeholder strings like "1", ".", "-"
  if (cleaned.length <= 2 && /^[\d.,\-_!?]+$/.test(cleaned)) return null
  const normalized = cleaned
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.!?,;]+$/g, '')
    .trim()
  if (TRIVIAL_DECISION_NOTES.has(normalized)) return null
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}
