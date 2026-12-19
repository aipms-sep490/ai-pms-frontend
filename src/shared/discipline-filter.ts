export type DisciplinePillKey = 'ALL' | 'CNTT' | 'MKT' | 'INTEGRATION'

export interface DisciplinePillOption {
  key: DisciplinePillKey
  label: string
}

export const DISCIPLINE_PILLS: readonly DisciplinePillOption[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'CNTT', label: 'CNTT' },
  { key: 'MKT', label: 'Marketing' },
  { key: 'INTEGRATION', label: 'Tích hợp' },
]

export interface MajorDescriptor {
  majorId?: number | null
  majorCode?: string | null
  majorName?: string | null
}

export function classifyMajorDiscipline(major?: MajorDescriptor | null): 'CNTT' | 'MKT' | null {
  if (!major) return null
  const code = (major.majorCode ?? '').trim().toUpperCase()
  const name = (major.majorName ?? '').trim()
  if (
    code === 'SE'
    || code === 'IT'
    || code === 'CNTT'
    || code === 'AI'
    || code === 'IS'
    || code === 'IA'
    || /công nghệ thông tin|kỹ thuật phần mềm|trí tuệ nhân tạo|hệ thống thông tin|an toàn thông tin/i.test(name)
  ) {
    return 'CNTT'
  }
  if (
    code === 'MKT'
    || code === 'DM'
    || code === 'MC'
    || code === 'IB'
    || /marketing|truyền thông|kinh doanh/i.test(name)
  ) {
    return 'MKT'
  }
  return null
}

export function classifyTextDiscipline(text: string): 'CNTT' | 'MKT' | 'INTEGRATION' {
  const normalized = text.toLowerCase()
  const hasMkt = /\b(mkt|dm|seo|gtm|branding|marketing|campaign|content)\b|tiếp thị|truyền thông|chiến dịch|thương hiệu|thị trường|khách hàng/i.test(normalized)
  const hasIt = /\b(se|it|cntt|srs|sdd|api|erd|backend|frontend|devops|qa|code|sql|docker|deploy|architecture)\b|kỹ thuật|phần mềm|mã nguồn|kiến trúc|cơ sở dữ liệu|hệ thống/i.test(normalized)
  const hasIntegration = /tích hợp|liên ngành|integration|cross-discipline|tổng hợp|bàn giao chung|hồ sơ chung/i.test(normalized)
  if (hasIntegration || (hasMkt && hasIt)) return 'INTEGRATION'
  if (hasMkt) return 'MKT'
  if (hasIt) return 'CNTT'
  return 'INTEGRATION'
}

export function resolveDefaultMentorDiscipline(
  majors?: readonly MajorDescriptor[] | null,
  mentorMajorId?: number | null,
  fallbackDescriptor?: MajorDescriptor | null,
): DisciplinePillKey {
  if (mentorMajorId != null && majors?.length) {
    const matched = majors.find(m => m.majorId != null && Number(m.majorId) === Number(mentorMajorId))
    const classified = classifyMajorDiscipline(matched)
    if (classified) return classified
  }
  const fromFallback = classifyMajorDiscipline(fallbackDescriptor)
  if (fromFallback) return fromFallback
  return 'ALL'
}

export function isInterdisciplinaryMajors(majors?: readonly MajorDescriptor[] | null): boolean {
  return (majors?.length ?? 0) > 1
}
