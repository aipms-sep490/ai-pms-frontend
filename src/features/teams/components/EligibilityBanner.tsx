import { useState } from 'react'
import type { TeamEligibilityDto } from '../../../types/backend'
import { localizeEligibilityReason } from '../utils/eligibility-localization'

interface EligibilityBannerProps {
  eligibility?: TeamEligibilityDto | null
  majorNames?: Record<number, string>
  onRefresh: () => Promise<void>
}

export function EligibilityBanner({ eligibility, majorNames = {}, onRefresh }: EligibilityBannerProps) {
  const [isRefreshing, setIsRefreshing] = useState(false)

  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      await onRefresh()
    } finally {
      setIsRefreshing(false)
    }
  }

  const canRegister = eligibility?.canRegister ?? false
  const reasons = eligibility?.reasons ?? []

  if (canRegister) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-4 text-ink shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-status-success-border bg-status-success-bg text-status-success-text">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">verified</span>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-ink">
              Nhóm đã đủ điều kiện đăng ký đồ án
            </h4>
            <p className="text-xs text-ink-soft">
              Các tiêu chuẩn về sĩ số, cơ cấu chuyên ngành và tư cách thành viên đều đạt yêu cầu.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-50"
        >
          <span className={`material-symbols-outlined text-[16px] ${isRefreshing ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true">
            refresh
          </span>
          {isRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra lại'}
        </button>
      </div>
    )
  }

  return (
    <div className="bg-status-warning-bg border border-status-warning-border rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-4 sm:flex-nowrap">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-status-warning-bg text-status-warning-text flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">warning</span>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-status-warning-text">
              Nhóm chưa đủ điều kiện đăng ký đề tài ({reasons.length} tiêu chí chưa đạt)
            </h4>
            <p className="text-xs text-status-warning-text">
              Cần khắc phục các vấn đề bên dưới trước khi Trưởng nhóm có thể nộp đề cương sơ bộ.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-status-warning-border bg-card px-3.5 py-2 text-xs font-semibold text-status-warning-text transition-colors hover:bg-canvas disabled:opacity-50"
        >
          <span className={`material-symbols-outlined text-[16px] ${isRefreshing ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true">
            refresh
          </span>
          {isRefreshing ? 'Đang thẩm định...' : 'Thẩm định lại'}
        </button>
      </div>

      <div className="mt-1 grid grid-cols-1 items-stretch gap-2 md:grid-cols-2">
        {reasons.map((reason) => {
          const localized = localizeEligibilityReason(reason, majorNames)
          const title = localized.bannerTitle ?? localized.title
          const hint = localized.bannerHint ?? localized.detail
          return (
            <div
              key={reason}
              className="flex h-full items-start gap-2 rounded-lg border border-status-warning-border bg-card p-2.5"
            >
              <span className="material-symbols-outlined text-status-warning-text text-[18px] mt-0.5 shrink-0">
                error_outline
              </span>
              <div>
                <p className="text-xs font-semibold text-status-warning-text">{title}</p>
                <p className="text-xs text-status-warning-text leading-relaxed">{hint}</p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
