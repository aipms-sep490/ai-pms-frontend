import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { SubnavLinkTabs } from '../../components/ui/SubnavTabs'
import { useStudentJourney } from '../../app/context'
import { getExternalResult } from '../../services/api/project-results.api'
import type { ExternalResultDto } from '../../services/api/external-portals.api'
import { HttpError } from '../../services/http/http-client'
import type { ProjectDto } from '../../types/backend'

export function StudentProjectResultPage() {
  const journey = useStudentJourney()
  return (
    <div className="workspace-page workspace-flat workspace-page--wide space-y-5">
      <header className="ui-canvas-header">
        <div className="ui-canvas-header__left">
          <h1 className="ui-canvas-header__title">Kết quả đồ án (Cổng FAP)</h1>
          <p className="text-sm text-ink-muted">
            Điểm số chính thức và kết luận bảo vệ tốt nghiệp được Nhà trường công bố trên hệ thống FAP.
          </p>
        </div>
        <div className="ui-canvas-header__actions">
          <Link
            to="/projects/lifecycle"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-hairline bg-card px-4 text-sm font-semibold text-ink-soft transition-colors hover:border-primary/40 hover:text-primary"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
            <span>Về hồ sơ đồ án</span>
          </Link>
          <IconActionButton
            icon="refresh"
            label="Làm mới"
            bordered
            disabled={journey.isLoading}
            onClick={() => void journey.refreshAll()}
          />
        </div>
      </header>

      <SubnavLinkTabs
        ariaLabel="Bàn giao cuối EduNext và Kết quả FAP"
        items={[
          { id: 'handover', label: 'Bàn giao cuối EduNext', to: '/project/final-handover', icon: 'inventory_2', active: false },
          { id: 'result', label: 'Kết quả FAP', to: '/project/result', icon: 'workspace_premium', active: true },
        ]}
      />
      {journey.isLoading ? (
        <p role="status" className="ui-tactile-card p-6 text-sm text-ink-muted">Đang tải hồ sơ đồ án…</p>
      ) : journey.error ? (
        <div role="alert" className="ui-tactile-card border-status-error-border bg-status-error-bg p-5 text-sm text-status-error-text">
          Chưa tải được hồ sơ đồ án.{' '}
          <button type="button" className="min-h-10 font-semibold underline" onClick={() => void journey.refreshAll()}>
            Tải lại hồ sơ
          </button>
        </div>
      ) : journey.project ? (
        <ExternalFapResultPanel project={journey.project} />
      ) : (
        <div className="ui-tactile-card ui-empty-calm">
          <span className="material-symbols-outlined" aria-hidden="true">workspace_premium</span>
          <p className="text-sm font-medium text-ink-muted">Không tìm thấy đồ án hiện tại.</p>
        </div>
      )}
    </div>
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
      <p role="status" className="ui-tactile-card p-6 text-sm text-ink-muted">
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
  const isSynced = data?.connectionStatus === 'SYNCED'
  const syncLabel = isSynced ? 'Đã đồng bộ FAP' : 'Chờ kết nối FAP'

  return (
    <section className="ui-tactile-card p-6 sm:p-8 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {project.code && <span className="ui-code-pill">{project.code}</span>}
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Cổng tra cứu chính thức</span>
          </div>
          <h2 className="font-heading text-xl font-bold text-ink">{project.title}</h2>
        </div>
        <StatusBadge tone={isSynced ? 'success' : 'neutral'} label={syncLabel} />
      </div>

      <InlineAlert tone="info">
        <p className="font-semibold">Kết quả tốt nghiệp được công bố trên FAP</p>
        <p className="mt-1">
          {data?.message ||
            'Điểm số chính thức được Phòng Khảo thí nhập trên hệ thống Khảo thí và công bố tại cổng FAP của Đại học FPT. AI-PMS không hiển thị điểm số nội bộ.'}
        </p>
      </InlineAlert>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline/80 pt-4">
        <span className="text-sm text-ink-muted">
          Nguồn: <strong className="text-ink">{data?.provider ?? 'FAP'}</strong> · Trạng thái: {syncLabel}
          {data?.lastSyncedAt ? ` · Cập nhật: ${new Date(data.lastSyncedAt).toLocaleString('vi-VN')}` : ''}
        </span>
        <a
          href={fapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-white shadow-primary transition-colors hover:bg-primary-hover"
        >
          <span>Mở cổng FAP ↗</span>
        </a>
      </div>
    </section>
  )
}
