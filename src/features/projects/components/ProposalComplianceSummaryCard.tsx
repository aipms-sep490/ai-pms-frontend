interface ProposalComplianceSummaryCardProps {
  trackCode?: string | null
  projectMode?: string | null
  majors?: readonly { majorCode?: string | null; majorName?: string | null }[] | null
  integrationDeliverableSummary?: string | null
  mktAttributionLimits?: string | null
  teamAttributionLimitsNote?: string | null
  compact?: boolean
}

export function ProposalComplianceSummaryCard({
  trackCode,
  projectMode,
  majors,
  integrationDeliverableSummary,
  mktAttributionLimits,
  teamAttributionLimitsNote,
  compact = false,
}: ProposalComplianceSummaryCardProps) {
  const normalizedTrack = (trackCode ?? '').trim().toUpperCase()
  const isInterdisciplinary =
    normalizedTrack === 'IT_MKT'
    || (projectMode ?? '').trim().toUpperCase() === 'INTERDISCIPLINARY'
  const hasMarketing =
    normalizedTrack === 'MKT_ONLY'
    || isInterdisciplinary
    || Boolean(
      majors?.some((m) => {
        const code = (m.majorCode ?? '').toUpperCase()
        const name = (m.majorName ?? '').toLowerCase()
        return code.includes('MKT') || name.includes('marketing')
      }),
    )

  const integrationText = integrationDeliverableSummary?.trim() || ''
  const attributionText = (mktAttributionLimits?.trim() || teamAttributionLimitsNote?.trim() || '')

  if (!isInterdisciplinary && !hasMarketing && !integrationText && !attributionText) {
    return null
  }

  return (
    <section
      aria-label="Tuyên bố tuân thủ học vụ POL-04 và POL-05"
      className={`rounded-xl border border-hairline bg-canvas ${compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft">
          Tuyên bố tuân thủ theo Track ({normalizedTrack || (isInterdisciplinary ? 'IT_MKT' : 'MKT_ONLY')})
        </h3>
        <span className="text-xs font-medium text-ink-muted">POL-04 · POL-05</span>
      </div>

      {(isInterdisciplinary || Boolean(integrationText)) && (
        <div
          className={`rounded-lg border p-3 text-sm ${
            integrationText
              ? 'border-hairline bg-card'
              : 'border-status-warning-border bg-status-warning-bg'
          }`}
        >
          <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">
            POL-05 · Đầu ra tích hợp liên ngành (INT-*)
          </p>
          {integrationText ? (
            <p className="mt-1 whitespace-pre-line text-ink">{integrationText}</p>
          ) : (
            <p className="mt-1 text-xs font-medium text-status-warning-text">
              Chưa khai báo hạng mục tích hợp liên ngành IT × Marketing (INT-*).
            </p>
          )}
        </div>
      )}

      {(hasMarketing || Boolean(attributionText)) && (
        <div
          className={`rounded-lg border p-3 text-sm ${
            attributionText
              ? 'border-hairline bg-card'
              : 'border-status-warning-border bg-status-warning-bg'
          }`}
        >
          <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">
            POL-04 · Giải trình giới hạn đo lường Marketing (Attribution Limits)
          </p>
          {attributionText ? (
            <p className="mt-1 whitespace-pre-line text-ink">{attributionText}</p>
          ) : (
            <p className="mt-1 text-xs font-medium text-status-warning-text">
              Chưa khai báo giới hạn quy kết và phạm vi đo lường Marketing theo quy chế POL-04.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
