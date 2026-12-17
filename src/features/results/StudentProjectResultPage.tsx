import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { SubnavLinkTabs } from '../../components/ui/SubnavTabs'
import { useStudentJourney } from '../../app/context'
import { getExternalResult } from '../../services/api/project-results.api'
import type { ExternalResultDto } from '../../services/api/external-portals.api'
import { HttpError } from '../../services/http/http-client'
import type { ProjectDto } from '../../types/backend'

export function StudentProjectResultPage() {
  const journey = useStudentJourney()
  return (
    <WorkspacePage
      className="space-y-5"
      title="Kết quả đồ án (Cổng FAP)"
      eyebrow="AI-PMS V5.2 · Đại học FPT"
      description="Điểm số chính thức và kết luận bảo vệ tốt nghiệp được Nhà trường công bố trên hệ thống FAP."
    >
      <SubnavLinkTabs
        ariaLabel="Bàn giao cuối EduNext và Kết quả FAP"
        items={[
          { id: 'handover', label: 'Bàn giao cuối EduNext', to: '/project/final-handover', icon: 'inventory_2', active: false },
          { id: 'result', label: 'Kết quả FAP', to: '/project/result', icon: 'workspace_premium', active: true },
        ]}
      />
      {journey.isLoading ? (
        <p role="status">Đang tải hồ sơ đồ án…</p>
      ) : journey.error ? (
        <div role="alert">
          Chưa tải được hồ sơ đồ án.{' '}
          <button type="button" className="min-h-11 underline" onClick={() => void journey.refreshAll()}>
            Tải lại hồ sơ
          </button>
        </div>
      ) : journey.project ? (
        <ExternalFapResultPanel project={journey.project} />
      ) : (
        <p className="rounded-lg border border-hairline bg-card p-5 text-sm text-ink-muted">
          Không tìm thấy đồ án hiện tại.
        </p>
      )}
      <Link
        to="/projects/lifecycle"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-card px-4 text-sm font-semibold text-primary"
      >
        <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
        Về hồ sơ đồ án
      </Link>
    </WorkspacePage>
  )
}

function ExternalFapResultPanel({ project }: { project: ProjectDto }) {
  const [data, setData] = useState<ExternalResultDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void getExternalResult(project.id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setData(res)
      })
      .catch((reason) => {
        if (controller.signal.aborted) return
        setError(
          reason instanceof HttpError && reason.status === 403
            ? 'Bạn chưa có quyền xem thông tin kết quả của đồ án này.'
            : 'Chưa tải được trạng thái đồng bộ cổng FAP.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [project.id])

  if (loading) {
    return (
      <p role="status" className="rounded-lg border border-hairline bg-card p-5 text-sm text-ink-muted">
        Đang kiểm tra trạng thái đồng bộ cổng FAP…
      </p>
    )
  }

  if (error) {
    return (
      <InlineAlert tone="error">
        <p className="font-semibold">Không thể tải kết quả</p>
        <p className="mt-0.5">{error}</p>
      </InlineAlert>
    )
  }

  const fapUrl = data?.fapPortalUrl || 'https://fap.fpt.edu.vn'
  const syncLabel = data?.connectionStatus === 'SYNCED' ? 'Đã đồng bộ FAP' : 'Chờ kết nối FAP'

  return (
    <section className="rounded-2xl border border-hairline bg-card p-8 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Cổng tra cứu chính thức</p>
          <h2 className="mt-1 text-xl font-bold text-ink">{project.title}</h2>
        </div>
        <span className="inline-flex items-center whitespace-nowrap rounded-full border border-hairline bg-canvas px-3 py-1 text-xs font-semibold text-ink-soft">
          {syncLabel}
        </span>
      </div>

      <InlineAlert tone="info">
        <p className="font-semibold">Kết quả tốt nghiệp được công bố trên FAP</p>
        <p className="mt-1">
          {data?.message ||
            'Điểm số chính thức được Phòng Khảo thí nhập trên hệ thống Khảo thí và công bố tại cổng FAP của Đại học FPT. AI-PMS không hiển thị điểm số nội bộ.'}
        </p>
      </InlineAlert>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <a
          href={fapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:opacity-95"
        >
          Mở cổng FAP ↗
        </a>
        <span className="text-xs text-ink-muted">
          Nguồn: {data?.provider ?? 'FAP'} · Trạng thái: {syncLabel}
          {data?.lastSyncedAt ? ` · Cập nhật: ${new Date(data.lastSyncedAt).toLocaleString('vi-VN')}` : ''}
        </span>
      </div>
    </section>
  )
}
