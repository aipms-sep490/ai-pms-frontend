import { localizeProjectLabelName, localizeTaskCategory } from '../../services/api/project-labels.api'
import { humanizeDisciplineTag, splitTaskBracketCode } from '../../utils/projectDisplayTitle'

export function safeOwnString(record: Record<string, string>, key: string | null | undefined): string | undefined {
  if (!key) return undefined
  if (!Object.hasOwn(record, key)) return undefined
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

export function safeLocalizeTaskCategory(raw: string): string {
  const cleaned = raw.trim()
  if (!cleaned) return ''
  const disciplined = humanizeDisciplineTag(cleaned)
  if (typeof disciplined === 'string' && disciplined !== cleaned) return disciplined
  const localized = localizeTaskCategory(cleaned)
  if (typeof localized === 'string' && localized !== cleaned) return localized
  return cleaned
}

export function safeLocalizeProjectLabel(raw: string): string {
  const cleaned = raw.trim()
  if (!cleaned) return ''
  const disciplined = humanizeDisciplineTag(cleaned)
  if (typeof disciplined === 'string' && disciplined !== cleaned) return disciplined
  const localized = localizeProjectLabelName(cleaned)
  if (typeof localized === 'string' && localized !== cleaned) return localized
  return cleaned
}

export function humanizeTaskChip(raw: string): { label: string; tone: 'se' | 'mkt' | 'integration' | 'neutral' } {
  const cleaned = raw.trim()
  const disciplined = humanizeDisciplineTag(cleaned)
  let label = typeof disciplined === 'string' ? disciplined : cleaned
  if (label === cleaned) {
    const localizedCategory = safeLocalizeTaskCategory(cleaned)
    label = localizedCategory !== cleaned ? localizedCategory : safeLocalizeProjectLabel(cleaned)
  }
  const upper = cleaned.toUpperCase().replace(/[\s-]+/g, '_')
  if (
    upper === 'INTEGRATION' ||
    upper === 'INTERDISCIPLINARY' ||
    upper === 'COMMON' ||
    upper === 'SHARED' ||
    /liên ngành|tích hợp/i.test(label)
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
    /cntt|backend|frontend/i.test(label)
  ) {
    return { label, tone: 'se' }
  }
  if (
    upper === 'MKT' ||
    upper === 'MARKETING' ||
    upper === 'DIGITAL_MARKETING' ||
    /marketing|chiến dịch|nội dung/i.test(label)
  ) {
    return { label, tone: 'mkt' }
  }
  return { label, tone: 'neutral' }
}

export interface TaskDisplayIdentity {
  code: string | null
  title: string
}

/**
 * Resolves task display code & clean title while respecting persisted backend `taskCode` authority:
 * - In `'sprint'` mode: `persistedCode` is always authoritative; a leading `[CODE]` bracket is only
 *   stripped from the title when it matches `persistedCode` or when `persistedCode` is absent.
 * - In `'board'` mode (Kanban/List/Detail): extracts structured issue keys like `[GB-M3-30]` cleanly,
 *   while preserving non-code tags like `[FE]` when a distinct persisted `taskCode` (e.g. `TASK-42`) exists.
 */
export function resolveTaskDisplayIdentity(
  rawTitle: string | null | undefined,
  persistedCode?: string | null,
  mode: 'board' | 'sprint' = 'board',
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

  if (mode === 'sprint') {
    if (normalizedPersisted) {
      return {
        code: normalizedPersisted,
        title: matchesPersisted ? parsed.title : normalizedTitle,
      }
    }
    return { code: parsed.code, title: parsed.title }
  }

  const looksLikeStructuredKey = Boolean(parsed.code && /\d/.test(parsed.code))
  if (matchesPersisted || looksLikeStructuredKey || !normalizedPersisted) {
    return { code: parsed.code, title: parsed.title }
  }

  return { code: normalizedPersisted, title: normalizedTitle }
}
