import type { AssistantDraft, AssistantReportDraft, AssistantTaskDraft } from './academic-ai-api'

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const text = (value: unknown, max = 4000) => typeof value === 'string' ? value.trim().slice(0, max) : ''
const day = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? value : ''
const parseTaskDueAt = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(raw) && Number.isFinite(Date.parse(raw))) {
    return raw
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(raw)) {
    const withTz = `${raw}+07:00`
    return Number.isFinite(Date.parse(withTz)) ? new Date(withTz).toISOString() : null
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const withTz = `${raw}T23:59:00+07:00`
    return Number.isFinite(Date.parse(withTz)) ? new Date(withTz).toISOString() : null
  }
  return null
}

export function readActionDraft(value: unknown, projectId: number, kind: AssistantDraft['kind']): AssistantDraft | undefined {
  const d = object(value)
  if (d.kind !== kind || d.projectId !== projectId || typeof d.title !== 'string' || !d.title.trim() || typeof d.description !== 'string') return undefined
  const t = object(d.task), r = object(d.report)
  const rawPriority = typeof t.priority === 'string' ? t.priority.trim().toUpperCase() : ''
  const task: AssistantTaskDraft = {
    dueAt: parseTaskDueAt(t.dueAt),
    priority: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(rawPriority) ? rawPriority : null,
    milestoneTitle: text(t.milestoneTitle, 255), primaryMajorName: text(t.primaryMajorName, 255),
    assigneeNames: Array.isArray(t.assigneeNames) ? t.assigneeNames.filter((n): n is string => typeof n === 'string').slice(0, 30).map(n => n.trim().slice(0, 255)) : [],
  }
  const report: AssistantReportDraft = { periodStart: day(r.periodStart), periodEnd: day(r.periodEnd), completedWork: text(r.completedWork), inProgressWork: text(r.inProgressWork), blockers: text(r.blockers), risks: text(r.risks), nextActions: text(r.nextActions), plannedWork: text(r.plannedWork) }
  if (!report.periodStart || !report.periodEnd || report.periodEnd < report.periodStart) report.periodStart = report.periodEnd = ''
  return { kind, title: text(d.title, 255), description: text(d.description), task, report }
}

function normalizeLabel(value: string): string {
  return value
    .normalize('NFC')
    .replaceAll('【', '[').replaceAll('】', ']')
    .replaceAll('［', '[').replaceAll('］', ']')
    .replaceAll('（', '(').replaceAll('）', ')')
    .replaceAll('：', ':')
    .replace(/[—–]/g, '-')
    .replace(/\](\S)/g, '] $1')
    .replace(/(\S)\[/g, '$1 [')
    .replace(/\s*:\s*/g, ': ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('vi')
}

function stripBrackets(value: string): string {
  return normalizeLabel(value)
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripDiacritics(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd')
    .replaceAll('Đ', 'd')
}

// Only a unique match within the current authorized options can preselect an entity.
// Normalizes fullwidth brackets/punctuation (e.g. "【TEST】Marketing" ↔ "[TEST] Marketing")
// and falls back progressively while strictly enforcing uniqueness (matches.length === 1).
export function uniqueNameMatch<T>(
  items: T[],
  name: string | null | undefined,
  label: (item: T) => string,
  aliases?: (item: T) => Array<string | null | undefined>,
): T | undefined {
  if (!name?.trim() || items.length === 0) return undefined
  const target = normalizeLabel(name)
  if (!target) return undefined

  const candidateStrings = (item: T) => [label(item), ...(aliases?.(item) ?? [])].filter((v): v is string => Boolean(v?.trim()))

  // 1. Exact normalized match (handles fullwidth brackets, dashes, spacing)
  const exact = items.filter(item => candidateStrings(item).some(s => normalizeLabel(s) === target))
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return undefined

  // 2. Stripped-bracket exact match (e.g. "Marketing" ↔ "[TEST] Marketing" or "Trần Thảo Vy (MKT)" ↔ "Trần Thảo Vy")
  const strippedTarget = stripBrackets(name)
  if (strippedTarget) {
    const stripped = items.filter(item => candidateStrings(item).some(s => stripBrackets(s) === strippedTarget))
    if (stripped.length === 1) return stripped[0]
    if (stripped.length > 1) return undefined
  }

  // 3. Diacritic-insensitive exact match on normalized / stripped label
  const asciiTarget = stripDiacritics(strippedTarget || target)
  if (asciiTarget) {
    const ascii = items.filter(item => candidateStrings(item).some(s => stripDiacritics(stripBrackets(s) || normalizeLabel(s)) === asciiTarget))
    if (ascii.length === 1) return ascii[0]
    if (ascii.length > 1) return undefined
  }

  // 4. Unique substring containment (only when query has meaningful length >= 3)
  if (asciiTarget.length >= 3) {
    const partial = items.filter(item => candidateStrings(item).some(s => {
      const candidate = stripDiacritics(stripBrackets(s) || normalizeLabel(s))
      return candidate.length >= 3 && (candidate.includes(asciiTarget) || asciiTarget.includes(candidate))
    }))
    if (partial.length === 1) return partial[0]
  }

  return undefined
}
