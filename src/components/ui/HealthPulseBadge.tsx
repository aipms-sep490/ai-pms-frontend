import { StatusBadge } from './StatusBadge'

export interface HealthPulseSignals {
  evidenceReadyPercent?: number | null
  totalMandatoryGateRequirements?: number
  blockedOver48hCount?: number
  weeklyReportsLast14Days?: number
  interdisciplinaryBalanceRatio?: number | null
}

interface HealthPulseBadgeProps {
  healthPulseStatus?: string | null
  riskLevel?: string | null
  signals?: HealthPulseSignals | null
}

function resolveStatus(healthPulseStatus?: string | null, riskLevel?: string | null): 'GREEN' | 'YELLOW' | 'RED' | 'INSUFFICIENT_DATA' {
  const pulse = healthPulseStatus?.trim().toUpperCase()
  if (pulse === 'GREEN' || pulse === 'YELLOW' || pulse === 'RED' || pulse === 'INSUFFICIENT_DATA') return pulse
  const risk = riskLevel?.trim().toUpperCase()
  if (risk === 'LOW') return 'GREEN'
  if (risk === 'MEDIUM') return 'YELLOW'
  if (risk === 'HIGH' || risk === 'CRITICAL') return 'RED'
  return 'INSUFFICIENT_DATA'
}

export function HealthPulseBadge({ healthPulseStatus, riskLevel, signals }: HealthPulseBadgeProps) {
  const status = resolveStatus(healthPulseStatus, riskLevel)
  const meta = status === 'GREEN'
    ? { tone: 'success' as const, label: 'Sức khỏe: Ổn định' }
    : status === 'YELLOW'
    ? { tone: 'warning' as const, label: 'Sức khỏe: Cần theo dõi' }
    : status === 'RED'
    ? { tone: 'danger' as const, label: 'Sức khỏe: Nguy cơ cao' }
    : { tone: 'neutral' as const, label: 'Sức khỏe: Chưa đủ dữ liệu' }

  const tooltip = signals
    ? [
        `Minh chứng Chặng sẵn sàng: ${signals.evidenceReadyPercent != null ? `${signals.evidenceReadyPercent}%` : 'Chưa có'} (${signals.totalMandatoryGateRequirements ?? 0} bắt buộc)`,
        `Công việc vướng mắc > 48 giờ: ${signals.blockedOver48hCount ?? 0}`,
        `Báo cáo tuần (14 ngày): ${signals.weeklyReportsLast14Days ?? 0}`,
        signals.interdisciplinaryBalanceRatio != null ? `Cân bằng CNTT/Marketing: ${signals.interdisciplinaryBalanceRatio}` : null,
      ].filter(Boolean).join(' · ')
    : 'Chỉ số sức khỏe đồ án (4 tín hiệu: Minh chứng Chặng sẵn sàng, Công việc vướng mắc > 48 giờ, Báo cáo 14 ngày, Cân bằng CNTT/Marketing).'

  return (
    <span title={tooltip} className="inline-flex items-center">
      <StatusBadge status={status} tone={meta.tone} label={meta.label} />
    </span>
  )
}
