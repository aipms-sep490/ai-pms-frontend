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
        title="Tệp đã qua kiểm tra an toàn và hợp lệ"
        className="inline-flex h-fit items-center gap-1 self-start rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-status-success-text"
      >
        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">verified_user</span>
        <span>Hợp lệ</span>
      </span>
    )
  }

  if (normalized === 'QUARANTINED' || normalized === 'INFECTED') {
    return (
      <span
        title={scanDetails ? 'Tệp phát hiện cảnh báo bảo mật, không thể sử dụng' : 'Tệp bị tạm giữ do cảnh báo bảo mật'}
        className="inline-flex h-fit items-center gap-1 self-start rounded-full border border-status-error-border bg-status-error-bg px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-status-error-text"
      >
        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">gpp_bad</span>
        <span>Cảnh báo bảo mật</span>
      </span>
    )
  }

  if (normalized === 'SCANNING' || normalized === 'PENDING') {
    return (
      <span
        title="Hệ thống đang kiểm tra an toàn tệp"
        className="inline-flex h-fit items-center gap-1 self-start rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-status-warning-text"
      >
        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">shield</span>
        <span>Đang kiểm tra tệp</span>
      </span>
    )
  }

  return (
    <span
      title="Tệp chưa hoàn tất kiểm tra an toàn"
      className="inline-flex h-fit items-center gap-1 self-start rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-status-warning-text"
    >
      <span className="material-symbols-outlined text-[13px]" aria-hidden="true">gpp_maybe</span>
      <span>Cần kiểm tra tệp</span>
    </span>
  )
}
