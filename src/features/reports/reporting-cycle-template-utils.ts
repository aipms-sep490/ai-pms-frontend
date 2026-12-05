import type { ReportingCycleTemplateView } from '../../services/api/progress-reports.api'

export const REPORTING_WEEKDAY_OPTIONS: ReadonlyArray<{ value: number; shortLabel: string; label: string }> = [
  { value: 1, shortLabel: 'T2', label: 'Thứ 2' },
  { value: 2, shortLabel: 'T3', label: 'Thứ 3' },
  { value: 3, shortLabel: 'T4', label: 'Thứ 4' },
  { value: 4, shortLabel: 'T5', label: 'Thứ 5' },
  { value: 5, shortLabel: 'T6', label: 'Thứ 6' },
  { value: 6, shortLabel: 'T7', label: 'Thứ 7' },
  { value: 0, shortLabel: 'CN', label: 'Chủ nhật' },
]

export function formatReportingWeekday(dayOfWeek: number | null | undefined): string {
  if (dayOfWeek === null || dayOfWeek === undefined) return 'Theo ngày bắt đầu đợt'
  return REPORTING_WEEKDAY_OPTIONS.find((item) => item.value === dayOfWeek)?.label ?? 'Thứ 7'
}

export function formatReportingCadence(cadence: string): string {
  if (cadence === 'BIWEEKLY') return '2 tuần / lần'
  if (cadence === 'MONTHLY') return 'Hàng tháng'
  return 'Hàng tuần'
}

export function describeReportingTemplate(template: ReportingCycleTemplateView['template']): string {
  if (!template) return 'Chưa thiết lập mẫu chung'
  const cadenceLabel = formatReportingCadence(template.cadence)
  if (template.cadence === 'MONTHLY') {
    return `${cadenceLabel} · Cuối tháng lúc ${template.deadlineTimeVn}`
  }
  const dayLabel = formatReportingWeekday(template.reportDayOfWeek)
  return `${cadenceLabel} · ${dayLabel} lúc ${template.deadlineTimeVn}`
}
