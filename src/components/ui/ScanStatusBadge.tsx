export function ScanStatusBadge({
  scanStatus,
  scanDetails,
}: {
  scanStatus?: string | null
  scanDetails?: string | null
}) {
  if (!scanStatus) return null
  const normalized = scanStatus.trim().toUpperCase()
  if (!normalized) return null

  if (normalized === 'READY' || normalized === 'CLEAN') {
    return (
      <span
        title={scanDetails || 'Tệp đã qua kiểm tra an toàn'}
        className="inline-flex items-center gap-1 rounded-full border border-status-success-border bg-status-success-bg px-2 py-0.5 text-xs font-semibold text-status-success-text"
      >
        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">verified_user</span>
        <span>An toàn</span>
      </span>
    )
  }

  if (normalized === 'QUARANTINED' || normalized === 'INFECTED') {
    return (
      <span
        title={scanDetails || 'Tệp bị cách ly do phát hiện rủi ro bảo mật'}
        className="inline-flex items-center gap-1 rounded-full border border-status-error-border bg-status-error-bg px-2 py-0.5 text-xs font-semibold text-status-error-text"
      >
        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">gpp_bad</span>
        <span>Bị cách ly</span>
      </span>
    )
  }

  if (normalized === 'SCANNING' || normalized === 'PENDING') {
    return (
      <span
        title={scanDetails || 'Hệ thống đang quét an toàn tệp'}
        className="inline-flex items-center gap-1 rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text"
      >
        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">shield</span>
        <span>Đang quét an toàn</span>
      </span>
    )
  }

  return (
    <span
      title={scanDetails || `Trạng thái quét: ${normalized}`}
      className="inline-flex items-center gap-1 rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text"
    >
      <span className="material-symbols-outlined text-[13px]" aria-hidden="true">gpp_maybe</span>
      <span>Chưa xác minh an toàn</span>
    </span>
  )
}
