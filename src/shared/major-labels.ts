const MAJOR_CODE_VI_LABELS: Record<string, string> = {
  SE: 'Kỹ thuật phần mềm',
  MKT: 'Marketing',
  DM: 'Digital Marketing',
  AI: 'Trí tuệ nhân tạo',
  GD: 'Thiết kế đồ họa',
  IS: 'Hệ thống thông tin',
  IA: 'An toàn thông tin',
  IB: 'Kinh doanh quốc tế',
  MC: 'Truyền thông đa phương tiện',
}

export function mapMajorCodeToVi(majorCode?: string | null): string | null {
  const normalized = majorCode?.trim().toUpperCase()
  if (!normalized) return null
  return MAJOR_CODE_VI_LABELS[normalized] ?? normalized
}

export function resolveMajorDisplayName(input?: {
  majorName?: string | null
  majorCode?: string | null
} | null): string | null {
  const explicit = input?.majorName?.trim()
  if (explicit) return explicit
  return mapMajorCodeToVi(input?.majorCode)
}
